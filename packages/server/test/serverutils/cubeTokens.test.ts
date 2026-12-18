import { CardDetails } from '@utils/datatypes/Card';

import { createCardDetails } from '../test-utils/data';

const mockCatalog: Record<string, CardDetails> = {};

jest.mock('serverutils/carddb', () => ({
  cardFromId: jest.fn(
    (id: string) =>
      mockCatalog[id] ??
      Object.values(mockCatalog).find((card) => card.oracle_id === id) ?? {
        scryfall_id: id,
        oracle_id: '',
        error: true,
        tokens: [],
      },
  ),
  getVersionsByOracleId: jest.fn((oracleId: string) =>
    Object.values(mockCatalog)
      .filter((card) => card.oracle_id === oracleId)
      .map((card) => card.scryfall_id),
  ),
}));

import { buildConjuredMap, buildTokenMap } from '../../src/serverutils/cubeTokens';

const add = (overrides: Partial<CardDetails>) => {
  const details = createCardDetails({ language: 'en', collector_number: '1', ...overrides });
  mockCatalog[details.scryfall_id] = details;
  return details;
};

const myr = (scryfall_id: string, set: string, released_at: string, overrides: Partial<CardDetails> = {}) =>
  add({ scryfall_id, set, released_at, oracle_id: 'myr', name: 'Myr', isToken: true, ...overrides });

beforeEach(() => {
  for (const id of Object.keys(mockCatalog)) delete mockCatalog[id];
  myr('tsom', 'tsom', '2010-10-01');
  myr('tnph', 'tnph', '2011-05-13');
  myr('ttdc', 'ttdc', '2025-04-11');
  myr('tbrc', 'tbrc', '2022-11-18');
  myr('egg-pawn', 'sld', '2025-07-14', { name: 'Egg Pawn', promo_types: ['universesbeyond'] });
  add({ scryfall_id: 'myr-battlesphere', set: 'som', released_at: '2010-10-01', tokens: ['tnph'] });
  add({ scryfall_id: 'myr-matrix', set: 'dst', released_at: '2004-02-06', tokens: ['egg-pawn'] });
});

describe('buildTokenMap', () => {
  it("adds the linked printings, each card's own set's printing and the fallback", () => {
    const tokenMap = buildTokenMap(['myr-battlesphere', 'myr-matrix']);
    expect(Object.keys(tokenMap).sort()).toEqual(['egg-pawn', 'tnph', 'tsom', 'ttdc']);
    expect(tokenMap.tsom).toMatchObject({ cardID: 'tsom', status: 'Not Owned', details: { set: 'tsom' } });
  });

  it('leaves out printings no card needs', () => {
    expect(buildTokenMap(['myr-matrix'])).not.toHaveProperty('tbrc');
  });

  it('keeps a token it cannot find, keyed by its id', () => {
    add({ scryfall_id: 'mystery-maker', set: 'abc', released_at: '2020-01-01', tokens: ['missing-token'] });
    const tokenMap = buildTokenMap(['mystery-maker']);
    expect(Object.keys(tokenMap)).toEqual(['missing-token']);
  });

  it('returns nothing for cards without tokens or unknown cards', () => {
    add({ scryfall_id: 'bear', set: 'abc', released_at: '2020-01-01' });
    expect(buildTokenMap(['bear', 'unknown'])).toEqual({});
  });
});

describe('buildConjuredMap', () => {
  beforeEach(() => {
    add({ scryfall_id: 'midnight-clock', oracle_id: 'midnight-clock-oracle', name: 'Midnight Clock' });
    add({ scryfall_id: 'rusko', set: 'ybro', conjures: ['midnight-clock-oracle'] });
    add({ scryfall_id: 'other-rusko', set: 'ybro', conjures: ['midnight-clock-oracle', 'gone-oracle'] });
  });

  it('maps each conjured card, by oracle id, to a printing of it', () => {
    const conjuredMap = buildConjuredMap(['rusko', 'other-rusko', 'myr-matrix']);
    expect(Object.keys(conjuredMap)).toEqual(['midnight-clock-oracle']);
    expect(conjuredMap['midnight-clock-oracle']).toMatchObject({
      cardID: 'midnight-clock',
      details: { name: 'Midnight Clock' },
    });
  });

  it('is empty for a cube that conjures nothing', () => {
    expect(buildConjuredMap(['myr-battlesphere'])).toEqual({});
  });
});
