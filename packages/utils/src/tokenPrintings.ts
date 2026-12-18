import { isUniversesBeyond } from './cardutil';
import { CardDetails } from './datatypes/Card';

/*
 * Scryfall links each printing of a card to one printing of every token it makes. When the card's set
 * had no such token it links whichever printing it likes, often a Secret Lair reskin: Myr Matrix (DST)
 * makes "Egg Pawn", a Sonic Myr. The tokens page shows one printing per token, so it picks the printing
 * that goes with a card in the cube, and when none does, a plain one rather than whatever was linked.
 */

// Sets whose token printings are reskins or reprints with extra marks: fine when a cube card comes from
// the same release, never as the stand-in for a card that doesn't.
const ODD_TOKEN_SETS = ['sld', 'plst'];

/**
 * Whether a token printing comes from the same release as a card printing: the set's token set (`tm14`
 * for `m14`), or the same set on the same day, which tells one Secret Lair drop from another.
 */
export const tokenMatchesPrinting = (token: CardDetails, printing: CardDetails): boolean => {
  if (!printing.set) {
    return false;
  }
  if (token.set === `t${printing.set}`) {
    return true;
  }
  return token.set === printing.set && !!printing.released_at && token.released_at === printing.released_at;
};

/** A printing fit to stand in for a token no cube card's set has: not a reskin, digital or foreign. */
export const isPlainTokenPrinting = (token: CardDetails): boolean =>
  !token.digital && token.language === 'en' && !ODD_TOKEN_SETS.includes(token.set) && !isUniversesBeyond(token);

/** Plain printings first, then the newest, then by collector number: the order the fallback picks in. */
export const compareTokenPrintings = (a: CardDetails, b: CardDetails): number =>
  Number(isPlainTokenPrinting(b)) - Number(isPlainTokenPrinting(a)) ||
  (b.released_at || '').localeCompare(a.released_at || '') ||
  (a.collector_number || '').localeCompare(b.collector_number || '', undefined, { numeric: true }) ||
  a.scryfall_id.localeCompare(b.scryfall_id);

const firstInOrder = (printings: CardDetails[]): CardDetails | undefined =>
  [...printings].sort(compareTokenPrintings)[0];

/** The printings of `candidates` that go with this creator, its own linked printing first when it is one. */
export const matchingTokenPrintings = (candidates: CardDetails[], creator: CardDetails): CardDetails[] => {
  const matching = candidates.filter((token) => tokenMatchesPrinting(token, creator)).sort(compareTokenPrintings);
  const linked = matching.filter((token) => creator.tokens?.includes(token.scryfall_id));
  return [...linked, ...matching.filter((token) => !linked.includes(token))];
};

/**
 * The printing to show for one token, chosen from `candidates` (printings of it) for the cube cards that
 * make it, `creators`, in cube order: the first creator's own release's printing, else the first plain
 * printing in compareTokenPrintings order. Candidates must hold that fallback, which the server adds.
 */
export const pickTokenPrinting = (candidates: CardDetails[], creators: CardDetails[]): CardDetails | undefined => {
  for (const creator of creators) {
    const [match] = matchingTokenPrintings(candidates, creator);
    if (match) {
      return match;
    }
  }
  return firstInOrder(candidates);
};

/** The printing pickTokenPrinting falls back to when no creator's release has the token. */
export const fallbackTokenPrinting = (printings: CardDetails[]): CardDetails | undefined => firstInOrder(printings);
