import Cube, { CustomSort } from '@utils/datatypes/Cube';

import {
  cardAddedTime,
  cardArtist,
  cardArtTags,
  cardCmc,
  cardCollectorNumber,
  cardColorIdentity,
  cardCubeCount,
  cardDevotion,
  cardEdhrecRank,
  cardEdhrecSalt,
  cardElo,
  cardFinish,
  cardFirstPrintYear,
  cardKeywords,
  cardName,
  cardOracleTags,
  cardPickCount,
  cardPopularity,
  cardPrice,
  cardPriceEur,
  cardPrintedColors,
  cardRarity,
  cardReleaseDate,
  cardSet,
  cardSetIndex,
  cardStatus,
  cardTix,
  cardType,
  cardWithBaseAttributes,
  cardWordCount,
  COLOR_COMBINATIONS,
  convertFromLegacyCardColorCategory,
  costWithoutRedundantHybrid,
} from '../cardutil';
import Card, { CARD_STATUSES, COLOR_CATEGORIES, FINISHES, SUPPORTED_FORMATS } from '../datatypes/Card';
// Import filter utilities - we'll need this for custom sorts
import filterutil, { FilterFunction } from '../filtering/FilterCards';
import { arrayIsSubset, fromEntries } from '../Util';

//"as const" so Typescript knows will always be these 4 values
export const CUBE_DEFAULT_SORTS = ['Color Category', 'Types-Multicolor', 'Mana Value', 'Alphabetical'] as const;

/**
 * The ordering every export uses, independent of what the cube or the page is sorted by.
 *
 * Invariant: each sort named here must place a card in exactly one group. `sortGroupsOrdered` pushes
 * a card into every group it matches, so a multi-label sort would write it to the file more than
 * once. `Tags`, `Oracle Tags`, `Art Tags`, `Type`, `Supertype`, `Color`, `4+ Color`,
 * `Color Combination Includes` and `Includes Color Combination` all fail that test and must never
 * appear here. Pair it with `showOther` true, which is what keeps a card that matches no group at
 * all from being dropped.
 */
export const EXPORT_SORTS = ['Color Category', 'Types-Multicolor', 'Mana Value', 'Alphabetical'] as const;

const COLOR_MAP: Record<string, string> = {
  W: 'White',
  U: 'Blue',
  B: 'Black',
  R: 'Red',
  G: 'Green',
};

const GUILD_MAP: Record<string, string> = {
  WU: 'Azorius',
  UB: 'Dimir',
  BR: 'Rakdos',
  RG: 'Gruul',
  WG: 'Selesnya',
  WB: 'Orzhov',
  UR: 'Izzet',
  BG: 'Golgari',
  WR: 'Boros',
  UG: 'Simic',
};

const SHARD_AND_WEDGE_MAP: Record<string, string> = {
  WUG: 'Bant',
  WUB: 'Esper',
  UBR: 'Grixis',
  BRG: 'Jund',
  WRG: 'Naya',
  WBG: 'Abzan',
  WUR: 'Jeskai',
  UBG: 'Sultai',
  WBR: 'Mardu',
  URG: 'Temur',
};

const FOUR_COLOR_MAP: Record<string, string> = {
  UBRG: 'Non-White',
  WBRG: 'Non-Blue',
  WURG: 'Non-Black',
  WUBG: 'Non-Red',
  WUBR: 'Non-Green',
};

export const CARD_TYPES: string[] = [
  'Creature',
  'Planeswalker',
  'Instant',
  'Sorcery',
  'Artifact',
  'Enchantment',
  'Conspiracy',
  'Contraption',
  'Phenomenon',
  'Plane',
  'Scheme',
  'Vanguard',
  'Land',
  'Battle',
];

const SUPER_TYPES: string[] = ['Snow', 'Legendary', 'Tribal', 'Basic', 'Elite', 'Host', 'Ongoing', 'World'];

const SINGLE_COLOR: string[] = ['White', 'Blue', 'Black', 'Red', 'Green'];
const GUILDS: string[] = [
  'Azorius',
  'Dimir',
  'Rakdos',
  'Gruul',
  'Selesnya',
  'Orzhov',
  'Izzet',
  'Golgari',
  'Boros',
  'Simic',
];
const SHARDS_AND_WEDGES: string[] = [
  'Bant',
  'Esper',
  'Grixis',
  'Jund',
  'Naya',
  'Mardu',
  'Temur',
  'Abzan',
  'Jeskai',
  'Sultai',
];
const FOUR_AND_FIVE_COLOR: string[] = ['Non-White', 'Non-Blue', 'Non-Black', 'Non-Red', 'Non-Green', 'Five Color'];

function defaultSort(x: string, y: string): number {
  if (!/^\d+$/.test(x) || !/^\d+$/.test(y)) {
    return x < y ? -1 : 1;
  }
  return parseInt(x, 10) < parseInt(y, 10) ? -1 : 1;
}

export function getColorIdentity(colors: string[]): string {
  if (colors.length === 0) {
    return 'Colorless';
  } else if (colors.length === 1) {
    const color = colors[0];
    if (color && Object.keys(COLOR_MAP).includes(color)) {
      return COLOR_MAP[color]!;
    }
    if (color === 'C') {
      return 'Colorless';
    }
    return 'None';
  } else {
    return 'Multicolored';
  }
}

export function getColorCombination(colors: string[]): string {
  if (colors.length < 2) {
    return getColorIdentity(colors);
  }
  const ordered = [...'WUBRG'].filter((c) => colors.includes(c)).join('');
  if (colors.length === 2) {
    return GUILD_MAP[ordered] || 'Unknown';
  }
  if (colors.length === 3) {
    return SHARD_AND_WEDGE_MAP[ordered] || 'Unknown';
  }
  if (colors.length === 4) {
    return FOUR_COLOR_MAP[ordered] || 'Unknown';
  }
  return 'Five Color';
}

export function GetColorCategory(type: string, colors: string[]): string {
  if (type.toLowerCase().includes('land')) {
    return 'Lands';
  }
  return getColorIdentity(colors);
}

export const SORTS: string[] = [
  'Artist',
  'Mana Value',
  'Mana Value 2',
  'Mana Value Full',
  'Color Category',
  'Color Category Full',
  'Color Count',
  'Color Identity',
  'Color Identity Full',
  'Color Combination Includes',
  'Includes Color Combination',
  'Color',
  'Creature/Non-Creature',
  'Date Added',
  'EDHREC Rank',
  'Elo',
  'Finish',
  'Guilds',
  'Legality',
  'Loyalty',
  'Manacost Type',
  'Popularity',
  'Power',
  'Price USD',
  'Price USD Foil',
  'Price EUR',
  'MTGO TIX',
  'Rarity',
  'Salt',
  'Set',
  'Set (Release Date)',
  'Shards / Wedges',
  'Status',
  'Subtype',
  'Supertype',
  'Tags',
  'Oracle Tags',
  'Art Tags',
  'Keywords',
  'Toughness',
  'Type',
  'Type (Primary)',
  'Types-Multicolor',
  'Devotion to White',
  'Devotion to Blue',
  'Devotion to Black',
  'Devotion to Red',
  'Devotion to Green',
  'Unsorted',
  'First Year',
];

export const ORDERED_SORTS: string[] = [
  'Alphabetical',
  'Mana Value',
  'Price',
  'Elo',
  'EDHREC Rank',
  'Salt',
  'Release date',
  'Cube Count',
  'Pick Count',
  'Collector number',
  'Approximate Word Count',
];
export type OrderedSortsType = (typeof ORDERED_SORTS)[number];

/**
 * Pad the collector number with zeros in order for string sorting to work numerically like.
 * eg After padding, 100 will be greater than 20 in a string comparison
 */
const normalizeCollectorNumberForSorting = (card: Card): string => {
  let collectorNumber = cardCollectorNumber(card);
  const PAD_AMOUNT = 10;

  /* If the collector number ends with a non-digit, then take it off while padding and append after.
   * eg. 100★, 55†, 77c
   * The goal here is to pad the numeric portion of the collector number such that they sort, irrespective of the ending
   * character. eg 100★ vs 55† => 00100 vs 00055 (padding to 5 for conciseness) instead of 0100★ vs 0055†.
   * This isn't by any means perfect, as it doesn't work well for cards like Unknown Event: UA03a
   */
  let lastCharacter = collectorNumber[collectorNumber.length - 1];
  if (lastCharacter && isNaN(parseInt(lastCharacter, 10))) {
    collectorNumber = collectorNumber.slice(0, collectorNumber.length - 1);
  } else {
    lastCharacter = '';
  }

  /* The List or Championship promo cards have a dash in their number.
   * For List cards its in form of SET-NUMBER, and promos are YEAR-NUMBER.
   * So for these to sort within their groups, we want to pad both sides
   */
  const sides = collectorNumber.split('-');
  if (sides.length === 2) {
    const [left, right] = sides;
    //eg. After padding, SHM-120 should come after SHM-44
    collectorNumber = (left || '').padStart(PAD_AMOUNT, '0') + '-' + (right || '').padStart(PAD_AMOUNT, '0');
  } else {
    collectorNumber = collectorNumber.padStart(PAD_AMOUNT, '0');
  }

  return collectorNumber + lastCharacter;
};

/**
 * The ordered-sort comparators as written, with no tiebreak of their own.
 *
 * `SortFunctions` below wraps these so ties fall through to the card name. Callers that compose two of
 * these by hand — notably printing selection in `carddb.ts`, which falls back from `Release date` to
 * `Collector number` — must use this table, not `SortFunctions`: a name tiebreak on the first comparator
 * would make their own fallback unreachable. Printings of one card do not always share a name.
 */
export const RawSortFunctions: Record<string, (a: any, b: any) => number> = {
  Alphabetical: (a: Card, b: Card): number => {
    const textA = cardName(a).toUpperCase();
    const textB = cardName(b).toUpperCase();
    return textA.localeCompare(textB);
  },
  'Mana Value': (a, b) => cardCmc(a) - cardCmc(b),
  Price: (a, b) => (cardPrice(a) ?? 0) - (cardPrice(b) ?? 0),
  Elo: (a, b) => cardElo(a) - cardElo(b),
  // Ascending rank puts the most-played cards (rank 1) first; untracked cards
  // (MAX_SAFE_INTEGER) fall to the end.
  'EDHREC Rank': (a, b) => cardEdhrecRank(a) - cardEdhrecRank(b),
  Salt: (a, b) => cardEdhrecSalt(a) - cardEdhrecSalt(b),
  'Release date': (a, b) => {
    if (cardReleaseDate(a) > cardReleaseDate(b)) {
      return 1;
    }
    if (cardReleaseDate(a) < cardReleaseDate(b)) {
      return -1;
    }
    return 0;
  },
  'Cube Count': (a, b) => cardCubeCount(a) - cardCubeCount(b),
  'Pick Count': (a, b) => cardPickCount(a) - cardPickCount(b),
  'Collector number': (a, b) => {
    const aCollectorNumber = normalizeCollectorNumberForSorting(a);
    const bCollectorNumber = normalizeCollectorNumberForSorting(b);
    if (aCollectorNumber > bCollectorNumber) {
      return 1;
    }
    if (aCollectorNumber < bCollectorNumber) {
      return -1;
    }
    return 0;
  },
  'Approximate Word Count': (a, b) => cardWordCount(a) - cardWordCount(b),
};

const alphabeticalComparator = RawSortFunctions['Alphabetical']!;

/**
 * The ordered-sort comparators, each falling back to the card name when the sorted values tie.
 *
 * Without the fallback, ties keep whatever order the input array had: the order cards were added to a
 * cube on a cube list, and the order Scryfall emits rows in its bulk dump in card search. Neither is
 * something a viewer can reason about, and the second reshuffles on any card update.
 *
 * `||` rather than an explicit `!== 0` check so that a comparator returning NaN for missing data — a
 * comparison that is already meaningless — falls through to the name instead of leaving order undefined.
 */
export const SortFunctions: Record<string, (a: any, b: any) => number> = Object.fromEntries(
  Object.entries(RawSortFunctions).map(([sort, comparator]) => [
    sort,
    sort === 'Alphabetical' ? comparator : (a: any, b: any) => comparator(a, b) || alphabeticalComparator(a, b),
  ]),
);

export const SortFunctionsOnDetails = (sort: string) => (a: any, b: any) => {
  const sortFunction = SortFunctions[sort];
  return sortFunction ? sortFunction({ details: a }, { details: b }) : 0;
};

const allDevotions = (cube: Card[], color: string): string[] => {
  const counts = new Set<number>();
  for (const card of cube) {
    counts.add(cardDevotion(card, color));
  }
  return [...counts].sort((a, b) => a - b).map((n) => n.toFixed(0));
};

const priceBuckets = [0.25, 0.5, 1, 2, 3, 4, 5, 7, 10, 15, 20, 25, 30, 40, 50, 75, 100];

// returns the price bucket label at the index designating the upper bound
// at index == 0, returns < lowest
// at index == length, returs >= highest
function priceBucketLabel(index: number, prefix: string): string {
  if (index === 0) {
    return `< ${prefix}${priceBuckets[0] || 0}`;
  }
  if (index === priceBuckets.length) {
    return `>= ${prefix}${priceBuckets[priceBuckets.length - 1] || 0}`;
  }
  return `${prefix}${priceBuckets[index - 1] || 0} - ${prefix}${(priceBuckets[index] || 0) - 0.01}`;
}

function priceBucketIndex(price: number): number {
  if (price < (priceBuckets[0] || 0)) {
    return 0;
  }
  for (let i = 1; i < priceBuckets.length; i++) {
    if (price >= (priceBuckets[i - 1] || 0) && price < (priceBuckets[i] || 0)) {
      return i;
    }
  }
  // Last bucket catches any remaining prices
  return priceBuckets.length;
}

function getPriceBucket(price: number, prefix: string): string {
  return priceBucketLabel(priceBucketIndex(price), prefix);
}

/**
 * Helper function to find a custom sort by name from a cube
 */
function getCustomSort(cube: Cube | Card[] | null, sortName: string): CustomSort | null {
  // Handle both Cube objects and arrays of Cards
  const customSorts = cube && !Array.isArray(cube) ? (cube as Cube).customSorts : null;
  if (!customSorts || customSorts.length === 0) {
    return null;
  }
  return customSorts.find((cs) => cs.name === sortName) || null;
}

// Parsed custom sort category filters, keyed by filter text. cardGetLabels runs once per card per
// sort pass, and parsing is ~0.5ms, so re-parsing every category for every card made custom sorts
// take most of a second per pass on a full cube. Capped so a long-lived server process can't grow
// it without bound; the cap is far above what any one cube's custom sorts use.
const customCategoryFilterCache = new Map<string, FilterFunction | null>();
const CUSTOM_CATEGORY_FILTER_CACHE_LIMIT = 1000;

function getCustomCategoryFilter(filterString: string): FilterFunction | null {
  if (customCategoryFilterCache.has(filterString)) {
    return customCategoryFilterCache.get(filterString)!;
  }
  let parsed: FilterFunction | null = null;
  try {
    const { filter, err } = filterutil.makeFilter(filterString);
    parsed = err ? null : filter;
  } catch {
    parsed = null;
  }
  if (customCategoryFilterCache.size >= CUSTOM_CATEGORY_FILTER_CACHE_LIMIT) {
    customCategoryFilterCache.clear();
  }
  customCategoryFilterCache.set(filterString, parsed);
  return parsed;
}

/**
 * Check if a card matches a custom sort category using filter syntax.
 * Used by cardGetLabels to evaluate custom sort categories.
 */
function cardMatchesCustomCategory(card: Card, filterString: string): boolean {
  if (!filterString || filterString.trim() === '') {
    return false;
  }
  const filter = getCustomCategoryFilter(filterString);
  if (!filter) {
    return false;
  }
  try {
    return filter(card);
  } catch {
    return false;
  }
}

const wordCountBuckets = [0, 1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100];

function wordCountBucket(wordCount: number): string {
  if (wordCount === 0) {
    return '0';
  }
  for (let i = 2; i < wordCountBuckets.length; i++) {
    if (wordCount < (wordCountBuckets[i] || 0)) {
      return `${wordCountBuckets[i - 1] || 0}+`;
    }
  }
  return '100+';
}

function getEloBucket(elo: number): string {
  const bucketFloor = Math.floor(elo / 50) * 50;
  return `${bucketFloor}-${bucketFloor + 49}`;
}

// Upper bounds for EDHREC rank groups. Ranks tighten near the top since the most-played
// cards are the interesting ones; cards EDHREC doesn't track land in "Unranked".
const edhrecRankBuckets = [100, 250, 500, 1000, 2500, 5000, 10000, 25000];

function getEdhrecRankBucket(rank: number): string {
  if (rank >= Number.MAX_SAFE_INTEGER) return 'Unranked';
  let lower = 1;
  for (const upper of edhrecRankBuckets) {
    if (rank <= upper) return `${lower}–${upper}`;
    lower = upper + 1;
  }
  return `${(edhrecRankBuckets[edhrecRankBuckets.length - 1] || 0) + 1}+`;
}

function getSaltBucket(salt: number): string {
  if (salt <= 0) return 'Unsalted';
  if (salt < 0.5) return '0–0.5';
  if (salt < 1) return '0.5–1';
  if (salt < 1.5) return '1–1.5';
  if (salt < 2) return '1.5–2';
  if (salt < 2.5) return '2–2.5';
  return '2.5+';
}

//Types - To handle custom card types, we will assume anything before a dash it a type and after is a sub-type.
//Basically we will not handle custom supertypes since there is no way for us to distinguish a custom supertype from a type
//Reference: https://mtg.fandom.com/wiki/Type_line
const splitCardTypes = (card: Card): { typesAndSuperTypes: string[]; subtypes: string[] } => {
  const split = cardType(card).split(/[-–—]/);
  //If don't have left and right sides of a card type, add the right side for simplicity
  if (split.length < 2) {
    split.push('');
  }

  const typesAndSuperTypes = (split[0] || '')
    .trim()
    .split(' ')
    .map((x) => x.trim())
    .filter((x) => x);
  //Also handle "Time Lord" as the one example of a sub-type that isn't a singular word
  const subtypes = (split[1] || '')
    .trim()
    .replace('Time Lord', 'Time-Lord')
    .split(' ')
    .map((x) => x.trim())
    .map((x) => (x === 'Time-Lord' ? 'Time Lord' : x))
    .filter((x) => x);

  return {
    typesAndSuperTypes,
    subtypes,
  };
};

const filterOutSupertypes = (typesAndSuperTypes: string[]): string[] => {
  return typesAndSuperTypes.filter((t) => !SUPER_TYPES.includes(t));
};

const getAllTypesOfCards = (cube: Card[] | null): string[] => {
  const types = new Set<string>();
  for (const card of cube || []) {
    const { typesAndSuperTypes } = splitCardTypes(card);
    for (const type of filterOutSupertypes(typesAndSuperTypes)) {
      types.add(type.trim());
    }
  }
  return [...types].sort();
};

const sortMtgTypesThenCustom = (
  cube: Card[] | null,
  filterLands: boolean,
): { mtgTypes: string[]; otherTypes: string[] } => {
  const splitMtgVersusOtherTypes = (types: string[]) => {
    return types.reduce(
      (accumulator, currentValue) => {
        if (CARD_TYPES.includes(currentValue)) {
          accumulator[0]!.push(currentValue);
        } else {
          accumulator[1]!.push(currentValue);
        }
        return accumulator;
      },
      [[], []] as string[][], // Initial value: an array containing two empty arrays
    );
  };

  //Types-Multicolor puts Lands after Multicolor stuff, Types doesn't
  const types = getAllTypesOfCards(cube).filter((type) => (filterLands ? type !== 'Land' : true));
  const [mtgTypes, otherTypes] = splitMtgVersusOtherTypes(types);

  //Keep the old order of MTG types. Custom types will be placed
  mtgTypes?.sort((a, b) => {
    const indexA = CARD_TYPES.indexOf(a);
    const indexB = CARD_TYPES.indexOf(b);

    return indexA - indexB;
  });
  //Sort alphabetically
  otherTypes?.sort();

  return {
    mtgTypes: mtgTypes || [],
    otherTypes: otherTypes || [],
  };
};

const getTypesMulticolorLabels = (cube: Card[] | null): string[] => {
  const { mtgTypes, otherTypes } = sortMtgTypesThenCustom(cube, true);

  /* Keep the existing sort of MTG types from Creatures -> Battle.
   * Then add the various colour options, Land, custom types, and finally Other
   */
  return (mtgTypes || [])
    .concat(GUILDS)
    .concat(SHARDS_AND_WEDGES)
    .concat(FOUR_AND_FIVE_COLOR)
    .concat(['Land'])
    .concat(otherTypes || [])
    .concat(['Other']);
};

export function getLabelsRaw(
  cube: Card[] | null,
  sort: string,
  showOther: boolean,
  cubeObj?: Cube | null,
  useBaseAttributes?: boolean,
): string[] {
  // When using base attributes, transform cards so label computation uses base card data
  if (useBaseAttributes && cube) {
    cube = cube.map(cardWithBaseAttributes);
  }

  let ret: string[] = [];

  // Check if this is a custom sort first (prefer cubeObj which has customSorts)
  const customSort = getCustomSort(cubeObj ?? cube, sort);
  if (customSort) {
    return customSort.categories.map((cat) => cat.label);
  }

  /* Start of sort Options */
  if (sort === 'Color Category') {
    //Slice creates a copy of the readonly COLOR_CATEGORIES array (as it is a const assertion), as a regular array
    ret = COLOR_CATEGORIES.slice();
  } else if (sort === 'Color Category Full') {
    ret = SINGLE_COLOR.concat(['Colorless'])
      .concat(GUILDS)
      .concat(SHARDS_AND_WEDGES)
      .concat(FOUR_AND_FIVE_COLOR)
      .concat(['Lands']);
  } else if (sort === 'Color Identity') {
    ret = ['White', 'Blue', 'Black', 'Red', 'Green', 'Multicolored', 'Colorless'];
  } else if (sort === 'Color Identity Full') {
    ret = SINGLE_COLOR.concat(['Colorless']).concat(GUILDS).concat(SHARDS_AND_WEDGES).concat(FOUR_AND_FIVE_COLOR);
  } else if (sort === 'Color Combination Includes' || sort === 'Includes Color Combination') {
    ret = ['Colorless'].concat(SINGLE_COLOR).concat(GUILDS).concat(SHARDS_AND_WEDGES).concat(FOUR_AND_FIVE_COLOR);
  } else if (sort === 'Mana Value' || sort === 'CMC') {
    ret = ['0', '1', '2', '3', '4', '5', '6', '7', '8+'];
  } else if (sort === 'Mana Value 2') {
    ret = ['0-1', '2', '3', '4', '5', '6', '7+'];
  } else if (sort === 'Mana Value Full') {
    // All unique CMCs of cards in the cube, rounded to a half-integer
    ret =
      cube
        ?.map((card) => Math.round(cardCmc(card) * 2) / 2)
        ?.filter((n, i, arr) => arr.indexOf(n) === i)
        ?.sort((a, b) => a - b)
        ?.map((n) => n.toString()) ?? [];
  } else if (sort === 'Color') {
    ret = ['White', 'Blue', 'Black', 'Red', 'Green', 'Colorless'];
  } else if (sort === 'Type') {
    const { mtgTypes, otherTypes } = sortMtgTypesThenCustom(cube, false);
    ret = [...mtgTypes, ...otherTypes];
  } else if (sort === 'Type (Primary)') {
    // Same buckets and priority order as 'Type' — the difference is per-card
    // (see cardGetLabels): each card lands in only its first matching bucket.
    const { mtgTypes, otherTypes } = sortMtgTypesThenCustom(cube, false);
    ret = [...mtgTypes, ...otherTypes];
  } else if (sort === 'Supertype') {
    //Will not handle custom supertypes because not possible to distinguish from types
    ret = SUPER_TYPES;
  } else if (sort === 'Tags') {
    const tags: string[] = [];
    for (const card of cube || []) {
      for (const tag of card.tags || []) {
        if (tag.length > 0 && !tags.includes(tag)) {
          tags.push(tag);
        }
      }
    }
    ret = tags.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  } else if (sort === 'Oracle Tags') {
    const oTags = new Set<string>();
    for (const card of cube || []) {
      for (const t of cardOracleTags(card)) {
        if (t.length > 0) {
          oTags.add(t);
        }
      }
    }
    ret = Array.from(oTags).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  } else if (sort === 'Art Tags') {
    const aTags = new Set<string>();
    for (const card of cube || []) {
      for (const t of cardArtTags(card)) {
        if (t.length > 0) {
          aTags.add(t);
        }
      }
    }
    ret = Array.from(aTags).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  } else if (sort === 'Keywords') {
    const kws: string[] = [];
    for (const card of cube || []) {
      for (const kw of cardKeywords(card)) {
        if (kw.length > 0 && !kws.includes(kw)) {
          kws.push(kw);
        }
      }
    }
    ret = kws.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  } else if (sort === 'Date Added') {
    //Convert addedTmsp from a number (or sometimes a string) into Date objects, then to locale string for the labelling and grouping
    const days = (cube ?? [])
      .map((card) => cardAddedTime(card) ?? new Date(0))
      .map((date) => date.toLocaleDateString('en-US'));
    //Remove duplicates from days using Set
    const uniqueDays = [...new Set(days)];
    //Now sort the unique locale strings in order using their date timestamps, as string sorting dates is not well defined
    uniqueDays.sort((a, b) => new Date(a).getTime() - new Date(b).getTime());

    ret = uniqueDays;
  } else if (sort === 'Status') {
    ret = CARD_STATUSES.slice();
  } else if (sort === 'Finish') {
    ret = FINISHES.slice();
  } else if (sort === 'Guilds') {
    ret = GUILDS;
  } else if (sort === 'Shards / Wedges') {
    ret = SHARDS_AND_WEDGES;
  } else if (sort === 'Color Count') {
    ret = ['0', '1', '2', '3', '4', '5'];
  } else if (sort === 'Set') {
    const sets: string[] = [];
    for (const card of cube || []) {
      const set = cardSet(card).toUpperCase();
      if (!sets.includes(set)) {
        sets.push(set);
      }
    }
    ret = sets.sort();
  } else if (sort === 'Set (Release Date)') {
    // Dedupe by set code — cards whose cached details predate a catalog rebuild can
    // carry stale setIndex values, so keying by set alone (and picking the earliest
    // seen setIndex) avoids surfacing the same set as two groups.
    const setIndexBySet = new Map<string, number>();
    for (const card of cube || []) {
      const set = cardSet(card).toUpperCase();
      const setIndex = cardSetIndex(card);
      const existing = setIndexBySet.get(set);
      if (existing === undefined || setIndex < existing) {
        setIndexBySet.set(set, setIndex);
      }
    }

    ret = [...setIndexBySet.entries()].sort((a, b) => a[1] - b[1]).map(([set]) => set);
  } else if (sort === 'Artist') {
    const artists: string[] = [];
    for (const card of cube || []) {
      if (!artists.includes(cardArtist(card))) {
        artists.push(cardArtist(card));
      }
    }
    ret = artists.sort();
  } else if (sort === 'Rarity') {
    ret = ['Common', 'Uncommon', 'Rare', 'Mythic', 'Special'];
  } else if (sort === 'Unsorted') {
    ret = ['All'];
  } else if (sort === 'Popularity') {
    ret = ['0–1%', '1–2%', '3–5%', '5–8%', '8–12%', '12–20%', '20–30%', '30–50%', '50–100%'];
  } else if (sort === 'Subtype') {
    const types = new Set<string>();
    for (const card of cube || []) {
      const { subtypes } = splitCardTypes(card);
      for (const subtype of subtypes) {
        types.add(subtype.trim());
      }
    }
    ret = [...types].sort();
  } else if (sort === 'Types-Multicolor') {
    ret = getTypesMulticolorLabels(cube);
  } else if (sort === 'Legality') {
    ret = SUPPORTED_FORMATS;
  } else if (sort === 'Power') {
    const items: string[] = [];
    for (const card of cube || []) {
      if (card.details?.power) {
        if (!items.includes(card.details.power)) {
          items.push(card.details.power);
        }
      }
    }
    ret = items.sort(defaultSort);
  } else if (sort === 'Toughness') {
    const items: string[] = [];
    for (const card of cube || []) {
      if (card.details?.toughness) {
        if (!items.includes(card.details.toughness)) {
          items.push(card.details.toughness);
        }
      }
    }
    ret = items.sort(defaultSort);
  } else if (sort === 'Loyalty') {
    const items: string[] = [];
    for (const card of cube || []) {
      if (card.details?.loyalty) {
        if (!items.includes(card.details.loyalty)) {
          items.push(card.details.loyalty);
        }
      }
    }
    ret = items.sort(defaultSort);
  } else if (sort === 'Manacost Type') {
    ret = ['Gold', 'Hybrid', 'Phyrexian'];
  } else if (sort === 'Creature/Non-Creature') {
    ret = ['Creature', 'Non-Creature'];
  } else if (['Price', 'Price USD', 'Price Foil', 'Price USD Foil'].includes(sort)) {
    const labels: string[] = [];
    for (let i = 0; i <= priceBuckets.length; i++) {
      labels.push(priceBucketLabel(i, '$'));
    }
    labels.push('No Price Available');
    ret = labels;
  } else if (sort === 'Price EUR') {
    const labels: string[] = [];
    for (let i = 0; i <= priceBuckets.length; i++) {
      labels.push(priceBucketLabel(i, '€'));
    }
    labels.push('No Price Available');
    ret = labels;
  } else if (sort === 'MTGO TIX') {
    const labels: string[] = [];
    for (let i = 0; i <= priceBuckets.length; i++) {
      labels.push(priceBucketLabel(i, ''));
    }
    labels.push('No Price Available');
    ret = labels;
  } else if (sort === 'Devotion to White') {
    ret = allDevotions(cube || [], 'W');
  } else if (sort === 'Devotion to Blue') {
    ret = allDevotions(cube || [], 'U');
  } else if (sort === 'Devotion to Black') {
    ret = allDevotions(cube || [], 'B');
  } else if (sort === 'Devotion to Red') {
    ret = allDevotions(cube || [], 'R');
  } else if (sort === 'Devotion to Green') {
    ret = allDevotions(cube || [], 'G');
  } else if (sort === 'Elo') {
    let elos: number[] = [];
    for (const card of cube || []) {
      const elo = cardElo(card);
      if (!elos.includes(elo)) {
        elos.push(elo);
      }
    }
    elos = elos.sort((x, y) => (x < y ? -1 : 1));
    const buckets = elos.map(getEloBucket);
    const res: string[] = [];
    for (const bucket of buckets) {
      if (!res.includes(bucket)) {
        res.push(bucket);
      }
    }
    ret = res;
  } else if (sort === 'EDHREC Rank') {
    const ranks = new Set<number>();
    for (const card of cube || []) {
      ranks.add(cardEdhrecRank(card));
    }
    const res = new Set<string>();
    for (const rank of Array.from(ranks).sort((x, y) => x - y)) {
      res.add(getEdhrecRankBucket(rank));
    }
    ret = Array.from(res);
  } else if (sort === 'Salt') {
    const salts = new Set<number>();
    for (const card of cube || []) {
      salts.add(cardEdhrecSalt(card));
    }
    const res = new Set<string>();
    for (const salt of Array.from(salts).sort((x, y) => x - y)) {
      res.add(getSaltBucket(salt));
    }
    ret = Array.from(res);
  } else if (sort === 'Approximate Word Count') {
    const labels: string[] = [];
    for (const card of cube || []) {
      const wordCount = cardWordCount(card);
      const label = wordCountBucket(wordCount);
      if (!labels.includes(label)) {
        labels.push(label);
        if (labels.length === wordCountBuckets.length) break;
      }
    }
    ret = labels;
  } else if (sort === 'First Year') {
    const years = new Set<number>();
    for (const card of cube || []) {
      const year = cardFirstPrintYear(card);
      if (year > 0) {
        years.add(year);
      }
    }
    ret = [...years].sort((a, b) => a - b).map(String);
    if ((cube || []).some((c) => cardFirstPrintYear(c) === 0)) {
      ret.push('Unknown');
    }
  }
  /* End of sort options */

  // whitespace around 'Other' to prevent collisions
  return showOther ? [...ret, ' Other '] : ret;
}

export function cardGetLabels(
  card: Card,
  sort: string,
  showOther = false,
  cube: Cube | Card[] | null = null,
  useBaseAttributes = false,
): string[] {
  // When using base attributes, compute labels from base card data
  const effectiveCard = useBaseAttributes ? cardWithBaseAttributes(card) : card;

  let ret: string[] = [];

  // Check if this is a custom sort first
  const customSort = getCustomSort(cube, sort);
  if (customSort) {
    const labels: string[] = [];
    for (let i = 0; i < customSort.categories.length; i++) {
      const category = customSort.categories[i]!;
      if (cardMatchesCustomCategory(effectiveCard, category.filter)) {
        labels.push(category.label);
        // If matchFirstOnly is true, stop after first match
        if (customSort.matchFirstOnly) {
          break;
        }
      }
    }
    return labels;
  }

  /* Start of sort options */
  if (sort === 'Color Category') {
    const convertedColorCategory = convertFromLegacyCardColorCategory(effectiveCard.colorCategory as string);
    ret = [convertedColorCategory ?? GetColorCategory(cardType(effectiveCard), cardColorIdentity(effectiveCard))];
  } else if (sort === 'Color Category Full') {
    const convertedColorCategory = convertFromLegacyCardColorCategory(effectiveCard.colorCategory as string);
    const colorCategory =
      convertedColorCategory ?? GetColorCategory(cardType(effectiveCard), cardColorIdentity(effectiveCard));
    if (colorCategory === 'Multicolored') {
      ret = [getColorCombination(cardColorIdentity(effectiveCard))];
    } else {
      ret = [colorCategory];
    }
  } else if (sort === 'Color Identity') {
    ret = [getColorIdentity(cardColorIdentity(effectiveCard))];
  } else if (sort === 'Color Identity Full') {
    ret = [getColorCombination(cardColorIdentity(effectiveCard))];
  } else if (sort === 'Color Combination Includes') {
    ret = COLOR_COMBINATIONS.filter((comb) => arrayIsSubset(cardColorIdentity(effectiveCard), comb)).map(
      getColorCombination,
    );
  } else if (sort === 'Includes Color Combination') {
    ret = COLOR_COMBINATIONS.filter((comb) => arrayIsSubset(comb, cardColorIdentity(effectiveCard))).map(
      getColorCombination,
    );
  } else if (sort === 'Color') {
    const colors = cardPrintedColors(effectiveCard);
    if (colors.length === 0) {
      ret = ['Colorless'];
    } else {
      ret = colors.map((c: string) => COLOR_MAP[c]).filter((c): c is string => !!c);
    }
  } else if (sort === '4+ Color') {
    if (cardColorIdentity(effectiveCard).length === 5) {
      ret = ['Five Color'];
    } else if (cardColorIdentity(effectiveCard).length === 4) {
      ret = [...'WUBRG'].filter((c) => !cardColorIdentity(effectiveCard).includes(c)).map((c) => `Non-${COLOR_MAP[c]}`);
    }
  } else if (sort === 'Mana Value' || sort === 'CMC') {
    // Sort by CMC, but collapse all >= 8 into '8+' category.
    const cmc = Math.round(cardCmc(effectiveCard));
    if (cmc >= 8) {
      ret = ['8+'];
    } else {
      ret = [cmc.toString()];
    }
  } else if (sort === 'Mana Value 2') {
    const cmc = Math.round(cardCmc(effectiveCard));
    if (cmc >= 7) {
      ret = ['7+'];
    } else if (cmc <= 1) {
      ret = ['0-1'];
    } else {
      ret = [cmc.toString()];
    }
  } else if (sort === 'Mana Value Full') {
    // Round to half-integer.
    ret = [(Math.round(cardCmc(effectiveCard) * 2) / 2).toString()];
  } else if (sort === 'Supertype') {
    const { typesAndSuperTypes } = splitCardTypes(effectiveCard);
    const labels = getLabelsRaw(null, sort, showOther);
    ret = typesAndSuperTypes.filter((t) => labels.includes(t));
  } else if (sort === 'Type') {
    const { typesAndSuperTypes } = splitCardTypes(effectiveCard);
    //Overriding the types for contraptions and planes
    if (typesAndSuperTypes.includes('Contraption')) {
      ret = ['Contraption'];
    } else if (typesAndSuperTypes.includes('Plane')) {
      ret = ['Plane'];
    } else {
      ret = filterOutSupertypes(typesAndSuperTypes);
    }
  } else if (sort === 'Type (Primary)') {
    // Assign each card to a single bucket — the earliest one it qualifies for
    // in the sort's own label ordering (CARD_TYPES priority, then custom types).
    const { typesAndSuperTypes } = splitCardTypes(effectiveCard);
    if (typesAndSuperTypes.includes('Contraption')) {
      ret = ['Contraption'];
    } else if (typesAndSuperTypes.includes('Plane')) {
      ret = ['Plane'];
    } else {
      const candidates = filterOutSupertypes(typesAndSuperTypes);
      const mtg = candidates
        .filter((t) => CARD_TYPES.includes(t))
        .sort((a, b) => CARD_TYPES.indexOf(a) - CARD_TYPES.indexOf(b));
      const custom = candidates.filter((t) => !CARD_TYPES.includes(t)).sort();
      const primary = mtg[0] ?? custom[0];
      ret = primary ? [primary] : [];
    }
  } else if (sort === 'Tags') {
    ret = effectiveCard.tags || [];
  } else if (sort === 'Oracle Tags') {
    ret = cardOracleTags(effectiveCard);
  } else if (sort === 'Art Tags') {
    ret = cardArtTags(effectiveCard);
  } else if (sort === 'Keywords') {
    ret = cardKeywords(effectiveCard);
  } else if (sort === 'Status') {
    ret = [cardStatus(effectiveCard)];
  } else if (sort === 'Finish') {
    ret = [cardFinish(effectiveCard)];
  } else if (sort === 'Date Added') {
    ret = [(cardAddedTime(effectiveCard) ?? new Date(0)).toLocaleDateString('en-US')];
  } else if (sort === 'Guilds') {
    if (cardColorIdentity(effectiveCard).length === 2) {
      const ordered = [...'WUBRG'].filter((c) => cardColorIdentity(effectiveCard).includes(c)).join('');
      const guildName = GUILD_MAP[ordered];
      ret = guildName ? [guildName] : ['Unknown'];
    }
  } else if (sort === 'Shards / Wedges') {
    if (cardColorIdentity(effectiveCard).length === 3) {
      const ordered = [...'WUBRG'].filter((c) => cardColorIdentity(effectiveCard).includes(c)).join('');
      const shardName = SHARD_AND_WEDGE_MAP[ordered];
      ret = shardName ? [shardName] : ['Unknown'];
    }
  } else if (sort === 'Color Count') {
    ret = [cardColorIdentity(effectiveCard).length.toFixed(0)];
  } else if (sort === 'Set' || sort === 'Set (Release Date)') {
    ret = [cardSet(effectiveCard).toUpperCase()];
  } else if (sort === 'Rarity') {
    const rarity = cardRarity(effectiveCard);
    ret = rarity && rarity.length > 0 ? [rarity[0]!.toUpperCase() + rarity.slice(1)] : ['Unknown'];
  } else if (sort === 'Subtype') {
    const { subtypes } = splitCardTypes(effectiveCard);
    ret = subtypes;
  } else if (sort === 'Types-Multicolor') {
    if (cardColorIdentity(effectiveCard).length <= 1) {
      const { typesAndSuperTypes } = splitCardTypes(effectiveCard);
      //Grouping by the last type. Eg for Walking Ballista (Artifact Creature) is is grouped under Creature
      const type = typesAndSuperTypes.length > 0 ? typesAndSuperTypes[typesAndSuperTypes.length - 1] : '';
      //Because of custom cards don't check against valid MTG types
      ret = type ? [type] : ['Unknown'];
    } else if (cardColorIdentity(effectiveCard).length === 5) {
      ret = ['Five Color'];
    } else if (cardColorIdentity(effectiveCard).length === 4) {
      ret = [...'WUBRG'].filter((c) => !cardColorIdentity(effectiveCard).includes(c)).map((c) => `Non-${COLOR_MAP[c]}`);
    } else if (cardColorIdentity(effectiveCard).length === 3) {
      const ordered = [...'WUBRG'].filter((c) => cardColorIdentity(effectiveCard).includes(c)).join('');
      const shardName = SHARD_AND_WEDGE_MAP[ordered];
      ret = shardName ? [shardName] : ['Unknown'];
    } else if (cardColorIdentity(effectiveCard).length === 2) {
      const ordered = [...'WUBRG'].filter((c) => cardColorIdentity(effectiveCard).includes(c)).join('');
      const guildName = GUILD_MAP[ordered];
      ret = guildName ? [guildName] : ['Unknown'];
    }
  } else if (sort === 'Artist') {
    ret = [cardArtist(effectiveCard)];
  } else if (sort === 'Legality') {
    ret = Object.entries(effectiveCard.details?.legalities ?? {})
      .filter(([, v]) => ['legal', 'banned'].includes(v))
      .map(([k]) => k);
  } else if (sort === 'Power') {
    if (effectiveCard.details?.power) {
      ret = [effectiveCard.details?.power];
    }
  } else if (sort === 'Toughness') {
    if (effectiveCard.details?.toughness) {
      ret = [effectiveCard.details?.toughness];
    }
  } else if (sort === 'Loyalty') {
    if (effectiveCard.details?.loyalty) {
      ret = [effectiveCard.details?.loyalty ?? '0'];
    }
  } else if (sort === 'Manacost Type') {
    const colors = cardPrintedColors(effectiveCard);
    const parsedCost = costWithoutRedundantHybrid(effectiveCard.details?.parsed_cost ?? []);
    if (colors.length > 1 && parsedCost.every((symbol: string) => !symbol.includes('-'))) {
      ret = ['Gold'];
    } else if (
      colors.length > 1 &&
      parsedCost.some((symbol: string) => symbol.includes('-') && !symbol.includes('-p'))
    ) {
      ret = ['Hybrid'];
    } else if (parsedCost.some((symbol: string) => symbol.includes('-p'))) {
      ret = ['Phyrexian'];
    }
  } else if (sort === 'Creature/Non-Creature') {
    ret = cardType(effectiveCard).toLowerCase().includes('creature') ? ['Creature'] : ['Non-Creature'];
  } else if (sort === 'Price USD' || sort === 'Price') {
    const price =
      effectiveCard.details?.prices.usd ??
      effectiveCard.details?.prices.usd_foil ??
      effectiveCard.details?.prices.usd_etched;
    if (price) {
      ret = [getPriceBucket(price, '$')];
    } else {
      ret = ['No Price Available'];
    }
  } else if (sort === 'Price USD Foil') {
    const price =
      effectiveCard.details?.prices.usd_foil ??
      effectiveCard.details?.prices.usd_etched ??
      effectiveCard.details?.prices.usd;
    if (price) {
      ret = [getPriceBucket(price, '$')];
    } else {
      ret = ['No Price Available'];
    }
  } else if (sort === 'Price EUR') {
    const price = cardPriceEur(effectiveCard);
    if (price) {
      ret = [getPriceBucket(price, '€')];
    } else {
      ret = ['No Price Available'];
    }
  } else if (sort === 'MTGO TIX') {
    const price = cardTix(effectiveCard);
    if (price) {
      ret = [getPriceBucket(price, '')];
    } else {
      ret = ['No Price Available'];
    }
  } else if (sort === 'Devotion to White') {
    ret = [cardDevotion(effectiveCard, 'w').toString()];
  } else if (sort === 'Devotion to Blue') {
    ret = [cardDevotion(effectiveCard, 'u').toString()];
  } else if (sort === 'Devotion to Black') {
    ret = [cardDevotion(effectiveCard, 'b').toString()];
  } else if (sort === 'Devotion to Red') {
    ret = [cardDevotion(effectiveCard, 'r').toString()];
  } else if (sort === 'Devotion to Green') {
    ret = [cardDevotion(effectiveCard, 'g').toString()];
  } else if (sort === 'Unsorted') {
    ret = ['All'];
  } else if (sort === 'Popularity') {
    const popularity = cardPopularity(effectiveCard);
    if (popularity < 1) ret = ['0–1%'];
    else if (popularity < 2) ret = ['1–2%'];
    else if (popularity < 5) ret = ['3–5%'];
    else if (popularity < 8) ret = ['5–8%'];
    else if (popularity < 12) ret = ['8–12%'];
    else if (popularity < 20) ret = ['12–20%'];
    else if (popularity < 30) ret = ['20–30%'];
    else if (popularity < 50) ret = ['30–50%'];
    else if (popularity <= 100) ret = ['50–100%'];
  } else if (sort === 'Elo') {
    ret = [getEloBucket(cardElo(effectiveCard))];
  } else if (sort === 'EDHREC Rank') {
    ret = [getEdhrecRankBucket(cardEdhrecRank(effectiveCard))];
  } else if (sort === 'Salt') {
    ret = [getSaltBucket(cardEdhrecSalt(effectiveCard))];
  } else if (sort === 'Approximate Word Count') {
    const wordCount = cardWordCount(effectiveCard);
    ret = [wordCountBucket(wordCount)];
  } else if (sort === 'First Year') {
    const year = cardFirstPrintYear(effectiveCard);
    ret = year > 0 ? [year.toString()] : ['Unknown'];
  }
  /* End of sort options */

  if (showOther && ret.length === 0) {
    // whitespace around 'Other' to prevent collisions
    ret = [' Other '];
  }
  return ret;
}

export function cardCanBeSorted(card: any, sort: string, cube: Cube | Card[] | null = null): boolean {
  return cardGetLabels(card, sort, false, cube).length !== 0;
}

export function cardIsLabel(card: any, label: string, sort: string, cube: Cube | Card[] | null = null): boolean {
  return cardGetLabels(card, sort, false, cube).includes(label);
}

export function formatLabel(label: string | undefined): string {
  return label ?? 'unknown';
}

// Get labels in string form.
export function getLabels(cube: Card[] | null, sort: string, showOther = false, cubeObj?: Cube | null): string[] {
  return getLabelsRaw(cube, sort, showOther, cubeObj).map(formatLabel);
}

export function sortGroupsOrdered(
  cards: Card[],
  sort: string,
  showOther: boolean,
  cubeObj?: Cube | null,
  useBaseAttributes?: boolean,
): [string, Card[]][] {
  const labels = getLabelsRaw(cards, sort, showOther, cubeObj, useBaseAttributes);
  const allCardLabels: [Card, string[]][] = cards.map((card) => [
    card,
    cardGetLabels(card, sort, showOther, cubeObj ?? cards, useBaseAttributes).map((label) => {
      if (labels.includes(label)) {
        return label;
      }
      return ' Other ';
    }),
  ]);
  const compare = (x: string, y: string) => labels.indexOf(x) - labels.indexOf(y);
  const byLabel: Record<string, Card[]> = {};
  for (const [card, cardLabels] of allCardLabels) {
    if (cardLabels && cardLabels.length > 0) {
      cardLabels.sort(compare);
      for (const label of cardLabels) {
        if (!byLabel[label]) {
          byLabel[label] = [];
        }
        byLabel[label].push(card);
      }
    }
  }
  return labels.filter((label) => byLabel[label]).map((label) => [formatLabel(label), byLabel[label]!]);
}

export function sortIntoGroups(
  cards: Card[],
  sort: string,
  showOther = false,
  cubeObj?: Cube | null,
  useBaseAttributes?: boolean,
): Record<string, Card[]> {
  return fromEntries(sortGroupsOrdered(cards, sort, showOther, cubeObj, useBaseAttributes));
}

type DeepSorted = Card[] | [string, DeepSorted][];

function sortDeepImpl(
  cards: Card[],
  showOther: boolean,
  last: string,
  sorts: string[],
  cubeObj?: Cube | null,
  useBaseAttributes?: boolean,
): DeepSorted {
  if (sorts.length === 0) {
    const comparator = SortFunctions[last];
    if (useBaseAttributes && comparator) {
      return [...cards].sort((a, b) => comparator(cardWithBaseAttributes(a), cardWithBaseAttributes(b)));
    }
    return [...cards].sort(comparator);
  }
  const [first, ...rest] = sorts;
  const nextSort = sortGroupsOrdered(cards, first ?? 'Unsorted', showOther, cubeObj, useBaseAttributes);
  const result: [string, DeepSorted][] = [];
  for (const [label, group] of nextSort) {
    if (rest.length > 0) {
      result.push([label, sortDeepImpl(group, showOther, last, rest, cubeObj, useBaseAttributes)]);
    } else {
      const comparator = SortFunctions[last];
      if (useBaseAttributes && comparator) {
        result.push([
          label,
          [...group].sort((a, b) => comparator(cardWithBaseAttributes(a), cardWithBaseAttributes(b))),
        ]);
      } else {
        result.push([label, group.sort(comparator)]);
      }
    }
  }
  return result;
}

export function sortDeep(cards: Card[], showOther: boolean, last: string, ...sorts: string[]): DeepSorted;
export function sortDeep(
  cards: Card[],
  showOther: boolean,
  last: string,
  sorts: string[],
  cubeObj?: Cube | null,
  useBaseAttributes?: boolean,
): DeepSorted;
export function sortDeep(cards: Card[], showOther: boolean, last: string, ...args: any[]): DeepSorted {
  // Detect whether called with array-of-sorts + cubeObj, or with ...rest string sorts
  if (args.length > 0 && Array.isArray(args[0])) {
    // Called as sortDeep(cards, showOther, last, sorts[], cubeObj?, useBaseAttributes?)
    return sortDeepImpl(
      cards,
      showOther,
      last,
      args[0] as string[],
      args[1] as Cube | null | undefined,
      args[2] as boolean | undefined,
    );
  }
  // Called as sortDeep(cards, showOther, last, ...sorts)
  return sortDeepImpl(cards, showOther, last, args as string[]);
}

function isSimpleGroup(groups: DeepSorted): groups is Card[] {
  return groups.length === 0 || !Array.isArray(groups[0]);
}

export function countGroup(group: DeepSorted): number {
  if (!isSimpleGroup(group)) {
    const counts = group.map(([, group2]) => countGroup(group2));
    return counts.reduce((a, b) => a + b, 0);
  }
  return group.length;
}

function accumulateCards(groups: DeepSorted, accumulator: Card[]): void {
  if (groups.length === 0) return;
  if (isSimpleGroup(groups)) {
    accumulator.push(...groups);
  } else {
    for (const [, group] of groups) {
      accumulateCards(group, accumulator);
    }
  }
}

function sortedCards(groups: DeepSorted) {
  const accumulator: Card[] = [];
  accumulateCards(groups, accumulator);
  return accumulator;
}

export function sortForDownload(
  cards: Card[],
  primary: string = 'Color Category',
  secondary: string = 'Types-Multicolor',
  tertiary: string = 'Mana Value',
  quaternary: string = 'Alphabetical',
  showOther: boolean = false,
  cubeObj?: Cube | null,
): Card[] {
  const groups = sortDeep(cards, showOther, quaternary, [primary, secondary, tertiary], cubeObj);
  return sortedCards(groups);
}

export function countCardsHiddenBySorts(
  cards: Card[],
  sorts: string[],
  cubeObj?: Cube | null,
  useBaseAttributes?: boolean,
): number {
  const shown = new Set(sortedCards(sortDeep(cards, false, 'Alphabetical', sorts, cubeObj, useBaseAttributes)));
  return cards.filter((card) => !shown.has(card)).length;
}

export function getCubeSorts(cube: Cube): string[] {
  return [
    cube.defaultSorts?.[0] ?? CUBE_DEFAULT_SORTS[0],
    cube.defaultSorts?.[1] ?? CUBE_DEFAULT_SORTS[1],
    cube.defaultSorts?.[2] ?? CUBE_DEFAULT_SORTS[2],
    cube.defaultSorts?.[3] ?? CUBE_DEFAULT_SORTS[3],
  ];
}

/**
 * Get all available sort options for a cube, including custom sorts
 */
export function getAllSorts(cube: Cube | null): string[] {
  const customSortNames = cube?.customSorts?.map((cs) => cs.name) || [];
  return [...SORTS, ...customSortNames];
}

/**
 * Get all available ordered sort options (these don't include custom sorts as they can't be ordered)
 */
export function getAllOrderedSorts(): string[] {
  return ORDERED_SORTS;
}
