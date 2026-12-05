import { ART_SERIES_CARD_SUFFIX } from '@utils/cardutil';
import { CardDetails, Game, Legality, LegalityFormats, SUPPORTED_FORMATS } from '@utils/datatypes/Card';

//Add formats to pull into card details, before making them ready in the UI
export const SUPPORTED_SCRYFALL_FORMATS = [...SUPPORTED_FORMATS];
export type ScryfallLegalityFormats = (typeof SUPPORTED_SCRYFALL_FORMATS)[number];

export interface ScryfallCardFace {
  artist?: string;
  artist_id?: string;
  cmc?: number;
  colors?: string[];
  flavor_text?: string;
  illustration_id?: string;
  image_uris?: {
    small: string;
    normal: string;
    art_crop: string;
  };
  layout?: string;
  loyalty?: string;
  mana_cost: string;
  name: string;
  printed_name?: string;
  object: 'card_face';
  oracle_id?: string;
  oracle_text?: string;
  power?: string;
  toughness?: string;
  type_line?: string;
}

export interface ScryfallCard {
  id: string;
  name: string;
  printed_name?: string;
  flavor_name?: string;
  lang: string;
  set: string;
  collector_number: string;
  set_name: string;
  released_at: string;
  reprint: boolean;
  border_color: string;
  promo: boolean;
  promo_types: string[];
  digital: boolean;
  finishes: string[];
  prices: {
    usd: string | null;
    usd_foil: string | null;
    usd_etched: string | null;
    eur: string | null;
    tix: string | null;
  };
  image_uris: {
    small: string;
    normal: string;
    art_crop: string;
  };
  card_faces?: ScryfallCardFace[];
  loyalty?: string;
  power?: string;
  toughness?: string;
  type_line: string;
  oracle_text: string;
  mana_cost: string;
  cmc: number;
  colors: string[];
  color_identity: string[];
  keywords: string[];
  produced_mana: string[];
  legalities: Record<LegalityFormats, Legality>;
  layout: string;
  rarity: string;
  artist: string;
  scryfall_uri: string;
  mtgo_id: number;
  textless: boolean;
  tcgplayer_id: string;
  oracle_id: string;
  full_art: boolean;
  flavor_text: string;
  frame_effects: string[];
  frame: string;
  card_back_id: string;
  artist_id: string;
  illustration_id: string;
  content_warning: boolean;
  variation: boolean;
  games?: Game[];
  reserved: boolean;
  preview: {
    source: string;
    source_uri: string;
    previewed_at: string;
  };
  related_uris: {
    gatherer: string;
    tcgplayer_decks: string;
    edhrec: string;
    mtgtop8: string;
  };
  all_parts: {
    object: string;
    id: string;
    component: string;
    name: string;
    type_line: string;
    uri: string;
  }[];
  object: 'card';
}

//See https://scryfall.com/docs/api/sets/all and https://scryfall.com/docs/api/sets
export interface ScryfallSet {
  object: 'set';
  id: string;
  code: string;
  name: string;
  set_type: string;
  uri: string;
  scryfall_uri: string;
  search_uri: string;
  released_at?: string; //YYYY-MM-DD format
  card_count: number;
  parent_set_code?: string;
  digital: boolean;
  nonfoil_only: boolean;
  foil_only: boolean;
  icon_svg_uri: string;
  mtgo_code?: string;
  arena_code?: string;
  tcgplayer_id?: number;
  block_code?: string;
  block?: string;
  printed_size?: number;
}

const ALLOWED_PRINTED_LANGUAGES = ['en'];

export function convertName(card: ScryfallCard, preflipped: boolean) {
  const isAllowedPrintedLanguage = ALLOWED_PRINTED_LANGUAGES.includes(card.lang);

  // Prefer flavor_name if present, then follow the existing logic
  let str: string;
  if (card.flavor_name) {
    str = card.flavor_name;
  } else {
    const nameField = isAllowedPrintedLanguage ? 'printed_name' : 'name';
    str = card[nameField] || card.name;
  }

  const faces = card?.card_faces || [];

  //In src/jobs/update_cards.ts preflipped cards have their faces reduced to just the backside face
  if (preflipped) {
    // For preflipped cards, check face flavor_name first, then follow existing logic
    const face = faces[0];
    if (face) {
      if (card.flavor_name) {
        // If card has flavor_name, use it even for preflipped
        str = card.flavor_name;
      } else {
        const nameField = isAllowedPrintedLanguage ? 'printed_name' : 'name';
        str = face[nameField] || face.name;
      }
    }
  } else if (card.layout !== 'split' && faces.length > 1) {
    // NOTE: we want split cards to include both names
    // but other double face to use the first name
    // For multi-face cards, prefer card-level flavor_name, then face name
    if (!card.flavor_name) {
      const face = faces[0];
      if (face) {
        const nameField = isAllowedPrintedLanguage ? 'printed_name' : 'name';
        str = face[nameField] || face.name;
      }
    }
  }

  //Trim the card name here before potentially adding art series suffix.
  //Important the first or second name was extracted
  str = str.trim();

  if (card.layout === 'art_series') {
    str = `${str} ${ART_SERIES_CARD_SUFFIX}`;
  }

  return str;
}

// A printing's Card Kingdom price in dollars, whether any copy is in stock, and its product
// page path relative to cardkingdom.com (e.g. "mtg/4th-edition/abomination").
export interface CardKingdomListing {
  price: number;
  inStock: boolean;
  path: string;
}

const CARD_KINGDOM_CONDITIONS = ['nm', 'ex', 'vg', 'g'];

// Prices a printing at the cheapest condition Card Kingdom has in stock, since their deck builder
// accepts every condition by default, falling back to the near mint list price when none is.
export const toCardKingdomListing = (card: any): CardKingdomListing => {
  const inStock = CARD_KINGDOM_CONDITIONS.filter((condition) => card.condition_values?.[`${condition}_qty`] > 0).map(
    (condition) => parseFloat(card.condition_values[`${condition}_price`]),
  );
  return {
    price: inStock.length > 0 ? Math.min(...inStock) : parseFloat(card.price_retail),
    inStock: inStock.length > 0,
    path: card.url,
  };
};

// Printings a by-name order can be filled with: paper, English, and not memorabilia (oversized
// cards, gold-bordered World Championship decks).
const fillableByName = (card: CardDetails): boolean =>
  !card.digital && card.language === 'en' && card.set_type !== 'memorabilia';

const cheapest = (prices: (number | undefined)[]): number | undefined => {
  const known = prices.filter((price): price is number => typeof price === 'number');
  return known.length > 0 ? Math.min(...known) : undefined;
};

// TCGplayer's mass entry and Card Kingdom's deck builder fill each card name with its cheapest copy.
// Card Kingdom's builder fills from stock, so its out-of-stock printings count only when no
// printing of the card is in stock.
export const cheapestPrices = (
  printings: CardDetails[],
  ckListings: Record<string, CardKingdomListing>,
): { usd?: number; ck?: number } => {
  const fillable = printings.filter(fillableByName);
  const inStock = fillable.filter((card) => ckListings[card.scryfall_id]?.inStock);
  return {
    usd: cheapest(fillable.map((card) => card.prices.usd ?? card.prices.usd_foil ?? card.prices.usd_etched)),
    ck: cheapest((inStock.length > 0 ? inStock : fillable).map((card) => card.prices.ck)),
  };
};
