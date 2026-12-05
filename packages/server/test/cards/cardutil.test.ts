import {
  cardBulkPrice,
  cardBulkPriceCardKingdom,
  cardFaceToggleLabel,
  cardFullName,
  cardName,
  cardNameLower,
  CARD_CATEGORY_DETECTORS,
  isAlphaPrinting,
  isManaFixingLand,
} from '@utils/cardutil';

import { createCard, createCardDetails } from '../test-utils/data';

describe('cardName', () => {
  it('returns the card name from details', () => {
    const card = createCard({ details: createCardDetails({ name: 'Lightning Bolt' }) });
    expect(cardName(card)).toBe('Lightning Bolt');
  });

  it('returns custom_name for custom cards', () => {
    const card = createCard({
      cardID: 'custom-card',
      custom_name: 'My Custom Card',
      details: createCardDetails({ name: 'Fallback Name' }),
    });
    expect(cardName(card)).toBe('My Custom Card');
  });

  it('returns details name for custom-card if custom_name is not set', () => {
    const card = createCard({
      cardID: 'custom-card',
      details: createCardDetails({ name: 'Fallback Name' }),
    });
    expect(cardName(card)).toBe('Fallback Name');
  });

  it('returns empty string if no name is present', () => {
    const card = createCard({ details: createCardDetails({ name: undefined }) });
    expect(cardName(card)).toBe('');
  });
});

describe('cardNameLower', () => {
  it('returns the lowercased card name from details', () => {
    const card = createCard({ details: createCardDetails({ name_lower: 'lightning bolt' }) });
    expect(cardNameLower(card)).toBe('lightning bolt');
  });

  it('returns lowercased custom_name for custom cards', () => {
    const card = createCard({
      cardID: 'custom-card',
      custom_name: 'My Custom Card',
      details: createCardDetails({ name_lower: 'fallback name' }),
    });
    expect(cardNameLower(card)).toBe('my custom card');
  });

  it('returns details name_lower for custom-card if custom_name is not set', () => {
    const card = createCard({
      cardID: 'custom-card',
      details: createCardDetails({ name_lower: 'fallback name' }),
    });
    expect(cardNameLower(card)).toBe('fallback name');
  });

  it('returns empty string if no name_lower is present', () => {
    const card = createCard({ details: createCardDetails({ name_lower: undefined }) });
    expect(cardNameLower(card)).toBe('');
  });
});

describe('cardFullName', () => {
  it('returns the full_name from details', () => {
    const card = createCard({ details: createCardDetails({ full_name: 'Lightning Bolt [SET-123]' }) });
    expect(cardFullName(card)).toBe('Lightning Bolt [SET-123]');
  });

  it('returns custom full name for custom cards', () => {
    const card = createCard({
      cardID: 'custom-card',
      custom_name: 'My Custom Card',
      details: createCardDetails({ full_name: 'Fallback Full Name [CST-001]', set: 'CST', collector_number: '001' }),
    });
    expect(cardFullName(card)).toBe('My Custom Card [CST-001]');
  });

  it('returns details.full_name for custom-card if custom_name is not set', () => {
    const card = createCard({
      cardID: 'custom-card',
      details: createCardDetails({ full_name: 'Fallback Full Name [CST-005]', set: 'CST', collector_number: '005' }),
    });
    expect(cardFullName(card)).toBe('Fallback Full Name [CST-005]');
  });

  it('returns empty string if no full_name is present', () => {
    const card = createCard({ details: createCardDetails({ full_name: undefined }) });
    expect(cardFullName(card)).toBe('');
  });
});

describe('isManaFixingLand', () => {
  const land = (overrides: Partial<Parameters<typeof createCardDetails>[0]>) =>
    createCardDetails({ type: 'Land', oracle_text: '', produced_mana: [], ...overrides });

  it('flags multi-color producers (shocks, triomes, City of Brass)', () => {
    expect(isManaFixingLand(land({ name: 'Steam Vents', produced_mana: ['U', 'R'] }))).toBe(true);
    expect(isManaFixingLand(land({ name: 'Raugrin Triome', produced_mana: ['U', 'R', 'W'] }))).toBe(true);
    expect(isManaFixingLand(land({ name: 'Mana Confluence', produced_mana: ['W', 'U', 'B', 'R', 'G'] }))).toBe(true);
  });

  it('flags traditional fetches via search/library/basic-land-type', () => {
    expect(
      isManaFixingLand(
        land({
          name: 'Scalding Tarn',
          oracle_text: '{T}, Pay 1 life, Sacrifice this land: Search your library for an Island or Mountain card.',
        }),
      ),
    ).toBe(true);
  });

  it('flags generic basic-land fetches (Evolving Wilds, Fabled Passage)', () => {
    expect(
      isManaFixingLand(
        land({
          name: 'Evolving Wilds',
          oracle_text:
            '{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.',
        }),
      ),
    ).toBe(true);
  });

  it('flags multi-basic-type fetches (Krosan Verge)', () => {
    expect(
      isManaFixingLand(
        land({
          name: 'Krosan Verge',
          oracle_text: '{4}, {T}, Sacrifice Krosan Verge: Search your library for a Forest card and a Plains card.',
        }),
      ),
    ).toBe(true);
  });

  it('does not flag utility lands without search text', () => {
    expect(
      isManaFixingLand(
        land({
          name: 'Wasteland',
          oracle_text: '{T}: Add {C}.\n{T}, Sacrifice Wasteland: Destroy target nonbasic land.',
          produced_mana: ['C'],
        }),
      ),
    ).toBe(false);
    expect(
      isManaFixingLand(
        land({
          name: "Mishra's Factory",
          type: 'Land',
          oracle_text: "{T}: Add {C}. {1}: Mishra's Factory becomes a 2/2 Assembly-Worker artifact creature.",
          produced_mana: ['C'],
        }),
      ),
    ).toBe(false);
  });

  it('does not flag basic lands', () => {
    expect(
      isManaFixingLand(
        land({
          name: 'Plains',
          type: 'Basic Land — Plains',
          produced_mana: ['W'],
        }),
      ),
    ).toBe(false);
  });

  it('does not flag non-land cards even if their oracle text matches', () => {
    expect(
      isManaFixingLand(
        createCardDetails({
          name: 'Path to Exile',
          type: 'Instant',
          oracle_text: 'Exile target creature. Its controller may search their library for a basic land card.',
        }),
      ),
    ).toBe(false);
  });
});

describe('cardFaceToggleLabel', () => {
  it('names the transform layout, the only one that turns into its other side in play', () => {
    expect(cardFaceToggleLabel('transform')).toBe('Transform');
  });

  it.each([['modal_dfc'], ['double_faced_token'], ['reversible_card']])(
    'avoids claiming %s transforms, since it has two faces but never does',
    (layout) => {
      expect(cardFaceToggleLabel(layout)).toBe('Turn Over');
    },
  );

  it('stays neutral for the flip layout, which is a different thing entirely', () => {
    // Kamigawa-style flip cards rotate 180 degrees and carry no second image, so
    // borrowing "Flip" for this button would name a mechanic the button does not drive.
    expect(cardFaceToggleLabel('flip')).toBe('Turn Over');
  });

  it.each([[''], [undefined]])('falls back to the neutral label for %p', (layout) => {
    expect(cardFaceToggleLabel(layout)).toBe('Turn Over');
  });
});

describe('isAlphaPrinting', () => {
  it('identifies Alpha printings, which are cut with rounder corners than later sets', () => {
    expect(isAlphaPrinting(createCard({ details: createCardDetails({ set: 'lea' }) }))).toBe(true);
  });

  it('matches the set code regardless of case', () => {
    expect(isAlphaPrinting(createCard({ details: createCardDetails({ set: 'LEA' }) }))).toBe(true);
  });

  it('does not match Beta, Unlimited, or the Alpha-styled 30th Anniversary reprints', () => {
    for (const set of ['leb', '2ed', '30a']) {
      expect(isAlphaPrinting(createCard({ details: createCardDetails({ set }) }))).toBe(false);
    }
  });

  it('is false when the printing carries no set', () => {
    expect(isAlphaPrinting({ cardID: 'x' } as any)).toBe(false);
  });
});

describe('gold and hybrid categories', () => {
  // parsed_cost is stored lowercase, reversed, with '/' turned into '-'.
  const details = (colors: string[], parsed_cost: string[]) => createCardDetails({ colors, parsed_cost });

  it('treats a hybrid pip whose colors are already required as gold, e.g. {R}{R/W}{W}', () => {
    const card = details(['R', 'W'], ['w', 'r-w', 'r']);
    expect(CARD_CATEGORY_DETECTORS.gold!(card)).toBe(true);
    // is:hybrid follows Scryfall and matches any hybrid symbol, so this card is both.
    expect(CARD_CATEGORY_DETECTORS.hybrid!(card)).toBe(true);
  });

  it('counts monocolored and Phyrexian hybrid as hybrid but not plain Phyrexian, as Scryfall does', () => {
    expect(CARD_CATEGORY_DETECTORS.hybrid!(details(['W'], ['2-w', '2-w', '2-w']))).toBe(true);
    expect(CARD_CATEGORY_DETECTORS.hybrid!(details(['G', 'W'], ['w', 'g-w-p', 'g', '1']))).toBe(true);
    expect(CARD_CATEGORY_DETECTORS.hybrid!(details(['W'], ['w-p', '1']))).toBe(false);
  });

  it('keeps a hybrid pip that adds a choice of color as hybrid, e.g. {R}{U}{W/B}', () => {
    const card = details(['W', 'U', 'B', 'R'], ['w-b', 'u', 'r']);
    expect(CARD_CATEGORY_DETECTORS.hybrid!(card)).toBe(true);
    expect(CARD_CATEGORY_DETECTORS.gold!(card)).toBe(false);
  });

  it('keeps a hybrid pip with only one of its colors required as hybrid, e.g. {R}{R/W}', () => {
    const card = details(['R', 'W'], ['r-w', 'r']);
    expect(CARD_CATEGORY_DETECTORS.hybrid!(card)).toBe(true);
    expect(CARD_CATEGORY_DETECTORS.gold!(card)).toBe(false);
  });

  it('checks each half of a split card on its own, e.g. {G/W}{G/W} // {4}{G}{W}', () => {
    const card = details(['G', 'W'], ['g-w', 'g-w', 'split', '4', 'g', 'w']);
    expect(CARD_CATEGORY_DETECTORS.hybrid!(card)).toBe(true);
    expect(CARD_CATEGORY_DETECTORS.gold!(card)).toBe(false);
  });
});

describe('bulk prices', () => {
  it("uses the cheapest printing's price when the catalog has one", () => {
    const card = createCard({
      details: createCardDetails({ prices: { usd: 5, usd_cheapest: 1, ck: 6, ck_cheapest: 2 } }),
    });
    expect(cardBulkPrice(card)).toEqual(1);
    expect(cardBulkPriceCardKingdom(card)).toEqual(2);
  });

  it("falls back to this printing's price", () => {
    const card = createCard({ details: createCardDetails({ prices: { usd: 5, ck: 6 } }) });
    expect(cardBulkPrice(card)).toEqual(5);
    expect(cardBulkPriceCardKingdom(card)).toEqual(6);
  });
});
