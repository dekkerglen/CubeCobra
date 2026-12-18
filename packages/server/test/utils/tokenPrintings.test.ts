import { CardDetails } from '@utils/datatypes/Card';
import {
  fallbackTokenPrinting,
  isPlainTokenPrinting,
  pickTokenPrinting,
  tokenMatchesPrinting,
} from '@utils/tokenPrintings';

import { createCardDetails } from '../test-utils/data';

const MYR_ORACLE = 'myr-oracle';

const myr = (id: string, set: string, released_at: string, overrides: Partial<CardDetails> = {}) =>
  createCardDetails({
    scryfall_id: id,
    oracle_id: MYR_ORACLE,
    name: 'Myr',
    set,
    released_at,
    collector_number: '1',
    language: 'en',
    isToken: true,
    ...overrides,
  });

const printing = (set: string, released_at: string, tokens: string[]) =>
  createCardDetails({ set, released_at, tokens, language: 'en' });

// Real printings: Scryfall links Myr Matrix (DST) and Play Pals Factory (a Child's Play Secret Lair) to
// Egg Pawn, the Sonic drop's Myr.
const tsomMyr = myr('tsom', 'tsom', '2010-10-01');
const tnphMyr = myr('tnph', 'tnph', '2011-05-13');
const ttdcMyr = myr('ttdc', 'ttdc', '2025-04-11');
const eggPawn = myr('egg-pawn', 'sld', '2025-07-14', { name: 'Egg Pawn', promo_types: ['universesbeyond'] });
const allMyr = [tsomMyr, tnphMyr, ttdcMyr, eggPawn];

const myrBattlesphere = printing('som', '2010-10-01', ['tnph']);
const myrMatrix = printing('dst', '2004-02-06', ['egg-pawn']);
const eggHammer = printing('sld', '2025-07-14', ['egg-pawn']);
const playPalsFactory = printing('sld', '2024-09-30', ['egg-pawn']);

describe('tokenMatchesPrinting', () => {
  it("matches the set's token set", () => {
    expect(tokenMatchesPrinting(tsomMyr, myrBattlesphere)).toBe(true);
    expect(tokenMatchesPrinting(tnphMyr, myrBattlesphere)).toBe(false);
  });

  it('matches a token in the same set only from the same release', () => {
    expect(tokenMatchesPrinting(eggPawn, eggHammer)).toBe(true);
    expect(tokenMatchesPrinting(eggPawn, playPalsFactory)).toBe(false);
  });

  it('does not match on a missing set or release date', () => {
    expect(tokenMatchesPrinting(myr('x', 't', ''), printing('', '', []))).toBe(false);
    expect(tokenMatchesPrinting(myr('x', 'abc', ''), printing('abc', '', []))).toBe(false);
  });
});

describe('isPlainTokenPrinting', () => {
  it('rules out reskins, digital and foreign printings', () => {
    expect(isPlainTokenPrinting(ttdcMyr)).toBe(true);
    expect(isPlainTokenPrinting(eggPawn)).toBe(false);
    expect(isPlainTokenPrinting(myr('a', 'sld', '2020-01-01'))).toBe(false);
    expect(isPlainTokenPrinting(myr('b', 'plst', '2020-01-01'))).toBe(false);
    expect(isPlainTokenPrinting(myr('c', 'tmh3', '2024-06-14', { digital: true }))).toBe(false);
    expect(isPlainTokenPrinting(myr('d', 'tmh3', '2024-06-14', { language: 'ja' }))).toBe(false);
  });
});

describe('fallbackTokenPrinting', () => {
  it('takes the newest plain printing over a newer reskin', () => {
    expect(fallbackTokenPrinting(allMyr)).toBe(ttdcMyr);
  });

  it('takes a reskin when there is nothing else', () => {
    expect(fallbackTokenPrinting([eggPawn])).toBe(eggPawn);
  });

  it('is undefined for no printings', () => {
    expect(fallbackTokenPrinting([])).toBeUndefined();
  });
});

describe('pickTokenPrinting', () => {
  it("shows the printing from a creator's own set, even one it doesn't link to", () => {
    expect(pickTokenPrinting(allMyr, [myrMatrix, myrBattlesphere])).toBe(tsomMyr);
  });

  it('shows a Secret Lair token for a card from the same drop', () => {
    expect(pickTokenPrinting(allMyr, [eggHammer])).toBe(eggPawn);
  });

  it('falls back to a plain printing rather than the reskin a card links to', () => {
    expect(pickTokenPrinting(allMyr, [myrMatrix])).toBe(ttdcMyr);
    expect(pickTokenPrinting(allMyr, [playPalsFactory])).toBe(ttdcMyr);
  });

  it('follows cube order between creators from different sets', () => {
    const tm14Myr = myr('tm14', 'tm14', '2013-07-19');
    const m14Card = printing('m14', '2013-07-19', ['ttdc']);
    expect(pickTokenPrinting([...allMyr, tm14Myr], [m14Card, myrBattlesphere])).toBe(tm14Myr);
    expect(pickTokenPrinting([...allMyr, tm14Myr], [myrBattlesphere, m14Card])).toBe(tsomMyr);
  });

  it('prefers the printing a creator links to when its set has several', () => {
    const first = myr('tm14-7', 'tm14', '2013-07-19', { collector_number: '7' });
    const second = myr('tm14-8', 'tm14', '2013-07-19', { collector_number: '8' });
    expect(pickTokenPrinting([first, second], [printing('m14', '2013-07-19', ['tm14-8'])])).toBe(second);
    expect(pickTokenPrinting([second, first], [printing('m14', '2013-07-19', [])])).toBe(first);
  });
});
