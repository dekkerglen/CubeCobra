import type { PrimerTab } from '../primerTabs';
import type { BannerThemeKey } from '../bannerTheme';
import { safeHttpUrl } from '../safeUrl';
import { slugify } from '../slugify';
import Card, { CardStatus, VoucherCard } from './Card';
import { DraftFormat } from './Draft';
import User from './User';

export const CUBE_VISIBILITY = {
  PUBLIC: 'pu',
  PRIVATE: 'pr',
  UNLISTED: 'un',
};

export const PRICE_VISIBILITY = {
  PUBLIC: 'pu',
  PRIVATE: 'pr',
};

export interface CubeImage {
  uri: string;
  artist: string;
  id: string;
  imageName: string;
}

export interface TagColor {
  color: string | null;
  tag: string;
}

export interface BoardDefinition {
  name: string;
}

// Display view options for cube list pages
export type CubeDisplayView = 'table' | 'spoiler' | 'curve' | 'stacks';

export interface ViewDefinition {
  name: string;
  boards: string[]; // Array of board keys to display in this view
  displayView: CubeDisplayView; // Default display mode
  defaultSorts: string[]; // 4 sort options
  mixBoards?: boolean; // Mix the boards in the view rather than show them separately
  defaultFilter?: string; // Optional default filter query
}

// Custom sort category - a tuple of [label, filter]
export interface CustomSortCategory {
  label: string;
  filter: string; // Filter syntax string to match cards
}

// Custom sort definition
export interface CustomSort {
  name: string; // Display name/label for this sort
  categories: CustomSortCategory[]; // Array of category tuples
  matchFirstOnly: boolean; // If true, match cards to first category only
}

export interface CubeCards {
  mainboard: Card[];
  maybeboard: Card[];
  [boardName: string]: Card[]; // Support flexible boards
}

// Maximum number of boards allowed per cube
export const MAX_BOARDS = 12;

// Default board definitions for cubes
export const DEFAULT_BOARDS: BoardDefinition[] = [{ name: 'Mainboard' }, { name: 'Maybeboard' }, { name: 'Basics' }];

/**
 * Gets the board definitions for a cube by deriving them from the cards structure.
 * If cards are not provided, returns DEFAULT_BOARDS.
 *
 * @param _cube - The cube object (unused now, kept for backwards compatibility)
 * @param cards - Optional cards structure to derive boards from (can be partial)
 * @returns Array of board definitions
 */
export function getBoardDefinitions(_cube: Cube, cards?: Record<string, Card[]> | CubeCards): BoardDefinition[] {
  if (!cards) {
    // No cards provided, return defaults
    return DEFAULT_BOARDS;
  }

  // Derive boards from cards object keys (excluding 'id' which might be present)
  const boardNames = Object.keys(cards).filter((key) => key !== 'id');

  if (boardNames.length === 0) {
    return DEFAULT_BOARDS;
  }

  // Convert board keys back to proper names (capitalize first letter)
  return boardNames.map((key) => ({
    name: key.charAt(0).toUpperCase() + key.slice(1),
  }));
}

/**
 * Converts a board name to a storage key (lowercase for compatibility)
 */
export function boardNameToKey(boardName: string): string {
  return boardName.toLowerCase().replace(/\s+/g, '');
}

// Card containers are plain objects indexed by board key, so a board key must never collide
// with an Object.prototype member (e.g. `__proto__` or `constructor`) or with the non-board
// entries that travel alongside the boards (`id` on stored cards, `version` on change sets).
const RESERVED_BOARD_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'id', 'version']);

/**
 * True when `key` can't be used as a board key.
 */
export function isReservedBoardKey(key: string): boolean {
  return RESERVED_BOARD_KEYS.has(key) || key in Object.prototype;
}

/**
 * Gets the default boards for a new cube
 */
export function getNewCubeBoards(): BoardDefinition[] {
  return DEFAULT_BOARDS.map((board) => ({ ...board }));
}

/**
 * Validates board definitions
 */
export function validateBoardDefinitions(boards: BoardDefinition[]): { valid: boolean; error?: string } {
  if (!Array.isArray(boards) || boards.some((b) => !b || typeof b.name !== 'string')) {
    return { valid: false, error: 'Invalid board configuration' };
  }

  if (boards.length > MAX_BOARDS) {
    return { valid: false, error: `Cannot have more than ${MAX_BOARDS} boards` };
  }

  if (boards.length === 0) {
    return { valid: false, error: 'Must have at least one board' };
  }

  // Check for duplicate board names (case-insensitive)
  const names = boards.map((b) => b.name.toLowerCase());
  const uniqueNames = new Set(names);
  if (names.length !== uniqueNames.size) {
    return { valid: false, error: 'Board names must be unique' };
  }

  // Check for duplicate board keys (e.g. "A B" and "AB" both map to "ab")
  const keys = boards.map((b) => boardNameToKey(b.name));
  const uniqueKeys = new Set(keys);
  if (keys.length !== uniqueKeys.size) {
    return { valid: false, error: 'Board names resolve to the same key (check for differences in spacing only)' };
  }

  // Check for empty names
  if (boards.some((b) => !b.name.trim())) {
    return { valid: false, error: 'Board names cannot be empty' };
  }

  const reserved = boards.find((b) => isReservedBoardKey(boardNameToKey(b.name)));
  if (reserved) {
    return { valid: false, error: `"${reserved.name}" can't be used as a board name. Please choose a different name.` };
  }

  return { valid: true };
}

// Longest custom image URL a cube editor can store on a card.
export const MAX_CARD_IMAGE_URL_LENGTH = 2048;

/**
 * Returns the normalized URL when `value` is an absolute http(s) URL short enough to store as a
 * custom card image, otherwise undefined. Custom images are fetched by the server when pack
 * images are rendered, so nothing else may be persisted.
 */
export function safeCardImageUrl(value: unknown): string | undefined {
  const url = safeHttpUrl(value);
  return url && url.length <= MAX_CARD_IMAGE_URL_LENGTH ? url : undefined;
}

/**
 * Drops custom image URLs that aren't safe http(s) URLs from a card and its voucher cards, in
 * place. Empty values are kept so an edit can still clear a custom image.
 */
export function sanitizeCardImageUrls(card: Pick<Card, 'imgUrl' | 'imgBackUrl'> & { voucher_cards?: VoucherCard[] }) {
  for (const field of ['imgUrl', 'imgBackUrl'] as const) {
    if (!card[field]) continue;
    const url = safeCardImageUrl(card[field]);
    if (url) {
      card[field] = url;
    } else {
      delete card[field];
    }
  }
  if (Array.isArray(card.voucher_cards)) {
    for (const voucherCard of card.voucher_cards) {
      if (voucherCard && typeof voucherCard === 'object') {
        sanitizeCardImageUrls(voucherCard);
      }
    }
  }
}

// Maximum number of views allowed per cube
export const MAX_VIEWS = 20;

// Most cards a cube can hold, counted across all of its boards (maybeboard included). Matches
// CARD_LIMIT in CubeDynamoDao, which refuses to persist anything larger.
export const MAX_CUBE_CARDS = 10000;

// Default sort options (same as CUBE_DEFAULT_SORTS in Sort.ts, duplicated to avoid circular import)
export const VIEW_DEFAULT_SORTS = ['Color Category', 'Types-Multicolor', 'Mana Value', 'Alphabetical'] as const;

// Default view definitions for cubes
export const DEFAULT_VIEWS: ViewDefinition[] = [
  {
    name: 'Mainboard',
    boards: ['mainboard'],
    displayView: 'table',
    defaultSorts: [...VIEW_DEFAULT_SORTS],
  },
  {
    name: 'Maybeboard',
    boards: ['maybeboard'],
    displayView: 'table',
    defaultSorts: [...VIEW_DEFAULT_SORTS],
  },
  {
    name: 'Basics',
    boards: ['basics'],
    displayView: 'spoiler',
    defaultSorts: [...VIEW_DEFAULT_SORTS],
  },
];

/**
 * Gets the view definitions for a cube, using defaults if not specified
 */
export function getViewDefinitions(cube: Cube): ViewDefinition[] {
  if (cube.views && cube.views.length > 0) {
    return cube.views;
  }

  // Generate default views using cube's defaultSorts
  const cubeSorts = cube.defaultSorts && cube.defaultSorts.length === 4 ? cube.defaultSorts : [...VIEW_DEFAULT_SORTS];
  return DEFAULT_VIEWS.map((view) => ({
    ...view,
    boards: [...view.boards],
    defaultSorts: [...cubeSorts],
  }));
}

/**
 * Counts the cards across every board a view shows. Board keys are matched
 * case-insensitively, the same way the list page matches view boards to card boards.
 */
export function getViewCardCount(view: ViewDefinition, cards: Record<string, unknown[] | undefined>): number {
  const boards = new Set(view.boards.map((board) => board.toLowerCase()));
  let count = 0;
  for (const [board, list] of Object.entries(cards)) {
    if (boards.has(board.toLowerCase()) && Array.isArray(list)) {
      count += list.length;
    }
  }
  return count;
}

/**
 * Resolves a view from the value carried in the `view` query param.
 *
 * The param normally holds a slug (e.g. "base-packs"), but links predating slug
 * navigation carried the display name ("Base Packs"), so slugify whatever arrives
 * and compare slugs. Returns undefined when nothing matches, letting callers fall
 * back to the cube's first view.
 */
export function findViewBySlug(cube: Cube, slug: string | null | undefined): ViewDefinition | undefined {
  if (!slug) {
    return undefined;
  }
  const target = viewNameToSlug(slug);
  if (!target) {
    return undefined;
  }
  return getViewDefinitions(cube).find((v) => viewNameToSlug(v.name) === target);
}

/**
 * Converts a view name to its URL-safe slug, the canonical form of the `view` query param.
 */
export function viewNameToSlug(viewName: string): string {
  return slugify(viewName);
}

/**
 * Gets the default views for a new cube
 */
export function getNewCubeViews(defaultSorts?: string[]): ViewDefinition[] {
  const sorts = defaultSorts && defaultSorts.length === 4 ? defaultSorts : [...VIEW_DEFAULT_SORTS];
  return DEFAULT_VIEWS.map((view) => ({
    ...view,
    boards: [...view.boards],
    defaultSorts: [...sorts],
  }));
}

/**
 * Validates view definitions
 */
export function validateViewDefinitions(views: ViewDefinition[]): { valid: boolean; error?: string } {
  if (views.length > MAX_VIEWS) {
    return { valid: false, error: `Cannot have more than ${MAX_VIEWS} views` };
  }

  if (views.length === 0) {
    return { valid: false, error: 'Must have at least one view' };
  }

  // Check for duplicate view names (case-insensitive)
  const names = views.map((v) => v.name.toLowerCase());
  const uniqueNames = new Set(names);
  if (names.length !== uniqueNames.size) {
    return { valid: false, error: 'View names must be unique' };
  }

  // Check for empty names
  if (views.some((v) => !v.name.trim())) {
    return { valid: false, error: 'View names cannot be empty' };
  }

  // Views are addressed by slug in the `view` query param, so names that slug to
  // the same value (or to nothing at all) can't be told apart in a URL.
  const seenSlugs = new Set<string>();
  for (const v of views) {
    const slug = viewNameToSlug(v.name);
    if (!slug) {
      return { valid: false, error: `View name "${v.name}" must contain at least one letter or number.` };
    }
    if (seenSlugs.has(slug)) {
      return { valid: false, error: `Two views share the link name "${slug}". Rename one of them.` };
    }
    seenSlugs.add(slug);
  }

  // Check that each view has at least one board
  if (views.some((v) => !v.boards || v.boards.length === 0)) {
    return { valid: false, error: 'Each view must have at least one board' };
  }

  // Check that defaultSorts has 4 elements
  const invalidSortView = views.find((v) => !v.defaultSorts || v.defaultSorts.length !== 4);
  if (invalidSortView) {
    return {
      valid: false,
      error: `View "${invalidSortView.name}" must have exactly 4 sort options (has ${invalidSortView.defaultSorts?.length || 0})`,
    };
  }

  return { valid: true };
}

export const CUBE_CATEGORIES = [
  'Vintage',
  'Legacy+',
  'Legacy',
  'Modern',
  'Premodern',
  'Pioneer',
  'Historic',
  'Standard',
  'Set',
  'Custom',
  'Bar',
];
export type CubeCategory = (typeof CUBE_CATEGORIES)[number];

export const CUBE_PREFIXES = [
  'Powered',
  'Unpowered',
  'Pauper',
  'Peasant',
  'Budget',
  'Silver-bordered',
  'Commander',
  'Battle Box',
  'Multiplayer',
  'Judge Tower',
  'Desert',
  'Twobert',
  'Rules Modified',
  'Color Restricted',
];

interface Cube {
  id: string;
  shortId: string;
  owner: User;
  name: string;
  visibility: string;
  priceVisibility: string;
  featured: boolean;
  categoryOverride?: CubeCategory;
  categoryPrefixes: any[];
  tagColors: TagColor[];
  defaultFormat: number;
  numDecks: number;
  primerTabs: PrimerTab[];
  brief?: string;
  /** Hero banner theme key. Absent means the default. See `@utils/bannerTheme`. */
  bannerTheme?: BannerThemeKey;
  imageName: string;
  // Lotus Cobra perk: an uploaded custom cube image. When set, this takes precedence over the
  // card-art `imageName`. `imgHostedImageUrl` is the stored relative path (cdnUrl applied on read),
  // `imgHostedImageId` links back to the managed HostedImage record.
  imgHostedImageId?: string;
  imgHostedImageUrl?: string;
  date: number; // Legacy field - this is dateLastUpdated, kept for backwards compatibility
  dateCreated: number;
  dateLastUpdated: number;
  defaultSorts: string[];
  showUnsorted?: boolean;
  collapseDuplicateCards?: boolean;
  showInlineTagEmojis?: boolean;
  showTagQuickFilters?: boolean;
  showAllBoards?: boolean;
  useBaseCardData?: boolean;
  showTagColors?: boolean;
  formats: DraftFormat[];
  /** Denormalized count of users following this cube. Source of truth lives in CUBE_LIKE hash rows. */
  likeCount?: number;
  /** Set per-request by server handlers so the client knows whether the current user likes this cube. Not persisted. */
  likedByCurrentUser?: boolean;
  /** Set per-request by server handlers so the owner knows whether they have pinned this cube. Not persisted. */
  pinnedByCurrentUser?: boolean;
  collaborators: string[]; // User IDs of users who can edit this cube (besides the owner)
  defaultStatus: CardStatus;
  defaultPrinting: string;
  disableAlerts: boolean;
  disableCloneAlerts?: boolean;
  disableFollowAlerts?: boolean;
  basics: string[]; // Deprecated - kept for backwards compatibility
  views?: ViewDefinition[]; // View configurations for displaying cube content
  customSorts?: CustomSort[]; // User-defined custom sort configurations
  lastDraftSimulation?: number; // Legacy timestamp from server-persisted simulator runs
  disableDraft?: boolean; // Disable standard draft format
  disableSealed?: boolean; // Disable sealed format
  disableGrid?: boolean; // Disable grid draft format
  disableMultiplayer?: boolean; // Disable multiplayer draft format
  basicsBoard?: string; // Board to use for basics in draft (default: 'Basics', or 'None' for no basics)
  deckbuildSpells?: number; // Max non-land cards in bot-built decks (default 23)
  deckbuildLands?: number; // Max non-basic lands in bot-built decks (default 17)
  defaultDraftSeats?: number; // Default seat count pre-filled for new drafts (default 8)
  tags: any[];
  keywords: string[];
  cardCount: number;
  image: CubeImage;
  version: number;
}

export interface CubeDisplayOptions {
  showUnsorted: boolean;
  collapseDuplicateCards: boolean;
  showInlineTagEmojis: boolean;
  showTagQuickFilters: boolean;
  showAllBoards: boolean;
  useBaseCardData: boolean;
  showTagColors: boolean;
}

export const DEFAULT_CUBE_DISPLAY_OPTIONS: CubeDisplayOptions = {
  showUnsorted: false,
  collapseDuplicateCards: false,
  showInlineTagEmojis: false,
  showTagQuickFilters: true,
  showAllBoards: false,
  useBaseCardData: false,
  showTagColors: true,
};

export const CUBE_DISPLAY_OPTION_KEYS = Object.keys(DEFAULT_CUBE_DISPLAY_OPTIONS) as (keyof CubeDisplayOptions)[];

export const getCubeDisplayOptions = (cube?: Partial<Cube> | null): CubeDisplayOptions => {
  const options = { ...DEFAULT_CUBE_DISPLAY_OPTIONS };
  for (const key of CUBE_DISPLAY_OPTION_KEYS) {
    const value = cube?.[key];
    if (typeof value === 'boolean') {
      options[key] = value;
    }
  }
  return options;
};

export default Cube;
