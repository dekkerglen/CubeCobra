import React, { useCallback, useContext, useMemo } from 'react';

import { CopyIcon, DownloadIcon } from '@primer/octicons-react';
import {
  cardArtist,
  cardCmc,
  cardCollectorNumber,
  cardColorCategory,
  cardColors,
  cardFinish,
  cardMtgoId,
  cardName,
  cardRarity,
  cardSet,
  cardStatus,
  cardType,
  isCustomCard,
} from '@utils/cardutil';
import CardType from '@utils/datatypes/Card';
import { pickTokenPrinting } from '@utils/tokenPrintings';

import { AFFILIATE_REL, getTCGLink } from 'utils/Affiliate';

import Button from '../components/base/Button';
import { Card, CardBody } from '../components/base/Card';
import { Flexbox } from '../components/base/Layout';
import { Col, Row } from '../components/base/Layout';
import Link from '../components/base/Link';
import Text from '../components/base/Text';
import CardImage from '../components/card/CardImage';
import Markdown from '../components/Markdown';
import ManaPoolBulkButton from '../components/purchase/ManaPoolBulkButton';
import TCGPlayerBulkButton from '../components/purchase/TCGPlayerBulkButton';
import { useAnalysisCards } from '../contexts/AnalysisViewContext';
import CubeContext from '../contexts/CubeContext';
import useAlerts, { Alerts } from '../hooks/UseAlerts';

const CSV_HEADER =
  'name,CMC,Type,Color,Set,Collector Number,Rarity,Color Category,status,Finish,board,maybeboard,image URL,image Back URL,tags,Notes,MTGO ID,Custom,Artist';

function escapeCSV(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function tokenToCSVRow(token: CardType, creatorNames: string[]): string {
  const cols: string[] = [
    escapeCSV(cardName(token)),
    String(cardCmc(token)),
    escapeCSV(cardType(token).replace('—', '-')),
    cardColors(token).join(''),
    escapeCSV(cardSet(token)),
    escapeCSV(cardCollectorNumber(token)),
    cardRarity(token),
    cardColorCategory(token),
    cardStatus(token) || '',
    cardFinish(token),
    'Tokens',
    'false',
    '', // image URL (no custom override)
    '', // image Back URL
    escapeCSV(creatorNames.join(';')),
    '""', // Notes
    String(cardMtgoId(token)),
    isCustomCard(token) ? 'true' : 'false',
    escapeCSV(cardArtist(token)),
  ];
  return cols.join(',');
}

const compareCards = (x: CardType, y: CardType) => x.details?.name.localeCompare(y.details?.name || '') || 0;
const sortCards = (cards: CardType[]) => [...cards].sort(compareCards);

const dedupeCards = (cards: CardType[]) => {
  const map = new Map<string, CardType>();
  for (const card of [...cards].reverse()) {
    map.set(card.details?.name || '', card);
  }
  return [...map.values()];
};

const creatorsMarkdown = (creators: CardType[]) =>
  sortCards(dedupeCards(creators))
    .map((c) => (c.details ? `[[${c.details.name}|${c.details.scryfall_id}]]` : ''))
    .join('\n\n');

interface TokensProps {
  tokenMap: { [key: string]: CardType };
  // The cards the cube's cards conjure, by oracle id (see buildConjuredMap).
  conjuredMap?: { [key: string]: CardType };
}

interface PositionedCard extends CardType {
  position: number;
}

const Tokens: React.FC<TokensProps> = ({ tokenMap, conjuredMap }) => {
  const { cube } = useContext(CubeContext);
  const { alerts, addAlert, dismissAlerts } = useAlerts();
  const cards = useAnalysisCards();

  const { data, exportTokens, exportCSVRows } = useMemo((): {
    data: {
      card: CardType;
      cardDescription: string;
    }[];
    exportTokens: string[];
    exportCSVRows: string[];
  } => {
    //tokenMap holds, per token, every printing the cube's cards link to plus the printings that go with
    //their releases; group them by oracle id, since equivalent tokens from different sets share one.
    const printingsByOracleId: { [key: string]: CardType[] } = {};
    for (const tokenCard of Object.values(tokenMap)) {
      const oracleId = tokenCard.details?.oracle_id;
      if (oracleId !== undefined) {
        (printingsByOracleId[oracleId] ??= []).push(tokenCard);
      }
    }

    const positioned = cards.map((card, index) => ({ ...card, position: index }));
    const byOracleId: { [key: string]: { token: CardType; cards: PositionedCard[] } } = {};
    for (const card of positioned) {
      for (const token of card.details?.tokens || []) {
        //tokenMap is built server-side from the saved cube; locally-staged (unsaved) card
        //additions can reference tokens that aren't in it yet, so guard against a missing entry.
        const tokenCard = tokenMap[token];
        const oracleId = tokenCard?.details?.oracle_id;
        if (oracleId === undefined) {
          continue;
        }

        if (!byOracleId[oracleId]) {
          byOracleId[oracleId] = {
            token: tokenCard,
            cards: [],
          };
        }
        byOracleId[oracleId].cards.push({
          ...card,
          position: card.position,
        });
      }
    }

    //Show the printing that goes with a card making the token, not just whichever one was linked first
    for (const [oracleId, group] of Object.entries(byOracleId)) {
      const printings = printingsByOracleId[oracleId] || [group.token];
      const creators = group.cards.flatMap((card) => (card.details ? [card.details] : []));
      const picked = pickTokenPrinting(
        printings.flatMap((printing) => (printing.details ? [printing.details] : [])),
        creators,
      );
      group.token = printings.find((printing) => printing.details === picked) ?? group.token;
    }

    const sorted = [...Object.entries(byOracleId)];
    sorted.sort((x, y) => compareCards(x[1].token, y[1].token));

    //For export use the standard "# Name (Set code) Collector Number" format
    const exportTokens = sorted
      .filter(([, tokenData]) => typeof tokenData.token.details !== 'undefined')
      .map(([, tokenData]) => {
        const tokenCard = tokenData.token!;
        return `1 ${cardName(tokenCard)} (${cardSet(tokenCard).toUpperCase()}) ${cardCollectorNumber(tokenCard)}`;
      });

    const data = sorted.map(([, tokenData]) => ({
      card: tokenData.token,
      cardDescription: sortCards(dedupeCards(tokenData.cards))
        .map((c) => {
          const position = (c as PositionedCard).position;
          const details = cards[position].details;
          return details ? `[[${details.name}|${details.scryfall_id}]]` : '';
        })
        .join('\n\n'),
    }));

    // Build CSV rows: one row per creator card, each tagged with that creator's name
    const exportCSVRows = sorted
      .filter(([, tokenData]) => typeof tokenData.token.details !== 'undefined')
      .flatMap(([, tokenData]) => {
        const creators = sortCards(dedupeCards(tokenData.cards))
          .map((c) => {
            const position = (c as PositionedCard).position;
            return cards[position].details?.name || '';
          })
          .filter(Boolean);
        return creators.map((creatorName) => tokenToCSVRow(tokenData.token, [creatorName]));
      });

    return {
      data,
      exportTokens,
      exportCSVRows,
    };
  }, [cards, tokenMap]);

  // Conjured cards, grouped like tokens: each with the cards on the shown boards that conjure it.
  const conjuredData = useMemo(() => {
    const byOracleId: { [key: string]: { card: CardType; creators: CardType[] } } = {};
    for (const creator of cards) {
      for (const oracleId of creator.details?.conjures || []) {
        const conjured = conjuredMap?.[oracleId];
        if (!conjured) {
          continue;
        }
        (byOracleId[oracleId] ??= { card: conjured, creators: [] }).creators.push(creator);
      }
    }
    return Object.values(byOracleId)
      .sort((x, y) => compareCards(x.card, y.card))
      .map(({ card, creators }) => ({ card, cardDescription: creatorsMarkdown(creators) }));
  }, [cards, conjuredMap]);

  const copyToClipboard = useCallback(async () => {
    await navigator.clipboard.writeText(exportTokens.join('\n'));
    addAlert('success', 'Copied to clipboard successfully.');
    //Auto dismiss after a few seconds
    setTimeout(dismissAlerts, 3000);
  }, [addAlert, dismissAlerts, exportTokens]);

  // `cubeName` is read outside the callback so the compiler infers a dependency on that value
  // rather than on `cube`, which would stop it preserving the memoization.
  const cubeName = cube?.name;
  const downloadCSV = useCallback(() => {
    const csvContent = [CSV_HEADER, ...exportCSVRows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${cubeName ? cubeName.replace(/\W/g, '') : 'tokens'}_tokens.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [cubeName, exportCSVRows]);

  return (
    <Flexbox direction="col" gap="2" className="m-2">
      <Text semibold lg>
        Tokens ({data.length})
      </Text>
      <Text>All the tokens and emblems your cube uses and what cards require each of them.</Text>
      <Flexbox direction="row" gap="2" wrap="wrap" alignItems="center">
        <TCGPlayerBulkButton cards={data.map(({ card }) => card)} block={false} />
        <ManaPoolBulkButton cards={data.map(({ card }) => card)} block={false} />
        <Button color="primary" onClick={copyToClipboard}>
          <Flexbox direction="row" gap="2" alignItems="center">
            <CopyIcon size={16} />
            <Text semibold>Copy to clipboard</Text>
          </Flexbox>
        </Button>
        <Button color="primary" onClick={downloadCSV}>
          <Flexbox direction="row" gap="2" alignItems="center">
            <DownloadIcon size={16} />
            <Text semibold>Export as CSV</Text>
          </Flexbox>
        </Button>
      </Flexbox>
      <Alerts alerts={alerts} />
      <Row>
        {data.map(({ card, cardDescription }, index) => (
          <Col key={index} xs={6} md={4} lg={3} xxl={2}>
            <Card className="mb-3">
              <Link href={getTCGLink(card)} rel={AFFILIATE_REL}>
                <CardImage card={card} />
              </Link>
              <CardBody>
                <Markdown markdown={cardDescription} />
              </CardBody>
            </Card>
          </Col>
        ))}
      </Row>
      {conjuredData.length > 0 && (
        <>
          <Text semibold lg>
            Conjured cards ({conjuredData.length})
          </Text>
          <Text>The cards your cube conjures by name and which cards conjure each of them.</Text>
          <Row>
            {conjuredData.map(({ card, cardDescription }) => (
              <Col key={card.cardID} xs={6} md={4} lg={3} xxl={2}>
                <Card className="mb-3">
                  <Link href={`/tool/card/${encodeURIComponent(card.cardID)}`}>
                    <CardImage card={card} />
                  </Link>
                  <CardBody>
                    <Markdown markdown={cardDescription} />
                  </CardBody>
                </Card>
              </Col>
            ))}
          </Row>
        </>
      )}
    </Flexbox>
  );
};

export default Tokens;
