import { type Changes, isBoardChanges } from '@utils/datatypes/Card';
import type AnnualReview from '@utils/datatypes/AnnualReview';
import type {
  AnnualReviewCardCount,
  AnnualReviewCubeCount,
  AnnualReviewCubeOwner,
  AnnualReviewCut,
  AnnualReviewDeepCut,
  AnnualReviewDesigner,
  AnnualReviewDrafting,
  AnnualReviewFan,
  AnnualReviewLabelCount,
  AnnualReviewPickPosition,
  AnnualReviewPickRate,
  AnnualReviewSetCount,
  AnnualReviewTinkering,
  AnnualReviewTwin,
} from '@utils/datatypes/AnnualReview';

/**
 * Builds every user's annual review (Your Year in Cube) from a year of changelogs and drafts. The job streams changelogs
 * and drafts in, in any order, then calls build() once. Nothing here does I/O: cards are resolved
 * through the lookup the job passes in.
 */

export interface AnnualReviewCardInfo {
  oracle: string;
  // The set the card was first printed in, whichever printing was added.
  set: string;
  setName: string;
  // Basic lands are left out of every card list.
  basic: boolean;
  // How many cubes run the card, from the card catalog. Breaks ties between deep cuts.
  cubeCount?: number;
  // The expansion that introduced the card, when that happened this year.
  debut?: { set: string; name: string };
}

export type AnnualReviewCardLookup = (cardID: string) => AnnualReviewCardInfo | undefined;

export interface AnnualReviewChangelogInput {
  cube: string;
  // Changelogs don't record who made the change, so it is credited to the cube's owner.
  owner: string;
  date: number;
  changes: Changes;
}

export interface AnnualReviewPackDecision {
  picked: string;
  // Pick number within the pack, starting at 1.
  pick: number;
  // The other cards in the pack when the pick was made.
  others: string[];
}

export interface AnnualReviewSeatInput {
  owner: string;
  picks: string[];
  // Only in-browser drafts can be replayed into pack decisions; other drafts leave this empty.
  packs: AnnualReviewPackDecision[];
  colors?: string;
  archetype?: string;
}

export interface AnnualReviewDraftInput {
  cube: string;
  cubeOwner?: string;
  // Seats held by signed-in users. Bots and guests are left out.
  seats: AnnualReviewSeatInput[];
}

export const TOP_COUNT = 5;
// Card lists are one longer, so they fill two rows of three on a phone.
export const CARD_COUNT = 6;
// A card must have been in the user's packs this often to count toward their pick-rate lists...
export const MIN_USER_SEEN = 3;
// ...and in everyone's packs this often for the community rate to mean anything.
export const MIN_COMMUNITY_SEEN = 50;
// The single-card picks (weakness, not for you) need the card in the user's packs this often.
export const MIN_SINGLE_SEEN = 5;
// A hot take needs the user to have taken the card this often, and everyone this often.
export const MIN_USER_PICKS = 3;
export const MIN_COMMUNITY_PICKS = 50;
// Twins are matched on cards they share. Cards nearly everyone has say little about taste and
// would make the matching quadratic, so cards held by more users than this are skipped.
const TWIN_MAX_HOLDERS = 500;
const DESIGN_TWIN_MIN_CARDS = 10;
const DESIGN_TWIN_MIN_SHARED = 5;
const DRAFT_TWIN_MIN_CARDS = 5;
const DRAFT_TWIN_MIN_SHARED = 3;
// A card is one the user favors when they take it this much more often than everyone else.
const FAVORED_LIFT = 0.15;

const DAY_MS = 24 * 60 * 60 * 1000;
const IGNORED_BOARDS = new Set(['maybeboard']);

interface TinkerState {
  changes: number;
  added: number;
  removed: number;
  cubes: Map<string, number>;
  adds: Map<string, number>;
  sets: Map<string, { name: string; count: number }>;
  newSets: Map<string, { name: string; count: number }>;
  cuts: AnnualReviewCut[];
  activity: number[];
}

interface DraftState {
  drafts: number;
  cubes: Map<string, number>;
  picks: Map<string, number>;
  seen: Map<string, number>;
  taken: Map<string, number>;
  pickPositions: Map<string, PickPositionTotal>;
  designers: Map<string, FanState>;
  colors: Map<string, number>;
  archetypes: Map<string, number>;
}

interface PickPositionTotal {
  sum: number;
  count: number;
}

interface CubeDraftState {
  owner?: string;
  count: number;
  drafters: Set<string>;
}

interface FanState {
  count: number;
  cubes: Set<string>;
}

const increment = <K>(map: Map<K, number>, key: K, by = 1) => {
  map.set(key, (map.get(key) ?? 0) + by);
};

const incrementNamed = (map: Map<string, { name: string; count: number }>, key: string, name: string) => {
  const entry = map.get(key);
  if (entry) {
    entry.count += 1;
  } else {
    map.set(key, { name, count: 1 });
  }
};

const addPickPosition = (map: Map<string, PickPositionTotal>, oracle: string, pick: number) => {
  const entry = map.get(oracle);
  if (entry) {
    entry.sum += pick;
    entry.count += 1;
  } else {
    map.set(oracle, { sum: pick, count: 1 });
  }
};

const addToGroup = (map: Map<string, FanState>, user: string, cube: string) => {
  let entry = map.get(user);
  if (!entry) {
    entry = { count: 0, cubes: new Set() };
    map.set(user, entry);
  }
  entry.count += 1;
  entry.cubes.add(cube);
};

const compareKeys = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * For each user, the other user whose card set overlaps theirs the most (by Jaccard similarity),
 * found through an inverted index so only users who share a card are ever compared.
 */
export const findTwins = (
  sets: Map<string, Set<string>>,
  minShared: number,
  maxHolders: number = TWIN_MAX_HOLDERS,
): Map<string, AnnualReviewTwin> => {
  const holders = new Map<string, string[]>();
  for (const [user, cards] of sets) {
    for (const card of cards) {
      const list = holders.get(card);
      if (list) list.push(user);
      else holders.set(card, [user]);
    }
  }

  const twins = new Map<string, AnnualReviewTwin>();
  for (const [user, cards] of sets) {
    const overlap = new Map<string, number>();
    for (const card of cards) {
      const users = holders.get(card)!;
      if (users.length > maxHolders) continue;
      for (const other of users) {
        if (other !== user) increment(overlap, other);
      }
    }

    let best: { user: string; score: number } | undefined;
    for (const [other, shared] of overlap) {
      if (shared < minShared) continue;
      const score = shared / (cards.size + sets.get(other)!.size - shared);
      if (!best || score > best.score || (score === best.score && other < best.user)) {
        best = { user: other, score };
      }
    }
    if (!best) continue;

    const theirs = sets.get(best.user)!;
    const common = [...cards]
      .filter((card) => theirs.has(card))
      .sort((a, b) => holders.get(a)!.length - holders.get(b)!.length || compareKeys(a, b));
    twins.set(user, { user: best.user, shared: common.length, cards: common.slice(0, CARD_COUNT) });
  }
  return twins;
};

/** addedTmsp has been stored as a number, a numeric string and a date string over the years. */
export const parseTimestamp = (value: unknown): number | undefined => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return undefined;
};

/** Splits a stored deck name like "WU Flyers" into its colors and archetype. */
export const parseDeckLabel = (label: string | undefined): { colors?: string; archetype?: string } => {
  if (!label) return {};
  const [first, ...rest] = label.trim().split(/\s+/);
  if (!first || !/^[WUBRGC]+$/.test(first)) return {};
  const archetype = rest.join(' ');
  return { colors: first, archetype: archetype || undefined };
};

/** Top entries of a count map, highest first; ties go to the higher tiebreak, then the key. */
const topCounts = <K extends string>(
  map: Map<K, number>,
  limit: number,
  tiebreak: (key: K) => number = () => 0,
): [K, number][] =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1] || tiebreak(b[0]) - tiebreak(a[0]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, limit);

const setCounts = (map: Map<string, { name: string; count: number }>): AnnualReviewSetCount[] =>
  [...map.entries()]
    .sort((a, b) => b[1].count - a[1].count || compareKeys(a[0], b[0]))
    .map(([set, { name, count }]) => ({ set, name, count }));

/**
 * "Top x%" for each value among all values, where 1 is the best. Ties share the better rank,
 * and nobody is placed above the top 1%.
 */
export const topPercentiles = (values: number[]): ((value: number) => number) => {
  const sorted = [...values].sort((a, b) => b - a);
  const firstIndex = new Map<number, number>();
  sorted.forEach((value, index) => {
    if (!firstIndex.has(value)) firstIndex.set(value, index);
  });
  return (value: number) => {
    const better = firstIndex.get(value) ?? sorted.length;
    return Math.min(100, Math.max(1, Math.ceil(((better + 1) / Math.max(1, sorted.length)) * 100)));
  };
};

export class AnnualReviewBuilder {
  private readonly tinkerers = new Map<string, TinkerState>();
  private readonly drafters = new Map<string, DraftState>();
  private readonly cubeDrafts = new Map<string, CubeDraftState>();
  private readonly fans = new Map<string, Map<string, FanState>>();
  private readonly globalAdds = new Map<string, number>();
  private readonly cubeCounts = new Map<string, number>();
  // How many users added each card this year; filled in by build().
  private readonly adders = new Map<string, number>();
  private readonly communitySeen = new Map<string, number>();
  private readonly communityTaken = new Map<string, number>();
  private readonly communityPickPositions = new Map<string, PickPositionTotal>();
  private readonly yearStart: number;
  private readonly daysInYear: number;

  constructor(
    private readonly year: number,
    private readonly lookup: AnnualReviewCardLookup,
  ) {
    this.yearStart = Date.UTC(year, 0, 1);
    this.daysInYear = Math.round((Date.UTC(year + 1, 0, 1) - this.yearStart) / DAY_MS);
  }

  private card(cardID: string | undefined): AnnualReviewCardInfo | undefined {
    if (!cardID) return undefined;
    const info = this.lookup(cardID);
    return info?.oracle && !info.basic ? info : undefined;
  }

  private tinkerState(owner: string): TinkerState {
    let state = this.tinkerers.get(owner);
    if (!state) {
      state = {
        changes: 0,
        added: 0,
        removed: 0,
        cubes: new Map(),
        adds: new Map(),
        sets: new Map(),
        newSets: new Map(),
        cuts: [],
        activity: new Array(this.daysInYear).fill(0),
      };
      this.tinkerers.set(owner, state);
    }
    return state;
  }

  private draftState(owner: string): DraftState {
    let state = this.drafters.get(owner);
    if (!state) {
      state = {
        drafts: 0,
        cubes: new Map(),
        picks: new Map(),
        seen: new Map(),
        taken: new Map(),
        pickPositions: new Map(),
        designers: new Map(),
        colors: new Map(),
        archetypes: new Map(),
      };
      this.drafters.set(owner, state);
    }
    return state;
  }

  private recordAdd(state: TinkerState, cardID: string | undefined) {
    state.added += 1;
    const card = this.card(cardID);
    if (!card) return;
    increment(state.adds, card.oracle);
    increment(this.globalAdds, card.oracle);
    incrementNamed(state.sets, card.set, card.setName);
    if (card.debut) incrementNamed(state.newSets, card.debut.set, card.debut.name);
    if (card.cubeCount !== undefined) this.cubeCounts.set(card.oracle, card.cubeCount);
  }

  private recordCut(state: TinkerState, cube: string, date: number, cardID: string | undefined, addedTmsp: unknown) {
    state.removed += 1;
    const card = this.card(cardID);
    const added = parseTimestamp(addedTmsp);
    if (!card || added === undefined || added <= 0 || added > date) return;

    const days = Math.floor((date - added) / DAY_MS);
    // One entry per card: a card cut from two cubes shows its longer stay.
    const existing = state.cuts.find((cut) => cut.oracle === card.oracle);
    if (existing) {
      if (days > existing.days) {
        existing.days = days;
        existing.cube = cube;
      }
    } else {
      state.cuts.push({ oracle: card.oracle, cube, days });
    }
    state.cuts.sort((a, b) => b.days - a.days);
    state.cuts.length = Math.min(state.cuts.length, CARD_COUNT);
  }

  addChangelog({ cube, owner, date, changes }: AnnualReviewChangelogInput): void {
    const state = this.tinkerState(owner);
    let changeCount = 0;

    for (const [board, value] of Object.entries(changes)) {
      if (board === 'version' || IGNORED_BOARDS.has(board.toLowerCase()) || !isBoardChanges(value)) continue;

      for (const add of value.adds ?? []) {
        changeCount += 1;
        this.recordAdd(state, add.cardID);
      }
      for (const remove of value.removes ?? []) {
        changeCount += 1;
        this.recordCut(state, cube, date, remove.oldCard?.cardID, remove.oldCard?.addedTmsp);
      }
      for (const swap of value.swaps ?? []) {
        changeCount += 1;
        // Swapping printings of the same card isn't an add or a cut.
        const oldOracle = this.lookup(swap.oldCard?.cardID ?? '')?.oracle;
        const newOracle = this.lookup(swap.card?.cardID ?? '')?.oracle;
        if (oldOracle !== newOracle) {
          this.recordAdd(state, swap.card?.cardID);
          this.recordCut(state, cube, date, swap.oldCard?.cardID, swap.oldCard?.addedTmsp);
        }
      }
      changeCount += value.edits?.length ?? 0;
    }

    if (changeCount === 0) {
      if (state.changes === 0) this.tinkerers.delete(owner);
      return;
    }
    state.changes += changeCount;
    increment(state.cubes, cube, changeCount);
    const day = Math.floor((date - this.yearStart) / DAY_MS);
    if (day >= 0 && day < this.daysInYear) state.activity[day]! += changeCount;
  }

  addDraft({ cube, cubeOwner, seats }: AnnualReviewDraftInput): void {
    let cubeState = this.cubeDrafts.get(cube);
    if (!cubeState) {
      cubeState = { owner: cubeOwner, count: 0, drafters: new Set() };
      this.cubeDrafts.set(cube, cubeState);
    }
    cubeState.count += 1;

    for (const seat of seats) {
      cubeState.drafters.add(seat.owner);

      const state = this.draftState(seat.owner);
      if (cubeOwner && seat.owner !== cubeOwner) {
        let ownerFans = this.fans.get(cubeOwner);
        if (!ownerFans) {
          ownerFans = new Map();
          this.fans.set(cubeOwner, ownerFans);
        }
        addToGroup(ownerFans, seat.owner, cube);
        addToGroup(state.designers, cubeOwner, cube);
      }

      state.drafts += 1;
      increment(state.cubes, cube);
      for (const oracle of seat.picks) increment(state.picks, oracle);
      for (const { picked, pick, others } of seat.packs) {
        increment(state.seen, picked);
        increment(state.taken, picked);
        increment(this.communitySeen, picked);
        increment(this.communityTaken, picked);
        addPickPosition(state.pickPositions, picked, pick);
        addPickPosition(this.communityPickPositions, picked, pick);
        for (const oracle of others) {
          increment(state.seen, oracle);
          increment(this.communitySeen, oracle);
        }
      }
      if (seat.colors) increment(state.colors, seat.colors);
      if (seat.archetype) increment(state.archetypes, seat.archetype);
    }
  }

  private buildTinkering(
    state: TinkerState,
    percentile: (value: number) => number,
    twin: AnnualReviewTwin | undefined,
  ): AnnualReviewTinkering {
    const cardCounts = (entries: [string, number][]): AnnualReviewCardCount[] =>
      entries.map(([oracle, count]) => ({ oracle, count }));
    return {
      changes: state.changes,
      cubes: state.cubes.size,
      topPercent: percentile(state.changes),
      added: state.added,
      removed: state.removed,
      topCubes: topCounts(state.cubes, TOP_COUNT).map(([cube, count]) => ({ cube, count })),
      // Most cards are added once, so ties go to the cards everyone was adding this year.
      topAdded: cardCounts(topCounts(state.adds, CARD_COUNT, (oracle) => this.globalAdds.get(oracle) ?? 0)),
      topSets: setCounts(state.sets).slice(0, TOP_COUNT),
      longestCuts: state.cuts,
      newSets: setCounts(state.newSets),
      // The cards the fewest other people added this year; ties go to the cards fewer cubes run.
      deepCuts: [...state.adds.keys()]
        .map((oracle): AnnualReviewDeepCut => ({ oracle, others: (this.adders.get(oracle) ?? 1) - 1 }))
        .sort(
          (a, b) =>
            a.others - b.others ||
            (this.cubeCounts.get(a.oracle) ?? Infinity) - (this.cubeCounts.get(b.oracle) ?? Infinity) ||
            compareKeys(a.oracle, b.oracle),
        )
        .slice(0, CARD_COUNT),
      twin,
      activity: state.activity,
    };
  }

  private pickRates(state: DraftState): AnnualReviewPickRate[] {
    const rates: AnnualReviewPickRate[] = [];
    for (const [oracle, seen] of state.seen) {
      const communitySeen = this.communitySeen.get(oracle) ?? 0;
      if (seen < MIN_USER_SEEN || communitySeen < MIN_COMMUNITY_SEEN) continue;
      rates.push({
        oracle,
        userRate: (state.taken.get(oracle) ?? 0) / seen,
        communityRate: (this.communityTaken.get(oracle) ?? 0) / communitySeen,
        seen,
      });
    }
    return rates;
  }

  private hotTake(state: DraftState): AnnualReviewPickPosition | undefined {
    let best: AnnualReviewPickPosition | undefined;
    for (const [oracle, { sum, count }] of state.pickPositions) {
      const community = this.communityPickPositions.get(oracle);
      if (count < MIN_USER_PICKS || !community || community.count < MIN_COMMUNITY_PICKS) continue;
      const userPick = sum / count;
      const communityPick = community.sum / community.count;
      if (communityPick - userPick < 1) continue;
      if (!best || communityPick - userPick > best.communityPick - best.userPick) {
        best = { oracle, userPick, communityPick, picks: count };
      }
    }
    return best;
  }

  private buildDrafting(
    state: DraftState,
    percentile: (value: number) => number,
    rates: AnnualReviewPickRate[],
    twin: AnnualReviewTwin | undefined,
  ): AnnualReviewDrafting {
    const passes = new Map<string, number>();
    for (const [oracle, seen] of state.seen) {
      const passed = seen - (state.taken.get(oracle) ?? 0);
      if (passed > 0) passes.set(oracle, passed);
    }

    const byLift = (a: AnnualReviewPickRate, b: AnnualReviewPickRate) =>
      b.userRate - b.communityRate - (a.userRate - a.communityRate) || b.seen - a.seen;
    const labels = (map: Map<string, number>): AnnualReviewLabelCount[] =>
      topCounts(map, map.size).map(([label, count]) => ({ label, count }));

    return {
      drafts: state.drafts,
      cubes: state.cubes.size,
      topPercent: percentile(state.drafts),
      topCubes: topCounts(state.cubes, TOP_COUNT).map(([cube, count]) => ({ cube, count })),
      topPicks: topCounts(state.picks, CARD_COUNT).map(([oracle, count]) => ({ oracle, count })),
      topPasses: topCounts(passes, CARD_COUNT).map(([oracle, count]) => ({ oracle, count })),
      preferred: rates
        .filter((rate) => rate.userRate > rate.communityRate)
        .sort(byLift)
        .slice(0, CARD_COUNT),
      avoided: rates
        .filter((rate) => rate.userRate < rate.communityRate)
        .sort((a, b) => byLift(b, a))
        .slice(0, CARD_COUNT),
      colors: labels(state.colors),
      archetypes: labels(state.archetypes).slice(0, TOP_COUNT),
      weakness: rates
        .filter((rate) => rate.seen >= MIN_SINGLE_SEEN && rate.userRate >= 0.75)
        .sort((a, b) => b.userRate - a.userRate || b.seen - a.seen)[0],
      hotTake: this.hotTake(state),
      notForYou: rates
        .filter((rate) => rate.seen >= MIN_SINGLE_SEEN && rate.userRate <= 0.1 && rate.communityRate >= 0.33)
        .sort((a, b) => b.communityRate - b.userRate - (a.communityRate - a.userRate) || b.seen - a.seen)[0],
      favoriteDesigner: [...state.designers.entries()]
        .sort((a, b) => b[1].count - a[1].count || b[1].cubes.size - a[1].cubes.size || compareKeys(a[0], b[0]))
        .map(([user, { count, cubes }]): AnnualReviewDesigner => ({ user, drafts: count, cubes: cubes.size }))[0],
      twin,
    };
  }

  private buildCubeOwner(
    owner: string,
    ownedCubes: [string, CubeDraftState][],
    percentile: (value: number) => number,
  ): AnnualReviewCubeOwner | undefined {
    if (ownedCubes.length === 0) return undefined;

    const drafters = new Set<string>();
    let drafts = 0;
    for (const [, cube] of ownedCubes) {
      drafts += cube.count;
      for (const drafter of cube.drafters) {
        if (drafter !== owner) drafters.add(drafter);
      }
    }

    const sorted = [...ownedCubes].sort((a, b) => b[1].count - a[1].count || b[1].drafters.size - a[1].drafters.size);
    const [topId, top] = sorted[0]!;

    let biggestFan: AnnualReviewFan | undefined;
    for (const [user, fan] of this.fans.get(owner) ?? []) {
      if (
        !biggestFan ||
        fan.count > biggestFan.count ||
        (fan.count === biggestFan.count && fan.cubes.size > biggestFan.cubes)
      ) {
        biggestFan = { user, cubes: fan.cubes.size, count: fan.count };
      }
    }

    return {
      drafts,
      drafters: drafters.size,
      mostDrafted: { cube: topId, count: top.count, drafters: top.drafters.size, topPercent: percentile(top.count) },
      topCubes: sorted.slice(0, TOP_COUNT).map(([cube, { count }]): AnnualReviewCubeCount => ({ cube, count })),
      biggestFan,
    };
  }

  /** One AnnualReview per user with anything to show for the year. */
  build(now: number = Date.now()): AnnualReview[] {
    const tinkerPercentile = topPercentiles([...this.tinkerers.values()].map((state) => state.changes));
    const draftPercentile = topPercentiles([...this.drafters.values()].map((state) => state.drafts));
    const cubePercentile = topPercentiles([...this.cubeDrafts.values()].map((cube) => cube.count));

    const ownedCubes = new Map<string, [string, CubeDraftState][]>();
    for (const entry of this.cubeDrafts) {
      const owner = entry[1].owner;
      if (!owner) continue;
      const list = ownedCubes.get(owner) ?? [];
      list.push(entry);
      ownedCubes.set(owner, list);
    }

    const designSets = new Map<string, Set<string>>();
    for (const [owner, state] of this.tinkerers) {
      if (state.adds.size >= DESIGN_TWIN_MIN_CARDS) designSets.set(owner, new Set(state.adds.keys()));
    }
    const designTwins = findTwins(designSets, DESIGN_TWIN_MIN_SHARED);

    const rates = new Map<string, AnnualReviewPickRate[]>();
    const favoredSets = new Map<string, Set<string>>();
    for (const [owner, state] of this.drafters) {
      const userRates = this.pickRates(state);
      rates.set(owner, userRates);
      const favored = userRates.filter((rate) => rate.userRate - rate.communityRate >= FAVORED_LIFT);
      if (favored.length >= DRAFT_TWIN_MIN_CARDS) favoredSets.set(owner, new Set(favored.map((rate) => rate.oracle)));
    }
    const draftTwins = findTwins(favoredSets, DRAFT_TWIN_MIN_SHARED);

    this.adders.clear();
    for (const state of this.tinkerers.values()) {
      for (const oracle of state.adds.keys()) increment(this.adders, oracle);
    }

    const users = new Set([...this.tinkerers.keys(), ...this.drafters.keys(), ...ownedCubes.keys()]);
    const results: AnnualReview[] = [];
    for (const owner of users) {
      const tinker = this.tinkerers.get(owner);
      const draft = this.drafters.get(owner);
      results.push({
        owner,
        year: this.year,
        tinkering: tinker ? this.buildTinkering(tinker, tinkerPercentile, designTwins.get(owner)) : undefined,
        drafting: draft
          ? this.buildDrafting(draft, draftPercentile, rates.get(owner) ?? [], draftTwins.get(owner))
          : undefined,
        cubeOwner: this.buildCubeOwner(owner, ownedCubes.get(owner) ?? [], cubePercentile),
        dateCreated: now,
        dateLastUpdated: now,
      });
    }
    return results;
  }
}
