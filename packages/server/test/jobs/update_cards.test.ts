import {
  CardKingdomListing,
  cheapestPrices,
  convertName,
  ScryfallCard,
  ScryfallCardFace,
  toCardKingdomListing,
} from '@jobs/utils/update_cards';
import { ART_SERIES_CARD_SUFFIX } from '@utils/cardutil';
import { CardDetails } from '@utils/datatypes/Card';

import { createCardDetails } from '../test-utils/data';

const createCardFace = (name: string): ScryfallCardFace => {
  return {
    object: 'card_face',
    name,
  } as ScryfallCardFace;
};

//TODO: Expand as more tests are added
const createScryfallCard = (name: string, layout: string, cardFaces?: Partial<ScryfallCardFace>[]): ScryfallCard => {
  return {
    name,
    layout,
    card_faces: cardFaces || [],
  } as ScryfallCard;
};
//Art cards use the same name on both sides
const islandArtCard = createScryfallCard('Island // Island', 'art_series', [
  createCardFace('Island'),
  createCardFace('Island'),
]);

describe('convertName', () => {
  it('Plain card name', async () => {
    const card = createScryfallCard('Hypnotic Siren', 'normal');
    const result = convertName(card, false);
    expect(result).toEqual('Hypnotic Siren');
  });

  it('Trims whitespace', async () => {
    const card = createScryfallCard('    Hypnotic Siren   ', 'normal');
    const result = convertName(card, false);
    expect(result).toEqual('Hypnotic Siren');
  });

  it('Backside of transforming card', async () => {
    const card = createScryfallCard('Ajani, Nacatl Pariah // Ajani, Nacatl Avenger', 'transform', [
      createCardFace('Ajani, Nacatl Pariah'),
      createCardFace('Ajani, Nacatl Avenger'),
    ]);

    const result = convertName(card, false);
    expect(result).toEqual('Ajani, Nacatl Pariah');
  });

  it('Backside of transforming card', async () => {
    const card = createScryfallCard('Ajani, Nacatl Pariah // Ajani, Nacatl Avenger', 'transform', [
      createCardFace('Ajani, Nacatl Avenger'),
    ]);
    const result = convertName(card, true);
    expect(result).toEqual('Ajani, Nacatl Avenger');
  });

  it('Split card is always full name', async () => {
    const card = createScryfallCard('Alive // Well', 'split', [createCardFace('Alive'), createCardFace('Well')]);
    const result = convertName(card, false);
    expect(result).toEqual('Alive // Well');
  });

  it('Frontside of art series card', async () => {
    const result = convertName(islandArtCard, false);
    expect(result).toEqual(`Island ${ART_SERIES_CARD_SUFFIX}`);
  });

  it('Backside of art series card', async () => {
    const result = convertName(islandArtCard, true);
    expect(result).toEqual(`Island ${ART_SERIES_CARD_SUFFIX}`);
  });

  it('Art series Room card, with double names', async () => {
    const card = createScryfallCard('Mirror Room // Fractured Realm // Mirror Room // Fractured Realm', 'art_series', [
      createCardFace('Mirror Room // Fractured Realm'),
      createCardFace('Mirror Room // Fractured Realm'),
    ]);
    const result = convertName(card, true);
    expect(result).toEqual(`Mirror Room // Fractured Realm ${ART_SERIES_CARD_SUFFIX}`);
  });

  it('Card with single slash is a regular name', async () => {
    const card = createScryfallCard('Summon: Choco/Mog', 'normal');
    const result = convertName(card, false);
    expect(result).toEqual(`Summon: Choco/Mog`);
  });

  it('Card with double slash that does not have multiple faces', async () => {
    const card = createScryfallCard('SP//dr, Piloted by Peni', 'normal');
    const result = convertName(card, false);
    expect(result).toEqual(`SP//dr, Piloted by Peni`);
  });

  it('Non-english printed names arent used', async () => {
    const card = createScryfallCard('Silvan Library', 'normal');
    card.printed_name = 'Biblioteca silvana';
    card.lang = 'es';
    const result = convertName(card, false);
    expect(result).toEqual(`Silvan Library`);
  });

  it('Non-english printed names arent used, multiple faces', async () => {
    const face = createCardFace('Aclazotz, Deepest Betrayal');
    face.printed_name = '最深の裏切り、アクロゾズ';

    const face2 = createCardFace('Temple of the Dead');
    face2.printed_name = '死者の神殿';

    const card = createScryfallCard('Aclazotz, Deepest Betrayal // Temple of the Dead', 'transform', [face, face2]);
    card.lang = 'jp';
    const result = convertName(card, false);
    expect(result).toEqual(`Aclazotz, Deepest Betrayal`);

    //Backsides are only passed the back face
    const backCard = createScryfallCard('Aclazotz, Deepest Betrayal // Temple of the Dead', 'transform', [face2]);
    card.lang = 'jp';

    const backResult = convertName(backCard, true);
    expect(backResult).toEqual(`Temple of the Dead`);
  });

  it('Phyrexian language isnt real', async () => {
    const card = createScryfallCard('Phyrexian Arena', 'normal');
    card.printed_name = '|fyrs,CebDZFst.';
    card.lang = 'ph';
    const result = convertName(card, false);
    expect(result).toEqual(`Phyrexian Arena`);
  });

  it('Neither is Quenya (Elvish)', async () => {
    const card = createScryfallCard('Sol ring', 'normal');
    card.printed_name = ' ';
    card.lang = 'qya';
    const result = convertName(card, false);
    expect(result).toEqual(`Sol ring`);
  });

  it('Phyrexian language isnt real, card face edition', async () => {
    const face = createCardFace('Mental mistep');
    face.printed_name = '|Vgu$e&yl,tFRErt.';

    const face2 = createCardFace('Mental mistep2');
    face2.printed_name = '|Vgu$e&yl,tFRErt2.';

    const card = createScryfallCard('Phyrexian Arena', 'normal', [face, face2]);
    card.printed_name = '|fyrs,CebDZFst.';
    card.lang = 'ph';
    const result = convertName(card, false);
    expect(result).toEqual(`Mental mistep`);
  });
});

const cardKingdomRow = (quantities: { nm: number; ex: number; vg: number; g: number }) => ({
  url: 'mtg/2010-core-set/lightning-bolt',
  price_retail: '2.49',
  condition_values: {
    nm_price: '2.49',
    nm_qty: quantities.nm,
    ex_price: '1.99',
    ex_qty: quantities.ex,
    vg_price: '1.74',
    vg_qty: quantities.vg,
    g_price: '1.25',
    g_qty: quantities.g,
  },
});

describe('toCardKingdomListing', () => {
  it('prices at the cheapest condition in stock', () => {
    expect(toCardKingdomListing(cardKingdomRow({ nm: 20, ex: 17, vg: 19, g: 0 }))).toEqual({
      price: 1.74,
      inStock: true,
      path: 'mtg/2010-core-set/lightning-bolt',
    });
  });

  it('falls back to the near mint list price when nothing is in stock', () => {
    expect(toCardKingdomListing(cardKingdomRow({ nm: 0, ex: 0, vg: 0, g: 0 }))).toEqual({
      price: 2.49,
      inStock: false,
      path: 'mtg/2010-core-set/lightning-bolt',
    });
  });
});

describe('cheapestPrices', () => {
  const printing = (prices: CardDetails['prices'], overrides: Partial<CardDetails> = {}) =>
    createCardDetails({ language: 'en', prices, ...overrides });
  const listing = (card: CardDetails, inStock: boolean): Record<string, CardKingdomListing> => ({
    [card.scryfall_id]: { price: card.prices.ck!, inStock, path: '' },
  });

  it('takes the cheapest printing for each vendor', () => {
    const a = printing({ usd: 3, ck: 2 });
    const b = printing({ usd: 1, ck: 4 });
    expect(cheapestPrices([a, b], { ...listing(a, true), ...listing(b, true) })).toEqual({ usd: 1, ck: 2 });
  });

  it('uses the foil price for a printing with no non-foil price', () => {
    expect(cheapestPrices([printing({ usd_foil: 5 }), printing({ usd: 7 })], {})).toEqual({ usd: 5, ck: undefined });
  });

  it('skips Card Kingdom printings that are out of stock', () => {
    const outOfStock = printing({ ck: 1 });
    const inStock = printing({ ck: 3 });
    expect(
      cheapestPrices([outOfStock, inStock], { ...listing(outOfStock, false), ...listing(inStock, true) }).ck,
    ).toEqual(3);
  });

  it('uses out-of-stock Card Kingdom printings when none are in stock', () => {
    const a = printing({ ck: 1 });
    const b = printing({ ck: 3 });
    expect(cheapestPrices([a, b], { ...listing(a, false), ...listing(b, false) }).ck).toEqual(1);
  });

  it('ignores digital, non-English, and memorabilia printings', () => {
    const paper = printing({ usd: 10 });
    const others = [
      printing({ usd: 1 }, { digital: true }),
      printing({ usd: 1 }, { language: 'ja' }),
      printing({ usd: 1 }, { set_type: 'memorabilia' }),
    ];
    expect(cheapestPrices([paper, ...others], {}).usd).toEqual(10);
  });
});
