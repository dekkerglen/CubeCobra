import type { Pack } from './Draft';
import { ManaSymbol } from './Mana';

// Order is the display order of the Color Category sort.
export const COLOR_CATEGORIES = [
  'White',
  'Blue',
  'Black',
  'Red',
  'Green',
  'Hybrid',
  'Multicolored',
  'Colorless',
  'Lands',
] as const;
export type ColorCategory = (typeof COLOR_CATEGORIES)[number];

export const DefaultElo = 1200;

export const FINISHES = ['Non-foil', 'Foil', 'Etched', 'Alt-foil'] as const;
export type Finish = (typeof FINISHES)[number];

//Supported in the UI. Sort matching the advanced filter modal
export const SUPPORTED_FORMATS = [
  'Standard',
  'Pioneer',
  'Modern',
  'Legacy',
  'Vintage',
  'Brawl',
  'Historic',
  'Pauper',
  'Penny',
  'Commander',
  'Timeless',
  'Premodern',
];
export type LegalityFormats = (typeof SUPPORTED_FORMATS)[number];

export type Legality = 'legal' | 'not_legal' | 'banned' | 'restricted';

export const GAMES = ['paper', 'arena', 'mtgo'];
export type Game = (typeof GAMES)[number];

export interface CardDetails {
  scryfall_id: string;
  oracle_id: string;
  name: string;
  set: string;
  setIndex: number; //Index of the set code when all sets are sorted by release date. eg. Alpha = 0, M10 = 12. -1 means unknown
  collector_number: string;
  released_at: string;
  promo: boolean;
  reprint: boolean;
  digital: boolean;
  isToken: boolean;
  full_name: string;
  name_lower: string;
  artist: string;
  scryfall_uri: string;
  rarity: string;
  produced_mana?: ManaSymbol[];
  legalities: Record<LegalityFormats, Legality>; // An empty object, could be more specific if needed
  oracle_text: string;
  image_small?: string;
  image_normal?: string;
  art_crop?: string;
  image_flip?: string;
  cmc: number;
  type: string;
  colors: string[];
  color_identity: string[];
  colorcategory: ColorCategory;
  keywords: string[];
  // Scryfall Tagger tags (slugs), sourced from the public oracle-tags / art-tags bulk data.
  // oracle_tags are shared by all printings of an oracle_id; art_tags are per-illustration.
  oracle_tags?: string[];
  art_tags?: string[];
  // Slug forms of Tagger's aliases for the tags above (e.g. `graveyard-hate` for
  // `hate-graveyard`). Kept apart so only otag/atag searches see them, not tag lists or sorts.
  oracle_tag_aliases?: string[];
  art_tag_aliases?: string[];
  loyalty?: string;
  power?: string;
  toughness?: string;
  parsed_cost: string[];
  finishes: (Finish | string)[]; // string for backwards compatability
  promo_types?: string[];
  border_color: 'black' | 'white' | 'silver' | 'gold' | 'borderless';
  language: string;
  tcgplayer_id?: string;
  // Product page path relative to cardkingdom.com, from Card Kingdom's pricelist. Unset for
  // printings Card Kingdom doesn't list.
  cardkingdom_path?: string;
  mtgo_id: number;
  layout: string;
  full_art: boolean;
  error: boolean;
  games: Game[];
  gamesEverAvailable: Game[];
  reserved: boolean;
  prices: {
    usd?: number;
    eur?: number;
    usd_foil?: number;
    usd_etched?: number;
    tix?: number;
    ck?: number; // Cardkingdom price
    mp?: number; // Manapool price
    // Cheapest TCGplayer and Card Kingdom prices across every printing of this card, for
    // their bulk orders, which match by name. See update_cards.ts.
    usd_cheapest?: number;
    ck_cheapest?: number;
  };
  tokens: string[];
  // Oracle ids of the cards this card conjures by name (Alchemy). Unset for cards that conjure none.
  conjures?: string[];
  set_name: string;
  set_type?: string;
  firstPrintYear?: number;
  printedInExpansion?: boolean;
  // EDHREC data, keyed off oracle_id (shared by all printings) and imported from
  // EDHREC's public cardranks feed. edhrecRank is the overall popularity rank
  // (1 = most played); edhrecSalt is the community "salt" score. Left unset for
  // cards EDHREC doesn't track. See update_cards.ts.
  edhrecRank?: number;
  edhrecSalt?: number;

  // Computed values
  elo?: number;
  popularity?: number;
  cubeCount?: number;
  pickCount?: number;
  isExtra?: boolean;
  wordCount?: number;
  hasFlavorName?: boolean;
  // True for the single printing per oracle_id that best matches Scryfall's
  // "default" printing (standard frame, non-promo, current rules text).
  // Computed at card-ingest time. See update_cards.ts.
  isDefault?: boolean;
}

export const allFields = [
  'name',
  'oracle',
  'mv',
  'mana',
  'type',
  'set',
  'tag',
  'status',
  'finish',
  'price',
  'priceFoil',
  'priceEur',
  'priceTix',
  'elo',
  'power',
  'toughness',
  'loyalty',
  'rarity',
  'legality',
  'artist',
  'is',
  'color',
  'colorIdentity',
  'board',
  'otag',
  'atag',
  'edhrecRank',
  'edhrecSalt',
  'wordCount',
  'quantity',
] as const;

export type AllField = (typeof allFields)[number];

export const numFields = [
  'mv',
  'price',
  'priceFoil',
  'priceEur',
  'priceTix',
  'elo',
  'power',
  'toughness',
  'loyalty',
  'rarity',
  'legality',
  'edhrecRank',
  'edhrecSalt',
  'wordCount',
  'quantity',
] as const;

export type NumField = (typeof numFields)[number];

export function isNumField(field: string): field is NumField {
  return numFields.includes(field as NumField);
}

export const CARD_STATUSES = ['Not Owned', 'Ordered', 'Owned', 'Premium Owned', 'Proxied', 'Borrowed'] as const;

export const colorFields = ['color', 'colorIdentity'] as const;

export type ColorField = (typeof colorFields)[number];

export type CardStatus = (typeof CARD_STATUSES)[number];

export function isColorField(field: string): field is ColorField {
  return colorFields.includes(field as ColorField);
}

export type FilterValues = {
  [K in AllField]: K extends ColorField ? string[] : string;
} & {
  [K in `${AllField}Op`]: ':' | '=' | '!=' | '<>' | '<' | '<=' | '>' | '>=';
};

export type BoardType = string; // Board names are now fully dynamic

export type CubeCardChange = { index: number; oldCard: Card };
export type CubeCardRemove = CubeCardChange;
export type CubeCardSwap = CubeCardChange & { card: Card };
export type CubeCardEdit = CubeCardChange & { newCard: Card };

export type BoardChanges = {
  adds?: Card[];
  removes?: CubeCardRemove[];
  swaps?: CubeCardSwap[];
  edits?: CubeCardEdit[];
};

export interface Changes {
  version?: number;
  [boardName: string]: BoardChanges | number | undefined; // Support flexible boards
}

export function isBoardChanges(value: unknown): value is BoardChanges {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const BasicLands = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Waste'] as const;
export type BasicLand = (typeof BasicLands)[number];

export enum PrintingPreference {
  RECENT = 'recent',
  FIRST = 'first',
  CHEAPEST = 'cheapest',
  // Scryfall's "default" printing: the most normal representation of a card
  // (standard frame, non-promo, up-to-date rules text).
  DEFAULT = 'default',
}
export const DefaultPrintingPreference = PrintingPreference.DEFAULT;

// Cube.defaultPrinting is persisted as a bare string, so narrow it before use.
export const isPrintingPreference = (value: unknown): value is PrintingPreference =>
  Object.values(PrintingPreference).includes(value as PrintingPreference);

/**
 * A card contained within a Voucher. When a voucher is drafted,
 * these cards are added to the player's picks instead of the voucher itself.
 */
export interface VoucherCard {
  cardID: string;
  imgUrl?: string;
  imgBackUrl?: string;
  colors?: Exclude<ManaSymbol, 'C'>[];
  colorCategory?: ColorCategory;
  finish?: Finish | string;
  status?: string;
  cmc?: string | number;
  type_line?: string;
  rarity?: string;
  notes?: string;
  tags?: string[];
  custom_name?: string;
  details?: CardDetails;
}

export default interface Card {
  index?: number;
  board?: BoardType;
  // Number of copies of this card in the same board as this card, counted by oracle identity —
  // by name only for cards without an oracle ID (custom cards, vouchers). Cards staged for
  // removal are not counted.
  // Stamped in the client cube list before filtering; not persisted.
  quantity?: number;
  markedForDelete?: boolean;
  editIndex?: number;
  removeIndex?: number;
  imgUrl?: string;
  imgBackUrl?: string;
  cardID: string;
  colors?: Exclude<ManaSymbol, 'C'>[];
  colorCategory?: ColorCategory;
  tags?: string[];
  finish?: Finish | string; //string for backwards compatability in case data ever got weird
  status?: string;
  cmc?: string | number;
  type_line?: string;
  rarity?: string;
  addedTmsp?: string;
  notes?: string;
  details?: CardDetails;
  asfan?: number;
  custom_name?: string;
  voucher_cards?: VoucherCard[];
  voucher_card_indices?: number[];
  // Lore Seeker only: the pack it opens when added to a draft. Unset means a pack like
  // the one it was drafted from. Uses the draft format pack shape (slots and steps).
  lore_seeker_pack?: Pack;
}
