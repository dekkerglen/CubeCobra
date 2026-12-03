import type { Changes } from '@utils/datatypes/Card';

import {
  findTwins,
  MIN_COMMUNITY_PICKS,
  MIN_COMMUNITY_SEEN,
  parseDeckLabel,
  parseTimestamp,
  topPercentiles,
  AnnualReviewBuilder,
  type AnnualReviewCardInfo,
} from '../utils/annualReview';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 10);

// Card IDs look like "<oracle>-<set>"; "basic-*" cards are basic lands, cards from "new" debuted
// this year, and the catalog puts each oracle in as many cubes as its name is long.
const lookup = (cardID: string): AnnualReviewCardInfo | undefined => {
  const [oracle, set] = cardID.split('-');
  if (!oracle || !set) return undefined;
  return {
    oracle,
    set,
    setName: `Set ${set.toUpperCase()}`,
    basic: oracle === 'basic',
    cubeCount: oracle.length,
    debut: set === 'new' ? { set: 'new', name: 'New Set' } : undefined,
  };
};

const card = (cardID: string, addedTmsp?: unknown) => ({ cardID, addedTmsp }) as any;

const build = (setup: (builder: AnnualReviewBuilder) => void) => {
  const builder = new AnnualReviewBuilder(2026, lookup);
  setup(builder);
  return new Map(builder.build(NOW).map((review) => [review.owner, review]));
};

describe('parseTimestamp', () => {
  it('reads numbers, numeric strings and date strings', () => {
    expect(parseTimestamp(1700000000000)).toBe(1700000000000);
    expect(parseTimestamp('1700000000000')).toBe(1700000000000);
    expect(parseTimestamp('2024-01-02T00:00:00.000Z')).toBe(Date.UTC(2024, 0, 2));
    expect(parseTimestamp(undefined)).toBeUndefined();
    expect(parseTimestamp('')).toBeUndefined();
    expect(parseTimestamp('not a date')).toBeUndefined();
  });
});

describe('parseDeckLabel', () => {
  it('splits colors from the archetype', () => {
    expect(parseDeckLabel('WU Flyers')).toEqual({ colors: 'WU', archetype: 'Flyers' });
    expect(parseDeckLabel('BRG Big Mana Ramp')).toEqual({ colors: 'BRG', archetype: 'Big Mana Ramp' });
    expect(parseDeckLabel('C')).toEqual({ colors: 'C', archetype: undefined });
    expect(parseDeckLabel('Draft of My Cube')).toEqual({});
    expect(parseDeckLabel(undefined)).toEqual({});
  });
});

describe('topPercentiles', () => {
  it('ranks the highest value as top 1% and lets ties share the better rank', () => {
    const percentile = topPercentiles([100, 50, 50, 10, ...Array(96).fill(1)]);
    expect(percentile(100)).toBe(1);
    expect(percentile(50)).toBe(2);
    expect(percentile(10)).toBe(4);
    expect(percentile(1)).toBe(5);
  });
});

describe('AnnualReviewBuilder tinkering', () => {
  it('counts card changes per cube and credits them to the cube owner', () => {
    const changes: Changes = {
      mainboard: {
        adds: [card('bolt-lea'), card('bolt-m10'), card('basic-lea')],
        removes: [{ index: 0, oldCard: card('shock-m19', NOW - 400 * DAY) }],
        swaps: [
          // Printing swap: neither an add nor a cut.
          { index: 1, oldCard: card('ponder-lrw'), card: card('ponder-m12') },
          // Card swap: one add and one cut.
          { index: 2, oldCard: card('opt-xln', NOW - 30 * DAY), card: card('preordain-m11') },
        ],
        edits: [{ index: 3, oldCard: card('bolt-lea'), newCard: card('bolt-lea') }],
      },
      maybeboard: { adds: [card('ignored-lea')] },
    };
    const review = build((builder) => {
      builder.addChangelog({ cube: 'cube1', owner: 'alice', date: NOW, changes });
      builder.addChangelog({
        cube: 'cube2',
        owner: 'alice',
        date: NOW,
        changes: { mainboard: { adds: [card('x-lea')] } },
      });
    });

    const tinkering = review.get('alice')!.tinkering!;
    expect(tinkering.changes).toBe(8);
    expect(tinkering.cubes).toBe(2);
    expect(tinkering.added).toBe(5);
    expect(tinkering.removed).toBe(2);
    expect(tinkering.topCubes).toEqual([
      { cube: 'cube1', count: 7 },
      { cube: 'cube2', count: 1 },
    ]);
    expect(tinkering.topAdded[0]).toEqual({ oracle: 'bolt', count: 2 });
    expect(tinkering.topAdded.map((entry) => entry.oracle)).not.toContain('basic');
    expect(tinkering.topAdded.map((entry) => entry.oracle)).not.toContain('ignored');
    expect(tinkering.topSets[0]).toEqual({ set: 'lea', name: 'Set LEA', count: 2 });
    expect(tinkering.longestCuts).toEqual([
      { oracle: 'shock', cube: 'cube1', days: 400 },
      { oracle: 'opt', cube: 'cube1', days: 30 },
    ]);
  });

  it('ranks tinkerers by changes and skips changelogs with nothing in them', () => {
    const review = build((builder) => {
      builder.addChangelog({
        cube: 'a',
        owner: 'alice',
        date: NOW,
        changes: { mainboard: { adds: [card('x-lea'), card('y-lea')] } },
      });
      builder.addChangelog({ cube: 'b', owner: 'bob', date: NOW, changes: { mainboard: { adds: [card('x-lea')] } } });
      builder.addChangelog({ cube: 'c', owner: 'carol', date: NOW, changes: { version: 2 } });
    });

    expect(review.get('alice')!.tinkering!.topPercent).toBe(50);
    expect(review.get('bob')!.tinkering!.topPercent).toBe(100);
    expect(review.has('carol')).toBe(false);
  });

  it('keeps the longest stay when the same card is cut twice', () => {
    const review = build((builder) => {
      builder.addChangelog({
        cube: 'short',
        owner: 'alice',
        date: NOW,
        changes: { mainboard: { removes: [{ index: 0, oldCard: card('bolt-lea', NOW - 5 * DAY) }] } },
      });
      builder.addChangelog({
        cube: 'long',
        owner: 'alice',
        date: NOW,
        changes: { mainboard: { removes: [{ index: 0, oldCard: card('bolt-m10', NOW - 50 * DAY) }] } },
      });
    });

    expect(review.get('alice')!.tinkering!.longestCuts).toEqual([{ oracle: 'bolt', cube: 'long', days: 50 }]);
  });
});

describe('AnnualReviewBuilder drafting', () => {
  const seat = (owner: string, overrides: Record<string, unknown> = {}) => ({
    owner,
    picks: [] as string[],
    packs: [] as { picked: string; pick: number; others: string[] }[],
    ...overrides,
  });

  it('counts drafts, picks, passes and deck labels per drafter', () => {
    const review = build((builder) => {
      builder.addDraft({
        cube: 'cube1',
        cubeOwner: 'owner',
        seats: [
          seat('alice', {
            picks: ['bolt', 'opt'],
            packs: [
              { picked: 'bolt', pick: 1, others: ['opt', 'shock'] },
              { picked: 'opt', pick: 2, others: ['shock'] },
            ],
            colors: 'UR',
            archetype: 'Spells',
          }),
        ],
      });
      builder.addDraft({ cube: 'cube1', cubeOwner: 'owner', seats: [seat('alice', { picks: ['bolt'], colors: 'R' })] });
      builder.addDraft({ cube: 'cube2', cubeOwner: 'owner', seats: [seat('alice', { colors: 'UR' })] });
    });

    const drafting = review.get('alice')!.drafting!;
    expect(drafting.drafts).toBe(3);
    expect(drafting.cubes).toBe(2);
    expect(drafting.topCubes[0]).toEqual({ cube: 'cube1', count: 2 });
    expect(drafting.topPicks[0]).toEqual({ oracle: 'bolt', count: 2 });
    expect(drafting.topPasses).toEqual([
      { oracle: 'shock', count: 2 },
      { oracle: 'opt', count: 1 },
    ]);
    expect(drafting.colors).toEqual([
      { label: 'UR', count: 2 },
      { label: 'R', count: 1 },
    ]);
    expect(drafting.archetypes).toEqual([{ label: 'Spells', count: 1 }]);
  });

  it('finds cards a drafter takes more and less often than everyone else', () => {
    const review = build((builder) => {
      // The community takes "bolt" over "shock" every time...
      for (let i = 0; i < MIN_COMMUNITY_SEEN; i++) {
        builder.addDraft({
          cube: 'cube',
          seats: [seat(`user${i}`, { packs: [{ picked: 'bolt', pick: 1, others: ['shock'] }] })],
        });
      }
      // ...but alice always takes "shock".
      for (let i = 0; i < 3; i++) {
        builder.addDraft({
          cube: 'cube',
          seats: [seat('alice', { packs: [{ picked: 'shock', pick: 1, others: ['bolt'] }] })],
        });
      }
    });

    const drafting = review.get('alice')!.drafting!;
    expect(drafting.preferred.map((rate) => rate.oracle)).toEqual(['shock']);
    expect(drafting.preferred[0]!.userRate).toBe(1);
    expect(drafting.avoided.map((rate) => rate.oracle)).toEqual(['bolt']);
    expect(drafting.avoided[0]!.userRate).toBe(0);
  });
});

describe('AnnualReviewBuilder cube owners', () => {
  it('reports other drafters, the most drafted cube and the biggest fan', () => {
    const draft = (cube: string, owner: string) => ({
      cube,
      cubeOwner: 'owner',
      seats: [{ owner, picks: [], packs: [] }],
    });
    const review = build((builder) => {
      builder.addDraft(draft('big', 'fan'));
      builder.addDraft(draft('big', 'fan'));
      builder.addDraft(draft('small', 'fan'));
      builder.addDraft(draft('big', 'other'));
      builder.addDraft(draft('big', 'owner'));
      builder.addDraft({ cube: 'elsewhere', cubeOwner: 'someone', seats: [] });
    });

    const cubeOwner = review.get('owner')!.cubeOwner!;
    expect(cubeOwner.drafts).toBe(5);
    expect(cubeOwner.drafters).toBe(2);
    expect(cubeOwner.mostDrafted).toEqual({ cube: 'big', count: 4, drafters: 3, topPercent: 34 });
    expect(cubeOwner.topCubes).toEqual([
      { cube: 'big', count: 4 },
      { cube: 'small', count: 1 },
    ]);
    expect(cubeOwner.biggestFan).toEqual({ user: 'fan', cubes: 2, count: 3 });
    expect(review.get('someone')!.cubeOwner!.drafters).toBe(0);
  });
});

describe('AnnualReviewBuilder additions', () => {
  it('tracks new-set adds, deep cuts and daily activity', () => {
    const review = build((builder) => {
      builder.addChangelog({
        cube: 'cube',
        owner: 'alice',
        date: Date.UTC(2026, 0, 2, 12),
        changes: { mainboard: { adds: [card('ab-new'), card('abcdef-new'), card('abc-old')] } },
      });
      builder.addChangelog({
        cube: 'cube',
        owner: 'alice',
        date: Date.UTC(2026, 11, 31, 23),
        changes: { mainboard: { adds: [card('abcd-old')] } },
      });
    });

    const tinkering = review.get('alice')!.tinkering!;
    expect(tinkering.newSets).toEqual([{ set: 'new', name: 'New Set', count: 2 }]);
    expect(tinkering.activity).toHaveLength(365);
    expect(tinkering.activity[1]).toBe(3);
    expect(tinkering.activity[364]).toBe(1);
    expect(tinkering.activity.reduce((sum, count) => sum + count, 0)).toBe(4);
  });

  it('ranks deep cuts by how many other people added the card this year', () => {
    const adds = (owner: string, cube: string, names: string[]) => ({
      cube,
      owner,
      date: NOW,
      changes: { mainboard: { adds: names.map((name) => card(name)) } },
    });
    const review = build((builder) => {
      // alice adds every card; "abcdef" twice, to two cubes.
      builder.addChangelog(adds('alice', 'one', ['popular-a', 'shared-a', 'abcdef-a', 'ab-a']));
      builder.addChangelog(adds('alice', 'two', ['abcdef-a']));
      builder.addChangelog(adds('bob', 'b', ['popular-a', 'shared-a']));
      builder.addChangelog(adds('carol', 'c', ['popular-a']));
    });

    // Cards only alice added come first, the fewer cubes running them (here, shorter names) first.
    expect(review.get('alice')!.tinkering!.deepCuts).toEqual([
      { oracle: 'ab', others: 0 },
      { oracle: 'abcdef', others: 0 },
      { oracle: 'shared', others: 1 },
      { oracle: 'popular', others: 2 },
    ]);
    expect(review.get('carol')!.tinkering!.deepCuts).toEqual([{ oracle: 'popular', others: 2 }]);
  });

  it('finds a weakness, a hot take, a card that is not for you and a favorite designer', () => {
    const seat = (owner: string, packs: { picked: string; pick: number; others: string[] }[]) => ({
      owner,
      picks: [],
      packs,
    });
    const review = build((builder) => {
      for (let i = 0; i < MIN_COMMUNITY_PICKS; i++) {
        builder.addDraft({
          cube: 'cube',
          cubeOwner: 'designer',
          seats: [
            seat(`user${i}`, [
              { picked: 'bomb', pick: 1, others: ['filler'] },
              { picked: 'filler', pick: 8, others: [] },
            ]),
          ],
        });
      }
      for (let i = 0; i < 6; i++) {
        builder.addDraft({
          cube: i < 4 ? 'cube' : 'other',
          cubeOwner: i < 4 ? 'designer' : 'someone',
          seats: [
            seat('alice', [
              { picked: 'filler', pick: 1, others: ['bomb'] },
              { picked: 'pet', pick: 2, others: [] },
            ]),
          ],
        });
      }
    });

    const drafting = review.get('alice')!.drafting!;
    expect(drafting.weakness?.oracle).toBe('filler');
    expect(drafting.notForYou?.oracle).toBe('bomb');
    expect(drafting.hotTake).toEqual({
      oracle: 'filler',
      userPick: 1,
      communityPick: (50 * 8) / 56 + 6 / 56,
      picks: 6,
    });
    expect(drafting.favoriteDesigner).toEqual({ user: 'designer', drafts: 4, cubes: 1 });
    expect(review.get('designer')!.drafting).toBeUndefined();
  });

  it('pairs each user with the most similar other user', () => {
    const twins = findTwins(
      new Map([
        ['alice', new Set(['a', 'b', 'c', 'd'])],
        ['bob', new Set(['a', 'b', 'c', 'e'])],
        ['carol', new Set(['a', 'x', 'y', 'z'])],
        ['dave', new Set(['q'])],
      ]),
      2,
    );

    expect(twins.get('alice')).toEqual({ user: 'bob', shared: 3, cards: ['b', 'c', 'a'] });
    expect(twins.get('bob')?.user).toBe('alice');
    expect(twins.has('carol')).toBe(false);
    expect(twins.has('dave')).toBe(false);
  });
});
