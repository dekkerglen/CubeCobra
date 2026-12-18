import React, { useContext } from 'react';

import {
  cardCmc,
  cardDevotion,
  cardElo,
  cardEtchedPrice,
  cardFoilPrice,
  cardNormalPrice,
  cardPower,
  cardPrice,
  cardPriceEur,
  cardTix,
  cardToughness,
  mainboardRate,
  pickRate,
} from '@utils/cardutil';
import CardType, { DefaultElo } from '@utils/datatypes/Card';
import Cube, { CubeCards } from '@utils/datatypes/Cube';
import { cardIsLabel, getLabels } from '@utils/sorting/Sort';

import AnalyticTable from '../analytics/AnalyticTable';
import Archetypes from '../analytics/Archetypes';
import Asfans from '../analytics/Asfans';
import AtAGlance from '../analytics/AtAGlance';
import Averages from '../analytics/Averages';
import ChartComponent from '../analytics/Chart';
import Combos from '../analytics/Combos';
import Keywords from '../analytics/Keywords';
import Playtest from '../analytics/PlaytestData';
import Prices from '../analytics/Prices';
import Suggestions from '../analytics/Suggestions';
import Tokens from '../analytics/Tokens';
import { Card } from '../components/base/Card';
import { Flexbox } from '../components/base/Layout';
import Spinner from '../components/base/Spinner';
import Text from '../components/base/Text';
import AnalysisNavbar from '../components/cube/AnalysisNavbar';
import DynamicFlash from '../components/DynamicFlash';
import RenderToRoot from '../components/RenderToRoot';
import AnalysisViewContext, { AnalysisViewContextProvider } from '../contexts/AnalysisViewContext';
import CubeContext from '../contexts/CubeContext';
import CubeLayout from '../layouts/CubeLayout';
import MainLayout from '../layouts/MainLayout';
import { hasTopicArchetypes } from '../utils/archetypes';

interface CubeAnalysisPageProps {
  cubeAnalytics: any;
  tokenMap: { [key: string]: CardType };
  conjuredMap?: { [key: string]: CardType };
}

const CubeAnalysisPage: React.FC<CubeAnalysisPageProps> = ({ cubeAnalytics, tokenMap, conjuredMap }) => {
  const analysisViewContext = React.useContext(AnalysisViewContext);
  const view = analysisViewContext?.view || 'averages';
  const boards = analysisViewContext?.boards ?? ['mainboard'];
  const { cardsLoading, unfilteredChangedCards } = useContext(CubeContext);
  const selectedBoardsEmpty = boards.every((board) => (unfilteredChangedCards[board]?.length ?? 0) === 0);

  const convertToCharacteristic = (name: string, func: (card: any) => any) => ({
    get: func,
    labels: (list: any[]) => getLabels(list, name),
    cardIsLabel: (card: any, label: string) => cardIsLabel(card, label.toString(), name),
  });

  const getCubeElo = (card: any) =>
    cubeAnalytics[card.details.oracle_id] ? Math.round(cubeAnalytics[card.details.oracle_id].elo) : DefaultElo;

  const getPickRate = (card: any) =>
    cubeAnalytics[card.details.oracle_id] ? pickRate(cubeAnalytics[card.details.oracle_id]) : 0;

  const getPickCount = (card: any) =>
    cubeAnalytics[card.details.oracle_id] ? cubeAnalytics[card.details.oracle_id].picks : 0;

  const getMainboardRate = (card: any) =>
    cubeAnalytics[card.details.oracle_id] ? mainboardRate(cubeAnalytics[card.details.oracle_id]) : 0;

  const getMainboardCount = (card: any) =>
    cubeAnalytics[card.details.oracle_id] ? cubeAnalytics[card.details.oracle_id].mainboards : 0;

  const characteristics = {
    'Mana Value': convertToCharacteristic('Mana Value', cardCmc),
    Power: convertToCharacteristic('Power', (card) => cardPower(card)),
    Toughness: convertToCharacteristic('Toughness', (card) => cardToughness(card)),
    Elo: convertToCharacteristic('Elo', (card) => cardElo(card)),
    Price: convertToCharacteristic('Price', (card) => cardPrice(card) ?? 0),
    'Price USD': convertToCharacteristic('Price USD', (card) => cardNormalPrice(card) ?? 0),
    'Price USD Foil': convertToCharacteristic('Price USD Foil', (card) => cardFoilPrice(card) ?? 0),
    'Price USD Etched': convertToCharacteristic('Price USD Etched', (card) => cardEtchedPrice(card) ?? 0),
    'Price EUR': convertToCharacteristic('Price EUR', (card) => cardPriceEur(card) ?? 0),
    'MTGO TIX': convertToCharacteristic('MTGO TIX', (card) => cardTix(card) ?? 0),
    'Cube elo': {
      get: getCubeElo,
      labels: (list: any[]) =>
        getLabels(
          list.map((card) => {
            const newcard = JSON.parse(JSON.stringify(card));
            newcard.details.elo = getCubeElo(card);
            return newcard;
          }),
          'elo',
        ),
      cardIsLabel: (card: any, label: string) => {
        const newcard = JSON.parse(JSON.stringify(card));
        newcard.details.elo = getCubeElo(card);

        return cardIsLabel(newcard, label, 'elo');
      },
    },
    'Pick Rate': {
      get: getPickRate,
      labels: () => {
        const labels = [];
        for (let i = 0; i < 10; i++) {
          labels.push(`${i * 10}% - ${(i + 1) * 10}%`);
        }
        return labels;
      },
      cardIsLabel: (card: any, label: string) => {
        const v = Math.floor(getPickRate(card) * 10) * 10;
        return label === `${v}% - ${v + 10}%`;
      },
    },
    'Pick Count': {
      get: getPickCount,
      labels: (list: any[]) => {
        const set = new Set(list.map(getPickCount));

        return Array.from(set)
          .filter((c) => c)
          .sort();
      },
      cardIsLabel: (card: any, label: string) => getPickCount(card) === parseInt(label, 10),
    },
    'mainboard Rate': {
      get: getMainboardRate,
      labels: () => {
        const labels = [];
        for (let i = 0; i < 10; i++) {
          labels.push(`${i * 10}% - ${(i + 1) * 10}%`);
        }
        return labels;
      },
      cardIsLabel: (card: any, label: string) => {
        const v = Math.floor(getMainboardRate(card) * 10) * 10;
        return label === `${v}% - ${v + 10}%`;
      },
    },
    'mainboard Count': {
      get: getMainboardCount,
      labels: (list: any[]) => {
        const set = new Set(list.map(getMainboardCount));

        return Array.from(set)
          .filter((c) => c)
          .sort();
      },
      cardIsLabel: (card: any, label: string) => getMainboardCount(card) === parseInt(label, 10),
    },
    'Devotion to White': convertToCharacteristic('Devotion to White', (card) => cardDevotion(card, 'w').toString()),
    'Devotion to Blue': convertToCharacteristic('Devotion to Blue', (card) => cardDevotion(card, 'u').toString()),
    'Devotion to Black': convertToCharacteristic('Devotion to Black', (card) => cardDevotion(card, 'b').toString()),
    'Devotion to Red': convertToCharacteristic('Devotion to Red', (card) => cardDevotion(card, 'r').toString()),
    'Devotion to Green': convertToCharacteristic('Devotion to Green', (card) => cardDevotion(card, 'g').toString()),
  };

  let content;
  switch (view) {
    case 'at-a-glance':
      content = <AtAGlance tokenMap={tokenMap} cubeAnalytics={cubeAnalytics} />;
      break;
    case 'table':
      content = <AnalyticTable />;
      break;
    case 'asfans':
      content = <Asfans />;
      break;
    case 'chart':
      content = <ChartComponent characteristics={characteristics} />;
      break;
    case 'recommender':
      content = <Suggestions />;
      break;
    case 'playtest-data':
      content = <Playtest />;
      break;
    case 'tokens':
      content = <Tokens tokenMap={tokenMap} conjuredMap={conjuredMap} />;
      break;
    case 'keywords':
      content = <Keywords />;
      break;
    case 'combos':
      content = <Combos />;
      break;
    case 'archetypes':
      content = hasTopicArchetypes() ? <Archetypes /> : <Averages characteristics={characteristics} />;
      break;
    case 'prices':
      content = <Prices />;
      break;
    case 'averages':
    default:
      content = <Averages characteristics={characteristics} />;
      break;
  }

  return (
    <Flexbox direction="col" gap="2" className="mb-2">
      <DynamicFlash />
      {/* Smart Search has its own inline filter, so the global analysis filter bar is redundant there. */}
      {view !== 'recommender' && <AnalysisNavbar />}
      {cardsLoading ? (
        <div className="flex justify-center py-12">
          <Spinner lg />
        </div>
      ) : selectedBoardsEmpty && view !== 'recommender' ? (
        // Smart Search still works on an empty cube — it just becomes plain card
        // search sorted by Elo — so let it render rather than blocking here.
        <Text lg>
          {boards.length === 1 && boards[0] === 'mainboard'
            ? "This cube doesn't have any cards. Add cards to see analytics."
            : "The selected boards don't have any cards."}
        </Text>
      ) : view === 'at-a-glance' ? (
        content
      ) : (
        <Card>{content}</Card>
      )}
    </Flexbox>
  );
};

interface CubeAnalysisPageWrapperProps {
  cube: Cube; // Adjust the type as needed
  cards: CubeCards;
  cubeAnalytics: any; // Adjust the type as needed
  tokenMap: { [key: string]: CardType };
  conjuredMap?: { [key: string]: CardType };
}

const CubeAnalysisPageWrapper: React.FC<CubeAnalysisPageWrapperProps> = ({
  cube,
  cards,
  cubeAnalytics,
  tokenMap,
  conjuredMap,
}) => {
  return (
    <AnalysisViewContextProvider>
      <AnalysisViewContextProviderInner
        cube={cube}
        cards={cards}
        cubeAnalytics={cubeAnalytics}
        tokenMap={tokenMap}
        conjuredMap={conjuredMap}
      />
    </AnalysisViewContextProvider>
  );
};

const AnalysisViewContextProviderInner: React.FC<CubeAnalysisPageWrapperProps> = ({
  cube,
  cards,
  cubeAnalytics,
  tokenMap,
  conjuredMap,
}) => {
  const analysisViewContext = React.useContext(AnalysisViewContext);
  const view = analysisViewContext?.view || 'averages';

  return (
    <MainLayout useContainer={false}>
      <CubeLayout cube={cube} cards={cards} activeLink={view}>
        <CubeAnalysisPage cubeAnalytics={cubeAnalytics} tokenMap={tokenMap} conjuredMap={conjuredMap} />
      </CubeLayout>
    </MainLayout>
  );
};

export default RenderToRoot(CubeAnalysisPageWrapper);
