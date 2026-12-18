import Card, {
  CardDetails as CardDetailsType,
  COLOR_CATEGORIES,
  ColorCategory,
  DefaultElo,
  Game,
  Legality,
  LegalityFormats,
} from './datatypes/Card';
import { TagColor } from './datatypes/Cube';
import {
  isGenericHybridManaSymbol,
  isHybridManaSymbol,
  isManaSymbol,
  isPhyrexianManaSymbol,
  ManaSymbol,
} from './datatypes/Mana';
import CategoryOverrides from './res/CategoryOverrides.json';
import LandCategories from './res/LandCategories.json';
import OrientationOverrides from './res/OrientationOverrides.json';
import { arraysEqual, getContrastingTextColor, isTagHexColor } from './Util';

export const ART_SERIES_CARD_SUFFIX = 'Art Card';

export const COLOR_COMBINATIONS: string[][] = [
  [],
  ['W'],
  ['U'],
  ['B'],
  ['R'],
  ['G'],
  ['W', 'U'],
  ['U', 'B'],
  ['B', 'R'],
  ['R', 'G'],
  ['G', 'W'],
  ['W', 'B'],
  ['U', 'R'],
  ['B', 'G'],
  ['R', 'W'],
  ['G', 'U'],
  ['G', 'W', 'U'],
  ['W', 'U', 'B'],
  ['U', 'B', 'R'],
  ['B', 'R', 'G'],
  ['R', 'G', 'W'],
  ['R', 'W', 'B'],
  ['G', 'U', 'R'],
  ['W', 'B', 'G'],
  ['U', 'R', 'W'],
  ['B', 'G', 'U'],
  ['U', 'B', 'R', 'G'],
  ['B', 'R', 'G', 'W'],
  ['R', 'G', 'W', 'U'],
  ['G', 'W', 'U', 'B'],
  ['W', 'U', 'B', 'R'],
  ['W', 'U', 'B', 'R', 'G'],
];

export const BASIC_LAND_MANA_MAPPING: { [key: string]: ManaSymbol } = {
  Plains: 'W',
  Island: 'U',
  Swamp: 'B',
  Mountain: 'R',
  Forest: 'G',
  Waste: 'C',
};

// export const COLOR_INCLUSION_MAP: Record<string, Record<string, boolean>> = fromEntries(
//   COLOR_COMBINATIONS.map((colors) => [
//     colors.join(''),
//     fromEntries(COLOR_COMBINATIONS.map((comb) => [comb.join(''), arrayIsSubset(comb, colors)])),
//   ]),
// );
// for (const colorsIncluded of Object.values(COLOR_INCLUSION_MAP)) {
//   colorsIncluded.includes = Object.keys(colorsIncluded).filter((c) => colorsIncluded[c]);
// }

export function normalizeName(name: string): string {
  return name
    .trim()
    .normalize('NFD') // convert to consistent unicode format
    .replace(/[\u0300-\u036f]/g, '') // remove unicode
    .toLowerCase();
}

export function encodeName(name: string): string {
  return encodeURIComponent(name.toLowerCase());
}

export function decodeName(name: string): string {
  return decodeURIComponent(name.toLowerCase());
}

export function cardsAreEquivalent(a?: Card, b?: Card): boolean {
  if (!a || !b) {
    return false;
  }
  return (
    a.cardID === b.cardID &&
    a.type_line === b.type_line &&
    a.status === b.status &&
    a.cmc === b.cmc &&
    arraysEqual(cardColors(a), cardColors(b)) &&
    arraysEqual(a.tags, b.tags) &&
    a.finish === b.finish &&
    a.imgUrl === b.imgUrl &&
    a.imgBackUrl === b.imgBackUrl &&
    a.notes === b.notes &&
    a.colorCategory === b.colorCategory &&
    a.rarity === b.rarity
  );
}

export const mainboardRate = ({ mainboards, sideboards }: { mainboards: number; sideboards: number }): number => {
  return mainboards + sideboards > 0 ? mainboards / (mainboards + sideboards) : 0;
};

export const pickRate = ({ picks, passes }: { picks: number; passes: number }): number => {
  return picks + passes > 0 ? picks / (picks + passes) : 0;
};

export const cardTags = (card: Card): string[] => card.tags || [];

// Board accessor for the `board=...` filter. Cards in cube/draft contexts are
// stamped with a board key (mainboard / maybeboard / basics / custom boards)
// when they're loaded out of the dynamo cube row. Cards in non-cube contexts
// (catalog search, smart search against the global card pool) don't carry a
// board, so we default to 'mainboard' — this means `board=mainboard` is a
// no-op for those contexts rather than excluding everything.
export const cardBoard = (card: Card): string => (card.board ?? 'mainboard').toString();

export const cardFinish = (card: Card): string => card.finish ?? 'Non-foil';

export const isFoilFinish = (finish: string): boolean => finish !== 'Non-foil';
export const isCardFoil = (card: Card): boolean => isFoilFinish(cardFinish(card));

export const cardStatus = (card: Card): any => card.status;

export const cardColorIdentity = (card: Card): string[] => {
  if (card.colors) {
    if (typeof card.colors === 'string') {
      return [...card.colors];
    }

    return card.colors;
  }

  if (card.details) {
    if (typeof card.details.color_identity === 'string') {
      return [...card.details.color_identity];
    }

    return card.details.color_identity;
  }

  return [];
};

export const cardIndex = (card: Card): number => (card.index === undefined ? -1 : card.index);

export const CardDetails = (card: Card): CardDetailsType =>
  card.details ?? {
    scryfall_id: '',
    oracle_id: '',
    name: 'Invalid Card',
    set: '',
    setIndex: -1,
    collector_number: '',
    released_at: '',
    promo: false,
    reprint: false,
    digital: false,
    isToken: false,
    full_name: 'Invalid Card',
    name_lower: 'invalid card',
    artist: '',
    scryfall_uri: '',
    rarity: '',
    legalities: {},
    oracle_text: '',
    cmc: 0,
    type: '',
    colors: [],
    color_identity: [],
    keywords: [],
    colorcategory: 'Colorless',
    parsed_cost: [],
    border_color: 'black',
    language: '',
    mtgo_id: -1,
    layout: '',
    full_art: false,
    error: true,
    prices: {},
    tokens: [],
    set_name: '',
    finishes: [],
    promo_types: [],
    games: [],
    gamesEverAvailable: [],
    reserved: false,
  };

export const isCardCmcValid = (cmc: string | number | undefined): { valid: boolean; value: number | undefined } => {
  if (cmc === undefined || cmc === null || cmc === '') {
    return { valid: false, value: undefined };
  }

  // if it's a string
  if (typeof cmc === 'string') {
    // if it includes a dot, parse as float, otherwise parse as int
    const parsed = cmc.includes('.') ? parseFloat(cmc) : parseInt(cmc);
    // if parsed is NaN, fall back to details.cmc
    if (Number.isNaN(parsed)) {
      return { valid: false, value: undefined };
    }
    return { valid: true, value: parsed };
  } else {
    return { valid: true, value: cmc };
  }
};

export const cardCmc = (card: Card): number => {
  const isCmcValid = isCardCmcValid(card.cmc);
  if (isCmcValid.valid) {
    return isCmcValid.value!;
  }

  return card.details?.cmc ?? 0;
};

export const cardId = (card: Card): string => card.cardID ?? card.details?.scryfall_id;

export const isCustomCard = (card: Card): boolean => cardId(card) === 'custom-card';

export const isVoucher = (card: Card): boolean => cardId(card) === 'voucher';

export const isCustomOrVoucher = (card: Card): boolean => isCustomCard(card) || isVoucher(card);

export const cardType = (card: Partial<Card>): string => {
  if (!card) return ''; // Defensive check for undefined card
  return card.type_line ?? card.details?.type ?? '';
};

export const cardRarity = (card: Card): string => card.rarity ?? card.details?.rarity ?? '';

export const cardAddedTime = (card: Card): Date | null => {
  if (!card.addedTmsp) {
    return null;
  }

  //Stored as a date formatted string. This is what the backend does when adding cards via Text/Names
  const fromString = Date.parse(card.addedTmsp);
  if (!Number.isNaN(fromString)) {
    return new Date(fromString);
  }

  //Stored as a string of a unix timestamp. This is what the UI does when adding cards
  const n = Number(card.addedTmsp);
  //addedTmsp is a unix timestamp number
  if (!Number.isNaN(n)) {
    return new Date(n);
  }

  return null;
};

export const cardImageUrl = (card: Card): string =>
  card.imgUrl ?? card.details?.image_normal ?? card.details?.image_small ?? '';

export const cardImageBackUrl = (card: Card): string => card.imgBackUrl ?? card.details?.image_flip ?? '';

export const cardNotes = (card: Card): string => card.notes ?? '';

/*
 * Helper to convert the old color category types into current Type. Existing cards may have their colorCategory
 * set to the legacy value and used in places such as CSV export, which then can import instead of the current values.
 */
export const convertFromLegacyCardColorCategory = (colorCategory: string): ColorCategory | null => {
  const legacyColorCategoryToCurrentMap = new Map([
    ['w', 'White'],
    ['u', 'Blue'],
    ['b', 'Black'],
    ['r', 'Red'],
    ['g', 'Green'],
    ['c', 'Colorless'],
    ['m', 'Multicolored'],
    ['h', 'Hybrid'],
    ['l', 'Lands'],
  ]);

  //If it is a valid current color category, return it.
  //In order to check if a string is contained in the array, Typescript requires us to "widen" it by casting as readonly array of string
  if ((COLOR_CATEGORIES as ReadonlyArray<string>).includes(colorCategory)) {
    return colorCategory as ColorCategory;
    //If it is a legacy cateogry, convert to the current version
  } else if (legacyColorCategoryToCurrentMap.get(colorCategory) !== undefined) {
    return legacyColorCategoryToCurrentMap.get(colorCategory)! as ColorCategory;
    //Else, not much we can do but return the same value
  } else {
    return null;
  }
};

/*
 * Hybrid color category is explicitly set on cards by cube owners. This function therefore won't
 * return Hybrid as an option, those cards will be funneled into the Multicolored category
 */
export const cardColorCategory = (card: Card): ColorCategory => {
  if (card.colorCategory) {
    const converted = convertFromLegacyCardColorCategory(card.colorCategory);
    if (converted !== null) {
      return converted;
    }
  }

  return cardColorIdentityCategory(card);
};

/// Get the color category from the color identity instead of what the user has set
/// for the color category. This is helpful for rendering the color of the card background
/// regardless of what column the card is in.
export const cardColorIdentityCategory = (card: Card): ColorCategory => {
  if (cardType(card).includes('Land')) {
    return 'Lands';
  }

  const colors = cardColorIdentity(card);

  if (colors.length === 0) {
    return 'Colorless';
  }
  if (colors.length > 1) {
    return 'Multicolored';
  }

  if (colors.length === 1) {
    if (colors.includes('W')) {
      return 'White';
    }
    if (colors.includes('U')) {
      return 'Blue';
    }
    if (colors.includes('B')) {
      return 'Black';
    }
    if (colors.includes('R')) {
      return 'Red';
    }
    if (colors.includes('G')) {
      return 'Green';
    }
  }

  return 'Colorless';
};

// prices being null causes unwanted coercing behaviour in price filters,
// so nullish price values are transformed to undefined instead
export const cardNormalPrice = (card: Card): number | undefined => card.details?.prices.usd ?? undefined;

export const cardFoilPrice = (card: Card): number | undefined => card.details?.prices.usd_foil ?? undefined;

export const cardEtchedPrice = (card: Card): number | undefined => card.details?.prices.usd_etched ?? undefined;

export const cardPrice = (card: Card): number | undefined => {
  let prices: (number | undefined)[];
  switch (cardFinish(card)) {
    case 'Foil':
    case 'Alt-foil':
      prices = [cardFoilPrice(card), cardNormalPrice(card), cardEtchedPrice(card)];
      break;
    case 'Non-foil':
      prices = [cardNormalPrice(card), cardFoilPrice(card), cardEtchedPrice(card)];
      break;
    case 'Etched':
      prices = [cardEtchedPrice(card), cardFoilPrice(card), cardNormalPrice(card)];
      break;
    default:
      prices = [cardNormalPrice(card), cardFoilPrice(card), cardEtchedPrice(card)];
  }

  return prices.find((p) => typeof p !== 'undefined');
};

export const cardPriceEur = (card: Card): number | undefined => card.details?.prices.eur ?? undefined;

export const cardPriceManaPool = (card: Card): number | undefined => card.details?.prices.mp ?? undefined;

export const cardPriceCardKingdom = (card: Card): number | undefined => card.details?.prices.ck ?? undefined;

// TCGplayer's mass entry and Card Kingdom's deck builder fill each card name with its cheapest
// copy, so bulk totals for them price the cheapest printing rather than this one.
export const cardBulkPrice = (card: Card): number | undefined => card.details?.prices.usd_cheapest ?? cardPrice(card);

export const cardBulkPriceCardKingdom = (card: Card): number | undefined =>
  card.details?.prices.ck_cheapest ?? cardPriceCardKingdom(card);

export const cardTix = (card: Card): number | undefined => card.details?.prices.tix ?? undefined;

export const cardIsFullArt = (card: Card): boolean => card.details?.full_art ?? false;

export const cardCost = (card: Card): string[] => card.details?.parsed_cost ?? [];

export const cardSet = (card: Card): string => card.details?.set ?? '';

export const cardSetType = (card: Card): string => card.details?.set_type ?? '';

export const cardSetIndex = (card: Card): number => card.details?.setIndex ?? -1;

export const cardSetName = (card: Card): string => card.details?.set_name ?? '';

export const cardCollectorNumber = (card: Card): string => card.details?.collector_number ?? '';

export const cardPromo = (card: Card): boolean => card.details?.promo ?? false;

export const cardDigital = (card: Card): boolean => card.details?.digital ?? false;

export const cardIsToken = (card: Card): boolean => card.details?.isToken ?? false;

export const cardBorderColor = (card: Card): string => card.details?.border_color ?? 'black';

// Foil white-bordered cards actually print with a black border, but Scryfall serves the
// white-bordered image. Callers overlay a black frame (BlackBorderOverlay) when this is
// true. Foil-ness is passed in because callers derive it differently (card vs. finish prop).
export const showsBlackBorderForFoil = (card: Card, isFoil: boolean): boolean =>
  isFoil && cardBorderColor(card) === 'white';

// Alpha was cut with noticeably rounder corners than every set that followed, and
// Scryfall's images preserve that. Callers pick the matching corner radius so the
// rounding we apply lines up with the one baked into the image.
export const ALPHA_SET_CODE = 'lea';

// Accepts a Card or bare CardDetails: image components are handed one or the other
// depending on whether the caller is working from a cube entry or the card catalog.
export const isAlphaPrinting = (card?: Card | CardDetailsType | null): boolean => {
  if (!card) {
    return false;
  }
  const set = (card as Card).details?.set ?? (card as CardDetailsType).set;
  return (set ?? '').toLowerCase() === ALPHA_SET_CODE;
};

export const cardName = (card: Card): string => {
  if (isCustomOrVoucher(card)) {
    return (card.custom_name || card.details?.name) ?? '';
  }
  return card.details?.name ?? '';
};

export const cardNameLower = (card: Card): string => {
  if (isCustomOrVoucher(card)) {
    return (card.custom_name?.toLowerCase() || card.details?.name_lower) ?? '';
  }
  return card.details?.name_lower ?? '';
};

export const cardFullName = (card: Card): string => {
  if (isCustomOrVoucher(card)) {
    const customFullName = card.custom_name
      ? `${card.custom_name} [${cardSet(card)}-${cardCollectorNumber(card)}]`
      : '';
    return (customFullName || card.details?.full_name) ?? '';
  }
  return card.details?.full_name ?? '';
};

export const cardArtist = (card: Card): string => card.details?.artist ?? '';

export const cardScryfallUri = (card: Card): string => card.details?.scryfall_uri ?? '';

export const cardOracleText = (card: Card): string => card.details?.oracle_text ?? '';

// Oracle text without reminder text, which is what Scryfall's o: searches (fo: searches the full text).
export const stripReminderText = (text: string): string => text.replace(/ *\([^()]*\)/g, '');

export const cardRulesText = (card: Card): string => stripReminderText(cardOracleText(card));

// Year this printing was released, which is what Scryfall's year: compares. firstPrintYear is the card's first.
export const cardReleaseYear = (card: Card): number => parseInt(cardReleaseDate(card).slice(0, 4), 10);

export const cardArtistCount = (card: Card): number => {
  const artist = cardArtist(card);
  return artist ? artist.split(' & ').length : 0;
};

export const cardProducedMana = (card: Card): string[] =>
  (card.details?.produced_mana ?? []).map((symbol) => symbol.toLowerCase());

export const cardOracleId = (card: Card): string => card.details?.oracle_id ?? '';

export const cardLegalities = (card: Card): Record<LegalityFormats, Legality> => card.details?.legalities ?? {};

const cardLegalityFilter = (card: Card, legality: Legality): string[] => {
  const legalities = cardLegalities(card);
  return Object.keys(legalities).filter((format) => legalities[format] === legality);
};

export const cardLegalIn = (card: Card): string[] => cardLegalityFilter(card, 'legal');
export const cardBannedIn = (card: Card): string[] => cardLegalityFilter(card, 'banned');
export const cardRestrictedIn = (card: Card): string[] => cardLegalityFilter(card, 'restricted');

export const detailsToCard = (details: CardDetailsType): Card => {
  return {
    cardID: details.scryfall_id,
    type_line: details.type,
    status: details.error ? 'Not Found' : 'Not Owned',
    cmc: details.cmc,
    tags: [],
    finish: 'Non-foil',
    imgUrl: details.image_normal,
    imgBackUrl: details.image_flip,
    notes: '',
    colorCategory: details.colorcategory,
    rarity: details.rarity,
    details,
  };
};

// Fields that override the card's underlying printing. "Restore to Default"
// resets these to the printing's real values. User-owned metadata (status,
// finish, tags, notes) is intentionally left untouched so ownership tracking
// and tags aren't wiped.
//
// These are set to explicit default values rather than deleted: cube edits are
// applied as `{ ...originalCard, ...newCard }` both in the pending-edit preview
// and when persisted, so a deleted key would just fall back to the original
// override instead of the printing default. Setting the value explicitly
// overrides it correctly.
const restorableFieldDefaults = (details: CardDetailsType): Partial<Card> => ({
  type_line: details.type,
  cmc: details.cmc,
  rarity: details.rarity,
  colors: details.color_identity as Card['colors'],
  colorCategory: details.colorcategory,
  // Empty string (not undefined) so it overrides an existing image override in
  // the merge; the image accessors fall back to details when there's no value.
  imgUrl: details.image_normal ?? '',
  imgBackUrl: details.image_flip ?? '',
});

export const restoreCardToDefault = (card: Card): Card => {
  if (!card.details) {
    return card;
  }
  return { ...card, ...restorableFieldDefaults(card.details) };
};

// Whether any restorable field differs from the printing's default value.
export const hasRestorableOverrides = (card: Card): boolean => {
  if (isCustomCard(card) || !card.details) {
    return false;
  }
  const defaults = restoreCardToDefault(card);
  return (
    cardType(card) !== cardType(defaults) ||
    cardCmc(card) !== cardCmc(defaults) ||
    cardRarity(card) !== cardRarity(defaults) ||
    cardColorCategory(card) !== cardColorCategory(defaults) ||
    cardColorIdentity(card).join('') !== cardColorIdentity(defaults).join('') ||
    cardImageUrl(card) !== cardImageUrl(defaults) ||
    cardImageBackUrl(card) !== cardImageBackUrl(defaults)
  );
};

export const cardColors = (card: Card): string[] => {
  //Old data may have colors (or details.colors) as a string like WBG instead of [W, B, G]
  if (card.colors) {
    if (typeof card.colors === 'string') {
      return [...card.colors];
    }

    return card.colors;
  }

  if (card.details) {
    if (typeof card.details.colors === 'string') {
      return [...card.details.colors];
    }

    return card.details.colors;
  }

  return [];
};

/**
 * The card's actual colors, from its mana cost or color indicator. The cube's color override
 * (card.colors) holds a color identity, so reading it here would make lands such as Stomping
 * Ground red and green. Custom cards and vouchers have no printing, so their override is used.
 */
export const cardPrintedColors = (card: Card): string[] => {
  if (isCustomOrVoucher(card) || !card.details) {
    return cardColors(card);
  }
  return cardColors({ ...card, colors: undefined });
};

export const cardColorsAsManaSymbols = (card: Card): ManaSymbol[] => {
  return cardColors(card).map((symbol: string) => symbol.toUpperCase() as ManaSymbol);
};

export const cardLanguage = (card: Card): string => card.details?.language ?? '';

export const cardMtgoId = (card: Card): number => card.details?.mtgo_id ?? -1;

export const cardTcgplayerId = (card: Card): string => card.details?.tcgplayer_id ?? '';

export const cardLoyalty = (card: Card): number => parseInt(card.details?.loyalty ?? '0');

export const cardPower = (card: Card): number => parseFloat(card.details?.power ?? '0');

export const cardToughness = (card: Card): number => parseFloat(card.details?.toughness ?? '0');

// Power, toughness and loyalty as filters compare them, following Scryfall: * (and X or ?) counts as 0, so 1+* is 1,
// ∞ is infinite, and a card without the stat is NaN so it never matches a comparison.
export const statValue = (stat?: string): number => {
  if (stat === undefined || stat === null || stat === '') {
    return NaN;
  }
  if (stat.includes('∞')) {
    return Infinity;
  }
  const expression = stat.replace(/[*?xX]/g, '0');
  const match = /^([+-]?\d+(?:\.\d+)?)(?:([+-])(\d+(?:\.\d+)?))?$/.exec(expression);
  if (!match) {
    return parseFloat(expression);
  }
  const base = parseFloat(match[1]!);
  if (!match[2]) {
    return base;
  }
  return match[2] === '+' ? base + parseFloat(match[3]!) : base - parseFloat(match[3]!);
};

export const cardPowerValue = (card: Card): number => statValue(card.details?.power);

export const cardToughnessValue = (card: Card): number => statValue(card.details?.toughness);

export const cardLoyaltyValue = (card: Card): number => statValue(card.details?.loyalty);

export const cardImageSmall = (card: Card): string => card.details?.image_small ?? '';

export const cardImageNormal = (card: Card): string => card.details?.image_normal ?? '';

export const cardArtCrop = (card: Card): string => card.details?.art_crop ?? '';

export const cardImageFlip = (card: Card): string => card.details?.image_flip ?? '';

/**
 * Returns a shallow copy of the card with all user-override fields stripped,
 * so that accessor functions (cardCmc, cardType, cardRarity, etc.) will fall
 * through to the base card.details values. Useful for sorting and filtering
 * by the card's original printed attributes rather than user customizations.
 */
export const cardWithBaseAttributes = (card: Card): Card => ({
  ...card,
  colors: undefined,
  colorCategory: undefined,
  cmc: undefined,
  type_line: undefined,
  rarity: undefined,
  custom_name: undefined,
  imgUrl: undefined,
  imgBackUrl: undefined,
});

/**
 * Attributes that, when set on a cube card, replace the printed values from card.details.
 *
 * Deliberately excludes custom_name: renaming a card is a labelling choice rather than a
 * deviation in how the card actually plays, so it does not count as an override for `is:override`.
 */
const OVERRIDABLE_ATTRIBUTES = [
  'colors',
  'colorCategory',
  'cmc',
  'type_line',
  'rarity',
  'imgUrl',
  'imgBackUrl',
] as const;

/**
 * True when the card carries at least one attribute that deviates from its printing.
 *
 * Custom cards and vouchers are excluded: those fields are the only data such a card has, so
 * treating them as overrides would match every hand-made card and bury the real signal.
 */
export const hasOverriddenAttributes = (card: Card): boolean => {
  if (isCustomOrVoucher(card)) {
    return false;
  }

  return OVERRIDABLE_ATTRIBUTES.some((attribute) => {
    const value = card[attribute];
    return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== '';
  });
};

/** True when the card has a user-supplied front image. */
export const hasCustomFrontImage = (card: Card): boolean => !!card.imgUrl;

/** True when the card has a user-supplied back image. */
export const hasCustomBackImage = (card: Card): boolean => !!card.imgBackUrl;

/** True when the card has a user-supplied image on either face. */
export const hasCustomImage = (card: Card): boolean => hasCustomFrontImage(card) || hasCustomBackImage(card);

export const cardTokens = (card: Card): string[] => card.details?.tokens ?? [];

export const cardElo = (card: Card): number => (card.details ? card.details?.elo || DefaultElo : DefaultElo);

export const cardPopularity = (card: Card): number => card.details?.popularity ?? 0;

export const cardCubeCount = (card: Card): number => (card.details ? (card.details?.cubeCount ?? 0) : 0);

export const cardPickCount = (card: Card): number => (card.details ? (card.details?.pickCount ?? 0) : 0);

// EDHREC popularity rank (1 = most played). Cards EDHREC doesn't track sort/compare
// as the worst possible rank, so `rank<=N` excludes them and rank-ascending sort
// pushes them to the bottom.
export const cardEdhrecRank = (card: Card): number => card.details?.edhrecRank ?? Number.MAX_SAFE_INTEGER;

// EDHREC "salt" score. Untracked cards are treated as unsalted (0).
export const cardEdhrecSalt = (card: Card): number => card.details?.edhrecSalt ?? 0;

export const cardLayout = (card: Card): string => card.details?.layout ?? '';

export type CardOrientation = 'portrait' | 'landscape';

export interface CardFaceOrientations {
  front: CardOrientation;
  back: CardOrientation;
}

const LANDSCAPE_LAYOUTS = ['planar', 'scheme'];

const PORTRAIT_FACES: CardFaceOrientations = { front: 'portrait', back: 'portrait' };

const LANDSCAPE_FACES: CardFaceOrientations = { front: 'landscape', back: 'portrait' };

/**
 * How many halves a split card's name declares. Three or more cannot fit a landscape
 * frame — they are printed as stacked panels on an upright card — so this is what
 * separates a real split card from `There // They're // Their` and friends.
 *
 * Face count comes from the name because `CardDetails` stores no per-face data, and
 * `details.type` holds the front face's type line only. Only `split` names carry more
 * than one separator (`art_series` names carry exactly one), so the caller scopes this
 * to `split` and nothing else is at risk.
 *
 * Deliberately not keyed on the `playtest` promo type, even though every playtest split
 * printing is upright today: `playtest` describes where a card came from, not how its
 * frame is laid out. There are 52 playtest *planar* cards that are genuinely landscape,
 * and `Who // What // When // Where // Why` is upright without being playtest. Printings
 * the geometry does not catch are listed in `res/OrientationOverrides.json` instead.
 */
const splitFaceCount = (name?: string): number => (name ?? '').split(' // ').length;

/**
 * A printing's orientation, when the layout-derived rule below gets it wrong.
 *
 * Scryfall exposes no orientation field, and every card image is a 488x680 portrait JPEG
 * with the artwork rotated inside it — so a card whose printed frame contradicts its
 * layout is indistinguishable from one that matches, by metadata or by pixel shape.
 * Joke and playtest sets are the usual source: Mystery Booster test cards are tagged
 * `layout: split` but printed upright, because they are mock-ups on a plain template
 * rather than real split frames.
 *
 * To fix a card that displays sideways, add its `scryfall_id` to `portrait` in
 * `res/OrientationOverrides.json`; `landscape` forces the other direction, for a card we
 * fail to rotate. Entries are per printing, not per name — playtest sets riff on real
 * card names (`Start // Fire` beside the real `Fire // Ice`), so keying on name would
 * flip the real card too.
 *
 * `portrait` is checked first: a printing in both maps is a typo, and leaving the image
 * unrotated is the safer reading. `hasOwnProperty` rather than `in`, so an id of
 * `constructor` cannot match through the prototype.
 */
const orientationOverrideFor = (scryfallId?: string): CardOrientation | undefined => {
  if (!scryfallId) {
    return undefined;
  }
  if (Object.prototype.hasOwnProperty.call(OrientationOverrides.portrait, scryfallId)) {
    return 'portrait';
  }
  if (Object.prototype.hasOwnProperty.call(OrientationOverrides.landscape, scryfallId)) {
    return 'landscape';
  }
  return undefined;
};

/**
 * How each face of a card is printed, so surfaces that show a card on its own can turn
 * a sideways one the right way up. Derived rather than stored: every input is already
 * on `CardDetails` for every printing, so it applies retroactively with no re-ingest.
 *
 * `split` alone over-matches — Aftermath cards share that layout but print portrait, and
 * Scryfall tags them with the keyword. Battles are matched on type rather than layout,
 * because a Battle is a `transform` card (matching on layout would rotate every
 * transform card) and a handful are single-faced `normal`.
 *
 * The back is always portrait: no printing has a landscape back, and `details.type`
 * holds the front face's type line only (`convertType` in the card ingest job reads the
 * front face), so there is no per-face input to apply the predicate to. The pair is
 * still returned so callers are written against one.
 *
 * A printing listed in `res/OrientationOverrides.json` skips the rule entirely — see
 * `orientationOverrideFor` for when to add one.
 */
export const cardFaceOrientations = (card?: Card | CardDetailsType | null): CardFaceOrientations => {
  if (!card) {
    return PORTRAIT_FACES;
  }

  const details = ((card as Card).details ?? card) as Partial<CardDetailsType>;

  const override = orientationOverrideFor(details.scryfall_id);
  if (override) {
    return override === 'landscape' ? LANDSCAPE_FACES : PORTRAIT_FACES;
  }

  const layout = details.layout ?? '';
  const isLandscapeFront =
    LANDSCAPE_LAYOUTS.includes(layout) ||
    (layout === 'split' && !(details.keywords ?? []).includes('Aftermath') && splitFaceCount(details.name) <= 2) ||
    (details.type ?? '').includes('Battle');

  return isLandscapeFront ? LANDSCAPE_FACES : PORTRAIT_FACES;
};

/**
 * Wording for the control that swaps a card's displayed face. Four layouts carry a
 * second image, but only `transform` turns into its other side during play, so the
 * rest get neutral wording rather than a claim the card cannot support. "Flip" is
 * deliberately avoided: it names a separate Kamigawa-era layout that rotates in place
 * and has no second image, so it would describe a mechanic this control does not drive.
 * Callers may also reach here for a card whose back is a user-supplied custom image,
 * which likewise never transforms.
 */
export const cardFaceToggleLabel = (layout?: string): string => (layout === 'transform' ? 'Transform' : 'Turn Over');

export const cardReleaseDate = (card: Card): string => card.details?.released_at ?? '';

export const cardFirstPrintYear = (card: Card): number => card.details?.firstPrintYear ?? 0;

export const cardWordCount = (card: Card): number => {
  if (!card.details?.oracle_text) {
    return 0;
  }
  if (card.details.wordCount === undefined) {
    card.details.wordCount = card.details.oracle_text.split(/\s/).length;
  }
  return card.details.wordCount;
};

// Copies of this card (grouped by name) in the same board. Stamped by the
// cube list before filtering; anywhere else the annotation is absent and every
// card is treated as a singleton.
export const cardQuantity = (card: Card): number => card.quantity ?? 1;

export const cardGames = (card: Card): Game[] => card.details?.games ?? [];

export const cardGamesEverAvailable = (card: Card): Game[] =>
  card.details?.gamesEverAvailable ?? card.details?.games ?? [];

export const cardKeywords = (card: Card): string[] => card.details?.keywords ?? [];

// Scryfall Tagger tags stored directly on the card details by the update_cards pipeline.
// oracle_tags are oracle-level (shared across printings); art_tags are per-illustration.
export const cardOracleTags = (card: Card): string[] => card.details?.oracle_tags ?? [];

export const cardArtTags = (card: Card): string[] => card.details?.art_tags ?? [];

// What otag/atag element searches match against: the tags plus their aliases, so
// `otag:graveyard-hate` finds cards tagged `hate-graveyard`, as on Scryfall. Tag counts
// (`oracletags>2`) use the plain accessors above.
export const cardOracleTagsWithAliases = (card: Card): string[] => [
  ...cardOracleTags(card),
  ...(card.details?.oracle_tag_aliases ?? []),
];

export const cardArtTagsWithAliases = (card: Card): string[] => [
  ...cardArtTags(card),
  ...(card.details?.art_tag_aliases ?? []),
];

export const cardIsReserved = (card: Card): boolean => card.details?.reserved ?? false;

export const cardDevotion = (card: Card, color: string): number => {
  let cost = cardCost(card);
  if (cost && cardLayout(card) === 'adventure') cost = cost.slice(cost.findIndex((x) => x === 'split') + 1);
  return cost?.reduce((count, symbol) => count + (symbol.includes(color.toLowerCase()) ? 1 : 0), 0) ?? 0;
};

export const cardManaSymbols = (card: Card): ManaSymbol[] => {
  const cost = cardCost(card);
  if (!cost) {
    return [];
  }

  return cost
    .map((part: string) => {
      part = part.toUpperCase();

      if (isManaSymbol(part)) {
        return part as ManaSymbol;
      }

      if (isHybridManaSymbol(part)) {
        return part.split('-').map((part: string) => part as ManaSymbol);
      }

      if (isGenericHybridManaSymbol(part)) {
        return part.split('-')[1] as ManaSymbol;
      }

      if (isPhyrexianManaSymbol(part)) {
        return part
          .split('-')
          .filter((part) => part !== 'P')
          .map((part: string) => part as ManaSymbol);
      }

      // Return undefined for parts that don't match any condition
      return undefined;
    })
    .flat()
    .filter(Boolean) as ManaSymbol[];
};

export const typeIsSpecialZoneType = (type: string): boolean =>
  /\b(plane|phenomenon|vanguard|scheme|conspiracy|contraption)\b/i.test(type);

export const cardIsSpecialZoneType = (card: Card): boolean => typeIsSpecialZoneType(cardType(card));

const isCreatureLand = (details: any): boolean =>
  details.type.includes('Land') && details.oracle_text.match(/\bbecomes? a .*\bcreature\b/);

export const cardManaProduced = (card: Card): ManaSymbol[] => card.details?.produced_mana ?? [];

export const cardIsLand = (card: Card): boolean => {
  return cardType(card).includes('Land') || card.colorCategory === 'Lands';
};

const BASIC_LAND_TYPE_NAMES = ['plains', 'island', 'swamp', 'mountain', 'forest'];

export const isManaFixingLand = (details: CardDetailsType): boolean => {
  const type = details.type ?? '';
  if (!type.includes('Land')) return false;
  if (type.includes('Basic')) return false;
  if ((details.produced_mana?.length ?? 0) >= 2) return true;
  const text = (details.oracle_text ?? '').toLowerCase();
  if (!text.includes('search') || !text.includes('library')) return false;
  if (text.includes('basic')) return true;
  return BASIC_LAND_TYPE_NAMES.some((name) => text.includes(name));
};

const UNREASONABLE_PROMO_TYPES = ['promopack', 'prerelease', 'datestamped', 'firstplacefoil', 'serialized'];
const UNREASONABLE_SET_TYPES = ['masterpiece', 'memorabilia', 'token', 'promo'];
const UNREASONABLE_SETS = ['plst'];
const UNREASONABLE_LAYOUTS = ['scheme', 'planar', 'vanguard', 'token', 'double_faced_token', 'art_series', 'emblem'];

const arePromoTypesReasonable = (card: CardDetailsType): boolean => {
  if (!card.promo_types || card.promo_types.length === 0) return true;
  return !card.promo_types.some((type) => UNREASONABLE_PROMO_TYPES.includes(type));
};

// This is fairly arbitrary. Some of the foilings could be considered okay.
// I think ultimately the goal here should be to filter down to cards/printings that people are reasonably likely to put in a cube.
export function reasonableCard(card: CardDetailsType): boolean {
  return (
    !card.digital &&
    !card.isExtra &&
    !UNREASONABLE_SET_TYPES.includes(card.set_type ?? '') &&
    !UNREASONABLE_LAYOUTS.includes(card.layout) &&
    !UNREASONABLE_SETS.includes(card.set) &&
    arePromoTypesReasonable(card) &&
    card.language === 'en' &&
    card.collector_number.indexOf('★') === -1 &&
    !card?.hasFlavorName &&
    !card.isToken
  );
}

// "Extra" cards are things that aren't a normal deckable game piece: tokens,
// emblems, art cards, planes/schemes/vanguards, memorabilia (World Championship
// gold-border decks, oversized cards), digital-only cards, and Gavin's Unknown
// Event (unk) joke cards. The lists are intentionally broader than reasonableCard's
// (which also filters printings by promo/language/etc.) — this is a card-level
// "is this a real game piece" check. Card search uses isHiddenFromCardSearch instead.
const EXTRA_LAYOUTS = ['token', 'double_faced_token', 'emblem', 'art_series', 'planar', 'scheme', 'vanguard'];
const EXTRA_SET_TYPES = ['token', 'memorabilia', 'minigame'];
const EXTRA_SETS = ['unk'];

const isNonGamePiece = (card: CardDetailsType): boolean =>
  card.isExtra === true ||
  card.isToken === true ||
  EXTRA_LAYOUTS.includes(card.layout) ||
  EXTRA_SET_TYPES.includes(card.set_type ?? '') ||
  EXTRA_SETS.includes(card.set);

export function isExtraCard(card: CardDetailsType): boolean {
  return card.digital === true || isNonGamePiece(card);
}

// Card search's default pool follows Scryfall's. Unlike isExtraCard it shows digital-only printings, but it hides
// playtest cards, rebalanced Alchemy cards, Heroes of the Realm, Happy Holidays and HasCon promos, and the cards
// Wizards removed from the game in 2020. include:extras, a set: term, is:funny, or a search with no other results
// brings them back (see searchCards).
const SEARCH_HIDDEN_PROMO_TYPES = ['playtest', 'rebalanced'];
const SEARCH_HIDDEN_SETS = ['hho', 'h17'];
const HEROES_OF_THE_REALM_SET = /^ph(tr|\d\d)$/;
const REMOVED_CARDS = [
  'Cleanse',
  'Crusade',
  'Imprison',
  'Invoke Prejudice',
  'Jihad',
  'Pradesh Gypsies',
  'Stone-Throwing Devils',
];

export function isHiddenFromCardSearch(card: CardDetailsType): boolean {
  return (
    isNonGamePiece(card) ||
    (card.promo_types ?? []).some((type) => SEARCH_HIDDEN_PROMO_TYPES.includes(type)) ||
    SEARCH_HIDDEN_SETS.includes(card.set) ||
    HEROES_OF_THE_REALM_SET.test(card.set) ||
    REMOVED_CARDS.includes(card.name)
  );
}

export const isUniversesBeyond = (details: CardDetailsType) => (details.promo_types || []).includes('universesbeyond');

const COST_COLORS = ['w', 'u', 'b', 'r', 'g', 'c'];

/**
 * Drops hybrid pips that offer no color choice because every color in them is already required by a
 * regular pip on the same face. {R}{R/W}{W} is gold, while {R}{U}{W/B} is still hybrid. Split, adventure
 * and prepare costs join their faces with 'split', and each face is checked on its own.
 */
export const costWithoutRedundantHybrid = (parsedCost: string[]): string[] => {
  let current: string[] = [];
  const faces = [current];
  for (const symbol of parsedCost) {
    if (symbol === 'split') {
      current = [];
      faces.push(current);
    }
    current.push(symbol);
  }

  return faces.flatMap((face) => {
    const required = face.filter((symbol) => COST_COLORS.includes(symbol));
    return face.filter((symbol) => {
      if (!symbol.includes('-') || symbol.includes('-p')) {
        return true;
      }
      const colors = symbol.split('-').filter((part) => COST_COLORS.includes(part));
      return colors.length === 0 || colors.some((color) => !required.includes(color));
    });
  });
};

const isCreature = (details: CardDetailsType): boolean => details.type.includes('Creature');

const hasPowerAndToughness = (details: CardDetailsType): boolean =>
  details.power !== undefined && details.toughness !== undefined;

// Creatures with any of these types, counting changelings, which have every creature type.
const hasCreatureType =
  (types: string[]) =>
  (details: CardDetailsType): boolean =>
    isCreature(details) &&
    ((details.keywords || []).includes('Changeling') || new RegExp(`\\b(${types.join('|')})\\b`).test(details.type));

// Scryfall's is:frenchvanilla: a creature whose rules text is nothing but keywords, such as "Flying, vigilance" or
// "Protection from red". Keywords with a number or extra text after them don't count.
const isFrenchVanilla = (details: CardDetailsType): boolean => {
  if (!isCreature(details) || !details.oracle_text) {
    return false;
  }
  const keywords = (details.keywords || []).map((keyword) => keyword.toLowerCase());
  if (keywords.length === 0) {
    return false;
  }
  return stripReminderText(details.oracle_text)
    .split('\n')
    .every((line) => {
      if (/[—:.]/.test(line)) {
        return false;
      }
      return line
        .split(/[,;]/)
        .map((segment) => segment.trim().toLowerCase())
        .filter((segment) => segment.length > 0)
        .every((segment) =>
          keywords.some(
            (keyword) =>
              segment === keyword ||
              (segment.startsWith(`${keyword} `) && /^(from|\{)/.test(segment.slice(keyword.length + 1))),
          ),
        );
    });
};

const MODAL_CHOICE = /\bchooses? (one|two|three|four|five|any number|one or more|one or both|up to|x)\b/i;

// Spells and abilities with modes: a bulleted "choose one" list, Spree, or Bloomburrow's pawprint modes.
const isModal = (details: CardDetailsType): boolean =>
  (details.oracle_text.includes('•') && MODAL_CHOICE.test(details.oracle_text)) ||
  (details.keywords || []).includes('Spree') ||
  details.oracle_text.includes('{P}');

// Legendary creatures, legendary Vehicles and Spacecraft with power and toughness, and cards that say they can be
// your commander (Brawl also allows legendary planeswalkers). Like Scryfall this ignores whether the card is legal in
// the format, but not whether it's banned there.
const canBeCommander = (details: CardDetailsType, format: LegalityFormats, allowPlaneswalkers = false): boolean => {
  if (details.legalities?.[format] === 'banned') {
    return false;
  }
  if (details.oracle_text.includes('can be your commander') || CategoryOverrides.commander.includes(details.name)) {
    return true;
  }
  if (!details.type.includes('Legendary')) {
    return false;
  }
  return (
    isCreature(details) ||
    (allowPlaneswalkers && details.type.includes('Planeswalker')) ||
    ((details.type.includes('Vehicle') || details.type.includes('Spacecraft')) && hasPowerAndToughness(details))
  );
};

const PARTNER_TEXT = /\b(Partner|Friends forever|Choose a Background|Doctor's companion)\b/;

// Every flavor of partner: Partner, Partner with, Friends forever, Choose a Background, Doctor's companion, and the
// Backgrounds and Doctors they pair with.
const isPartner = (details: CardDetailsType): boolean =>
  details.type.includes('Background') ||
  details.type.includes('Time Lord Doctor') ||
  (details.type.includes('Legendary') && PARTNER_TEXT.test(stripReminderText(details.oracle_text)));

// Approximates Scryfall's is:atypical (a frame treatment other than the standard one) from the data we have:
// borderless, full-art, booster-fun treatments and promos.
const isAtypical = (details: CardDetailsType): boolean =>
  details.border_color === 'borderless' ||
  details.full_art ||
  details.promo ||
  (details.promo_types || []).includes('boosterfun');

// Meld results are hidden extras. Older card data doesn't flag them, so also go by their collector number, which
// has a b after the number (15b, or 15bs for a promo).
const isMeldResult = (details: CardDetailsType): boolean =>
  details.layout === 'meld' && (details.isExtra === true || /\db/.test(details.collector_number));

// Scryfall promo types that `is:` matches directly, such as is:prerelease or is:judge_gift (underscores are dropped
// before lookup).
const PROMO_TYPE_CATEGORIES = [
  'arenaleague',
  'beginnerbox',
  'boosterfun',
  'boxtopper',
  'brawldeck',
  'bringafriend',
  'bundle',
  'commanderparty',
  'concept',
  'confettifoil',
  'convention',
  'datestamped',
  'dossier',
  'doublerainbow',
  'draftweekend',
  'duels',
  'embossed',
  'event',
  'firstplacefoil',
  'fnm',
  'fracturefoil',
  'galaxyfoil',
  'gameday',
  'giftbox',
  'gilded',
  'halofoil',
  'headliner',
  'imagine',
  'instore',
  'intropack',
  'invisibleink',
  'japanshowcase',
  'judgegift',
  'league',
  'magnified',
  'manafoil',
  'mediainsert',
  'neonink',
  'oilslick',
  'openhouse',
  'planeswalkerdeck',
  'playerrewards',
  'playpromo',
  'playtest',
  'portrait',
  'poster',
  'premiereshop',
  'prerelease',
  'promopack',
  'raisedfoil',
  'rainbowfoil',
  'rebalanced',
  'release',
  'resale',
  'ripplefoil',
  'schinesealtart',
  'scroll',
  'serialized',
  'setextension',
  'setpromo',
  'silverfoil',
  'sldbonus',
  'stamped',
  'starterdeck',
  'stepandcompleat',
  'storechampionship',
  'surgefoil',
  'textured',
  'themepack',
  'thick',
  'tourney',
  'vault',
  'wizardsplaynetwork',
];

const RAW_CARD_CATEGORY_DETECTORS: Record<string, (details: CardDetailsType, card?: Card) => boolean> = {
  ...Object.fromEntries(
    PROMO_TYPE_CATEGORIES.map((type) => [
      type,
      (details: CardDetailsType) => (details.promo_types || []).includes(type),
    ]),
  ),
  gold: (details) =>
    details.colors.length > 1 &&
    costWithoutRedundantHybrid(details.parsed_cost).every((symbol) => !symbol.includes('-')),
  twobrid: (details) => details.parsed_cost.some((symbol) => symbol.includes('-') && symbol.includes('2')),
  // Any hybrid symbol, including {2/W} and Phyrexian hybrid like {G/W/P}, but not plain Phyrexian {W/P}.
  hybrid: (details) =>
    details.parsed_cost.some(
      (symbol) => symbol.includes('-') && symbol.split('-').filter((part) => part !== 'p').length > 1,
    ),
  // Phyrexian symbols in the mana cost or anywhere in the rules text, such as Spellskite's {U/P} ability.
  phyrexian: (details) =>
    details.parsed_cost.some((symbol) => symbol.includes('-p')) || /\{[^}]*\/P\}/i.test(details.oracle_text),
  promo: (details) => details.promo,
  reprint: (details) => details.reprint,
  firstprint: (details) => !details.reprint,
  firstprinting: (details) => !details.reprint,
  digital: (details) => details.digital,
  alchemy: (details) => details.set_type === 'alchemy' || (details.promo_types || []).includes('alchemy'),
  reasonable: reasonableCard,
  default: (details) => !isAtypical(details),
  atypical: isAtypical,
  // The printing CubeCobra shows by default for a card, chosen when card data is built (see update_cards.ts).
  defaultprinting: (details) => details.isDefault === true,
  dfc: (details) => ['transform', 'modal_dfc', 'meld', 'double_faced_token', 'double_sided'].includes(details.layout),
  mdfc: (details) => details.layout === 'modal_dfc',
  meld: (details) => details.layout === 'meld',
  meldpart: (details) => details.layout === 'meld' && !isMeldResult(details),
  meldresult: isMeldResult,
  tdfc: (details) => details.layout === 'transform',
  transform: (details) => details.layout === 'transform',
  flip: (details) => details.layout === 'flip',
  split: (details) => details.layout === 'split',
  // Omen cards (e.g. Tarkir: Dragonstorm) reuse the adventure inset layout, so they
  // are tagged with a synthetic "Omen" keyword at ingest to tell the two apart.
  adventure: (details) => details.layout === 'adventure' && !(details.keywords || []).includes('Omen'),
  omen: (details) => details.layout === 'adventure' && (details.keywords || []).includes('Omen'),
  prepared: (details) => details.layout === 'prepare',
  leveler: (details) => details.layout === 'leveler',
  commander: (details) => canBeCommander(details, 'Commander'),
  brawler: (details) => canBeCommander(details, 'Brawl', true),
  partner: isPartner,
  companion: (details) => (details.keywords || []).includes('Companion'),
  spell: (details) => !details.type.includes('Land') && !typeIsSpecialZoneType(details.type),
  permanent: (details) =>
    !details.type.includes('Instant') && !details.type.includes('Sorcery') && !typeIsSpecialZoneType(details.type),
  historic: (details) =>
    details.type.includes('Legendary') || details.type.includes('Artifact') || details.type.includes('Saga'),
  vanilla: (details) => isCreature(details) && !details.oracle_text,
  frenchvanilla: isFrenchVanilla,
  bear: (details) => isCreature(details) && details.cmc === 2 && details.power === '2' && details.toughness === '2',
  party: hasCreatureType(['Cleric', 'Rogue', 'Warrior', 'Wizard']),
  outlaw: hasCreatureType(['Assassin', 'Mercenary', 'Pirate', 'Rogue', 'Warlock']),
  modal: isModal,
  creatureland: isCreatureLand,
  manland: isCreatureLand,
  foil: (details, card) => (card && cardFinish(card) ? cardFinish(card) === 'Foil' : details.finishes.includes('foil')),
  nonfoil: (details, card) =>
    card && cardFinish(card) ? cardFinish(card) === 'Non-foil' : details.finishes.includes('nonfoil'),
  etched: (details, card) =>
    card && cardFinish(card) ? cardFinish(card) === 'Etched' : details.finishes.includes('etched'),
  altfoil: (details, card) =>
    card && cardFinish(card) ? cardFinish(card) === 'Alt-foil' : details.finishes.includes('alt-foil'),
  glossy: (details) => details.finishes.includes('glossy'),
  fullart: (details) => details.full_art,
  full: (details) => details.full_art,
  // Un-cards, holiday cards and other cards from funny sets that aren't legal in any format. Black-bordered Unfinity
  // cards are legal, so they don't count.
  funny: (details) =>
    details.set_type === 'funny' &&
    Object.values(details.legalities ?? {}).every((legality) => legality === 'not_legal'),
  masterpiece: (details) => details.set_type === 'masterpiece',

  bikeland: (details) => LandCategories.CYCLE.includes(details.name),
  cycleland: (details) => LandCategories.CYCLE.includes(details.name),
  bicycleland: (details) => LandCategories.CYCLE.includes(details.name),
  bondland: (details) => LandCategories.BOND.includes(details.name),
  crowdland: (details) => LandCategories.BOND.includes(details.name),
  battlebondland: (details) => LandCategories.BOND.includes(details.name),
  bbdland: (details) => LandCategories.BOND.includes(details.name),
  bounceland: (details) => LandCategories.BOUNCE.includes(details.name),
  karoo: (details) => LandCategories.BOUNCE.includes(details.name),
  canopyland: (details) => LandCategories.CANOPY.includes(details.name),
  canland: (details) => LandCategories.CANOPY.includes(details.name),
  checkland: (details) => LandCategories.CHECK.includes(details.name),
  dual: (details) => LandCategories.DUAL.includes(details.name),
  fastland: (details) => LandCategories.FAST.includes(details.name),
  filterland: (details) => LandCategories.FILTER.includes(details.name),
  fetchland: (details) => LandCategories.FETCH.includes(details.name),
  gainland: (details) => LandCategories.GAIN.includes(details.name),
  painland: (details) => LandCategories.PAIN.includes(details.name),
  pathway: (details) => LandCategories.PATHWAY.includes(details.name),
  scryland: (details) => LandCategories.SCRY.includes(details.name),
  shadowland: (details) => LandCategories.SHADOW.includes(details.name),
  snarl: (details) => LandCategories.SHADOW.includes(details.name),
  shockland: (details) => LandCategories.SHOCK.includes(details.name),
  slowland: (details) => LandCategories.SLOW.includes(details.name),
  storageland: (details) => LandCategories.STORAGE.includes(details.name),
  triland: (details) => LandCategories.TRI.includes(details.name),
  tricycleland: (details) => LandCategories.TRIOME.includes(details.name),
  trikeland: (details) => LandCategories.TRIOME.includes(details.name),
  triome: (details) => LandCategories.TRIOME.includes(details.name),
  tangoland: (details) => LandCategories.TANGO.includes(details.name),
  battleland: (details) => LandCategories.TANGO.includes(details.name),
  surveilland: (details) => LandCategories.SURVEILLAND.includes(details.name),
  universesbeyond: isUniversesBeyond,
  ub: isUniversesBeyond,
  reserved: (details) => details.reserved,
  standard: (details) => details.printedInExpansion === true,
  supplemental: (details) => details.printedInExpansion === false,
  voucher: (_details, card) => !!(card && isVoucher(card)),
  custom: (_details, card) => !!(card && isCustomCard(card)),
  override: (_details, card) => !!(card && hasOverriddenAttributes(card)),
  overridden: (_details, card) => !!(card && hasOverriddenAttributes(card)),
  image: (_details, card) => !!(card && hasCustomImage(card)),
  imageurl: (_details, card) => !!(card && hasCustomFrontImage(card)),
  imagebackurl: (_details, card) => !!(card && hasCustomBackImage(card)),
  singleton: (_details, card) => !!card && cardQuantity(card) === 1,
};

// A card whose DB entry failed to resolve has `details === undefined`. The detectors
// above dereference `details` directly (e.g. `details.colors`), so a single unresolved
// card in a `is:...` filter would throw and blank the entire card list. Guard here so
// an unresolved card simply matches no category instead of crashing.
export const CARD_CATEGORY_DETECTORS: Record<string, (details: CardDetailsType, card?: Card) => boolean> =
  Object.fromEntries(
    Object.entries(RAW_CARD_CATEGORY_DETECTORS).map(([key, detector]) => [
      key,
      (details: CardDetailsType, card?: Card) => (details ? detector(details, card) : false),
    ]),
  );

export const CARD_CATEGORIES: string[] = Object.keys(CARD_CATEGORY_DETECTORS);

export const makeSubtitle = (cards: any[]): string => {
  const numCards = cards.length;
  const numLands = cards.filter((card) => /land/i.test(cardType(card))).length;
  const numNonlands = cards.filter((card) => !/land/i.test(cardType(card)) && !cardIsSpecialZoneType(card)).length;
  const numCreatures = cards.filter((card) => /creature/i.test(cardType(card))).length;
  const numNonCreatures = numNonlands - numCreatures;
  const numSpecial = cards.filter(cardIsSpecialZoneType).length;
  return (
    `${numCards} card${numCards === 1 ? '' : 's'}: ` +
    `${numLands} land${numLands === 1 ? '' : 's'}, ` +
    `${numNonlands} nonland: ` +
    `${numCreatures} creature${numCreatures === 1 ? '' : 's'}, ` +
    `${numNonCreatures} noncreature${numNonCreatures === 1 ? '' : 's'}` +
    `${numSpecial > 0 ? ` ${numSpecial} special${numSpecial === 1 ? '' : 's'}` : ''}`
  );
};

export function cmcColumn(card: Card): number {
  const cmc = cardCmc(card);
  // Round to half-integer then take ceiling to support Little Girl
  const cmcDoubleInt = Math.round(cmc * 2);
  let cmcInt = Math.round((cmcDoubleInt + (cmcDoubleInt % 2)) / 2);
  if (cmcInt < 0) {
    cmcInt = 0;
  }
  if (cmcInt > 7) {
    cmcInt = 7;
  }
  return cmcInt;
}

export function sortInto(card: Card, result: Card[][][]) {
  const typeLine = cardType(card).toLowerCase();
  const row = typeLine.includes('creature') ? 0 : 1;
  const column = cmcColumn(card);

  // Ensure the row exists
  if (!result[row]) {
    result[row] = new Array(8).fill(null).map(() => []);
  }

  // Ensure the column exists
  if (!result[row][column]) {
    result[row][column] = [];
  }

  if (result[row][column].length === 0) {
    result[row][column] = [card];
  } else {
    result[row][column].push(card);
  }
}

export function sortDeck(deck: (any | any[])[]): any[][] {
  const result = [new Array(8).fill(null).map(() => []), new Array(8).fill(null).map(() => [])];
  for (const item of deck) {
    if (Array.isArray(item)) {
      for (const card of item) {
        sortInto(card, result);
      }
    } else {
      sortInto(item, result);
    }
  }
  return result;
}

export const colorToColorClass: {
  [key in ColorCategory]: string;
} = {
  White: 'white',
  Blue: 'blue',
  Black: 'black',
  Red: 'red',
  Green: 'green',
  Colorless: 'colorless',
  Multicolored: 'multi',
  Hybrid: 'multi',
  Lands: 'lands',
};

export function getCardColorClass(card: Card): string {
  if (!card) {
    return 'colorless';
  }

  return colorToColorClass[cardColorIdentityCategory(card)];
}

// The highest-priority tag color that applies to a card, or undefined if none.
function getCardTagColor(tagColors: TagColor[], card: Card): string | null | undefined {
  const tagColor = tagColors?.find(({ tag }) => (card.tags || []).includes(tag));
  if (tagColor && tagColor.color && tagColor.color !== 'no-color' && tagColor.color !== 'None') {
    return tagColor.color;
  }
  return undefined;
}

export function getCardTagColorClass(tagColors: TagColor[], card: Card): string {
  const color = getCardTagColor(tagColors, card);
  // Custom hex colors can't use a predefined CSS class; they're applied via getCardTagColorStyle.
  if (color && !isTagHexColor(color)) {
    return `tag-color tag-${color}`;
  }
  return getCardColorClass(card);
}

// Inline background/text style for a card whose top-priority tag has a custom hex color.
// Returns undefined for named/absent colors, which are handled by getCardTagColorClass.
export function getCardTagColorStyle(
  tagColors: TagColor[],
  card: Card,
): { backgroundColor: string; color: string } | undefined {
  const color = getCardTagColor(tagColors, card);
  if (isTagHexColor(color)) {
    return { backgroundColor: color, color: getContrastingTextColor(color) };
  }
  return undefined;
}

export default {
  ART_SERIES_CARD_SUFFIX,
  cardTags,
  cardFinish,
  cardStatus,
  cardColorIdentity,
  cardCmc,
  cardId,
  cardType,
  cardRarity,
  cardAddedTime,
  cardImageUrl,
  cardNotes,
  cardColorCategory,
  cardCost,
  cardIsFullArt,
  cardPrice,
  cardFoilPrice,
  cardNormalPrice,
  cardSet,
  cardCollectorNumber,
  cardPromo,
  cardDigital,
  cardIsToken,
  cardBorderColor,
  isAlphaPrinting,
  cardName,
  cardNameLower,
  cardFullName,
  cardArtist,
  cardScryfallUri,
  cardOracleText,
  cardOracleId,
  cardLegalities,
  cardLegalIn,
  cardColors,
  cardLanguage,
  cardMtgoId,
  cardTcgplayerId,
  cardLoyalty,
  cardPower,
  cardToughness,
  cardImageSmall,
  cardImageNormal,
  cardArtCrop,
  cardImageFlip,
  cardTokens,
  cardDevotion,
  cardWordCount,
  cardQuantity,
  cardKeywords,
  cardOracleTags,
  cardArtTags,
  cardOracleTagsWithAliases,
  cardArtTagsWithAliases,
  cardFirstPrintYear,
  cardLayout,
  cardFaceOrientations,
  cardIsSpecialZoneType,
  cardElo,
  cardPopularity,
  cardCubeCount,
  cardPickCount,
  cardEdhrecRank,
  cardEdhrecSalt,
  COLOR_COMBINATIONS,
  convertFromLegacyCardColorCategory,
  normalizeName,
  encodeName,
  decodeName,
  cardsAreEquivalent,
  makeSubtitle,
  cmcColumn,
  sortInto,
  sortDeck,
  getCardColorClass,
  getCardTagColorClass,
  getCardTagColorStyle,
  cardWithBaseAttributes,
};
