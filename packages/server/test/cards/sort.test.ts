import { cardName } from '@utils/cardutil';
import Card from '@utils/datatypes/Card';
import {
  CARD_TYPES,
  cardGetLabels,
  getLabelsRaw,
  sortDeep,
  sortForDownload,
  SortFunctionsOnDetails,
  sortGroupsOrdered,
} from '@utils/sorting/Sort';

import {
  createCard,
  createCardDetails,
  createCardFromDetails,
  createCustomCard,
  createCustomCardDetails,
} from '../test-utils/data';

const mapToCardNames = (sorted: Card[]) => {
  return sorted.map((c) => c.details?.name);
};

const sortWithoutGrouping = (cards: Card[], sort: string) => {
  //Must pass true for showOther because the first sort is undefined
  return sortForDownload(cards, 'Unsorted', 'Unsorted', 'Unsorted', sort, true);
};

const assertGroupOrdering = (groups: [string, Card[]][], expectedSetOrder: string[]) => {
  const setNames = groups.map((g) => g[0]);
  expect(setNames).toEqual(expectedSetOrder);
};

const assertCardOrdering = (groups: [string, Card[]][], expectedCardsOrder: string[]) => {
  const cards = groups.map((g) => g[1]);
  expect(cards.flatMap((g) => g.map((c) => cardName(c)))).toEqual(expectedCardsOrder);
};

describe('Sorting Collector Numbers', () => {
  const SORT = 'Collector number';

  /* This is not an exhaustive list of non-standard collector numbers, but various examples to illustrate
   * how collector numbers are not simple numbers.
   */
  const EXAMPLE_NON_STANDARD_COLLECTOR_NUMBERS = {
    PLANESWALKER_CHAMPIONSHIP_PROMO_CN: '2024-03', //eg. https://scryfall.com/search?as=grid&order=name&q=%28game%3Apaper%29+set%3Apwcs
    SET_PROMOS: '49p', //eg. https://scryfall.com/search?as=grid&order=name&q=%28game%3Apaper%29+set%3Apblb
    MAGIC_ONLINE_THEME_DECKS: 'B14', //eg. https://scryfall.com/sets/td0?as=grid&order=set
    UNKNOWN_EVENT: 'UA03a', //eg. https://scryfall.com/search?as=grid&order=name&q=%28game%3Apaper%29+set%3Ada1
    CARD_ART_VARIANTS: '10a', //eg. https://scryfall.com/card/fem/10a/icatian-moneychanger
    WORLD_CHAMPIONSHIP_DECKS: 'ap100', //eg. https://scryfall.com/search?as=grid&order=name&q=%28game%3Apaper%29+set%3Awc04
    PROMO_CARD_VARIANT: '75★', //eg. https://scryfall.com/card/pths/75%E2%98%85/abhorrent-overlord
    STARTER_CARD_VARIANT: '101†', //eg. https://scryfall.com/card/aer/101%E2%80%A0/wrangle
    THE_LIST: 'SHM-150', //eg. https://scryfall.com/search?as=grid&order=name&q=%28game%3Apaper%29+set%3Aplst
    MAGIC_ONLINE_PROMO: '95299', //eg. https://scryfall.com/search?order=set&q=set%3Aprm+year%3A2025&unique=prints
  };

  it('Sorting by collector number should be numeric-like', async () => {
    const cards = [
      createCard({
        details: createCardDetails({ name: 'Card 1', collector_number: '10' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 2', collector_number: '5' }),
      }),
    ];

    const sorted = sortWithoutGrouping(cards, SORT);

    expect(mapToCardNames(sorted)).toEqual(['Card 2', 'Card 1']);
  });

  /* List cards collector numbers are in the form of SET-NUMBER, eg C14-145 or SHM-150
   */
  it('Sorting by collector number should be numeric-like, for list cards in the same set', async () => {
    const cards = [
      createCard({
        details: createCardDetails({ name: 'Card 1', collector_number: 'SHM-47' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 2', collector_number: 'SHM-150' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 3', collector_number: 'SHM-5' }),
      }),
    ];

    const sorted = sortWithoutGrouping(cards, SORT);

    expect(mapToCardNames(sorted)).toEqual(['Card 3', 'Card 1', 'Card 2']);
  });

  it('Sorting by collector number with card variants', async () => {
    const cards = [
      createCard({
        details: createCardDetails({ name: 'Card 1', collector_number: '75' }),
      }),
      createCard({
        details: createCardDetails({
          name: 'Card 2',
          collector_number: EXAMPLE_NON_STANDARD_COLLECTOR_NUMBERS.STARTER_CARD_VARIANT,
        }),
      }),
      createCard({
        details: createCardDetails({
          name: 'Card 3',
          collector_number: EXAMPLE_NON_STANDARD_COLLECTOR_NUMBERS.PROMO_CARD_VARIANT,
        }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 4', collector_number: '101' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 5', collector_number: '101★' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 6', collector_number: '75b' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 7', collector_number: '75a' }),
      }),
    ];

    const sorted = sortWithoutGrouping(cards, SORT);

    expect(mapToCardNames(sorted)).toEqual(['Card 1', 'Card 7', 'Card 6', 'Card 3', 'Card 4', 'Card 2', 'Card 5']);
  });

  it('Sorting by collector number for List cards (dash separated to be exact)', async () => {
    const cards = [
      createCard({
        details: createCardDetails({
          name: 'Card 1',
          collector_number: EXAMPLE_NON_STANDARD_COLLECTOR_NUMBERS.THE_LIST,
        }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 2', collector_number: 'SHM-20' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 3', collector_number: 'SHM-188' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 4', collector_number: 'ORI-38' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 5', collector_number: 'TMP-304' }),
      }),
      //Will be last because 2024 has more characters than any 3 letter set symbol
      createCard({
        details: createCardDetails({
          name: 'Card 6',
          collector_number: EXAMPLE_NON_STANDARD_COLLECTOR_NUMBERS.PLANESWALKER_CHAMPIONSHIP_PROMO_CN,
        }),
      }),
      createCard({
        details: createCardDetails({ name: 'Card 7', collector_number: '8ED-72' }),
      }),
    ];

    const sorted = sortWithoutGrouping(cards, SORT);

    expect(mapToCardNames(sorted)).toEqual(['Card 7', 'Card 4', 'Card 2', 'Card 1', 'Card 3', 'Card 5', 'Card 6']);
  });

  it('Sorting by collector number with many non-standard numbers', async () => {
    const cards = [
      createCard({
        details: createCardDetails({
          name: 'Card 1',
          collector_number: EXAMPLE_NON_STANDARD_COLLECTOR_NUMBERS.MAGIC_ONLINE_PROMO,
        }),
      }),
      createCard({
        details: createCardDetails({
          name: 'Card 2',
          collector_number: EXAMPLE_NON_STANDARD_COLLECTOR_NUMBERS.WORLD_CHAMPIONSHIP_DECKS,
        }),
      }),
      createCard({
        details: createCardDetails({
          name: 'Card 3',
          collector_number: EXAMPLE_NON_STANDARD_COLLECTOR_NUMBERS.UNKNOWN_EVENT,
        }),
      }),
      createCard({
        details: createCardDetails({
          name: 'Card 4',
          collector_number: EXAMPLE_NON_STANDARD_COLLECTOR_NUMBERS.MAGIC_ONLINE_THEME_DECKS,
        }),
      }),
      createCard({
        details: createCardDetails({
          name: 'Card 5',
          collector_number: EXAMPLE_NON_STANDARD_COLLECTOR_NUMBERS.PLANESWALKER_CHAMPIONSHIP_PROMO_CN,
        }),
      }),
      createCard({
        details: createCardDetails({
          name: 'Card 6',
          collector_number: '42',
        }),
      }),
    ];

    const sorted = sortWithoutGrouping(cards, SORT);

    expect(mapToCardNames(sorted)).toEqual(['Card 6', 'Card 4', 'Card 5', 'Card 3', 'Card 1', 'Card 2']);
  });
});

describe('Sorting by Word Count', () => {
  const SORT = 'Approximate Word Count';

  it('Should sort cards if `wordCount` is already populated', () => {
    const cards = [
      createCard({
        details: createCardDetails({ name: 'Medium Card', oracle_text: 'A B C D E F', wordCount: 6 }),
      }),
      createCard({
        details: createCardDetails({ name: 'Short Card', oracle_text: 'A B C D E', wordCount: 5 }),
      }),
      createCard({
        details: createCardDetails({ name: 'Long Card', oracle_text: 'A B C D E F G', wordCount: 7 }),
      }),
    ];

    const sorted = sortWithoutGrouping(cards, SORT);

    expect(mapToCardNames(sorted)).toEqual(['Short Card', 'Medium Card', 'Long Card']);
  });

  it('Should populate `wordCount` and sort by it', () => {
    const cards = [
      createCard({
        details: createCardDetails({ name: 'Medium Card', oracle_text: 'A B C D E F' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Short Card', oracle_text: 'A B C D E' }),
      }),
      createCard({
        details: createCardDetails({ name: 'Long Card', oracle_text: 'A B C D E F G' }),
      }),
    ];

    const sorted = sortWithoutGrouping(cards, SORT);

    expect(mapToCardNames(sorted)).toEqual(['Short Card', 'Medium Card', 'Long Card']);
    expect(sorted[0]?.details?.wordCount).toBe(5);
    expect(sorted[1]?.details?.wordCount).toBe(6);
    expect(sorted[2]?.details?.wordCount).toBe(7);
  });
});

describe('Grouping by Word Count', () => {
  const sort = 'Approximate Word Count';

  it('Should group cards by word count', () => {
    const cards = [
      createCard({
        details: createCardDetails({ name: 'Isamaru, Hound of Konda', oracle_text: '' }),
      }),
      createCard({
        details: createCardDetails({
          name: 'Lightning Bolt',
          oracle_text: 'Lightning Bolt deals 3 damage to any target.',
        }),
      }),
      createCard({
        details: createCardDetails({ name: 'Dance of the Dead', wordCount: 107 }),
      }),
    ];

    const labels = getLabelsRaw(cards, sort, false);

    expect(labels).toEqual(['0', '5+', '100+']);
  });
});

/* Ideally would use sortDeep to get the cards grouped into buckets to test a larger amount of the sorting code, but
 * had trouble with Typescript extracting the DeepSorted contents to be able to expect on them.
 * See priceBuckets constant in src/client/utils/Sort.ts for the groupings
 */
describe('Grouping by Price USD', () => {
  const SORT = 'Price USD';

  it('Has USD price for grouping', async () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Card 1',
        prices: {
          usd: 4.23,
        },
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['$4 - $4.99']);
  });

  it('Has USD foil price for grouping', async () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Card 1',
        prices: {
          usd_foil: 23.11,
        },
      }),
    });

    const labels = cardGetLabels(card, 'Price USD Foil', true);

    expect(labels).toEqual(['$20 - $24.99']);
  });

  it('Has USD price for grouping, with foil fallback', async () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Card 1',
        prices: {
          usd_foil: 999.11,
        },
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['>= $100']);
  });

  it('Has USD price for grouping, with etched fallback', async () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Card 1',
        prices: {
          usd_etched: 66.6,
        },
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['$50 - $74.99']);
  });

  it('Foil fallback has precedence over etched', async () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Card 1',
        prices: {
          usd_foil: 123.11,
          usd_etched: 66.6,
        },
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['>= $100']);
  });

  it('No USD price available for grouping', async () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Card 1',
        prices: {
          eur: 23.11,
        },
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['No Price Available']);
  });
});

describe('Grouping by Price USD Foil', () => {
  const SORT = 'Price USD Foil';

  it('Has USD foil price for grouping', async () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Card 1',
        prices: {
          usd_foil: 4.23,
        },
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['$4 - $4.99']);
  });

  it('Has USD price for grouping, with regular fallback', async () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Card 1',
        prices: {
          usd: 23.11,
        },
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['$20 - $24.99']);
  });

  it('Has USD foil price for grouping, with etched fallback', async () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Card 1',
        prices: {
          usd_etched: 66.6,
        },
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['$50 - $74.99']);
  });

  it('Etched fallback has precedence over usd', async () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Card 1',
        prices: {
          usd_etched: 99.2,
          usd: 33.1,
        },
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['$75 - $99.99']);
  });

  it('No USD foil price available for grouping', async () => {
    const card = createCard({
      details: createCardDetails({
        name: 'Card 1',
        prices: {
          eur: 23.11,
        },
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['No Price Available']);
  });
});

const allowedTypeSeparators = ['-', '–', '—'];

//Subtypes can be anything, so we will validate both the card's labels and the raw labels across multiple cards
describe('Grouping by Subtype', () => {
  const SORT = 'Subtype';

  it('Card has type_line but no subtype', async () => {
    const card = createCard({
      type_line: 'Sorcery',
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);
    expect(labels).toEqual([' Other ']);

    const rawLabels = getLabelsRaw([card], SORT, true);
    expect(rawLabels).toEqual([' Other ']);
  });

  it('Card has type_line with subtype', async () => {
    const card = createCard({
      type_line: 'Sorcery - Arcane',
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    //For card labels, ' Other ' is only added if no labels were found for the card
    const labels = cardGetLabels(card, SORT, true);
    expect(labels).toEqual(['Arcane']);

    //For raw labels, ' Other ' gets added when the flag is set regardless of if other labels were found
    const rawLabels = getLabelsRaw([card], SORT, true);
    expect(rawLabels).toEqual(['Arcane', ' Other ']);
  });

  it('Card has type_line with multiple subtypes', async () => {
    const card = createCard({
      type_line: 'Creature - Mouse Lord',
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    //Card labels don't have to be sorted
    const labels = cardGetLabels(card, SORT, true);
    expect(labels).toEqual(['Mouse', 'Lord']);

    //Raw labels are sorted since these are used for grouping
    const rawLabels = getLabelsRaw([card], SORT, true);
    expect(rawLabels).toEqual(['Lord', 'Mouse', ' Other ']);
  });

  it('Falls back to card type', async () => {
    const card = createCard({
      type_line: undefined,
      details: createCardDetails({
        type: 'Instant - Arcane',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);
    expect(labels).toEqual(['Arcane']);

    const rawLabels = getLabelsRaw([card], SORT, true);
    expect(rawLabels).toEqual(['Arcane', ' Other ']);
  });

  it('Handles separator but no types after', async () => {
    const card = createCard({
      type_line: undefined,
      details: createCardDetails({
        type: 'Instant - ',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);
    expect(labels).toEqual([' Other ']);

    const rawLabels = getLabelsRaw([card], SORT, true);
    expect(rawLabels).toEqual([' Other ']);
  });

  it('Handles custom cards', async () => {
    const card = createCustomCard('Darth Vader', {
      type_line: 'Sith - Tatooine Lord ',
    });

    const labels = cardGetLabels(card, SORT, true);
    expect(labels).toEqual(['Tatooine', 'Lord']);

    const rawLabels = getLabelsRaw([card], SORT, true);
    expect(rawLabels).toEqual(['Lord', 'Tatooine', ' Other ']);
  });

  it('Handles "Time Lord" as a type that is two words long', async () => {
    //https://scryfall.com/card/who/8/missy
    const card = createCard({
      type_line: undefined,
      details: createCardDetails({
        type: 'Creature - Time Lord Rogue',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);
    expect(labels).toEqual(['Time Lord', 'Rogue']);

    const rawLabels = getLabelsRaw([card], SORT, true);
    expect(rawLabels).toEqual(['Rogue', 'Time Lord', ' Other ']);
  });

  it.each(allowedTypeSeparators)(`Handles separator character (%s)`, async (separator) => {
    const card = createCard({
      type_line: `Creature ${separator} Tiger`,
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);
    expect(labels).toEqual(['Tiger']);

    const rawLabels = getLabelsRaw([card], SORT, true);
    expect(rawLabels).toEqual(['Tiger', ' Other ']);
  });

  it('Raw labels are a SORTED set of subtypes across multiple cards', async () => {
    const cards = [
      createCard({
        type_line: 'Creature - Mouse Lord',
        details: createCardDetails({
          type: 'Instant',
        }),
      }),
      createCard({
        type_line: 'Creature - Zombie Lord',
        details: createCardDetails({
          type: 'Instant',
        }),
      }),
      createCard({
        type_line: 'Creature - Phyrexian     Scout    Soldier',
        details: createCardDetails({
          type: 'Instant',
        }),
      }),
    ];

    const rawLabels = getLabelsRaw(cards, SORT, false);
    expect(rawLabels.sort()).toEqual(['Lord', 'Mouse', 'Phyrexian', 'Scout', 'Soldier', 'Zombie'].sort());
  });

  it('Subtypes sort alphabetically, across multiples ', async () => {
    const cards = [
      createCardFromDetails({
        name: 'Card 1',
        type: 'Creature - Human Priest',
      }),
      createCardFromDetails({
        name: 'Card 2',
        type: 'Creature - Elf Advisor',
      }),
      createCardFromDetails({
        name: 'Card 3',
        type: 'Creature - Dwarf Noble Assassin',
      }),
      createCardFromDetails({
        name: 'Card 4',
        type: 'Creature - Insect',
      }),
      createCardFromDetails({
        name: 'Card 5',
        type: 'Creature - Golem',
      }),
      createCardFromDetails({
        name: 'Card 6',
        type: 'Creature - Dwarf Warrior',
      }),
    ];

    const groups = sortGroupsOrdered(cards, SORT, true);
    assertGroupOrdering(groups, [
      'Advisor',
      'Assassin',
      'Dwarf',
      'Elf',
      'Golem',
      'Human',
      'Insect',
      'Noble',
      'Priest',
      'Warrior',
    ]);

    //A card is part of each group of subtypes
    assertCardOrdering(groups, [
      'Card 2',
      'Card 3',
      'Card 3',
      'Card 6',
      'Card 2',
      'Card 5',
      'Card 1',
      'Card 4',
      'Card 3',
      'Card 1',
      'Card 6',
    ]);
  });
});

//Supertypes are fixed so checking getRawLabels is not intesting
describe('Grouping by Supertype', () => {
  const SORT = 'Supertype';

  it('Card has type_line but no supertype', async () => {
    const card = createCard({
      type_line: 'Sorcery',
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual([' Other ']);
  });

  it('Card has type_line and supertype', async () => {
    const card = createCard({
      type_line: 'Legendary Sorcery',
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['Legendary']);
  });

  it('Card has type_line with multiple supertypes', async () => {
    const card = createCard({
      type_line: 'Legendary Snow Sorcery - Arcane',
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['Legendary', 'Snow']);
  });

  it('Card has type_line but unknown supertype', async () => {
    const card = createCard({
      type_line: 'Miracle Sorcery',
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual([' Other ']);
  });

  it('Falls back to card type', async () => {
    const card = createCard({
      type_line: undefined,
      details: createCardDetails({
        type: 'Host Creature - Octopus',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['Host']);
  });

  it('Handles separator but no super types', async () => {
    const card = createCard({
      type_line: undefined,
      details: createCardDetails({
        type: '- Octopus',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual([' Other ']);
  });

  it('Custom cards do not have custom supertypes', async () => {
    const card = createCustomCard('Darth Vader', {
      type_line: 'Immortal Sith - Tatooine Lord ',
    });

    const labels = cardGetLabels(card, SORT, true);
    expect(labels).toEqual([' Other ']);
  });

  it('Custom cards can have MTG supertypes', async () => {
    const card = createCustomCard('Darth Vader', {
      type_line: 'Legendary Sith - Tatooine Lord ',
    });

    const labels = cardGetLabels(card, SORT, true);
    expect(labels).toEqual(['Legendary']);
  });

  it.each(allowedTypeSeparators)(`Handles separator character (%s)`, async (separator) => {
    const card = createCard({
      type_line: `Basic ${separator} Forest`,
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['Basic']);
  });
});

//Types are fixed so checking getRawLabels is not intesting
describe('Grouping by type', () => {
  const SORT = 'Type';

  it('Card has type_line and type', async () => {
    const card = createCard({
      type_line: 'Legendary Sorcery',
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['Sorcery']);
  });

  it('Card has type_line with multiple types', async () => {
    const card = createCard({
      type_line: 'Artifact Planeswalker',
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['Artifact', 'Planeswalker']);
  });

  it('Card has type_line but unknown type', async () => {
    const card = createCard({
      type_line: 'Miracle',
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['Miracle']);
  });

  it('Falls back to card type', async () => {
    const card = createCard({
      type_line: undefined,
      details: createCardDetails({
        type: 'Host Creature - Octopus',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['Creature']);
  });

  it('Handles separator but no types', async () => {
    const card = createCard({
      type_line: undefined,
      details: createCardDetails({
        type: '- Octopus',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual([' Other ']);
  });

  it('Handles custom cards', async () => {
    const card = createCustomCard('Darth Vader', {
      type_line: 'Sith Lord - Human Cyborg',
    });

    const labels = cardGetLabels(card, SORT, true);
    expect(labels).toEqual(['Sith', 'Lord']);

    const rawLabels = getLabelsRaw([card], SORT, true);
    expect(rawLabels).toEqual(['Lord', 'Sith', ' Other ']);
  });

  it.each(allowedTypeSeparators)(`Handles separator character (%s)`, async (separator) => {
    const card = createCard({
      type_line: `Land ${separator} - Gate`,
      details: createCardDetails({
        type: 'Instant',
      }),
    });

    const labels = cardGetLabels(card, SORT, true);

    expect(labels).toEqual(['Land']);
  });
});

describe('Grouping by Type (Primary)', () => {
  const SORT = 'Type (Primary)';

  it('Single-typed card produces one label', () => {
    const card = createCard({
      type_line: 'Instant',
      details: createCardDetails({ type: 'Instant' }),
    });
    expect(cardGetLabels(card, SORT, true)).toEqual(['Instant']);
  });

  it('Multi-typed card picks the highest-priority MTG type (Creature over Artifact)', () => {
    const card = createCard({
      type_line: 'Legendary Artifact Creature',
      details: createCardDetails({ type: 'Legendary Artifact Creature' }),
    });
    expect(cardGetLabels(card, SORT, true)).toEqual(['Creature']);
  });

  it('Land Creature is Creature, not Land', () => {
    const card = createCard({
      type_line: 'Land Creature',
      details: createCardDetails({ type: 'Land Creature' }),
    });
    expect(cardGetLabels(card, SORT, true)).toEqual(['Creature']);
  });

  it('Artifact Planeswalker picks Planeswalker (earlier CARD_TYPES rank than Artifact)', () => {
    const card = createCard({
      type_line: 'Artifact Planeswalker',
      details: createCardDetails({ type: 'Artifact Planeswalker' }),
    });
    expect(cardGetLabels(card, SORT, true)).toEqual(['Planeswalker']);
  });

  it('Contraption override still yields Contraption alone', () => {
    const card = createCard({
      type_line: 'Artifact Contraption',
      details: createCardDetails({ type: 'Artifact Contraption' }),
    });
    expect(cardGetLabels(card, SORT, true)).toEqual(['Contraption']);
  });

  it('Plane override still yields Plane alone', () => {
    const card = createCard({
      type_line: 'Plane - Dominaria',
      details: createCardDetails({ type: 'Plane - Dominaria' }),
    });
    expect(cardGetLabels(card, SORT, true)).toEqual(['Plane']);
  });

  it('Mixed MTG and custom types prefers the MTG type', () => {
    const card = createCard({
      type_line: 'Creature Miracle',
      details: createCardDetails({ type: 'Creature Miracle' }),
    });
    expect(cardGetLabels(card, SORT, true)).toEqual(['Creature']);
  });

  it('Custom-only types fall back to first alphabetical', () => {
    const card = createCard({
      type_line: 'Sith Lord - Human Cyborg',
      details: createCardDetails({ type: 'Sith Lord - Human Cyborg' }),
    });
    expect(cardGetLabels(card, SORT, true)).toEqual(['Lord']);
  });

  it('Sums across groups equal the total (no card in two buckets)', () => {
    const cards = [
      createCard({
        type_line: 'Legendary Artifact Creature',
        details: createCardDetails({ type: 'Legendary Artifact Creature' }),
      }),
      createCard({ type_line: 'Artifact', details: createCardDetails({ type: 'Artifact' }) }),
      createCard({ type_line: 'Instant', details: createCardDetails({ type: 'Instant' }) }),
    ];
    const total = cards.reduce((sum, c) => sum + cardGetLabels(c, SORT, false).length, 0);
    expect(total).toBe(cards.length);
  });
});

describe('Grouping by Set (Release Date)', () => {
  const SORT = 'Set (Release Date)';

  const assertGroupOrdering = (groups: [string, Card[]][], expectedSetOrder: string[]) => {
    const setNames = groups.map((g) => g[0]);
    expect(setNames).toEqual(expectedSetOrder);
  };

  const assertCardOrdering = (groups: [string, Card[]][], expectedCardsOrder: string[]) => {
    const cards = groups.map((g) => g[1]);
    expect(cards.flatMap((g) => g.map((c) => c.details?.name))).toEqual(expectedCardsOrder);
  };

  //setIndex defines the release date ordering
  it('Cards grouped by the set release date', async () => {
    const cards = [
      createCardFromDetails({
        name: 'Card 1',
        set: 'LEA',
        setIndex: 0,
      }),
      createCardFromDetails({
        name: 'Card 2',
        set: 'LEB',
        setIndex: 1,
      }),
      createCardFromDetails({
        name: 'Card 3',
        set: 'TDM',
        setIndex: 999,
      }),
      createCardFromDetails({
        name: 'Card 4',
        set: 'M15',
        setIndex: 60,
      }),
      createCardFromDetails({
        name: 'Card 5',
        set: 'TDM',
        setIndex: 999,
      }),
      createCardFromDetails({
        name: 'Card 6',
        set: 'ARB',
        setIndex: 53,
      }),
    ];

    const groups = sortGroupsOrdered(cards, SORT, true);
    assertGroupOrdering(groups, ['LEA', 'LEB', 'ARB', 'M15', 'TDM']);
    assertCardOrdering(groups, ['Card 1', 'Card 2', 'Card 6', 'Card 4', 'Card 3', 'Card 5']);
  });

  it('Negative indices are fine', async () => {
    const cards = [
      createCardFromDetails({
        name: 'Card 2',
        set: 'BLB',
        setIndex: 800,
      }),
      createCardFromDetails({
        name: 'Card 3',
        set: 'RNA',
        setIndex: 700,
      }),
      createCardFromDetails({
        name: 'Card 4',
        set: 'MSK',
        setIndex: 60,
      }),
      createCardFromDetails({
        name: 'Card 5',
        set: 'MRD',
        setIndex: 999,
      }),
      createCardFromDetails({
        name: 'Card infinity',
        set: 'RGPHD',
        setIndex: -1,
      }),
    ];

    const groups = sortGroupsOrdered(cards, SORT, true);
    assertGroupOrdering(groups, ['RGPHD', 'MSK', 'RNA', 'BLB', 'MRD']);
    assertCardOrdering(groups, ['Card infinity', 'Card 4', 'Card 3', 'Card 2', 'Card 5']);
  });

  // A card's setIndex can drift out of sync when its cached details predate a
  // catalog rebuild, producing two cards with the same set but different indices.
  it('Same set with different setIndex values still yields one group', async () => {
    const cards = [
      createCardFromDetails({ name: 'Card A', set: 'MOM', setIndex: 500 }),
      createCardFromDetails({ name: 'Card B', set: 'MOM', setIndex: 502 }),
      createCardFromDetails({ name: 'Card C', set: 'LEA', setIndex: 0 }),
    ];

    const groups = sortGroupsOrdered(cards, SORT, true);
    assertGroupOrdering(groups, ['LEA', 'MOM']);
    assertCardOrdering(groups, ['Card C', 'Card A', 'Card B']);
  });
});

//The ordering here is by set code alphanumeric
describe('Grouping by Set', () => {
  const SORT = 'Set';

  it('Cards grouped by the set code', async () => {
    const cards = [
      createCardFromDetails({
        name: 'Card 1',
        set: 'LEA',
        setIndex: 0,
      }),
      createCardFromDetails({
        name: 'Card 2',
        set: 'LEB',
        setIndex: 1,
      }),
      createCardFromDetails({
        name: 'Card 3',
        set: 'TDM',
        setIndex: 999,
      }),
      createCardFromDetails({
        name: 'Card 4',
        set: 'M15',
        setIndex: 60,
      }),
      createCardFromDetails({
        name: 'Card 5',
        set: 'TDM',
        setIndex: 999,
      }),
      createCardFromDetails({
        name: 'Card 6',
        set: 'ARB',
        setIndex: 53,
      }),
    ];

    const groups = sortGroupsOrdered(cards, SORT, true);
    assertGroupOrdering(groups, ['ARB', 'LEA', 'LEB', 'M15', 'TDM']);
    assertCardOrdering(groups, ['Card 6', 'Card 1', 'Card 2', 'Card 4', 'Card 3', 'Card 5']);
  });
});

describe('Grouping by Types-Multicolor', () => {
  const SORT = 'Types-Multicolor';

  it('Cards of one or less colours are grouped by type, then by multi-colour groupings', async () => {
    const cards = [
      createCardFromDetails({
        name: 'Card 1',
        type: 'Instant - Arcane',
        color_identity: ['B'],
      }),
      createCardFromDetails({
        name: 'Card 2',
        type: 'Creature - Human Wizard',
        color_identity: ['W'],
      }),
      createCardFromDetails({
        name: 'Card 3',
        type: 'Creature - Orc Archer',
        color_identity: ['R', 'G'],
      }),
      createCardFromDetails({
        name: 'Card 4',
        type: 'Battle - Siege',
        color_identity: ['U', 'B', 'R'],
      }),
      createCardFromDetails({
        name: 'Card 5',
        type: 'Artifact - Construct',
        color_identity: [],
      }),
    ];

    const groups = sortGroupsOrdered(cards, SORT, true);
    assertGroupOrdering(groups, ['Creature', 'Instant', 'Artifact', 'Gruul', 'Grixis']);
    assertCardOrdering(groups, ['Card 2', 'Card 1', 'Card 5', 'Card 3', 'Card 4']);
  });

  it('Cards with multiple types and one or less colours, are grouped based on the last type', async () => {
    const cards = [
      createCardFromDetails({
        name: 'Card 1',
        type: 'Basic Land - Mountain',
        color_identity: [],
      }),
      createCardFromDetails({
        name: 'Card 2',
        type: 'Land Creature — Forest Dryad',
        color_identity: ['G'],
      }),
      createCardFromDetails({
        name: 'Card 3',
        type: 'Artifact Creature',
        color_identity: ['B'],
      }),
    ];

    const groups = sortGroupsOrdered(cards, SORT, true);
    assertGroupOrdering(groups, ['Creature', 'Land']);
    //Order within groups is not really important here, sortDeep with multiple sorts is where that really matters
    assertCardOrdering(groups, ['Card 2', 'Card 3', 'Card 1']);
  });

  it('Custom card types are grouped just before other', async () => {
    const cards = [
      createCustomCard('Card 1', {
        type_line: 'Familiar - Dohicky',
        colors: ['B'],
      }),
      createCardFromDetails({
        name: 'Card 2',
        type: 'Creature - Human Wizard',
        color_identity: ['W'],
      }),
      createCustomCard('Card 3', {
        type_line: 'Hieress - Human',
        colors: ['U', 'B'],
      }),
    ];

    const groups = sortGroupsOrdered(cards, SORT, true);
    assertGroupOrdering(groups, ['Creature', 'Dimir', 'Familiar']);
    assertCardOrdering(groups, ['Card 2', 'Card 3', 'Card 1']);
  });
});

describe('Grouping by Color Category', () => {
  const SORT = 'Color Category';

  it('Labels list Hybrid and Multicolored before Colorless', () => {
    expect(getLabelsRaw(null, SORT, false)).toEqual([
      'White',
      'Blue',
      'Black',
      'Red',
      'Green',
      'Hybrid',
      'Multicolored',
      'Colorless',
      'Lands',
    ]);
  });

  it('Groups Multicolored cards before Colorless cards', () => {
    const cards = [
      createCardFromDetails({ name: 'Card 1', type: 'Artifact', color_identity: [] }),
      createCardFromDetails({ name: 'Card 2', type: 'Creature', color_identity: ['R', 'G'] }),
      createCardFromDetails({ name: 'Card 3', type: 'Instant', color_identity: ['U'] }),
    ];

    const groups = sortGroupsOrdered(cards, SORT, true);
    assertGroupOrdering(groups, ['Blue', 'Multicolored', 'Colorless']);
  });
});

// A cube card's `colors` field is its color identity (adding a card copies Scryfall's
// color_identity into it), so sorts about a card's actual color must not read it.
const createStompingGround = () =>
  createCard({
    colors: ['R', 'G'],
    details: createCardDetails({
      name: 'Stomping Ground',
      type: 'Land — Mountain Forest',
      colors: [],
      color_identity: ['R', 'G'],
      parsed_cost: [],
    }),
  });

describe('Grouping by Color', () => {
  const SORT = 'Color';

  it('Puts a land with a colored identity in Colorless', () => {
    expect(cardGetLabels(createStompingGround(), SORT)).toEqual(['Colorless']);
  });

  it('Uses the printed colors rather than the color identity', () => {
    // A red card with a {G} ability in its rules text
    const card = createCard({
      colors: ['R', 'G'],
      details: createCardDetails({ colors: ['R'], color_identity: ['R', 'G'], parsed_cost: ['1', 'r'] }),
    });
    expect(cardGetLabels(card, SORT)).toEqual(['Red']);
  });

  it('Lists every color of a multicolored card', () => {
    const card = createCard({
      colors: ['W', 'R'],
      details: createCardDetails({ colors: ['W', 'R'], color_identity: ['W', 'R'], parsed_cost: ['r', 'w'] }),
    });
    expect(cardGetLabels(card, SORT)).toEqual(['White', 'Red']);
  });

  it('Uses the override for custom cards, which have no printing', () => {
    expect(cardGetLabels(createCustomCard('Homebrew', { colors: ['U'] }), SORT)).toEqual(['Blue']);
  });
});

describe('Grouping by Manacost Type', () => {
  const SORT = 'Manacost Type';

  it('Does not call a land with a colored identity Gold', () => {
    expect(cardGetLabels(createStompingGround(), SORT)).toEqual([]);
  });

  it('Still calls a multicolored mana cost Gold', () => {
    const card = createCard({
      colors: ['W', 'R'],
      details: createCardDetails({ colors: ['W', 'R'], color_identity: ['W', 'R'], parsed_cost: ['r', 'w'] }),
    });
    expect(cardGetLabels(card, SORT)).toEqual(['Gold']);
  });
});

describe('Grouping by Types', () => {
  const SORT = 'Type';

  it('Types are sorted by MTG order', async () => {
    //Create random order of cards using these types
    const randomizedCardTypes = [...CARD_TYPES].sort(() => Math.random() - 0.5);

    const cards = randomizedCardTypes.map((type, idx) => {
      return createCardFromDetails({
        name: `Card ${idx}`,
        type,
      });
    });

    const groups = sortGroupsOrdered(cards, SORT, false);
    //Will be sorted by our expected MTG order (skipping other)
    assertGroupOrdering(groups, CARD_TYPES);
  });

  it('MTG types come before custom types', async () => {
    const cards = [
      createCardFromDetails({
        name: `Card 1`,
        type: 'Instant - Arcane',
      }),
      createCustomCard('Card 2', {
        type_line: 'Familiar - Dohicky',
      }),
      createCardFromDetails({
        name: 'Card 3',
        type: 'Creature - Human Wizard',
      }),
      createCustomCard('Card 4', {
        type_line: 'Hieress - Human',
      }),
    ];

    const groups = sortGroupsOrdered(cards, SORT, false);
    assertGroupOrdering(groups, ['Creature', 'Instant', 'Familiar', 'Hieress']);
    assertCardOrdering(groups, ['Card 3', 'Card 1', 'Card 2', 'Card 4']);
  });
});

describe('Alphabetical tiebreak for ordered sorts', () => {
  it('Breaks ties on mana value by name', async () => {
    const cards = [
      createCardFromDetails({ name: 'Zealous Conscripts', cmc: 5 }),
      createCardFromDetails({ name: 'Ancient Tomb', cmc: 2 }),
      createCardFromDetails({ name: 'Birds of Paradise', cmc: 5 }),
      createCardFromDetails({ name: 'Arbor Elf', cmc: 5 }),
    ];

    expect(mapToCardNames(sortWithoutGrouping(cards, 'Mana Value'))).toEqual([
      'Ancient Tomb',
      'Arbor Elf',
      'Birds of Paradise',
      'Zealous Conscripts',
    ]);
  });

  it('Produces the same order regardless of input order', async () => {
    const names = ['Opt', 'Ponder', 'Preordain', 'Brainstorm'];
    const build = (order: string[]) => order.map((name) => createCardFromDetails({ name, cmc: 1 }));

    const forwards = mapToCardNames(sortWithoutGrouping(build(names), 'Mana Value'));
    const backwards = mapToCardNames(sortWithoutGrouping(build([...names].reverse()), 'Mana Value'));

    expect(forwards).toEqual(['Brainstorm', 'Opt', 'Ponder', 'Preordain']);
    expect(backwards).toEqual(forwards);
  });

  it('Breaks ties on elo by name', async () => {
    const cards = [
      createCardFromDetails({ name: 'Zurgo Bellstriker', elo: 1500 }),
      createCardFromDetails({ name: 'Thalia, Guardian of Thraben', elo: 1500 }),
      createCardFromDetails({ name: 'Llanowar Elves', elo: 1700 }),
    ];

    expect(mapToCardNames(sortWithoutGrouping(cards, 'Elo'))).toEqual([
      'Thalia, Guardian of Thraben',
      'Zurgo Bellstriker',
      'Llanowar Elves',
    ]);
  });

  it('Leaves the Alphabetical sort unchanged', async () => {
    const cards = [
      createCardFromDetails({ name: 'Zealous Conscripts', cmc: 5 }),
      createCardFromDetails({ name: 'Ancient Tomb', cmc: 2 }),
      createCardFromDetails({ name: 'Birds of Paradise', cmc: 5 }),
    ];

    expect(mapToCardNames(sortWithoutGrouping(cards, 'Alphabetical'))).toEqual([
      'Ancient Tomb',
      'Birds of Paradise',
      'Zealous Conscripts',
    ]);
  });

  it('Keeps cards that share a name', async () => {
    const cards = [
      createCardFromDetails({ name: 'Lightning Bolt', cmc: 1 }),
      createCardFromDetails({ name: 'Ancestral Recall', cmc: 1 }),
      createCardFromDetails({ name: 'Lightning Bolt', cmc: 1 }),
    ];

    expect(mapToCardNames(sortWithoutGrouping(cards, 'Mana Value'))).toEqual([
      'Ancestral Recall',
      'Lightning Bolt',
      'Lightning Bolt',
    ]);
  });

  it('Breaks ties on the custom name for custom cards', async () => {
    const cards = [createCustomCard('Zeta Proxy', { cmc: 3 }), createCustomCard('Alpha Proxy', { cmc: 3 })];

    expect(sortWithoutGrouping(cards, 'Mana Value').map((c) => cardName(c))).toEqual(['Alpha Proxy', 'Zeta Proxy']);
  });

  it('Breaks ties by name when comparing bare card details', async () => {
    const comparator = SortFunctionsOnDetails('Mana Value');
    const zeta = createCardDetails({ name: 'Zeta', cmc: 2 });
    const alpha = createCardDetails({ name: 'Alpha', cmc: 2 });

    expect(comparator(zeta, alpha)).toBeGreaterThan(0);
    expect(comparator(alpha, zeta)).toBeLessThan(0);
  });

  it('Leaves order alone for a leaf sort with no comparator', async () => {
    const cards = [createCardFromDetails({ name: 'Zeta' }), createCardFromDetails({ name: 'Alpha' })];

    const sorted = sortDeep(cards, false, 'Unsorted', []) as Card[];

    expect(mapToCardNames(sorted)).toEqual(['Zeta', 'Alpha']);
  });

  it('Breaks ties on the base name when using base attributes', async () => {
    const cards = [
      createCustomCard('Zeta Proxy', { cmc: 3, details: createCustomCardDetails({ name: 'Alpha Base' }) }),
      createCustomCard('Alpha Proxy', { cmc: 3, details: createCustomCardDetails({ name: 'Zeta Base' }) }),
    ];

    const withOverrides = sortDeep(cards, false, 'Mana Value', [], null, false) as Card[];
    const withBase = sortDeep(cards, false, 'Mana Value', [], null, true) as Card[];

    expect(withOverrides.map((c) => cardName(c))).toEqual(['Alpha Proxy', 'Zeta Proxy']);
    expect(withBase.map((c) => c.details?.name)).toEqual(['Alpha Base', 'Zeta Base']);
  });
});
