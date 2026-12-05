import { createCard, createCardDetails } from '../../../server/test/test-utils/data';
import {
  cardKingdomBulkLink,
  getBulkManaPoolLink,
  getCardHoarderLink,
  getCardKingdomLink,
  getCardMarketLink,
  getManaPoolLink,
  getTCGLink,
  tcgplayerAffiliate,
} from '../../src/utils/Affiliate';

describe('TCGPlayer', () => {
  const affiliate = 'https://partner.tcgplayer.com/c/5760114/1830156/21018';
  const search = 'https://www.tcgplayer.com/search/magic/product?productLineName=magic&q=';

  it('should generate a valid link for a card with a TCGPlayer ID', () => {
    const card = createCard({ details: createCardDetails({ tcgplayer_id: '35427' }) });

    expect(getTCGLink(card)).toEqual(`${affiliate}?u=${encodeURIComponent('https://www.tcgplayer.com/product/35427')}`);
  });

  it('should generate a valid link for a card without a TCGPlayer ID', () => {
    const card = createCard({ details: createCardDetails({ name: 'Lightning Bolt' }) });

    expect(getTCGLink(card)).toEqual(`${affiliate}?u=${encodeURIComponent(`${search}Lightning%20Bolt`)}`);
  });

  it('should generate a valid link for a token', () => {
    const token = createCard({ details: createCardDetails({ name: 'Human Soldier', isToken: true }) });

    expect(getTCGLink(token)).toEqual(`${affiliate}?u=${encodeURIComponent(`${search}Human%20Soldier%20Token`)}`);
  });

  it('should keep the whole store link in u', () => {
    const card = createCard({ details: createCardDetails({ name: 'Smash & Grab' }) });
    const params = new URL(getTCGLink(card)).searchParams;

    expect([...params.keys()]).toEqual(['u']);
    expect(params.get('u')).toEqual(`${search}Smash%20%26%20Grab`);
  });

  it('should leave mass entry on the existing affiliate link', () => {
    expect(tcgplayerAffiliate).toEqual('https://tcgplayer.pxf.io/c/5760114/1830156/21018');
  });

  it('should generate handle no card details', () => {
    const card = createCard({ details: undefined });

    expect(getTCGLink(card)).toEqual('#');
  });
});

describe('CardMarket', () => {
  it('should generate a valid link for a card with a TCGPlayer ID', () => {
    const card = createCard({ details: createCardDetails({ name: 'Birds of Paradise', set_name: 'Seventh Edition' }) });

    expect(getCardMarketLink(card)).toEqual(
      'https://www.cardmarket.com/en/Magic/Products/Singles/Seventh-Edition/Birds-of-Paradise',
    );
  });
});

describe('ManaPool', () => {
  it('should generate a valid link for a card with a Mana Pool', () => {
    const card = createCard({
      details: createCardDetails({ name: 'Birds of Paradise', set: '6ED', collector_number: '217' }),
    });

    expect(getManaPoolLink(card)).toEqual('https://manapool.com/card/6ed/217/birds-of-paradise?ref=cubecobra');
  });

  it('should generate a valid link for a card with a Mana Pool, for a promo collector', () => {
    const card = createCard({
      details: createCardDetails({ name: 'Birds of Paradise', set: '7ed', collector_number: '231★' }),
    });

    expect(getManaPoolLink(card)).toEqual('https://manapool.com/card/7ed/231★/birds-of-paradise?ref=cubecobra');
  });

  it('should generate a valid link for a deck with a Mana Pool', () => {
    const cards = [
      createCard({
        details: createCardDetails({ name: 'Birds of Paradise', set: '7ed', collector_number: '231★' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Oko, Thief of Crowns', set: 'ELD', collector_number: '197' }),
      }),
    ];

    let cardDetails = '';
    cardDetails += `Birds of Paradise [7ed] 231★\n`;
    cardDetails += `Oko, Thief of Crowns [ELD] 197`;

    const encodedDeck = btoa(unescape(encodeURIComponent(cardDetails)));

    expect(getBulkManaPoolLink(cards)).toEqual(`https://manapool.com/add-deck?ref=cubecobra&deck=${encodedDeck}`);
  });
});

describe('Card Hoarder', () => {
  it('should link the printing by its MTGO id', () => {
    const card = createCard({ details: createCardDetails({ name: 'Delver of Secrets', mtgo_id: 135494 }) });

    expect(getCardHoarderLink(card)).toEqual(
      'https://www.cardhoarder.com/cards/135494?utm_source=cubecobra&utm_medium=card',
    );
  });

  it('should search by name for a printing not on MTGO', () => {
    const card = createCard({ details: createCardDetails({ name: 'Oko, Thief of Crowns', mtgo_id: 0 }) });
    const params = new URL(getCardHoarderLink(card)).searchParams;

    expect(getCardHoarderLink(card)).toMatch(/^https:\/\/www\.cardhoarder\.com\/cards\?/);
    expect(params.get('cardname')).toEqual('Oko, Thief of Crowns');
    expect(params.get('utm_source')).toEqual('cubecobra');
  });
});

describe('Card Kingdom', () => {
  it("should link the product page from Card Kingdom's pricelist", () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Lightning Bolt',
        set_name: 'Unlimited Edition',
        cardkingdom_path: 'mtg/unlimited/lightning-bolt',
      }),
    });

    expect(getCardKingdomLink(card)).toEqual(
      'https://www.cardkingdom.com/mtg/unlimited/lightning-bolt?partner=CubeCobra&utm_source=CubeCobra&utm_medium=affiliate&utm_campaign=CubeCobra',
    );
  });

  it('should search by name for a printing Card Kingdom does not list', () => {
    const card = createCard({
      details: createCardDetails({ name: 'Oko, Thief of Crowns', set_name: 'Throne of Eldraine' }),
    });

    expect(getCardKingdomLink(card)).toEqual(
      'https://www.cardkingdom.com/catalog/search?search=header&filter%5Bname%5D=Oko%2C%20Thief%20of%20Crowns&partner=CubeCobra&utm_source=CubeCobra&utm_medium=affiliate&utm_campaign=CubeCobra',
    );
  });

  it('should credit bulk orders to Cube Cobra', () => {
    expect(new URL(cardKingdomBulkLink).searchParams.get('partner')).toEqual('CubeCobra');
  });
});
