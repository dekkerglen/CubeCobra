import Card, { SUPPORTED_FORMATS } from '@utils/datatypes/Card';
import { FilterResult, makeFilter } from '@utils/filtering/FilterCards';

import { createCard, createCardDetails } from '../test-utils/data';

describe('Name filter syntax', () => {
  const assertValidNameFilter = (result: FilterResult) => {
    expect(result.err).toBeFalsy();
    expect(result.filter).toBeInstanceOf(Function);
    expect(result.filter?.fieldsUsed).toEqual(['name_lower']);
  };

  it('Empty filter is no filtering', async () => {
    const result = makeFilter('');
    expect(result.err).toBeFalsy();
    expect(result.filter).toBeNull();

    const result2 = makeFilter('     ');
    expect(result2.err).toBeFalsy();
    expect(result2.filter).toBeNull();
  });

  it('Default filter is card name', async () => {
    assertValidNameFilter(makeFilter('Urza'));
    assertValidNameFilter(makeFilter('"Armageddon"'));
    assertValidNameFilter(makeFilter("'Goblin Welder'"));
  });

  it('Negative name filter', async () => {
    assertValidNameFilter(makeFilter('-mox'));
    assertValidNameFilter(makeFilter('-"Diamond"'));
    assertValidNameFilter(makeFilter("-'Dockside Chef'"));
  });

  it('Explicit name filter', async () => {
    assertValidNameFilter(makeFilter('name:Blood'));
    assertValidNameFilter(makeFilter('name:"Caustic Bro"'));
    assertValidNameFilter(makeFilter("name:'The Meathook Mass'"));
  });

  it('Short explicit name filter', async () => {
    assertValidNameFilter(makeFilter('n:Master of Death'));
    assertValidNameFilter(makeFilter('n:"Abrupt Decay"'));
    assertValidNameFilter(makeFilter("n:'March of Otherworldly Light'"));
  });

  it('Exact name filter', async () => {
    assertValidNameFilter(makeFilter('name=Bloodghast'));
    assertValidNameFilter(makeFilter('name="Caustic Bronco"'));
    assertValidNameFilter(makeFilter("name='The Meathook Massacre'"));
  });

  it('Not exact name filter', async () => {
    assertValidNameFilter(makeFilter('name!=Bloodghast'));
    assertValidNameFilter(makeFilter('name!="Caustic Bronco"'));
    assertValidNameFilter(makeFilter("name!='The Meathook Massacre'"));

    assertValidNameFilter(makeFilter('name<>Bloodghast'));
    assertValidNameFilter(makeFilter('name<>"Caustic Bronco"'));
    assertValidNameFilter(makeFilter("name<>'The Meathook Massacre'"));
  });

  it('Combination name filters', async () => {
    assertValidNameFilter(makeFilter('Dragon or angel'));
    assertValidNameFilter(makeFilter('dragon AND orb'));
    assertValidNameFilter(makeFilter('-Dragon AND rage'));
    assertValidNameFilter(makeFilter('-Dragon or rage'));
  });

  const workingNamesWithInterestingCharacters = [
    'Chatterfang, Squirrel',
    'Oni-Cult Anvil',
    'Busted!',
    '+2 mace',
    'Mr. Orfeo, the Boulder',
    'Borrowing 100,000 Arrows',
    'TL;DR',
    'Question Elemental?',
    '_____ Goblin',
    'The Ultimate Nightmare of Wizards of the Coast® Customer Service',
    'Ratonhnhaké꞉ton',
  ];

  it.each(workingNamesWithInterestingCharacters)('Working names with interesting characters (%s)', async (name) => {
    assertValidNameFilter(makeFilter(name));
    assertValidNameFilter(makeFilter(`'${name}'`));
    assertValidNameFilter(makeFilter(`"${name}"`));
    assertValidNameFilter(makeFilter(`name:'${name}'`));
    assertValidNameFilter(makeFilter(`name:"${name}"`));
  });

  it('Partial working names with single quotes', async () => {
    const name = "Urza's Bauble";
    assertValidNameFilter(makeFilter(name));
    assertValidNameFilter(makeFilter(`"${name}"`));
    assertValidNameFilter(makeFilter(`name:"${name}"`));

    //Cannot single-quote surround a name containing a single quote
    const result = makeFilter(`'${name}'`);
    expect(result.err).toBeTruthy();
    expect(makeFilter(`name:'${name}'`, { strict: true }).err).toBeTruthy();
    //Outside strict mode the unparseable term is left out and reported, as on Scryfall
    const result2 = makeFilter(`name:'${name}'`);
    expect(result2.err).toBeFalsy();
    expect(result2.filter?.ignored?.length).toBeGreaterThan(0);

    //But it does work if the quote is escaped
    assertValidNameFilter(makeFilter(`'Urza\\'s Bauble'`));
    assertValidNameFilter(makeFilter(`n:'Urza\\'s Bauble'`));
  });

  it('Partial working names with double quotes', async () => {
    const name = 'Kongming, "Sleeping Dragon"';
    assertValidNameFilter(makeFilter(name));
    assertValidNameFilter(makeFilter(`'${name}'`));
    assertValidNameFilter(makeFilter(`name:'${name}'`));

    //Cannot double-quote surround a name containing a double quote
    const result = makeFilter(`"${name}"`);
    expect(result.err).toBeTruthy();
    const result2 = makeFilter(`name:"${name}"`);
    expect(result2.err).toBeTruthy();

    //But it does work if the quote is escaped
    assertValidNameFilter(makeFilter(`"Kongming, \\"Sleeping Dragon\\""`));
    assertValidNameFilter(makeFilter(`n:'Urza\\'s Bauble'`));
  });

  it('Names with parentheses parse as grouped name clauses unless quoted', async () => {
    // A bare word can't start with a parenthesis, so the brackets here are a group: this is
    // "Hazmat AND Suit AND (Used)", which still only uses the name field.
    assertValidNameFilter(makeFilter('Hazmat Suit (Used)'));
    assertValidNameFilter(makeFilter('"Hazmat Suit (Used)"'));
    assertValidNameFilter(makeFilter("name:'Hazmat Suit (Used)'"));
  });
});

describe('Tag filter syntax', () => {
  const assertValidTagFilter = (result: FilterResult) => {
    expect(result.err).toBeFalsy();
    expect(result.filter).toBeInstanceOf(Function);
    expect(result.filter?.fieldsUsed).toEqual(['tags']);
  };

  it('Tag contents filter operations', async () => {
    //`:` is a partial match, `=` is an exact match; both accept quoted or unquoted values
    assertValidTagFilter(makeFilter('tag:fetch'));
    assertValidTagFilter(makeFilter('tags:fetch'));
    assertValidTagFilter(makeFilter('tag:"fetch"'));
    assertValidTagFilter(makeFilter("tags:'fetch'"));
    assertValidTagFilter(makeFilter('tag=fetch'));
    assertValidTagFilter(makeFilter('tags=foo'));
    assertValidTagFilter(makeFilter('tag="fetch"'));
    assertValidTagFilter(makeFilter('tags="foo"'));
    assertValidTagFilter(makeFilter("tag='fetch'"));
    assertValidTagFilter(makeFilter("tags='foo'"));
  });

  it('Tag count filter operations', async () => {
    //Numeric operands still mean tag count
    assertValidTagFilter(makeFilter('tag=3'));
    assertValidTagFilter(makeFilter('tags=0'));
    assertValidTagFilter(makeFilter('tag!=3'));
    assertValidTagFilter(makeFilter('tag<>3'));
    assertValidTagFilter(makeFilter('tag>0'));
    assertValidTagFilter(makeFilter('tag>=0'));
    assertValidTagFilter(makeFilter('tag<2'));
    assertValidTagFilter(makeFilter('tag<=1'));
  });

  it('A bare numeric tag= stays count, not an exact match', async () => {
    //`tag=3` is unambiguously the count comparison; the string branch rejects pure integers.
    //Quote the value (`tag="3"`) to match a tag literally named "3".
    assertValidTagFilter(makeFilter('tag=3'));
    assertValidTagFilter(makeFilter('tag="3"'));
  });

  const getDeckWithTags = (): Card[] => {
    const deck: Card[] = [];

    deck.push(
      createCard({
        cardID: '00001234',
        tags: [],
        details: createCardDetails({
          name_lower: 'badlands',
        }),
      }),
    );
    deck.push(
      createCard({
        cardID: '00001235',
        tags: ['Fetch lands', 'Tarkir'].map((v) => v.toLowerCase()),
        details: createCardDetails({
          name_lower: 'windswept heath',
        }),
      }),
    );
    deck.push(
      createCard({
        cardID: '00001345',
        tags: ['Combo', 'Counters'],
        details: createCardDetails({
          name_lower: 'hardened scales',
        }),
      }),
    );
    deck.push(
      createCard({
        cardID: '00001522',
        tags: ['Fetchable', 'Grixis'],
        details: createCardDetails({
          name_lower: 'xanders lounge',
        }),
      }),
    );
    deck.push(
      createCard({
        cardID: '00001577',
        tags: ['Unreliable', 'Fetchable'],
        details: createCardDetails({
          name_lower: 'fabled passage',
        }),
      }),
    );
    deck.push(
      createCard({
        cardID: '00001611',
        tags: ['Landfall', 'Bad fetch'],
        details: createCardDetails({
          name_lower: 'bad river',
        }),
      }),
    );

    return deck;
  };

  const assertFilteredDeck = (filterText: string, expectedCardIds: string[]) => {
    const deck = getDeckWithTags();
    const { filter } = makeFilter(filterText);

    expect(filter).not.toBeNull();
    if (filter !== null) {
      const filteredCards = deck.filter(filter);

      //Sort as not caring about ordering in this
      expect(filteredCards.map((c) => c.cardID).sort()).toEqual(expectedCardIds.sort());
    }
  };

  it('Tag string partial match (unquoted colon)', async () => {
    //`:` matches any tag containing the value.
    assertFilteredDeck('tags:fetch', ['00001235', '00001522', '00001577', '00001611']);
    assertFilteredDeck('tag:insane', []);
    assertFilteredDeck('tags:Grix', ['00001522']);
  });

  it('Tag string partial match combined with a name filter', async () => {
    assertFilteredDeck('tags:fetch river', ['00001611']);
  });

  it('Tag exact match with = operator', async () => {
    //`=` matches the whole tag exactly, so "fetch" (a substring of several tags) matches none.
    assertFilteredDeck('tags=fetchable', ['00001522', '00001577']);
    assertFilteredDeck('tag="Fetch lands"', ['00001235']);
    assertFilteredDeck('tags=fetch', []);
    assertFilteredDeck('tags=grixis', ['00001522']);
  });

  it('Tag string exact match (quoted colon)', async () => {
    //A quoted value after `:` is also exact.
    assertFilteredDeck('tags:"Fetchable"', ['00001522', '00001577']);
    assertFilteredDeck('tag:"Fetch lands"', ['00001235']);
    assertFilteredDeck('tags:"Artifacts"', []);
  });

  it('Tag count matching', async () => {
    //Bare numeric operands are counts: only the empty-tag card has zero tags.
    assertFilteredDeck('tags=0', ['00001234']);
  });
});

describe('Oracle tag and art tag filter syntax', () => {
  const getDeckWithScryfallTags = (): Card[] => [
    createCard({
      cardID: 'OT01',
      details: createCardDetails({ name_lower: 'wrath of god', oracle_tags: ['board-wipe', 'removal'] }),
    }),
    createCard({
      cardID: 'OT02',
      details: createCardDetails({ name_lower: 'swords to plowshares', oracle_tags: ['spot-removal'] }),
    }),
    createCard({
      cardID: 'AT01',
      details: createCardDetails({ name_lower: 'shivan dragon', art_tags: ['dragon', 'landscape'] }),
    }),
    createCard({
      cardID: 'OT03',
      details: createCardDetails({
        name_lower: 'rest in peace',
        oracle_tags: ['hate-graveyard'],
        oracle_tag_aliases: ['graveyard-hate'],
      }),
    }),
    createCard({
      cardID: 'AT02',
      details: createCardDetails({
        name_lower: 'orb of dreams',
        art_tags: ['orb'],
        art_tag_aliases: ['sphere', 'ball'],
      }),
    }),
  ];

  const assertFilteredScryfall = (filterText: string, expectedCardIds: string[]) => {
    const { filter } = makeFilter(filterText);
    expect(filter).not.toBeNull();
    if (filter !== null) {
      const filtered = getDeckWithScryfallTags().filter(filter);
      expect(filtered.map((c) => c.cardID).sort()).toEqual(expectedCardIds.sort());
    }
  };

  it('Oracle tag `:` is a partial match, `=` is exact', async () => {
    //`:` matches any slug containing the value, so "removal" hits both removal and spot-removal.
    assertFilteredScryfall('otag:removal', ['OT01', 'OT02']);
    assertFilteredScryfall('otag:wipe', ['OT01']);
    //`=` matches the whole slug exactly.
    assertFilteredScryfall('otag=removal', ['OT01']);
    assertFilteredScryfall('oracletag=spot-removal', ['OT02']);
    assertFilteredScryfall('otag=wipe', []);
  });

  it('Quoted tag values are exact matches (card page tag links)', async () => {
    assertFilteredScryfall('otag="removal"', ['OT01']);
    assertFilteredScryfall('otag="spot-removal"', ['OT02']);
    assertFilteredScryfall('atag="dragon"', ['AT01']);
    assertFilteredScryfall('atag="landscap"', []);
  });

  it('Oracle tag matching ignores hyphens on both sides', async () => {
    assertFilteredScryfall('otag:board-wipe', ['OT01']);
    assertFilteredScryfall('otag:boardwipe', ['OT01']);
    assertFilteredScryfall('oracletag=boardwipe', ['OT01']);
  });

  it('Oracle tag count still works', async () => {
    assertFilteredScryfall('oracletags>1', ['OT01']);
  });

  it("Oracle tag searches match Tagger's aliases, as on Scryfall", async () => {
    // `graveyard-hate` is an alias of the `hate-graveyard` tag.
    assertFilteredScryfall('otag:graveyard-hate', ['OT03']);
    assertFilteredScryfall('otag=graveyardhate', ['OT03']);
    assertFilteredScryfall('otag="graveyard-hate"', ['OT03']);
    assertFilteredScryfall('function:graveyard-hate', ['OT03']);
    assertFilteredScryfall('otag:hate-graveyard', ['OT03']);
    assertFilteredScryfall('-otag:graveyard-hate', ['OT01', 'OT02', 'AT01', 'AT02']);
  });

  it('Aliases do not count as extra tags', async () => {
    assertFilteredScryfall('oracletags=1', ['OT02', 'OT03']);
    assertFilteredScryfall('arttags=1', ['AT02']);
  });

  it("Art tag searches match Tagger's aliases", async () => {
    assertFilteredScryfall('atag:sphere', ['AT02']);
    assertFilteredScryfall('arttag=ball', ['AT02']);
    assertFilteredScryfall('atag:orb', ['AT02']);
  });

  it('Art tag `:` is partial, `=` is exact', async () => {
    assertFilteredScryfall('atag:dragon', ['AT01']);
    assertFilteredScryfall('arttag=dragon', ['AT01']);
    //`:` partial matches the substring, `=` exact does not.
    assertFilteredScryfall('atag:landscap', ['AT01']);
    assertFilteredScryfall('arttag=landscap', []);
  });
});

const formatFilters = ['legality', 'legal', 'leg', 'banned', 'ban', 'restricted'];

describe.each(formatFilters)('Format filter (%s)', (filterName) => {
  const assertLegalityFilter = (result: FilterResult) => {
    expect(result.err).toBeFalsy();
    expect(result.filter).toBeInstanceOf(Function);
    //All format type filters use the card's legality information
    expect(result.filter?.fieldsUsed).toEqual(['legality']);
  };

  it.each(SUPPORTED_FORMATS)(`${filterName} filtering (%s)`, async (formatName) => {
    assertLegalityFilter(makeFilter(`${filterName}:${formatName}`));
    assertLegalityFilter(makeFilter(`${filterName}:"${formatName}"`));
  });

  it(`${filterName} filtering other operators`, async () => {
    assertLegalityFilter(makeFilter(`${filterName}=Legacy`));
    assertLegalityFilter(makeFilter(`${filterName}<>Standard`));
    assertLegalityFilter(makeFilter(`${filterName}!="Modern"`));
    assertLegalityFilter(makeFilter(`${filterName}!="Commander"`));
  });

  // Format names are a closed set, so `:` must not substring-match: Premodern contains "modern".
  it(`${filterName} matches the format exactly`, async () => {
    const status = filterName.startsWith('ban') ? 'banned' : filterName === 'restricted' ? 'restricted' : 'legal';
    const card = createCard({ details: createCardDetails({ legalities: { Premodern: status } }) });

    expect(makeFilter(`${filterName}:modern`).filter?.(card)).toBe(false);
    expect(makeFilter(`${filterName}:premodern`).filter?.(card)).toBe(true);
  });

  it(`${filterName} filtering unknown formats`, async () => {
    expect(makeFilter(`${filterName}:TinyLeaders`).err).toBeTruthy();
    expect(makeFilter(`${filterName}:Lega`).err).toBeTruthy();
    expect(makeFilter(`${filterName}:EDH`).err).toBeTruthy();
    expect(makeFilter(`${filterName}:"Oathbreaker"`).err).toBeTruthy();
  });
});

const powerToughnessFilters = [
  ['pow', 'power'],
  ['power', 'power'],
  ['tou', 'toughness'],
  ['tough', 'toughness'],
  ['toughness', 'toughness'],
  ['pt', 'pt'],
  ['wildpair', 'pt'],
];

describe.each(powerToughnessFilters)('Power/Toughness filter (%s)', (filterName, fieldUsed) => {
  const assertFilter = (result: FilterResult) => {
    expect(result.err).toBeFalsy();
    expect(result.filter).toBeInstanceOf(Function);
    expect(result.filter?.fieldsUsed).toEqual([fieldUsed]);
  };

  it(`${filterName} filtering`, async () => {
    assertFilter(makeFilter(`${filterName}=3`));
    assertFilter(makeFilter(`${filterName}:6`));
    assertFilter(makeFilter(`${filterName}<>2`));
    assertFilter(makeFilter(`${filterName}!=1`));
    assertFilter(makeFilter(`${filterName}>0`));
    assertFilter(makeFilter(`${filterName}<10`));
    assertFilter(makeFilter(`${filterName}>=3`));
    assertFilter(makeFilter(`${filterName}<=4`));
  });

  it(`${filterName} half decimal filters`, async () => {
    assertFilter(makeFilter(`${filterName}>0.5`));
    assertFilter(makeFilter(`${filterName}<2.5`));
    assertFilter(makeFilter(`${filterName}=.5`));
    assertFilter(makeFilter(`${filterName}!=.5`));
  });

  it(`${filterName} any other decimal fails`, async () => {
    expect(makeFilter(`${filterName}>0.6`).err).toBeTruthy();
    expect(makeFilter(`${filterName}!=1.2`).err).toBeTruthy();
  });
});

const powerToughnessComparisonFilters = [
  ['pow', 'tou'],
  ['pow', 'tough'],
  ['pow', 'toughness'],
  ['power', 'tou'],
  ['power', 'tough'],
  ['power', 'toughness'],
  ['tou', 'pow'],
  ['tough', 'pow'],
  ['toughness', 'pow'],
  ['tou', 'power'],
  ['tough', 'power'],
  ['toughness', 'power'],
];

describe.each(powerToughnessComparisonFilters)(
  'Power/Toughness comparison filter (%s)',
  (filterName, comparisonName) => {
    const assertFilter = (result: FilterResult) => {
      expect(result.err).toBeFalsy();
      expect(result.filter).toBeInstanceOf(Function);
      //Sort as we don't care order
      expect(result.filter?.fieldsUsed.sort()).toEqual(['power', 'toughness'].sort());
    };

    it(`${filterName} filtering`, async () => {
      assertFilter(makeFilter(`${filterName}=${comparisonName}`));
      assertFilter(makeFilter(`${filterName}:${comparisonName}`));
      assertFilter(makeFilter(`${filterName}<>${comparisonName}`));
      assertFilter(makeFilter(`${filterName}!=${comparisonName}`));
      assertFilter(makeFilter(`${filterName}>${comparisonName}`));
      assertFilter(makeFilter(`${filterName}<${comparisonName}`));
      assertFilter(makeFilter(`${filterName}>=${comparisonName}`));
      assertFilter(makeFilter(`${filterName}<=${comparisonName}`));
    });
  },
);

const assertColorIdentityFilter = (result: FilterResult) => {
  expect(result.err).toBeFalsy();
  expect(result.filter).toBeInstanceOf(Function);
  expect(result.filter?.fieldsUsed).toEqual(['color_identity']);
};

const colorIdentityFilters = [['ci'], ['id'], ['color_identity'], ['identity'], ['coloridentity']];

describe.each(colorIdentityFilters)('Color identity filter words (%s) (case insensitive)', (filterName) => {
  it(`${filterName} filtering is case insensitive`, async () => {
    assertColorIdentityFilter(makeFilter(`${filterName}=3`));
    assertColorIdentityFilter(makeFilter(`${filterName.toUpperCase()}=1`));
  });
});

describe('Color identity filtering (case insensitive)', () => {
  it(`Filtering with colorless aliases`, async () => {
    assertColorIdentityFilter(makeFilter(`ci=b`));
    assertColorIdentityFilter(makeFilter(`id=brown`));
    assertColorIdentityFilter(makeFilter(`identity!=COLORLESS`));
  });

  it(`Filtering by color names`, async () => {
    //Operators don't matter to this test
    assertColorIdentityFilter(makeFilter(`color_identity:white`));
    assertColorIdentityFilter(makeFilter(`color_identity<>bluE`));
    assertColorIdentityFilter(makeFilter(`color_identity<black`));
    assertColorIdentityFilter(makeFilter(`color_identity>green`));
    assertColorIdentityFilter(makeFilter(`color_identity>=red`));
  });

  it(`Filtering by guild names`, async () => {
    //Operators don't matter to this test
    assertColorIdentityFilter(makeFilter(`ID:azorius`));
    assertColorIdentityFilter(makeFilter(`ID<>iZZet`));
    assertColorIdentityFilter(makeFilter(`ID:dimir`));
    assertColorIdentityFilter(makeFilter(`ID!=RAKDOS`));
    assertColorIdentityFilter(makeFilter(`ID:grUUL`));
    assertColorIdentityFilter(makeFilter(`ID:Orzhov`));
    assertColorIdentityFilter(makeFilter(`ID:selesnya`));
    assertColorIdentityFilter(makeFilter(`ID:sIMIc`));
    assertColorIdentityFilter(makeFilter(`ID:BORos`));
    assertColorIdentityFilter(makeFilter(`ID:golGARI`));

    //"typo" cases
    assertColorIdentityFilter(makeFilter(`ID:azorious`));
    assertColorIdentityFilter(makeFilter(`ID:grul`));
    assertColorIdentityFilter(makeFilter(`ID:izet`));
  });

  it(`Filtering by shard/wedge names`, async () => {
    //Operators don't matter to this test
    assertColorIdentityFilter(makeFilter(`ID:BANT`));
    assertColorIdentityFilter(makeFilter(`ID<>ESPer`));
    assertColorIdentityFilter(makeFilter(`ID:naya`));
    assertColorIdentityFilter(makeFilter(`ID!=jund`));
    assertColorIdentityFilter(makeFilter(`ID:GRIXis`));
    assertColorIdentityFilter(makeFilter(`ID:sultai`));
    assertColorIdentityFilter(makeFilter(`ID:marDU`));
    assertColorIdentityFilter(makeFilter(`ID:ABZan`));
    assertColorIdentityFilter(makeFilter(`ID:jesKai`));
    assertColorIdentityFilter(makeFilter(`ID:temur`));
  });

  it(`Filtering by 5 color aliases`, async () => {
    //Operators don't matter to this test
    assertColorIdentityFilter(makeFilter(`coloridentity:RAINBOW`));
    assertColorIdentityFilter(makeFilter(`coloridentity<>fiveCOLOR`));
  });

  it(`Filtering by color letter combinations`, async () => {
    //Operators don't matter to this test
    assertColorIdentityFilter(makeFilter(`COLOR_IDentity:ubr`));
    assertColorIdentityFilter(makeFilter(`COLOR_IDentity<>rg`));
    assertColorIdentityFilter(makeFilter(`COLOR_IDentity>g`));
    assertColorIdentityFilter(makeFilter(`COLOR_IDentity<rgb`));
    assertColorIdentityFilter(makeFilter(`COLOR_IDentity<=ub`));
  });

  it(`Filtering by color count`, async () => {
    //Operators don't matter to this test
    assertColorIdentityFilter(makeFilter(`ci=3`));
    assertColorIdentityFilter(makeFilter(`ci!=4`));
    assertColorIdentityFilter(makeFilter(`ci>1`));
    assertColorIdentityFilter(makeFilter(`ci<5`));
    assertColorIdentityFilter(makeFilter(`ci=3`));
  });

  it(`Filtering is multicolor or not`, async () => {
    //Operators don't matter to this test
    assertColorIdentityFilter(makeFilter(`ci=m`));
    assertColorIdentityFilter(makeFilter(`ci!=m`));
    assertColorIdentityFilter(makeFilter(`ci:M`));
    assertColorIdentityFilter(makeFilter(`ci<>M`));
  });
});

describe('Word count filter syntax', () => {
  const cardWithText = (name: string, oracle_text: string): Card =>
    createCard({ details: createCardDetails({ name, name_lower: name.toLowerCase(), oracle_text }) });

  const shortCard = cardWithText('Short', 'Draw a card');
  const mediumCard = cardWithText('Medium', 'Draw two cards and gain three life');
  const longCard = cardWithText(
    'Long',
    'Whenever this creature attacks, target opponent reveals their hand and you may cast a spell for free',
  );

  it.each(['words', 'wc', 'wordcount', 'WORDCOUNT'])('parses %s alias', (alias) => {
    const { err, filter } = makeFilter(`${alias}>5`);
    expect(err).toBeFalsy();
    expect(filter?.fieldsUsed).toEqual(['wordCount']);
  });

  it('filters by word count', () => {
    const { filter } = makeFilter('words>5');
    expect(filter!(shortCard)).toBe(false);
    expect(filter!(mediumCard)).toBe(true);
    expect(filter!(longCard)).toBe(true);

    const { filter: filter2 } = makeFilter('wc<=7');
    expect(filter2!(shortCard)).toBe(true);
    expect(filter2!(mediumCard)).toBe(true);
    expect(filter2!(longCard)).toBe(false);

    const { filter: filter3 } = makeFilter('wordcount=7');
    expect(filter3!(shortCard)).toBe(false);
    expect(filter3!(mediumCard)).toBe(true);
    expect(filter3!(longCard)).toBe(false);
  });
});

describe('Set type filter syntax', () => {
  const cardInSetType = (name: string, set_type: string): Card =>
    createCard({ details: createCardDetails({ name, name_lower: name.toLowerCase(), set_type }) });

  const coreCard = cardInSetType('Baneslayer Angel', 'core');
  const expansionCard = cardInSetType('Hangarback Walker', 'expansion');
  const draftInnovationCard = cardInSetType('Avabruck Caretaker', 'draft_innovation');

  it.each(['st', 'settype', 'ST', 'SETTYPE'])('parses %s alias', (alias) => {
    const { err, filter } = makeFilter(`${alias}:core`);
    expect(err).toBeFalsy();
    expect(filter?.fieldsUsed).toEqual(['set_type']);
  });

  it('does not change how set and status filters parse', () => {
    expect(makeFilter('s:m21').filter?.fieldsUsed).toEqual(['set']);
    expect(makeFilter('set:m21').filter?.fieldsUsed).toEqual(['set']);
    expect(makeFilter('stat:owned').filter?.fieldsUsed).toEqual(['status']);
  });

  it('filters by set type', () => {
    const { filter } = makeFilter('st:core');
    expect(filter!(coreCard)).toBe(true);
    expect(filter!(expansionCard)).toBe(false);

    const { filter: notCore } = makeFilter('st!=core');
    expect(notCore!(coreCard)).toBe(false);
    expect(notCore!(expansionCard)).toBe(true);
  });

  it('matches set types containing underscores', () => {
    const { err, filter } = makeFilter('st:draft_innovation');
    expect(err).toBeFalsy();
    expect(filter!(draftInnovationCard)).toBe(true);
    expect(filter!(coreCard)).toBe(false);
  });

  it('combines core and expansion set types', () => {
    const { filter } = makeFilter('st:core or st:expansion');
    expect(filter!(coreCard)).toBe(true);
    expect(filter!(expansionCard)).toBe(true);
    expect(filter!(draftInnovationCard)).toBe(false);
  });
});

describe('Quantity filter syntax', () => {
  const single = createCard({ details: createCardDetails({ name: 'Solo', name_lower: 'solo' }) });
  const paired = { ...createCard({ details: createCardDetails({ name: 'Duo', name_lower: 'duo' }) }), quantity: 2 };
  const trio = { ...createCard({ details: createCardDetails({ name: 'Trio', name_lower: 'trio' }) }), quantity: 3 };

  it.each(['quantity', 'count', 'copies', 'QUANTITY'])('parses %s alias', (alias) => {
    const { err, filter } = makeFilter(`${alias}>1`);
    expect(err).toBeFalsy();
    expect(filter?.fieldsUsed).toEqual(['quantity']);
  });

  it('filters unannotated cards as singletons', () => {
    const { filter } = makeFilter('quantity=1');
    expect(filter!(single)).toBe(true);
    expect(filter!(paired)).toBe(false);
  });

  it('filters by stamped quantity', () => {
    const { filter } = makeFilter('copies>=2');
    expect(filter!(single)).toBe(false);
    expect(filter!(paired)).toBe(true);
    expect(filter!(trio)).toBe(true);
  });

  it('is:singleton matches unannotated and quantity=1 cards, not:singleton the rest', () => {
    const { filter: isFilter } = makeFilter('is:singleton');
    expect(isFilter!(single)).toBe(true);
    expect(isFilter!(paired)).toBe(false);

    const { filter: notFilter } = makeFilter('not:singleton');
    expect(notFilter!(single)).toBe(false);
    expect(notFilter!(paired)).toBe(true);
    expect(notFilter!(trio)).toBe(true);
  });
});

describe('Oracle text name placeholder', () => {
  const cardWithText = (name: string, oracle_text: string, type = 'Creature — Human'): Card =>
    createCard({ details: createCardDetails({ name, name_lower: name.toLowerCase(), oracle_text, type }) });

  const matches = (query: string, card: Card): boolean => {
    const { err, filter } = makeFilter(query);
    expect(err).toBeFalsy();
    return filter!(card);
  };

  it('matches the card name', () => {
    expect(
      matches('o:"~ deals 3"', cardWithText('Lightning Bolt', 'Lightning Bolt deals 3 damage to any target.')),
    ).toBe(true);
  });

  it.each([
    ['this creature', 'When this creature enters, draw a card.'],
    ['this artifact', 'When this artifact enters, draw a card.'],
    ['this enchantment', 'When this enchantment enters, draw a card.'],
    ['this land', 'When this land enters, draw a card.'],
    ['this Aura', 'When this Aura enters, draw a card.'],
  ])('matches "%s" self-references', (_, text) => {
    expect(matches('o:"when ~ enters"', cardWithText('Some Card', text))).toBe(true);
  });

  it('matches capitalized self-references', () => {
    expect(
      matches('o:"~ deals 3"', cardWithText('Some Card', '{T}: This creature deals 3 damage to any target.')),
    ).toBe(true);
  });

  it('does not match unrelated "this" phrases', () => {
    expect(matches('o:"~ ends"', cardWithText('Some Card', 'Draw a card. This turn ends.'))).toBe(false);
  });

  it('matches each face of a multi-faced card', () => {
    const card = cardWithText('Front Face // Back Face', 'When Back Face enters, draw a card.');
    expect(matches('o:"when ~ enters"', card)).toBe(true);
  });

  it('handles regex characters in card names', () => {
    expect(
      matches('o:"~ enters"', cardWithText('Question Elemental?', 'When Question Elemental? enters, scry 1.')),
    ).toBe(true);
  });
});

describe('is:custom', () => {
  const matches = (query: string, card: Card): boolean => {
    const { err, filter } = makeFilter(query);
    expect(err).toBeFalsy();
    return filter!(card);
  };

  const customCard = createCard({ cardID: 'custom-card', custom_name: 'My Custom' });
  const voucherCard = createCard({ cardID: 'voucher', custom_name: 'Zoo Kickstarter' });
  const realCard = createCard({ cardID: 'a1b2c3d4-0000-0000-0000-000000000000' });

  it('matches a custom card', () => {
    expect(matches('is:custom', customCard)).toBe(true);
  });

  it('does not match a voucher', () => {
    expect(matches('is:custom', voucherCard)).toBe(false);
  });

  it('does not match a real card', () => {
    expect(matches('is:custom', realCard)).toBe(false);
  });

  it('works through the has: alias', () => {
    expect(matches('has:custom', customCard)).toBe(true);
    expect(matches('has:custom', realCard)).toBe(false);
  });

  it('inverts with -is: and not:', () => {
    expect(matches('-is:custom', customCard)).toBe(false);
    expect(matches('-is:custom', realCard)).toBe(true);
    expect(matches('not:custom', customCard)).toBe(false);
    expect(matches('not:custom', realCard)).toBe(true);
  });

  it('composes with is:voucher to cover both', () => {
    expect(matches('is:custom or is:voucher', customCard)).toBe(true);
    expect(matches('is:custom or is:voucher', voucherCard)).toBe(true);
    expect(matches('is:custom or is:voucher', realCard)).toBe(false);
  });
});

describe('is:override', () => {
  const matches = (query: string, card: Card): boolean => {
    const { err, filter } = makeFilter(query);
    expect(err).toBeFalsy();
    return filter!(card);
  };

  const plainCard = () => createCard({ cardID: 'a1b2c3d4-0000-0000-0000-000000000000' });

  it('does not match a card with no overrides', () => {
    expect(matches('is:override', plainCard())).toBe(false);
  });

  it.each([
    ['colors', { colors: ['R'] as any }],
    ['colorCategory', { colorCategory: 'Red' as any }],
    ['cmc', { cmc: 4 }],
    ['type_line', { type_line: 'Artifact' }],
    ['rarity', { rarity: 'mythic' }],
    ['imgUrl', { imgUrl: 'https://example.com/front.png' }],
    ['imgBackUrl', { imgBackUrl: 'https://example.com/back.png' }],
  ])('matches a card whose %s was overridden', (_label, override) => {
    expect(matches('is:override', createCard({ ...plainCard(), ...override }))).toBe(true);
  });

  it('does not match a card that only has a custom name', () => {
    expect(matches('is:override', createCard({ ...plainCard(), custom_name: 'Renamed' }))).toBe(false);
  });

  it('does not match a custom card even when those fields are populated', () => {
    const custom = createCard({ cardID: 'custom-card', type_line: 'Artifact', cmc: 3, imgUrl: 'https://e.com/a.png' });
    expect(matches('is:override', custom)).toBe(false);
  });

  it('does not match a voucher even when those fields are populated', () => {
    const voucher = createCard({ cardID: 'voucher', type_line: 'Artifact', cmc: 3, imgUrl: 'https://e.com/a.png' });
    expect(matches('is:override', voucher)).toBe(false);
  });

  it('accepts the overridden spelling as the same filter', () => {
    const overridden = createCard({ ...plainCard(), rarity: 'mythic' });
    expect(matches('is:overridden', overridden)).toBe(true);
    expect(matches('is:overridden', plainCard())).toBe(false);
  });

  it('works through has: and inverts with -is: and not:', () => {
    const overridden = createCard({ ...plainCard(), cmc: 4 });
    expect(matches('has:override', overridden)).toBe(true);
    expect(matches('-is:override', overridden)).toBe(false);
    expect(matches('-is:override', plainCard())).toBe(true);
    expect(matches('not:override', overridden)).toBe(false);
  });
});

describe('custom image filters', () => {
  const matches = (query: string, card: Card): boolean => {
    const { err, filter } = makeFilter(query);
    expect(err).toBeFalsy();
    return filter!(card);
  };

  const base = () => createCard({ cardID: 'a1b2c3d4-0000-0000-0000-000000000000' });
  const frontOnly = () => createCard({ ...base(), imgUrl: 'https://example.com/front.png' });
  const backOnly = () => createCard({ ...base(), imgBackUrl: 'https://example.com/back.png' });
  const bothFaces = () =>
    createCard({ ...base(), imgUrl: 'https://example.com/front.png', imgBackUrl: 'https://example.com/back.png' });

  it.each([
    ['no custom image', false],
    ['front only', true],
    ['back only', true],
    ['both faces', true],
  ])('is:image with %s', (label, expected) => {
    const card = { 'no custom image': base, 'front only': frontOnly, 'back only': backOnly, 'both faces': bothFaces }[
      label
    ]!();
    expect(matches('is:image', card)).toBe(expected);
  });

  it('is:imageUrl matches only when the front image is set', () => {
    expect(matches('is:imageUrl', frontOnly())).toBe(true);
    expect(matches('is:imageUrl', bothFaces())).toBe(true);
    expect(matches('is:imageUrl', backOnly())).toBe(false);
    expect(matches('is:imageUrl', base())).toBe(false);
  });

  it('is:imageBackUrl matches only when the back image is set', () => {
    expect(matches('is:imageBackUrl', backOnly())).toBe(true);
    expect(matches('is:imageBackUrl', bothFaces())).toBe(true);
    expect(matches('is:imageBackUrl', frontOnly())).toBe(false);
    expect(matches('is:imageBackUrl', base())).toBe(false);
  });

  it('matches regardless of the casing used', () => {
    expect(matches('is:imageurl', frontOnly())).toBe(true);
    expect(matches('is:IMAGEBACKURL', backOnly())).toBe(true);
  });

  it('finds cards still needing an image via negation', () => {
    expect(matches('-has:image', base())).toBe(true);
    expect(matches('-has:image', frontOnly())).toBe(false);
    expect(matches('not:image', base())).toBe(true);
  });

  it('matches a custom card that has an image, so authors can audit their own art', () => {
    const customWithArt = createCard({ cardID: 'custom-card', imgUrl: 'https://example.com/mine.png' });
    const customWithoutArt = createCard({ cardID: 'custom-card' });
    expect(matches('is:image', customWithArt)).toBe(true);
    expect(matches('is:image', customWithoutArt)).toBe(false);
  });
});

describe('Exact name (!) filter syntax', () => {
  const named = (name: string): Card =>
    createCard({ details: createCardDetails({ name, name_lower: name.toLowerCase() }) });

  const matches = (query: string, card: Card): boolean => {
    const { err, filter } = makeFilter(query);
    expect(err).toBeFalsy();
    return filter!(card);
  };

  it('matches the whole name, ignoring case', () => {
    expect(matches('!"Lightning Bolt"', named('Lightning Bolt'))).toBe(true);
    expect(matches("!'lightning bolt'", named('Lightning Bolt'))).toBe(true);
    expect(matches('!"Lightning"', named('Lightning Bolt'))).toBe(false);
  });

  it('matches either face of a multi-faced card', () => {
    const card = named('Delver of Secrets // Insectile Aberration');
    expect(matches('!"Delver of Secrets"', card)).toBe(true);
    expect(matches('!"Insectile Aberration"', card)).toBe(true);
    expect(matches('!"Delver of Secrets // Insectile Aberration"', card)).toBe(true);
  });

  it('can be negated and combined', () => {
    expect(matches('-!"Lightning Bolt"', named('Lightning Bolt'))).toBe(false);
    expect(matches('t:instant -!"Chain Lightning"', named('Lightning Bolt'))).toBe(true);
  });

  // Scryfall prefixes "words or quoted phrases" with !, so the unquoted single-word form has to
  // work too: https://scryfall.com/docs/syntax#exact
  it('matches an unquoted word', () => {
    expect(matches('!fire', named('Fire'))).toBe(true);
    expect(matches('!FIRE', named('Fire'))).toBe(true);
    expect(matches('!fire', named('Fireball'))).toBe(false);
  });

  it('keeps an apostrophe inside an unquoted exact name', () => {
    expect(matches("!urza's", named("Urza's Saga"))).toBe(false);
    expect(matches("!urza's", named("Urza's"))).toBe(true);
  });

  it('negates and combines an unquoted exact name', () => {
    expect(matches('-!fire', named('Fire'))).toBe(false);
    expect(matches('t:instant -!fire', named('Lightning Bolt'))).toBe(true);
  });
});

describe('Mana cost comparisons', () => {
  const withCost = (parsed_cost: string[]): Card => createCard({ details: createCardDetails({ parsed_cost }) });

  const matches = (query: string, card: Card): boolean => {
    const { err, filter } = makeFilter(query);
    expect(err).toBeFalsy();
    return filter!(card);
  };

  const noCost = withCost([]);
  const zero = withCost(['0']);
  const one = withCost(['1']);
  const red = withCost(['r']);
  const twoRedRed = withCost(['r', 'r', '2']);
  const finks = withCost(['g-w', 'g-w', '1']);

  it('treats a card with no mana cost as less than {0}', () => {
    expect(matches('m<{0}', noCost)).toBe(true);
    expect(matches('m<{0}', zero)).toBe(false);
    expect(matches('m<={0}', zero)).toBe(true);
    expect(matches('-m<{0}', zero)).toBe(true);
    expect(matches('-m<{0}', noCost)).toBe(false);
  });

  it('treats any mana cost as at least {0}', () => {
    expect(matches('m>={0}', zero)).toBe(true);
    expect(matches('m>={0}', twoRedRed)).toBe(true);
    expect(matches('m>=0', red)).toBe(true);
    expect(matches('m>={0}', noCost)).toBe(false);
    expect(matches('m>{0}', zero)).toBe(false);
    expect(matches('m>{0}', one)).toBe(true);
  });

  it('compares generic mana by amount and other symbols by count', () => {
    expect(matches('m>{R}{R}', twoRedRed)).toBe(true);
    expect(matches('m>{R}{R}', red)).toBe(false);
    expect(matches('m<{R}{R}', red)).toBe(true);
    expect(matches('m<{2}', one)).toBe(true);
    expect(matches('m<{2}', red)).toBe(false);
    expect(matches('m<={3}{R}{R}', twoRedRed)).toBe(true);
    expect(matches('m>={1}{R}', twoRedRed)).toBe(true);
  });

  it('matches hybrid symbols in either order', () => {
    expect(matches('m>={G/W}{G/W}', finks)).toBe(true);
    expect(matches('m>={W/G}', finks)).toBe(true);
    expect(matches('m>={G}', finks)).toBe(false);
  });

  it('treats m: as "contains at least these symbols", like m>=', () => {
    const redGreen = withCost(['g', 'r']);
    const twoWhite = withCost(['w', '2']);
    const fourWhiteWhite = withCost(['w', 'w', '4']);
    expect(matches('m:rr', redGreen)).toBe(false);
    expect(matches('m:rr', twoRedRed)).toBe(true);
    expect(matches('-mana:{R}{R}', redGreen)).toBe(true);
    expect(matches('m:2ww', twoWhite)).toBe(false);
    expect(matches('m:2ww', fourWhiteWhite)).toBe(true);
    expect(matches('m:{2}', twoRedRed)).toBe(true);
    expect(matches('m:{2}', red)).toBe(false);
  });

  it('compares = and != by symbol counts', () => {
    const rrg = withCost(['g', 'r', 'r']);
    const rgg = withCost(['g', 'g', 'r']);
    expect(matches('m={R}{R}{G}', rrg)).toBe(true);
    expect(matches('m={R}{R}{G}', rgg)).toBe(false);
    expect(matches('m!={R}{R}{G}', rgg)).toBe(true);
    expect(matches('m={2}{R}{R}', twoRedRed)).toBe(true);
    expect(matches('m={R}{R}', twoRedRed)).toBe(false);
  });

  it('matches either half of a split card', () => {
    const fireIce = withCost(['u', '1', 'split', 'r', '1']);
    expect(matches('m={1}{R}', fireIce)).toBe(true);
    expect(matches('m={1}{U}', fireIce)).toBe(true);
    expect(matches('m:{U}{R}', fireIce)).toBe(false);
    expect(matches('m<={1}{R}', fireIce)).toBe(true);
    expect(matches('m!={1}{R}', fireIce)).toBe(false);
  });
});

describe('Regex filters', () => {
  const cardWithText = (name: string, oracle_text: string, type = 'Creature — Human'): Card =>
    createCard({ details: createCardDetails({ name, name_lower: name.toLowerCase(), oracle_text, type }) });

  const matches = (query: string, card: Card): boolean => {
    const { err, filter } = makeFilter(query);
    expect(err).toBeFalsy();
    return filter!(card);
  };

  const factory = cardWithText(
    "Mishra's Factory",
    "{T}: Add {C}.\n{1}: Mishra's Factory becomes a 2/2 Assembly-Worker artifact creature until end of turn. It's still a land.",
    'Land',
  );

  it('is case-insensitive and anchors at line starts', () => {
    expect(matches('o:/^{T}: add/', factory)).toBe(true);
    expect(matches('o:/^\\{1\\}: /', factory)).toBe(true);
    expect(matches('o:/^becomes/', factory)).toBe(false);
  });

  it('matches ~ against the card name', () => {
    expect(matches('o:/~ becomes a \\d\\/\\d/', factory)).toBe(true);
  });

  it('expands Scryfall shorthands', () => {
    const cycler = cardWithText('Some Land', 'Cycling {B}', 'Land');
    expect(matches('o:/^cycling (\\{1\\}|\\sc)$/', cycler)).toBe(true);
    expect(matches('o:/^cycling \\sm$/', cycler)).toBe(true);
    expect(matches('o:/\\spt/', factory)).toBe(true);
    expect(matches('o:/^cycling (\\{1\\}|\\sc)$/', cardWithText('Other Land', 'Cycling {2}', 'Land'))).toBe(false);
  });

  it('works on type and name', () => {
    expect(matches('t:/^land$/', factory)).toBe(true);
    expect(matches('name:/^mishra/', factory)).toBe(true);
    expect(matches('name:/factory$/ t:/creature/', factory)).toBe(false);
  });

  it('can be negated and combined with other clauses', () => {
    expect(matches('-o:/^becomes/ t:land', factory)).toBe(true);
    expect(matches('o:/^nothing/ or name:/factory$/', factory)).toBe(true);
  });

  it('translates \\u escapes', () => {
    expect(matches('name:/\\u006dishra/', factory)).toBe(true);
  });

  it('rejects invalid patterns and syntax RE2 lacks', () => {
    expect(makeFilter('o:/(unclosed/').err).toBeTruthy();
    expect(makeFilter('o:/\\smr/').err).toBeTruthy();
    expect(makeFilter('o:/(?=add)/').err).toBeTruthy();
    expect(makeFilter('o:/(a)\\1/').err).toBeTruthy();
  });

  it('caps how many regexes a filter has and how large they are', () => {
    expect(makeFilter(Array(5).fill('o:/a/').join(' ')).err).toBeFalsy();
    expect(makeFilter(Array(6).fill('o:/a/').join(' ')).err).toBeTruthy();
    expect(makeFilter(`o:/${'a'.repeat(200)}/`).err).toBeFalsy();
    expect(makeFilter(`o:/${'a'.repeat(201)}/`).err).toBeTruthy();
    expect(makeFilter('o:/a{1,100}/').err).toBeFalsy();
    expect(makeFilter('o:/a{101}/').err).toBeTruthy();
    expect(makeFilter('o:/a{2,101}/').err).toBeTruthy();
    expect(makeFilter('o:/\\{101\\}/').err).toBeFalsy();
  });

  it('runs patterns that backtrack catastrophically elsewhere in linear time', () => {
    const card = cardWithText('Some Card', `${'a'.repeat(5000)}!`);
    const start = Date.now();
    expect(matches('o:/(a+)+$/', card)).toBe(false);
    expect(matches('o:/(.*)*x/', card)).toBe(false);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('does not change how bare words with slashes parse', () => {
    expect(makeFilter('o:+1/+1').err).toBeFalsy();
    expect(makeFilter('o:"/"').err).toBeFalsy();
  });
});

describe('Scryfall parity', () => {
  const card = (overrides: Partial<NonNullable<Card['details']>> = {}): Card =>
    ({ details: createCardDetails({ name: 'Test Card', name_lower: 'test card', ...overrides }) }) as Card;

  const matches = (query: string, target: Card): boolean => {
    const { err, filter } = makeFilter(query);
    expect(err).toBeFalsy();
    return filter!(target);
  };

  it('binds and tighter than or', () => {
    const redGoblin = card({ type: 'Creature — Goblin', colors: ['r'] });
    expect(matches('t:goblin or t:elf c:u', redGoblin)).toBe(true);
    expect(matches('(t:goblin or t:elf) c:u', redGoblin)).toBe(false);
  });

  it('reads c:c as colorless and c:m as two or more colors', () => {
    const colorless = card({ colors: [] });
    const white = card({ colors: ['w'] });
    const threeColor = card({ colors: ['w', 'u', 'g'] });
    expect(matches('c:c', colorless)).toBe(true);
    expect(matches('c:c', white)).toBe(false);
    expect(matches('c:colorless', white)).toBe(false);
    expect(matches('c:m', threeColor)).toBe(true);
    expect(matches('c:multicolor', threeColor)).toBe(true);
    expect(matches('c:m', white)).toBe(false);
    expect(matches('c!=m', white)).toBe(true);
    expect(matches('c:quandrix', card({ colors: ['g', 'u'] }))).toBe(true);
    expect(matches('c:Azorius', card({ colors: ['w', 'u'] }))).toBe(true);
  });

  it('ignores keyword terms it cannot parse and reports them', () => {
    const goblin = card({ type: 'Creature — Goblin' });
    const { err, filter } = makeFilter('t:goblin or frame:2015 -wm:orzhov');
    expect(err).toBeFalsy();
    expect(filter!.ignored).toEqual(['frame:2015', '-wm:orzhov']);
    expect(filter!(goblin)).toBe(true);
    expect(filter!(card({ type: 'Instant' }))).toBe(false);
    expect(makeFilter('(t:goblin or lang:xx) c:r').filter!.ignored).toEqual(['lang:xx']);
  });

  it('is still an error when every term is ignored or a name is malformed', () => {
    expect(makeFilter('frame:2015').err).toBeTruthy();
    expect(makeFilter('t:').err).toBeTruthy();
    expect(makeFilter('o:"unclosed').err).toBeTruthy();
    expect(makeFilter("'Urza's Bauble' t:artifact").err).toBeTruthy();
  });

  it('leaves reminder text out of o: but not fo:', () => {
    const flier = card({
      oracle_text: "Flying (This creature can't be blocked except by creatures with flying or reach.)",
    });
    expect(matches('o:"except by creatures"', flier)).toBe(false);
    expect(matches('fo:"except by creatures"', flier)).toBe(true);
    expect(matches('o:flying', flier)).toBe(true);
  });

  it('matches a whole type name, and partial words otherwise', () => {
    const jellyfish = card({ type: 'Creature — Jellyfish' });
    expect(matches('t:fish', jellyfish)).toBe(false);
    expect(matches('t:fish', card({ type: 'Creature — Fish' }))).toBe(true);
    expect(matches('t:jelly', jellyfish)).toBe(true);
    expect(matches('t:legend', card({ type: 'Legendary Creature — Elf' }))).toBe(true);
  });

  it('reads art: as an art tag and a: as the artist', () => {
    const squirrel = card({ artist: 'Somebody', art_tags: ['squirrel'] });
    expect(matches('art:squirrel', squirrel)).toBe(true);
    expect(matches('a:somebody', squirrel)).toBe(true);
    expect(matches('art:somebody', squirrel)).toBe(false);
  });

  it('compares year with the printing and firstyear with the first printing', () => {
    const reprint = card({ released_at: '2024-02-09', firstPrintYear: 2015 });
    expect(matches('year=2024', reprint)).toBe(true);
    expect(matches('firstyear=2015', reprint)).toBe(true);
    expect(matches('fy=2024', reprint)).toBe(false);
    expect(matches('date>=2024-01-01', reprint)).toBe(true);
    expect(matches('date<2024-02', reprint)).toBe(false);
  });

  it('counts * as 0 and never matches a card without the stat', () => {
    expect(matches('pow=0', card({ power: '*', toughness: '*' }))).toBe(true);
    expect(matches('pow=1', card({ power: '1+*', toughness: '1' }))).toBe(true);
    expect(matches('pow<1', card({ power: undefined, toughness: undefined }))).toBe(false);
    expect(matches('loy<3', card({ loyalty: undefined }))).toBe(false);
  });

  it('counts devotion as at least, for permanents, with hybrid symbols', () => {
    const creature = card({ type: 'Creature — Leviathan', parsed_cost: ['u', 'u', 'u', 'u', '5'] });
    const sorcery = card({ type: 'Sorcery', parsed_cost: ['u', 'u', 'u', '1'] });
    expect(matches('devotion:uuu', creature)).toBe(true);
    expect(matches('devotion={u}{u}{u}', creature)).toBe(false);
    expect(matches('devotion:uuu', sorcery)).toBe(false);
    const hybrid = card({ type: 'Creature — Horror', parsed_cost: ['u-b', 'u-b', 'b', '1'] });
    expect(matches('devotion:{u/b}{u/b}{u/b}', hybrid)).toBe(true);
  });

  it('orders special below mythic and knows bonus', () => {
    expect(matches('r>mythic', card({ rarity: 'special' }))).toBe(false);
    expect(matches('r>rare r<mythic', card({ rarity: 'special' }))).toBe(true);
    expect(matches('r:bonus', card({ rarity: 'bonus' }))).toBe(true);
  });

  it('matches whole keywords and ignores ones that are not keywords', () => {
    const striker = card({ keywords: ['First strike', 'Flashback'] });
    expect(matches('kw:"first strike"', striker)).toBe(true);
    expect(matches('kw:flash', striker)).toBe(false);
    expect(makeFilter('kw:first t:instant').filter!.ignored).toEqual(['kw:first']);
  });

  it('ignores apostrophes in names', () => {
    expect(matches('urzas', card({ name_lower: "urza's saga" }))).toBe(true);
  });

  it('reads game: as this printing and in: as any printing', () => {
    const paperOnly = card({ games: ['paper'], gamesEverAvailable: ['paper', 'arena'] });
    expect(matches('game:arena', paperOnly)).toBe(false);
    expect(matches('in:arena', paperOnly)).toBe(true);
  });

  it('compares collector numbers and takes set types without underscores', () => {
    expect(matches('cn>50', card({ collector_number: '123a' }))).toBe(true);
    expect(matches('st:draftinnovation', card({ set_type: 'draft_innovation' }))).toBe(true);
  });

  it('uses Scryfall meanings for is: categories', () => {
    expect(matches('is:hybrid', card({ parsed_cost: ['2-w', '2-w'] }))).toBe(true);
    expect(
      matches('is:phyrexian', card({ parsed_cost: ['1'], oracle_text: '{U/P}: This creature gains hexproof.' })),
    ).toBe(true);
    expect(matches('is:vanilla', card({ type: 'Artifact', oracle_text: '' }))).toBe(false);
    expect(matches('is:bear', card({ type: 'Creature — Bear', cmc: 2, power: '2', toughness: '2' }))).toBe(true);
    expect(matches('is:party', card({ type: 'Creature — Shapeshifter', keywords: ['Changeling'] }))).toBe(true);
    expect(
      matches('is:modal', card({ oracle_text: 'As this Siege enters, choose Khans or Dragons.\n• Khans — Draw.' })),
    ).toBe(false);
    expect(matches('is:default', card({ promo: false, full_art: false, border_color: 'black' }))).toBe(true);
    expect(matches('is:atypical', card({ border_color: 'borderless' }))).toBe(true);
    expect(matches('is:defaultprinting', card({ isDefault: true }))).toBe(true);
    expect(matches('is:judge_gift', card({ promo_types: ['judgegift'] }))).toBe(true);
    expect(matches('is:triome', card({ name: 'Ketria Triome' }))).toBe(true);
  });

  it('collects search directives without filtering on them', () => {
    const { filter } = makeFilter('t:dragon unique:prints order:cmc direction:asc prefer:oldest');
    expect(filter!.directives).toEqual({
      unique: 'prints',
      order: 'Mana Value',
      direction: 'ascending',
      prefer: 'first',
    });
    expect(filter!(card({ type: 'Creature — Dragon' }))).toBe(true);
    expect(makeFilter('++ t:dragon').filter!.directives).toEqual({ unique: 'prints' });
  });
});
