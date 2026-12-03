import { BaseObject } from './BaseObject';

/**
 * Your Year in Cube: a user's annual review, built once a year by the build_annual_review job.
 * Cards are stored by oracle ID and cubes/users by ID; names and images are looked up when
 * the page is rendered.
 */

export interface AnnualReviewCardCount {
  oracle: string;
  count: number;
}

export interface AnnualReviewCubeCount {
  cube: string;
  count: number;
}

export interface AnnualReviewSetCount {
  set: string;
  name: string;
  count: number;
}

// A card cut from a cube this year, with how long it had been in that cube.
export interface AnnualReviewCut {
  oracle: string;
  cube: string;
  days: number;
}

// A card the user picked at a different rate than everyone else who saw it in a pack.
export interface AnnualReviewPickRate {
  oracle: string;
  // Share of the times this card was in the user's pack that they took it.
  userRate: number;
  communityRate: number;
  seen: number;
}

// A card the user picked earlier than everyone else, by average pick number within the pack.
export interface AnnualReviewPickPosition {
  oracle: string;
  userPick: number;
  communityPick: number;
  picks: number;
}

// A card the user added that few other people added this year.
export interface AnnualReviewDeepCut {
  oracle: string;
  // How many other people added it to one of their cubes this year.
  others: number;
}

// Another user with the most similar cards this year.
export interface AnnualReviewTwin {
  user: string;
  // How many cards they have in common.
  shared: number;
  // The most distinctive of those cards.
  cards: string[];
}

export interface AnnualReviewDesigner {
  user: string;
  drafts: number;
  cubes: number;
}

export interface AnnualReviewLabelCount {
  label: string;
  count: number;
}

export interface AnnualReviewMostDraftedCube {
  cube: string;
  count: number;
  drafters: number;
  // 1 means the cube was in the top 1% of cubes by drafts this year.
  topPercent: number;
}

export interface AnnualReviewFan {
  user: string;
  cubes: number;
  count: number;
}

export interface AnnualReviewTinkering {
  // Card-level changes (adds, removes, swaps and edits) to the user's cubes.
  changes: number;
  cubes: number;
  topPercent: number;
  added: number;
  removed: number;
  topCubes: AnnualReviewCubeCount[];
  topAdded: AnnualReviewCardCount[];
  topSets: AnnualReviewSetCount[];
  longestCuts: AnnualReviewCut[];
  // Cards added from sets first released this year, by set, most first.
  newSets: AnnualReviewSetCount[];
  deepCuts: AnnualReviewDeepCut[];
  twin?: AnnualReviewTwin;
  // Changes per day of the year (UTC), January 1st first.
  activity: number[];
}

export interface AnnualReviewDrafting {
  drafts: number;
  cubes: number;
  topPercent: number;
  topCubes: AnnualReviewCubeCount[];
  topPicks: AnnualReviewCardCount[];
  topPasses: AnnualReviewCardCount[];
  preferred: AnnualReviewPickRate[];
  avoided: AnnualReviewPickRate[];
  // Deck color identities, e.g. 'WU' or 'C', most played first.
  colors: AnnualReviewLabelCount[];
  archetypes: AnnualReviewLabelCount[];
  // The card the user takes most reliably when it's in their pack.
  weakness?: AnnualReviewPickRate;
  hotTake?: AnnualReviewPickPosition;
  // A card everyone else takes that the user keeps passing.
  notForYou?: AnnualReviewPickRate;
  // Whose cubes (other than their own) the user drafted the most.
  favoriteDesigner?: AnnualReviewDesigner;
  twin?: AnnualReviewTwin;
}

export interface AnnualReviewCubeOwner {
  drafts: number;
  // Other signed-in users who drafted one of this user's cubes.
  drafters: number;
  mostDrafted: AnnualReviewMostDraftedCube;
  topCubes: AnnualReviewCubeCount[];
  biggestFan?: AnnualReviewFan;
}

export default interface AnnualReview extends BaseObject {
  owner: string;
  year: number;
  tinkering?: AnnualReviewTinkering;
  drafting?: AnnualReviewDrafting;
  cubeOwner?: AnnualReviewCubeOwner;
}

/** A card as the Your Year in Cube page shows it. */
export interface AnnualReviewCardDisplay {
  oracle: string;
  name: string;
  image: string;
  art: string;
}

/** A cube as the Your Year in Cube page shows it. Deleted cubes keep their ID and get a placeholder name. */
export interface AnnualReviewCubeDisplay {
  id: string;
  name: string;
  image?: string;
  href?: string;
}

/** Everything the Your Year in Cube page needs to render one year. */
export interface AnnualReviewPageData {
  review: AnnualReview;
  cards: Record<string, AnnualReviewCardDisplay>;
  cubes: Record<string, AnnualReviewCubeDisplay>;
  users: Record<string, string>;
}
