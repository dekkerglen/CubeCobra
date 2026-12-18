import Card, { CardDetails } from '@utils/datatypes/Card';
import { fallbackTokenPrinting, matchingTokenPrintings } from '@utils/tokenPrintings';
import { cardFromId, getVersionsByOracleId } from 'serverutils/carddb';

const tokenCard = (details: CardDetails): Card =>
  ({
    tags: [],
    status: 'Not Owned',
    colors: details.color_identity,
    cmc: details.cmc,
    cardID: details.scryfall_id,
    type_line: details.type,
    addedTmsp: new Date(),
    finish: 'Non-foil',
    details,
  }) as unknown as Card;

/**
 * The token printings the cube's tokens page chooses among, by scryfall id: every printing the cube's cards
 * link to, the printing of each token that goes with each card's own release, and each token's fallback
 * printing. The page picks one per token for the cards on the boards it shows (see pickTokenPrinting).
 */
export const buildTokenMap = (cardIds: string[]): Record<string, Card> => {
  const tokenMap: Record<string, Card> = {};
  const printingsByOracle = new Map<string, CardDetails[]>();
  const printingsOf = (oracleId: string): CardDetails[] => {
    let printings = printingsByOracle.get(oracleId);
    if (!printings) {
      printings = getVersionsByOracleId(oracleId)
        .map((id) => cardFromId(id))
        .filter((details) => !details.error);
      printingsByOracle.set(oracleId, printings);

      const fallback = fallbackTokenPrinting(printings);
      if (fallback) {
        tokenMap[fallback.scryfall_id] = tokenCard(fallback);
      }
    }
    return printings;
  };

  for (const cardId of cardIds) {
    const details = cardFromId(cardId);
    for (const tokenId of details.tokens || []) {
      const linked = cardFromId(tokenId);
      tokenMap[tokenId] = tokenCard(linked);
      if (!linked.oracle_id) {
        continue;
      }

      const [match] = matchingTokenPrintings(printingsOf(linked.oracle_id), details);
      if (match) {
        tokenMap[match.scryfall_id] = tokenCard(match);
      }
    }
  }

  return tokenMap;
};

/**
 * The cards the cube's cards conjure (see conjuredCardNames), by oracle id, each in its default printing.
 * Conjured cards aren't tied to a set, so there's no printing to match.
 */
export const buildConjuredMap = (cardIds: string[]): Record<string, Card> => {
  const conjuredMap: Record<string, Card> = {};
  for (const cardId of cardIds) {
    for (const oracleId of cardFromId(cardId).conjures || []) {
      if (conjuredMap[oracleId]) {
        continue;
      }
      const details = cardFromId(oracleId);
      if (!details.error) {
        conjuredMap[oracleId] = tokenCard(details);
      }
    }
  }
  return conjuredMap;
};
