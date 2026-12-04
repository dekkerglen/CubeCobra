/**
 * CSV import/export round-trip tests.
 *
 * Covers regressions around:
 *   - multiple custom cards each getting their OWN per-row attributes
 *     (previously, all custom cards in a CSV inherited the first one's
 *     characteristics because they shared the 'custom-card' sentinel cardID)
 *   - voucher cards keeping their per-row name and attributes
 *   - voucher contents round-tripping through the "Voucher Cards" column
 *   - tricky name serialization (commas, quotes, apostrophes, em-dashes,
 *     double-faced slashes) surviving a writeCard -> CSVtoCards round-trip
 */
import { IMPORT_TOO_LARGE_MESSAGE, MAX_IMPORT_CARDS } from '@utils/importParsing';
import { Response } from 'express';
import * as carddb from 'serverutils/carddb';
import { CSV_HEADER, writeCard } from 'serverutils/cube';
import { CSVtoCards } from 'serverutils/cubefn';

import { createCardDetails } from '../test-utils/data';

jest.mock('serverutils/carddb', () => {
  const placeholder = {
    name: 'placeholder',
    set: '',
    set_name: '',
    collector_number: '',
    type: '',
    cmc: 0,
    parsed_cost: [],
    colors: [],
    image_normal: '',
    image_small: '',
    image_flip: '',
    rarity: '',
    full_name: '',
    name_lower: '',
    artist: '',
    scryfall_id: 'placeholder',
    layout: '',
    full_art: false,
    prices: {},
  };
  return {
    cardFromId: jest.fn(() => placeholder),
    getReasonableById: jest.fn(),
    getMostReasonable: jest.fn(),
    reasonableId: jest.fn(() => true),
    getAllVersionIds: jest.fn(() => ['placeholder']),
    getIdsFromName: jest.fn(() => []),
  };
});

/**
 * Tiny in-memory Response stub that collects writeCard output. writeCard
 * uses res.write(...) one chunk at a time; we concatenate them here.
 */
function makeResStub() {
  const chunks: string[] = [];
  const res = { write: (chunk: string) => chunks.push(chunk) } as unknown as Response;
  return {
    res,
    body: () => chunks.join(''),
  };
}

describe('CSVtoCards — writing details fields (not importable)', () => {
  it('preserves artist field through writeCard + CSVtoCards round-trip', () => {
    const cardWithArtist = {
      cardID: 'custom-card',
      name: 'custom-card',
      custom_name: 'Test Card',
      cmc: 3,
      type_line: 'Creature',
      colors: ['W'],
      colorCategory: 'White',
      status: 'Not Owned',
      finish: 'Non-foil',
      tags: [],
      notes: '',
      details: createCardDetails({ artist: 'Jackson Pollock' }),
    };

    const { res, body } = makeResStub();
    res.write(`${CSV_HEADER}\r\n`);
    writeCard(res, cardWithArtist as any, 'mainboard');

    const output = body();
    const lines = output.split('\n').filter((l) => l.length > 0);

    expect(lines.length).toBe(2);
    expect(lines[1]).toContain('"Jackson Pollock"');
  });
});

describe('CSVtoCards — custom cards', () => {
  it('imports multiple custom cards, each with its own attributes', () => {
    const csv = [
      CSV_HEADER,
      // name, CMC, Type, Color, Set, Collector Number, Rarity, Color Category, status, Finish, board, maybeboard, image URL, image Back URL, tags, Notes, MTGO ID, Custom, Voucher
      'AlphaCustom,3,Creature,W,,,,White,Not Owned,Non-foil,mainboard,false,,,,,,true,false',
      'BetaCustom,5,Sorcery,B,,,,Black,Not Owned,Non-foil,mainboard,false,,,,,,true,false',
      'GammaCustom,1,Instant,U,,,,Blue,Not Owned,Non-foil,mainboard,false,,,,,,true,false',
    ].join('\r\n');

    const { cardsByBoard, missing } = CSVtoCards(csv);
    expect(missing).toEqual([]);

    const main = cardsByBoard.mainboard!;
    expect(main).toHaveLength(3);

    // Every custom card carries the cardID sentinel but keeps its own attributes
    expect(main.map((c: any) => c.cardID)).toEqual(['custom-card', 'custom-card', 'custom-card']);
    expect(main.map((c: any) => c.custom_name)).toEqual(['AlphaCustom', 'BetaCustom', 'GammaCustom']);
    expect(main.map((c: any) => c.cmc)).toEqual(['3', '5', '1']);
    expect(main.map((c: any) => c.type_line)).toEqual(['Creature', 'Sorcery', 'Instant']);
    expect(main.map((c: any) => c.colors)).toEqual([['W'], ['B'], ['U']]);
    expect(main.map((c: any) => c.colorCategory)).toEqual(['White', 'Black', 'Blue']);
  });

  it('imports multiple voucher cards, each with its own attributes', () => {
    const csv = [
      CSV_HEADER,
      'Voucher One,0,Voucher,,,,,Colorless,Not Owned,Non-foil,mainboard,false,,,,,,false,true',
      'Voucher Two,0,Voucher,,,,,Colorless,Not Owned,Non-foil,mainboard,false,,,,,,false,true',
    ].join('\r\n');

    const { cardsByBoard, missing } = CSVtoCards(csv);
    expect(missing).toEqual([]);

    const main = cardsByBoard.mainboard!;
    expect(main).toHaveLength(2);
    expect(main.map((c: any) => c.cardID)).toEqual(['voucher', 'voucher']);
    expect(main.map((c: any) => c.custom_name)).toEqual(['Voucher One', 'Voucher Two']);
    // Each voucher's name field is replaced by the sentinel; custom_name preserves the original
    expect(main.every((c: any) => c.name === 'voucher')).toBe(true);
  });

  it('preserves tricky names (commas, quotes, apostrophes, em-dashes, slashes) on import', () => {
    // CSV escaping: a literal " is "" inside a quoted field; literal comma stays inside the quoted field
    const csv = [
      CSV_HEADER,
      '"Borrowing 100,000 Arrows",3,Sorcery,U,,,,Blue,Not Owned,Non-foil,mainboard,false,,,,,,false,false',
      '"Yawgmoth\'s Will",3,Sorcery,B,,,,Black,Not Owned,Non-foil,mainboard,false,,,,,,false,false',
      '"Fire // Ice",2,Instant — Adventure,UR,,,,Multicolored,Not Owned,Non-foil,mainboard,false,,,,,,false,false',
      '"Say ""Hello""",1,Instant,W,,,,White,Not Owned,Non-foil,mainboard,false,,,,,,false,false',
    ].join('\r\n');

    const { cardsByBoard } = CSVtoCards(csv);
    const main = cardsByBoard.mainboard!;
    expect(main.map((c: any) => c.name)).toEqual([
      'Borrowing 100,000 Arrows',
      "Yawgmoth's Will",
      'Fire // Ice',
      'Say "Hello"',
    ]);
    // type_line "Instant - Adventure" should be rewritten to use the em-dash
    expect(main[2]!.type_line).toBe('Instant — Adventure');
  });
});

describe('writeCard — round-trip', () => {
  it('round-trips a custom card through writeCard + CSVtoCards with attributes intact', () => {
    const customA = {
      cardID: 'custom-card',
      name: 'custom-card',
      custom_name: 'AlphaCustom',
      cmc: 3,
      type_line: 'Creature',
      colors: ['W'],
      colorCategory: 'White',
      status: 'Not Owned',
      finish: 'Non-foil',
      tags: ['fun', 'tribal'],
      notes: 'plays well in 1v1',
      details: undefined,
    };
    const customB = {
      ...customA,
      custom_name: 'BetaCustom',
      cmc: 5,
      type_line: 'Sorcery',
      colors: ['B'],
      colorCategory: 'Black',
      tags: ['ramp'],
      notes: '',
    };

    const { res, body } = makeResStub();
    res.write(`${CSV_HEADER}\r\n`);
    writeCard(res, customA as any, 'mainboard');
    writeCard(res, customB as any, 'mainboard');

    const { cardsByBoard } = CSVtoCards(body());
    const main = cardsByBoard.mainboard!;
    expect(main).toHaveLength(2);
    expect(main.map((c: any) => c.custom_name)).toEqual(['AlphaCustom', 'BetaCustom']);
    expect(main.map((c: any) => c.cmc)).toEqual(['3', '5']);
    expect(main.map((c: any) => c.colors)).toEqual([['W'], ['B']]);
    expect(main[0]!.tags).toEqual(['fun', 'tribal']);
    expect(main[1]!.tags).toEqual(['ramp']);
  });

  it('round-trips voucher cards with their own attributes', () => {
    const voucherA = {
      cardID: 'voucher',
      name: 'voucher',
      custom_name: 'Voucher One',
      cmc: 0,
      type_line: 'Voucher',
      colors: [],
      colorCategory: 'Colorless',
      status: 'Not Owned',
      finish: 'Non-foil',
      tags: [],
      notes: '',
    };
    const voucherB = { ...voucherA, custom_name: 'Voucher Two', notes: 'second one' };

    const { res, body } = makeResStub();
    res.write(`${CSV_HEADER}\r\n`);
    writeCard(res, voucherA as any, 'mainboard');
    writeCard(res, voucherB as any, 'mainboard');

    const { cardsByBoard } = CSVtoCards(body());
    const main = cardsByBoard.mainboard!;
    expect(main).toHaveLength(2);
    expect(main.map((c: any) => c.custom_name)).toEqual(['Voucher One', 'Voucher Two']);
    expect(main.map((c: any) => c.cardID)).toEqual(['voucher', 'voucher']);
    expect(main[1]!.notes).toBe('second one');
  });

  it('round-trips tricky names through writeCard + CSVtoCards', () => {
    const tricky = ['Borrowing 100,000 Arrows', "Yawgmoth's Will", 'Fire // Ice', 'Say "Hello"'];

    const { res, body } = makeResStub();
    res.write(`${CSV_HEADER}\r\n`);
    for (const name of tricky) {
      writeCard(
        res,
        {
          cardID: 'custom-card',
          name: 'custom-card',
          custom_name: name,
          cmc: 1,
          type_line: 'Instant',
          colors: [],
          colorCategory: 'Colorless',
          status: 'Not Owned',
          finish: 'Non-foil',
          tags: [],
          notes: '',
        } as any,
        'mainboard',
      );
    }

    const { cardsByBoard } = CSVtoCards(body());
    const names = cardsByBoard.mainboard!.map((c: any) => c.custom_name);
    expect(names).toEqual(tricky);
  });
});

describe('CSV export — formula neutralization and quoting', () => {
  const customCard = (overrides: Record<string, unknown>) =>
    ({
      cardID: 'custom-card',
      name: 'custom-card',
      custom_name: 'Plain Name',
      cmc: 1,
      type_line: 'Instant',
      colors: [],
      colorCategory: 'Colorless',
      status: 'Not Owned',
      finish: 'Non-foil',
      tags: [],
      notes: '',
      ...overrides,
    }) as any;

  it('neutralizes cells that a spreadsheet would run as formulas', () => {
    const { res, body } = makeResStub();
    writeCard(
      res,
      customCard({
        custom_name: '=HYPERLINK("https://evil.example","click")',
        tags: ['@SUM(A1)', 'fine'],
        notes: '+cmd|/c calc!A1',
        imgUrl: '-2+3',
      }),
      'mainboard',
    );

    const row = body();
    expect(row).toContain('"\'=HYPERLINK(""https://evil.example"",""click"")"');
    expect(row).toContain('"\'@SUM(A1);fine"');
    expect(row).toContain('"\'+cmd|/c calc!A1"');
    expect(row).toContain('"\'-2+3"');
    // Numbers are not text, so a missing MTGO ID (-1) is left as a number.
    expect(row).toContain(',"-1",');
  });

  it('quotes embedded quotes and commas in every user-editable column', () => {
    const { res, body } = makeResStub();
    res.write(`${CSV_HEADER}\r\n`);
    writeCard(
      res,
      customCard({ tags: ['a "quoted", tag'], notes: 'notes, with "quotes"', type_line: 'Creature, "Weird"' }),
      'mainboard',
    );

    const [card] = CSVtoCards(body()).cardsByBoard.mainboard!;
    expect(card!.tags).toEqual(['a "quoted", tag']);
    expect(card!.notes).toBe('notes, with "quotes"');
    expect(card!.type_line).toBe('Creature, "Weird"');
  });

  it('round-trips neutralized values back to their original text on import', () => {
    const { res, body } = makeResStub();
    res.write(`${CSV_HEADER}\r\n`);
    writeCard(res, customCard({ custom_name: '+2 Mace', tags: ['-removal'], notes: '=not a formula' }), 'mainboard');

    const [card] = CSVtoCards(body()).cardsByBoard.mainboard!;
    expect(card!.custom_name).toBe('+2 Mace');
    expect(card!.tags).toEqual(['-removal']);
    expect(card!.notes).toBe('=not a formula');
  });
});

describe('CSV import — limits', () => {
  it('keeps only absolute http(s) image URLs of a sane length', () => {
    const longUrl = `https://example.com/${'a'.repeat(2100)}.png`;
    const csv = [
      CSV_HEADER,
      'A,1,Instant,,,,,Colorless,Not Owned,Non-foil,mainboard,false,https://i.imgur.com/a.png,http://example.com/b.png,,,,true,false',
      'B,1,Instant,,,,,Colorless,Not Owned,Non-foil,mainboard,false,javascript:alert(1),/relative.png,,,,true,false',
      `C,1,Instant,,,,,Colorless,Not Owned,Non-foil,mainboard,false,${longUrl},undefined,,,,true,false`,
    ].join('\r\n');

    const main = CSVtoCards(csv).cardsByBoard.mainboard!;
    expect(main.map((c: any) => [c.imgUrl, c.imgBackUrl])).toEqual([
      ['https://i.imgur.com/a.png', 'http://example.com/b.png'],
      [null, null],
      [null, null],
    ]);
  });

  it('refuses imports with more rows than a cube can hold', () => {
    const row = 'A,1,Instant,,,,,Colorless,Not Owned,Non-foil,mainboard,false,,,,,,true,false';
    const csv = [CSV_HEADER, ...Array(MAX_IMPORT_CARDS + 1).fill(row)].join('\r\n');

    expect(() => CSVtoCards(csv)).toThrow(IMPORT_TOO_LARGE_MESSAGE);
  });
});

describe('CSV import/export — voucher contents', () => {
  const printings: Record<string, { name: string; set: string; collector_number: string }> = {
    'bolt-lea': { name: 'Lightning Bolt', set: 'lea', collector_number: '161' },
    'bolt-m10': { name: 'Lightning Bolt', set: 'm10', collector_number: '146' },
    'island-m20': { name: 'Island', set: 'm20', collector_number: '265' },
    champion: { name: '1996 World Champion', set: 'pcel', collector_number: '1' },
  };

  const originalCardFromId = jest.mocked(carddb.cardFromId).getMockImplementation();
  const originalGetIdsFromName = jest.mocked(carddb.getIdsFromName).getMockImplementation();

  beforeEach(() => {
    jest
      .mocked(carddb.cardFromId)
      .mockImplementation((id: string) =>
        createCardDetails(
          printings[id]
            ? { ...printings[id], scryfall_id: id }
            : { name: 'placeholder', set: '', collector_number: '' },
        ),
      );
    jest
      .mocked(carddb.getIdsFromName)
      .mockImplementation((name: string) => Object.keys(printings).filter((id) => printings[id]!.name === name));
  });

  afterEach(() => {
    jest.mocked(carddb.cardFromId).mockImplementation(originalCardFromId!);
    jest.mocked(carddb.getIdsFromName).mockImplementation(originalGetIdsFromName!);
  });

  it('fills a voucher from its Voucher Cards cell, preferring the given printing', () => {
    const csv = [
      CSV_HEADER,
      'Bolt Pack,0,Voucher,R,,,,Red,Owned,Non-foil,mainboard,false,,,,,,false,true,,"Lightning Bolt [m10] 146; 2 Island (M20); Lightning Bolt; Not A Card [xyz] 1"',
      // The column is ignored on rows that aren't vouchers
      'Island,0,Basic Land,,m20,265,common,Lands,Owned,Non-foil,mainboard,false,,,,,,false,false,,Lightning Bolt',
    ].join('\r\n');

    const { cardsByBoard, missing } = CSVtoCards(csv);
    const [voucher, island] = cardsByBoard.mainboard!;
    expect(voucher!.voucher_cards!.map((vc) => vc.cardID)).toEqual([
      'bolt-m10',
      'island-m20',
      'island-m20',
      'bolt-lea',
    ]);
    expect(missing).toEqual(['Not A Card [xyz] 1 (Bolt Pack)']);
    expect(island!.voucher_cards).toBeUndefined();
  });

  it('round-trips voucher contents through writeCard + CSVtoCards', () => {
    const voucher = {
      cardID: 'voucher',
      custom_name: 'Bolt Pack',
      type_line: 'Voucher',
      tags: [],
      voucher_cards: [{ cardID: 'bolt-m10' }, { cardID: 'island-m20' }, { cardID: 'champion' }],
    };

    const { res, body } = makeResStub();
    res.write(`${CSV_HEADER}\r\n`);
    writeCard(res, voucher as any, 'mainboard');
    expect(body()).toContain('"Lightning Bolt [m10] 146; Island [m20] 265; 1 1996 World Champion [pcel] 1"');

    const { cardsByBoard, missing } = CSVtoCards(body());
    expect(missing).toEqual([]);
    expect(cardsByBoard.mainboard![0]!.voucher_cards!.map((vc) => vc.cardID)).toEqual([
      'bolt-m10',
      'island-m20',
      'champion',
    ]);
  });

  it('refuses voucher contents larger than an import can hold', () => {
    const contents = Array(MAX_IMPORT_CARDS / 100 + 1)
      .fill('100 Island')
      .join('; ');
    const csv = [CSV_HEADER, `Big,0,Voucher,,,,,,Owned,Non-foil,mainboard,false,,,,,,false,true,,"${contents}"`].join(
      '\r\n',
    );

    expect(() => CSVtoCards(csv)).toThrow(IMPORT_TOO_LARGE_MESSAGE);
  });
});

describe('CSVtoCards — default board', () => {
  it('puts rows without a board column on the given default board', () => {
    const { cardsByBoard } = CSVtoCards('name\nLightning Bolt\nCounterspell', 'tokens');

    expect(cardsByBoard.tokens).toHaveLength(2);
    expect(cardsByBoard.mainboard).toBeUndefined();
  });

  it('puts rows with a blank board cell on the given default board', () => {
    const { cardsByBoard } = CSVtoCards('name,board\nLightning Bolt,\nCounterspell,maybeboard', 'tokens');

    expect(cardsByBoard.tokens).toHaveLength(1);
    expect(cardsByBoard.maybeboard).toHaveLength(1);
  });
});
