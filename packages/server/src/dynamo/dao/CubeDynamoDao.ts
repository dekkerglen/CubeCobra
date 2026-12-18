/**
 * CubeDynamoDao - Data Access Object for Cube entities in a single-table DynamoDB design.
 *
 * STORAGE STRATEGY:
 * - Cube metadata: Stored in DynamoDB with PK = CUBE#{id}, SK = CUBE
 * - Cube cards: Stored in S3 at cube/{id}.json
 * - Cube analytics: Stored in S3 at cube_analytic/{id}.json
 * - Hash rows: Stored with PK = HASH#CUBE#{id}, SK = hashString for search functionality
 *
 * QUERY PATTERNS:
 * - getById(id): Get cube by ID or shortId
 * - queryByOwner(ownerId, sortBy): Get cubes by owner with sorting
 * - queryAllCubes(sortBy): Get all public cubes with sorting
 * - queryByFeatured(sortBy): Get featured cubes with sorting
 * - queryByCategory(category, sortBy): Get cubes by category with sorting
 * - queryByTag(tag, sortBy): Get cubes by tag with sorting
 * - queryByKeyword(keywords, sortBy): Get cubes by name keywords with sorting
 * - queryByOracleId(oracleId, sortBy): Get cubes containing a specific card
 * - queryByMultipleHashes(hashes, sortBy, lastKey, cardCountFilter): Get cubes matching ALL hash criteria
 *   using efficient two-phase querying (first hash + filtering). Uses GSI for sorting (not in-memory).
 *   Card count filters are applied in memory. Supports pagination.
 *   Tip: Put most restrictive criteria first for best performance.
 * - getHashesForCube(cubeId): Get all hash rows for a cube (for cleanup/sweeper operations)
 * - repairHashes(cubeId): Repair hash rows by comparing current vs expected and writing the delta
 *
 * ANALYTICS METHODS:
 * - getAnalytics(cubeId): Get cube analytics from S3
 * - putAnalytics(cubeId, analytic): Update analytics for a single cube
 * - batchPutAnalytics(analytics): Batch update analytics for multiple cubes
 * - deleteAnalytics(cubeId): Delete analytics for a cube
 * - analyticsExist(cubeId): Check if analytics exist for a cube
 *
 * SORTING OPTIONS (for hash-based queries):
 * - 'popularity': Sort by follower count (default)
 * - 'alphabetical': Sort by cube name
 * - 'cards': Sort by card count
 * - 'date': Sort by last updated date
 *
 * HASH ROW STRUCTURE:
 * Hash rows enable efficient search with sortable attributes:
 * - PK: HASH#CUBE#{cubeId} (allows querying all hashes for a cube)
 * - SK: hash string (e.g., "shortid:mycube", "tag:vintage", "oracle:abc123")
 * - GSI1PK: hash string, GSI1SK: FOLLOWERS#... for popularity sorting
 * - GSI2PK: hash string, GSI2SK: NAME#... for alphabetical sorting
 * - GSI3PK: hash string, GSI3SK: CARDS#... for card count sorting
 * - GSI4PK: hash string, GSI4SK: DATE#... for recency sorting
 *
 * CUBE METADATA ROW STRUCTURE:
 * Main cube metadata rows (PK=CUBE#{id}, SK=CUBE) use:
 * - GSI1: Owner + date for querying user's cubes
 * - GSI3: Shard + id for scanning all cubes efficiently
 * Note: GSI2 is NOT used for cube metadata, only for hash rows
 *
 * DUAL WRITE MODE:
 * Supports gradual migration from old cube model by writing to both systems
 * when dualWriteEnabled flag is set.
 */

import {
  BatchGetCommand,
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  QueryCommandInput,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { cdnUrl } from '@utils/cdnUrl';
import { CardStatus, Changes } from '@utils/datatypes/Card';
import Cube, { CubeImage, ViewDefinition } from '@utils/datatypes/Cube';
import { CubeCards } from '@utils/datatypes/Cube';
import { getNewCubeViews } from '@utils/datatypes/Cube';
import { VIEW_DEFAULT_SORTS } from '@utils/datatypes/Cube';
import CubeAnalytic from '@utils/datatypes/CubeAnalytic';
import User from '@utils/datatypes/User';
import { normalizeDraftFormatSteps } from '@utils/draftutil';
import { DEFAULT_BANNER_THEME } from '@utils/bannerTheme';
import { hostedImageToImageData } from '@utils/hostedImagesUtil';
import { PrimerTab, primerTabsFromLegacy } from '@utils/primerTabs';
import { cardFromId, getPlaceholderCard } from 'serverutils/carddb';
import cloudwatch from 'serverutils/cloudwatch';
import { getImageData } from 'serverutils/imageutil';

import { DaoError } from '../../../errors/DaoError';
import { ErrorCode } from '../../../errors/errorCodes';
import { CubeTooLargeError } from '../../errors/CubeTooLargeError';
import { deleteObject, getObject, putObject } from '../s3client';
import { getObjectVersion, listObjectVersions } from '../s3client';
import { BaseDynamoDao, HashRow } from './BaseDynamoDao';
import { ChangelogDynamoDao } from './ChangelogDynamoDao';
import { UserDynamoDao } from './UserDynamoDao';

/**
 * UnhydratedCube is the cube metadata without the owner User object and image.
 * This is what we store in DynamoDB.
 */
export interface UnhydratedCube {
  id: string;
  shortId: string;
  owner: string; // User ID instead of User object
  name: string;
  visibility: string;
  priceVisibility: string;
  featured: boolean;
  categoryOverride?: string;
  categoryPrefixes: any[];
  tagColors: any[];
  defaultFormat: number;
  numDecks: number;
  primerTabs?: PrimerTab[];
  /** @deprecated legacy single-string primer */
  description?: string;
  brief?: string;
  /** Hero banner theme key. Absent means the default. See `@utils/bannerTheme`. */
  bannerTheme?: string;
  imageName: string;
  // Lotus Cobra perk: uploaded custom cube image. See utils Cube.ts for semantics.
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
  formats: any[];
  likeCount?: number;
  /** @deprecated retained on stored rows for the one-time migration to CUBE_LIKE hash rows. */
  following?: string[];
  collaborators: string[]; // User IDs of users who can edit this cube (besides the owner)
  defaultStatus: CardStatus;
  defaultPrinting: string;
  disableAlerts: boolean;
  disableCloneAlerts?: boolean;
  disableFollowAlerts?: boolean;
  basics: string[];
  views?: ViewDefinition[]; // View configurations for displaying cube content
  customSorts?: any[]; // Custom sort definitions
  disableDraft?: boolean; // Disable standard draft format
  disableSealed?: boolean; // Disable sealed format
  disableGrid?: boolean; // Disable grid draft format
  disableMultiplayer?: boolean; // Disable multiplayer draft format
  basicsBoard?: string; // Board to use for basics in draft (default: 'Basics', or 'None' for no basics)
  deckbuildSpells?: number; // Max non-land cards in bot-built decks (default 23)
  deckbuildLands?: number; // Max land cards in bot-built decks (default 17)
  defaultDraftSeats?: number; // Default seat count pre-filled for new drafts (default 8)
  tags: any[];
  keywords: string[];
  cardCount: number;
  version: number;
}

interface QueryResult {
  items: Cube[];
  lastKey?: Record<string, any>;
  /**
   * Set when a multi-hash scan stopped at its page cap without finding anything. The result is a
   * genuine (empty) page, not a failure — the flag only lets callers explain why the list ended.
   */
  scanExhausted?: boolean;
}

/** Replaces a stored legacy `description` with `primerTabs`, so no hydrated cube carries `description`. */
const withPrimerTabs = ({ description, ...rest }: UnhydratedCube) => ({
  ...rest,
  primerTabs: rest.primerTabs ?? primerTabsFromLegacy(description),
});

/**
 * Resolves the cube's display image. Prefers an uploaded custom image (Lotus Cobra perk) when set,
 * otherwise falls back to the card art derived from imageName.
 */
const resolveCubeImage = (item: UnhydratedCube): CubeImage => {
  if (item.imgHostedImageUrl) {
    return hostedImageToImageData(cdnUrl(item.imgHostedImageUrl), item.imgHostedImageId);
  }
  return getImageData(item.imageName);
};

export type SortOrder = 'popularity' | 'alphabetical' | 'cards' | 'date';

const CARD_LIMIT = 10000;

/**
 * Splits a `type:value` hash string on its first colon. Values such as tag names may themselves
 * contain colons, so splitting on every colon would silently truncate them. A missing type or an
 * empty value yields null, so such hashes are skipped rather than queried.
 */
const splitHash = (hash: string): { type: string; value: string } | null => {
  const separator = hash.indexOf(':');

  if (separator <= 0 || separator === hash.length - 1) {
    return null;
  }

  return { type: hash.slice(0, separator), value: hash.slice(separator + 1) };
};

/**
 * Creates a placeholder user for deleted/banned accounts
 */
const createDeletedUserPlaceholder = (userId: string): User => {
  return {
    id: userId,
    username: '[Deleted User]',
    email: '',
    about: '',
    defaultNav: [],
    roles: [],
    theme: 'system',
    hideFeatured: false,
    followerCount: 0,
    followingCount: 0,
    likedCubesCount: 0,
    notifications: [],
    imageName: 'default',
    patron: '',
  } as User;
};

export interface CollaboratorInvite {
  cubeId: string;
  userId: string;
  invitedBy: string;
  invitedAt: number;
}

export class CubeDynamoDao extends BaseDynamoDao<Cube, UnhydratedCube> {
  private readonly userDao: UserDynamoDao;
  private readonly changelogDao?: ChangelogDynamoDao;

  constructor(
    dynamoClient: DynamoDBDocumentClient,
    userDao: UserDynamoDao,
    tableName: string,
    changelogDao?: ChangelogDynamoDao,
  ) {
    super(dynamoClient, tableName);
    this.userDao = userDao;
    this.changelogDao = changelogDao;
  }

  protected itemType(): string {
    return 'CUBE';
  }

  /**
   * Gets the partition key for a cube.
   */
  protected partitionKey(item: Cube): string {
    return this.typedKey(item.id);
  }

  /**
   * Gets the GSI keys for the cube.
   * GSI1: Query by owner and date
   * GSI3: Sharding for scanning all cubes
   * Note: GSI2 is not used for cube metadata (only for hash rows)
   */
  protected GSIKeys(item: Cube): {
    GSI1PK: string | undefined;
    GSI1SK: string | undefined;
    GSI2PK: string | undefined;
    GSI2SK: string | undefined;
    GSI3PK: string | undefined;
    GSI3SK: string | undefined;
    GSI4PK: string | undefined;
    GSI4SK: string | undefined;
  } {
    // Handle both User object and string owner ID
    const ownerId = typeof item.owner === 'string' ? item.owner : item.owner?.id;
    // last digit of ID for sharding
    const shard = item.id.charCodeAt(item.id.length - 1) % 10; // Simple sharding by last character of ID

    return {
      GSI1PK: ownerId ? `${this.itemType()}#OWNER#${ownerId}` : undefined,
      GSI1SK: item.dateLastUpdated ? `DATE#${item.dateLastUpdated}` : undefined,
      GSI2PK: undefined,
      GSI2SK: undefined,
      GSI3PK: `${this.itemType()}#${shard}`,
      GSI3SK: item.id,
      GSI4PK: undefined,
      GSI4SK: undefined,
    };
  }

  /**
   * Dehydrates a Cube to UnhydratedCube for storage.
   */
  protected dehydrateItem(item: Cube): UnhydratedCube {
    return {
      id: item.id,
      shortId: item.shortId,
      owner: typeof item.owner === 'string' ? item.owner : item.owner?.id,
      name: item.name,
      visibility: item.visibility,
      priceVisibility: item.priceVisibility,
      featured: item.featured,
      categoryOverride: item.categoryOverride,
      categoryPrefixes: item.categoryPrefixes,
      tagColors: item.tagColors,
      defaultFormat: item.defaultFormat,
      numDecks: item.numDecks,
      primerTabs: item.primerTabs,
      // Cubes that never got primerTabs keep their stored description rather than losing it.
      description: item.primerTabs ? undefined : (item as any).description,
      brief: item.brief,
      // Spread rather than assign, and drop the default: an unset theme and an explicitly
      // chosen default are the same state, so neither leaves a key behind.
      ...(item.bannerTheme && item.bannerTheme !== DEFAULT_BANNER_THEME ? { bannerTheme: item.bannerTheme } : {}),
      imageName: item.imageName,
      imgHostedImageId: item.imgHostedImageId,
      imgHostedImageUrl: item.imgHostedImageUrl,
      date: item.date,
      dateCreated: item.dateCreated,
      dateLastUpdated: item.dateLastUpdated,
      defaultSorts: item.defaultSorts,
      showUnsorted: item.showUnsorted,
      collapseDuplicateCards: item.collapseDuplicateCards,
      showInlineTagEmojis: item.showInlineTagEmojis,
      showTagQuickFilters: item.showTagQuickFilters,
      showAllBoards: item.showAllBoards,
      useBaseCardData: item.useBaseCardData,
      showTagColors: item.showTagColors,
      formats: item.formats,
      likeCount: item.likeCount,
      collaborators: item.collaborators ?? [],
      defaultStatus: item.defaultStatus,
      defaultPrinting: item.defaultPrinting,
      disableAlerts: item.disableAlerts,
      disableCloneAlerts: item.disableCloneAlerts,
      disableFollowAlerts: item.disableFollowAlerts,
      basics: item.basics,
      views: item.views,
      customSorts: item.customSorts,
      disableDraft: item.disableDraft,
      disableSealed: item.disableSealed,
      disableGrid: item.disableGrid,
      disableMultiplayer: item.disableMultiplayer,
      basicsBoard: item.basicsBoard,
      deckbuildSpells: item.deckbuildSpells,
      deckbuildLands: item.deckbuildLands,
      defaultDraftSeats: item.defaultDraftSeats,
      tags: item.tags,
      keywords: item.keywords,
      cardCount: item.cardCount,
      // Legacy cubes predate the version attribute; normalize the absence to 0 so
      // optimistic-locking comparisons (client and server) never see undefined.
      version: item.version ?? 0,
    };
  }

  /**
   * likeCount belongs to {@link incrementLikeCount}: an atomic ADD that leaves DynamoVersion
   * alone, so optimistic locking cannot see it. A save must carry the stored count forward,
   * or it writes back the count it read earlier and undoes every like or unlike since.
   */
  protected refreshFromStored(stored: UnhydratedCube, item: Cube): void {
    item.likeCount = stored.likeCount;
  }

  /**
   * Hydrates a single UnhydratedCube to Cube.
   * Handles backwards compatibility for legacy basics by migrating them to the basics board.
   */
  protected async hydrateItem(item: UnhydratedCube): Promise<Cube> {
    // Handle cubes with invalid owner
    if (!item.owner) {
      cloudwatch.error(`Cube ${item.id} has null or undefined owner - using deleted user placeholder`);
      const deletedUser = createDeletedUserPlaceholder('deleted');
      const image = resolveCubeImage(item);

      const draftFormats = item.formats || [];
      for (let format of draftFormats) {
        format = normalizeDraftFormatSteps(format);
      }

      // Ensure views are properly initialized
      let views = item.views;

      if (!views || views.length === 0) {
        views = getNewCubeViews(item.defaultSorts);
      } else {
        views = views.map((view) => {
          if (!view.defaultSorts || view.defaultSorts.length !== 4) {
            const defaultSorts = [...(view.defaultSorts || [])];
            while (defaultSorts.length < 4) {
              defaultSorts.push(VIEW_DEFAULT_SORTS[defaultSorts.length] || 'Alphabetical');
            }
            return { ...view, defaultSorts: defaultSorts.slice(0, 4) };
          }
          return view;
        });
        // Don't auto-add deleted views - respect user's configuration
      }

      return {
        ...withPrimerTabs(item),
        owner: deletedUser,
        collaborators: item.collaborators ?? [],
        image,
        views,
      } as Cube;
    }

    const owner = await this.userDao.getById(item.owner);

    // If owner doesn't exist in the database, use placeholder
    if (!owner) {
      cloudwatch.error(
        `Cube ${item.id} has owner ${item.owner} that doesn't exist in database - using deleted user placeholder`,
      );
      const deletedUser = createDeletedUserPlaceholder(item.owner);
      const image = resolveCubeImage(item);

      const draftFormats = item.formats || [];
      for (let format of draftFormats) {
        format = normalizeDraftFormatSteps(format);
      }

      // Ensure views are properly initialized
      let views = item.views;

      if (!views || views.length === 0) {
        views = getNewCubeViews(item.defaultSorts);
      } else {
        views = views.map((view) => {
          if (!view.defaultSorts || view.defaultSorts.length !== 4) {
            const defaultSorts = [...(view.defaultSorts || [])];
            while (defaultSorts.length < 4) {
              defaultSorts.push(VIEW_DEFAULT_SORTS[defaultSorts.length] || 'Alphabetical');
            }
            return { ...view, defaultSorts: defaultSorts.slice(0, 4) };
          }
          return view;
        });
        // Don't auto-add deleted views - respect user's configuration
      }

      return {
        ...withPrimerTabs(item),
        owner: deletedUser,
        collaborators: item.collaborators ?? [],
        image,
        views,
      } as Cube;
    }

    const image = resolveCubeImage(item);

    const draftFormats = item.formats || [];
    // Correct bad custom draft formats on load
    for (let format of draftFormats) {
      format = normalizeDraftFormatSteps(format);
    }

    // Ensure views are properly initialized with defaultSorts
    let views = item.views;

    if (!views || views.length === 0) {
      // No views configured - create defaults
      views = getNewCubeViews(item.defaultSorts);
    } else {
      // Views exist - ensure each has exactly 4 defaultSorts
      views = views.map((view) => {
        if (!view.defaultSorts || view.defaultSorts.length !== 4) {
          // Missing or incomplete defaultSorts - fill with defaults
          const defaultSorts = [...(view.defaultSorts || [])];
          while (defaultSorts.length < 4) {
            defaultSorts.push(VIEW_DEFAULT_SORTS[defaultSorts.length] || 'Alphabetical');
          }
          return {
            ...view,
            defaultSorts: defaultSorts.slice(0, 4),
          };
        }
        return view;
      });
      // Don't auto-add deleted views - respect user's configuration
    }

    return {
      ...withPrimerTabs(item),
      owner: owner,
      collaborators: item.collaborators ?? [],
      image,
      views,
    } as Cube;
  }

  /**
   * Hydrates multiple UnhydratedCubes to Cubes (optimized batch operation).
   */
  protected async hydrateItems(items: UnhydratedCube[]): Promise<Cube[]> {
    if (items.length === 0) {
      return [];
    }

    // Separate items with and without owners
    const itemsWithOwners: UnhydratedCube[] = [];
    const itemsWithoutOwners: UnhydratedCube[] = [];

    for (const item of items) {
      if (!item.owner) {
        cloudwatch.error(`Cube ${item.id} has null or undefined owner - using deleted user placeholder`);
        itemsWithoutOwners.push(item);
      } else {
        itemsWithOwners.push(item);
      }
    }

    // Get owners for valid items
    const ownerIds = itemsWithOwners.map((item) => item.owner);
    const owners = ownerIds.length > 0 ? await this.userDao.batchGet(ownerIds) : [];

    // Hydrate items with owners
    const cubesWithOwners = itemsWithOwners.map((item) => {
      const owner = owners.find((o: User) => o.id === item.owner);

      // If owner doesn't exist, use placeholder
      const finalOwner =
        owner ||
        (() => {
          cloudwatch.error(
            `Cube ${item.id} has owner ${item.owner} that doesn't exist in database - using deleted user placeholder`,
          );
          return createDeletedUserPlaceholder(item.owner);
        })();

      const image = resolveCubeImage(item);

      const draftFormats = item.formats || [];
      for (let format of draftFormats) {
        format = normalizeDraftFormatSteps(format);
      }

      return {
        ...withPrimerTabs(item),
        owner: finalOwner,
        image,
      } as Cube;
    });

    // Hydrate items without owners
    const cubesWithoutOwners = itemsWithoutOwners.map((item) => {
      const deletedUser = createDeletedUserPlaceholder('deleted');
      const image = resolveCubeImage(item);

      const draftFormats = item.formats || [];
      for (let format of draftFormats) {
        format = normalizeDraftFormatSteps(format);
      }

      return {
        ...withPrimerTabs(item),
        owner: deletedUser,
        image,
      } as Cube;
    });

    return [...cubesWithOwners, ...cubesWithoutOwners];
  }

  /**
   * Gets a cube by ID (supports both full ID and shortId).
   */
  public async getById(id: string): Promise<Cube | null | undefined> {
    // Try by full ID first
    const byId = await this.get({
      PK: this.typedKey(id),
      SK: this.itemType(),
    });

    if (byId) {
      return byId;
    }

    // Try by shortId using hash lookup from the new unified table
    const shortIdHash = await this.hash({ type: 'shortid', value: id });
    const hashResult = await this.queryByHashForIdsOnly(shortIdHash, 'popularity', false, undefined, 2);

    if (hashResult.cubeIds.length > 0) {
      const cubeId = hashResult.cubeIds[0]!;
      return this.get({
        PK: this.typedKey(cubeId),
        SK: this.itemType(),
      });
    }

    return null;
  }

  /**
   * Batch gets cubes by IDs.
   */
  public async batchGet(ids: string[]): Promise<Cube[]> {
    if (ids.length === 0) {
      return [];
    }

    // Get all cubes in parallel
    const cubes = await Promise.all(
      ids.map((id) =>
        this.get({
          PK: this.typedKey(id),
          SK: this.itemType(),
        }),
      ),
    );

    return cubes.filter((cube) => cube !== undefined) as Cube[];
  }

  /**
   * Queries cubes by owner with sorting and pagination.
   */
  public async queryByOwner(
    owner: string,
    sortBy: SortOrder = 'date',
    ascending: boolean = false,
    lastKey?: Record<string, any>,
    limit: number = 200,
  ): Promise<QueryResult> {
    // For owner queries, we can only sort by date using GSI1
    // For other sorts, we need to fetch all and sort in memory
    if (sortBy === 'date') {
      const params: QueryCommandInput = {
        TableName: this.tableName,
        IndexName: 'GSI1',
        KeyConditionExpression: 'GSI1PK = :owner',
        ExpressionAttributeValues: {
          ':owner': `${this.itemType()}#OWNER#${owner}`,
        },
        ScanIndexForward: ascending,
        Limit: limit,
        ExclusiveStartKey: lastKey,
      };

      return this.query(params);
    } else {
      // Fetch all cubes for this owner and sort in memory
      const allCubes: Cube[] = [];
      let currentLastKey: Record<string, any> | undefined = undefined;

      do {
        const params: QueryCommandInput = {
          TableName: this.tableName,
          IndexName: 'GSI1',
          KeyConditionExpression: 'GSI1PK = :owner',
          ExpressionAttributeValues: {
            ':owner': `${this.itemType()}#OWNER#${owner}`,
          },
          ScanIndexForward: false,
          Limit: 200,
          ExclusiveStartKey: currentLastKey,
        };

        const result = await this.query(params);
        allCubes.push(...result.items);
        currentLastKey = result.lastKey;
      } while (currentLastKey);

      // Sort in memory
      const sorted = this.sortCubes(allCubes, sortBy, ascending);

      // Apply pagination
      return {
        items: sorted.slice(0, limit),
        lastKey: sorted.length > limit ? { offset: limit } : undefined,
      };
    }
  }

  /**
   * Gets cube cards from S3.
   * Automatically handles backwards compatibility by migrating legacy basics.
   * Loads cube metadata if not provided to access board configuration and legacy basics.
   *
   * @param id - The cube ID
   * @param cube - Optional cube object (will be loaded if not provided)
   */
  public async getCards(id: string, cube?: Cube, options?: { populate?: boolean }): Promise<CubeCards> {
    // populate=false leaves `details` off every card. Routes that ship cards to
    // the client (cube list/about/playtest/etc.) use this so the wire payload
    // stays tiny; the browser fills details from IndexedDB via getCardDetails.
    const populate = options?.populate ?? true;
    try {
      // Load cube metadata if not provided (needed for board config and legacy basics migration)
      if (!cube) {
        cube = (await this.getById(id)) || undefined;
      }

      const cards = await getObject(process.env.DATA_BUCKET!, `cube/${id}.json`);

      // If cards is null or doesn't have mainboard (required), return default empty cards
      if (!cards || !cards.mainboard) {
        cloudwatch.info(`No cards found for cube: ${id}, returning empty default`);
        return {
          mainboard: [],
          maybeboard: [],
        };
      }

      // Track if we migrated legacy basics (need to save to S3)
      let didMigration = false;

      // Migrate legacy basics to the basics board if needed
      if (cube && cube.basics && Array.isArray(cube.basics) && cube.basics.length > 0) {
        // Only migrate if the basics board is empty or doesn't exist
        if (!cards.basics || cards.basics.length === 0) {
          cards.basics = cube.basics.map((cardId: string, index: number) => ({
            cardID: cardId,
            status: cube!.defaultStatus || 'Not Owned',
            finish: cube!.defaultPrinting || 'Non-foil',
            board: 'basics',
            index,
          }));

          didMigration = true;

          // Persist the migration: clear legacy basics and save to DynamoDB and S3
          try {
            // Clear the legacy basics array
            // Use skipTimestampUpdate so this migration doesn't affect the cube's
            // "last edited" sort order in the owner's nav dropdown.
            await this.update(
              {
                ...cube,
                basics: [],
              },
              { skipTimestampUpdate: true },
            );
          } catch (_err) {
            // Continue anyway - migration will happen again next time
          }
        }
      }

      // Count cards across all boards (including flexible boards)
      let totalCardCount = 0;
      for (const [board, list] of Object.entries(cards)) {
        if (board !== 'id' && Array.isArray(list)) {
          totalCardCount += list.length;
        }
      }

      if (totalCardCount > CARD_LIMIT) {
        throw new CubeTooLargeError(id, totalCardCount, CARD_LIMIT);
      }

      // If we migrated legacy basics, save the updated cards to S3 BEFORE adding details
      if (didMigration) {
        try {
          // Cards don't have details yet, so we can save directly
          await putObject(process.env.DATA_BUCKET!, `cube/${id}.json`, cards);
        } catch (_err) {
          // Continue anyway - migration will happen again next time
        }
      }

      for (const [board, list] of Object.entries(cards)) {
        if (board !== 'id') {
          if (populate) {
            this.addDetails(list as any[]);
          }
          for (let i = 0; i < (list as any[]).length; i++) {
            (list as any[])[i].index = i;
            (list as any[])[i].board = board;
          }
        }
      }

      return cards;
    } catch (e: any) {
      // If the error is NoSuchKey (file doesn't exist), return empty default
      if (e.name === 'NoSuchKey' || e.Code === 'NoSuchKey') {
        cloudwatch.info(`Cards file does not exist for cube: ${id}, returning empty default`);
        return {
          mainboard: [],
          maybeboard: [],
        };
      }

      // Too-large is an expected, terminal condition handled by the route layer; don't log
      // it as a server error or wrap it, so its type survives for handleRouteError.
      if (e instanceof CubeTooLargeError) {
        throw e;
      }

      cloudwatch.error(`Failed to load cards for cube: ${id} - ${e.message}`, e.stack);
      throw new Error(`Failed to load cards for cube: ${id} - ${e.message}`);
    }
  }

  /**
   * Lists all versions of cube cards from S3 with version IDs and timestamps.
   * Returns versions sorted by last modified date (newest first).
   *
   * @param id - The cube ID
   * @returns Array of version information including versionId, timestamp, and isLatest flag
   */
  public async listCubeCardsVersions(
    id: string,
  ): Promise<Array<{ versionId: string; timestamp: Date; isLatest: boolean }>> {
    try {
      const versions = await listObjectVersions(process.env.DATA_BUCKET!, `cube/${id}.json`);

      return versions.map((version) => ({
        versionId: version.versionId,
        timestamp: version.lastModified,
        isLatest: version.isLatest,
      }));
    } catch (e: any) {
      cloudwatch.error(`Failed to list versions for cube: ${id} - ${e.message}`, e.stack);
      throw new Error(`Failed to list versions for cube: ${id} - ${e.message}`);
    }
  }

  /**
   * Gets a specific version of cube cards from S3.
   *
   * @param id - The cube ID
   * @param versionId - The S3 version ID to retrieve
   * @returns The cube cards for the specified version, with details added
   */
  public async getCubeCardsVersion(id: string, versionId: string): Promise<CubeCards> {
    try {
      const cards = await getObjectVersion(process.env.DATA_BUCKET!, `cube/${id}.json`, versionId);

      // If cards is null or doesn't have the expected structure, return default empty cards
      if (!cards || !cards.mainboard || !cards.maybeboard) {
        cloudwatch.info(`No cards found for cube: ${id} version: ${versionId}, returning empty default`);
        return {
          mainboard: [],
          maybeboard: [],
        };
      }

      // Count cards across all boards (including flexible boards)
      let totalCardCount = 0;
      for (const [board, list] of Object.entries(cards)) {
        if (board !== 'id' && Array.isArray(list)) {
          totalCardCount += list.length;
        }
      }

      if (totalCardCount > CARD_LIMIT) {
        throw new CubeTooLargeError(id, totalCardCount, CARD_LIMIT);
      }

      // Add details to cards
      for (const [board, list] of Object.entries(cards)) {
        if (board !== 'id') {
          this.addDetails(list as any[]);
          for (let i = 0; i < (list as any[]).length; i++) {
            (list as any[])[i].index = i;
            (list as any[])[i].board = board;
          }
        }
      }
      return cards;
    } catch (e: any) {
      // If the error is NoSuchKey (file doesn't exist), return empty default
      if (e.name === 'NoSuchKey' || e.Code === 'NoSuchKey') {
        cloudwatch.info(`Cards file does not exist for cube: ${id} version: ${versionId}, returning empty default`);
        return {
          mainboard: [],
          maybeboard: [],
        };
      }

      if (e instanceof CubeTooLargeError) {
        throw e;
      }

      cloudwatch.error(`Failed to load cards for cube: ${id} version: ${versionId} - ${e.message}`, e.stack);
      throw new Error(`Failed to load cards for cube: ${id} version: ${versionId} - ${e.message}`);
    }
  }

  /**
   * Updates cube cards in S3 and metadata in DynamoDB.
   * Returns the new version number.
   */
  public async updateCards(id: string, newCards: CubeCards): Promise<number> {
    // Count null cards across all boards
    let nullCards = 0;
    let totalCards = 0;
    for (const [board, list] of Object.entries(newCards)) {
      if (board !== 'id' && Array.isArray(list)) {
        nullCards += this.countNullCards(list);
        totalCards += list.length;
      }
    }

    if (nullCards > 0) {
      throw new Error(`Cannot save cube: ${nullCards} null cards`);
    }

    if (totalCards > CARD_LIMIT) {
      throw new Error(`Cannot save cube: too many cards (${totalCards}/${CARD_LIMIT})`);
    }

    // Get current cube metadata
    const cube = await this.getById(id);
    if (!cube) {
      throw new Error(`Cube not found: ${id}`);
    }

    // Update version and card count
    cube.cardCount = newCards.mainboard.length;
    cube.version = (cube.version || 0) + 1;
    cube.date = Date.now();

    const newVersion = cube.version;

    // Strip details from cards
    for (const [board, list] of Object.entries(newCards)) {
      if (board !== 'id') {
        this.stripDetails(list as any[]);
      }
    }

    // Update hash rows if cards changed - only if cube exists in DynamoDB
    // During migration, the cube might only exist in the old system
    const existingCubeInDynamo = await this.get({
      PK: this.partitionKey(cube),
      SK: this.itemType(),
    });

    if (existingCubeInDynamo) {
      const oldCards = await this.getCards(id);
      await this.updateHashRows(cube, oldCards, newCards);
    }
    // If cube doesn't exist in DynamoDB, updateHashRows will be handled by update() method

    // Save to S3 and DynamoDB
    await Promise.all([putObject(process.env.DATA_BUCKET!, `cube/${id}.json`, newCards), this.update(cube)]);

    return newVersion;
  }

  /**
   * Atomically commits a set of card changes together with the changelog that
   * records them. The cube version bump and the changelog metadata row are
   * written in a single DynamoDB transaction, so the cube can never advance a
   * version without its history. Ordering:
   *
   *   1. changelog body   -> S3 (immutable; a harmless orphan if we crash here)
   *   2. { cube metadata bump, changelog metadata row } -> one atomic transaction
   *   3. new cards        -> S3 (only after history is durable)
   *   4. search hash rows -> best-effort
   *
   * A crash before step 2 loses nothing but orphan S3 objects. A crash after
   * step 2 leaves complete history with cards that can be rebuilt by replaying
   * the changelog — never the reverse (state advanced, history missing), which
   * is the failure mode this method exists to eliminate.
   *
   * @param id - The cube ID.
   * @param newCards - The full new card lists for the cube.
   * @param changes - The changes to record in the changelog.
   * @param expectedVersion - The cube version the caller edited against (optimistic concurrency).
   * @returns The new cube version and the created changelog id.
   */
  public async commitCards(
    id: string,
    newCards: CubeCards,
    changes: Changes,
    expectedVersion: number,
  ): Promise<{ version: number; changelogId: string }> {
    if (!this.changelogDao) {
      throw new Error('CubeDynamoDao.commitCards requires a changelogDao; construct the DAO with one.');
    }

    // Validate cards (same guards as updateCards)
    let nullCards = 0;
    let totalCards = 0;
    for (const [board, list] of Object.entries(newCards)) {
      if (board !== 'id' && Array.isArray(list)) {
        nullCards += this.countNullCards(list);
        totalCards += list.length;
      }
    }
    if (nullCards > 0) {
      throw new Error(`Cannot save cube: ${nullCards} null cards`);
    }
    if (totalCards > CARD_LIMIT) {
      throw new Error(`Cannot save cube: too many cards (${totalCards}/${CARD_LIMIT})`);
    }

    const cube = await this.getById(id);
    if (!cube) {
      throw new Error(`Cube not found: ${id}`);
    }

    // Enforce optimistic concurrency on the cube's business version. The DynamoVersion
    // condition in the transaction closes the check-then-act race; this is a clean early out.
    if ((cube.version ?? 0) !== (expectedVersion ?? 0)) {
      throw new DaoError(
        `Cube ${id} was updated since editing began (expected version ${expectedVersion ?? 0}, found ${cube.version ?? 0})`,
        ErrorCode.OPTIMISTIC_LOCKING_VERSION_MISMATCH,
      );
    }

    // Snapshot the pre-change cube (shallow: only scalar metadata like cardCount is
    // read for hash diffing) and cards for best-effort hash maintenance after commit.
    const oldCube: Cube = { ...cube };
    const oldCards = await this.getCards(id);

    // Read the current optimistic-lock version so the transaction fails if a
    // concurrent writer commits between now and the transaction.
    const stored = await this.getRaw({
      PK: this.partitionKey(cube),
      SK: this.itemType(),
    });
    if (!stored) {
      throw new Error(`Cube not found in DynamoDB: ${id}`);
    }
    const currentDynamoVersion = stored.DynamoVersion;
    // The version condition can't catch a like landing after getById, so take the count from this read.
    this.refreshFromStored(stored.item, cube);

    // Apply the version bump / counts to the in-memory cube.
    cube.cardCount = newCards.mainboard.length;
    cube.version = (cube.version ?? 0) + 1;
    const now = Date.now();
    cube.date = now;
    cube.dateLastUpdated = now;
    const newVersion = cube.version;

    // Strip details from cards before persisting.
    for (const [board, list] of Object.entries(newCards)) {
      if (board !== 'id') {
        this.stripDetails(list as any[]);
      }
    }

    // 1. Write the changelog body to S3 and build its metadata insert (not yet committed).
    const { id: changelogId, transactItem: changelogTransactItem } = await this.changelogDao.prepareChangelog(
      changes,
      id,
      newVersion,
    );

    // 2. Atomically bump the cube metadata and insert the changelog metadata together.
    const cubeTransactItem = this.buildOptimisticUpdateTransactItem(cube, currentDynamoVersion);
    await this.transactWrite([cubeTransactItem, changelogTransactItem]);

    // 3. History is durable and consistent — now write the live cards to S3.
    await putObject(process.env.DATA_BUCKET!, `cube/${id}.json`, newCards);

    // 4. Best-effort search index maintenance. Cube data and history are already
    // safe, so a failure here is logged and reconciled later rather than thrown.
    try {
      await this.updateHashRows(cube, oldCards, newCards);
      await this.refreshMetadataHashRows(oldCube, cube, true);
    } catch (e: any) {
      cloudwatch.error(`Failed to update hash rows after committing cube ${id}: ${e.message}`, e.stack);
    }

    return { version: newVersion, changelogId };
  }

  /**
   * Deletes a cube (metadata and cards).
   */
  public async deleteById(id: string): Promise<void> {
    const cube = await this.getById(id);
    if (!cube) {
      return;
    }

    // Get cards to calculate all hashes (including card-derived categories)
    const cards = await this.getCards(id);
    const metadataHashes = await this.getHashStringsWithCards(cube, cards);

    // Only include oracle ID hashes if MAINTAIN_CUBE_CARD_HASHES is enabled
    let allHashes = [...metadataHashes];
    if (process.env.MAINTAIN_CUBE_CARD_HASHES === 'true') {
      const oracleIds = this.getOracleIds(cards);
      const oracleHashes = await Promise.all(
        oracleIds.map((oracleId) => this.hash({ type: 'oracle', value: oracleId })),
      );
      allHashes = [...metadataHashes, ...oracleHashes];
    }

    // Delete hash rows
    await this.deleteHashesBySK(this.partitionKey(cube), allHashes);

    // Delete cube metadata and cards
    await Promise.all([this.delete(cube), deleteObject(process.env.DATA_BUCKET!, `cube/${id}.json`)]);
  }

  /**
   * Creates a new cube.
   */
  public async putNewCube(cube: Cube, cards: CubeCards): Promise<void> {
    // Check if cube already exists
    const existing = await this.get({
      PK: this.partitionKey(cube),
      SK: this.itemType(),
    });

    if (existing) {
      throw new Error('This cube ID is already taken');
    }

    // Strip details from cards
    for (const [board, list] of Object.entries(cards)) {
      if (board !== 'id') {
        this.stripDetails(list as any[]);
      }
    }

    // Save metadata and cards first
    await Promise.all([this.put(cube), putObject(process.env.DATA_BUCKET!, `cube/${cube.id}.json`, cards)]);

    // Create hash rows after cube is saved (including card-derived category hashes)
    const metadataHashes = await this.getHashStringsWithCards(cube, cards);

    // Only include oracle ID hashes if MAINTAIN_CUBE_CARD_HASHES is enabled
    let allHashes = [...metadataHashes];
    if (process.env.MAINTAIN_CUBE_CARD_HASHES === 'true') {
      const oracleIds = this.getOracleIds(cards);
      const oracleHashes = await Promise.all(
        oracleIds.map((oracleId) => this.hash({ type: 'oracle', value: oracleId })),
      );
      allHashes = [...metadataHashes, ...oracleHashes];
    }

    await this.writeHashRows(cube, allHashes);
  }

  /**
   * Overrides update to handle hash row updates.
   */
  /**
   * Updates a cube's metadata.
   * @param item - The cube to update
   * @param options - Update options
   * @param options.skipTimestampUpdate - If true, does not update date/dateLastUpdated.
   *                                       Use this for counter updates (numDecks, following)
   *                                       that shouldn't trigger "recently edited" status.
   */
  public async update(item: Cube, options?: { skipTimestampUpdate?: boolean }): Promise<void> {
    // Get old cube to compare hashes
    const oldCube = await this.get({
      PK: this.partitionKey(item),
      SK: this.itemType(),
    });

    // Update timestamps only if not skipped
    if (!options?.skipTimestampUpdate) {
      const now = Date.now();
      item.date = now; // Legacy field
      item.dateLastUpdated = now;
    }

    if (!oldCube) {
      // Cube not found - this is an error
      throw new Error('Cube not found');
    }

    // Take the stored like count before building hash rows from item (see refreshFromStored).
    item.likeCount = oldCube.likeCount;

    const dateChanged = !options?.skipTimestampUpdate && oldCube.dateLastUpdated !== item.dateLastUpdated;
    await this.refreshMetadataHashRows(oldCube, item, dateChanged);

    // Update metadata
    await super.update(item);
  }

  /**
   * Reconciles a cube's metadata hash rows after its metadata changes, diffing
   * the old cube against the new one. Adds/removes hash rows whose set changed
   * and, when only the GSI sort-key data changed (follower count, name, card
   * count, date), rewrites the existing rows so search stays sorted correctly.
   *
   * These hash rows are a search index and are maintained best-effort — they are
   * intentionally not part of the atomic metadata write.
   *
   * @param oldCube - The cube state before the change.
   * @param newCube - The cube state after the change.
   * @param dateChanged - Whether dateLastUpdated changed (affects GSI sort keys).
   */
  protected async refreshMetadataHashRows(oldCube: Cube, newCube: Cube, dateChanged: boolean): Promise<void> {
    const oldHashes = await this.getHashes(oldCube);
    const newHashes = await this.getHashes(newCube);

    const hashesToDelete = oldHashes.filter((hash) => !newHashes.includes(hash));
    const hashesToAdd = newHashes.filter((hash) => !oldHashes.includes(hash));

    // Check if GSI sort key data changed (like count, name, card count)
    // These affect the GSI sort keys but don't change which hashes exist
    const gsiDataChanged =
      (oldCube.likeCount ?? 0) !== (newCube.likeCount ?? 0) ||
      oldCube.name !== newCube.name ||
      oldCube.cardCount !== newCube.cardCount ||
      dateChanged;

    if (hashesToDelete.length > 0) {
      await this.deleteHashesBySK(this.partitionKey(newCube), hashesToDelete);
    }

    if (hashesToAdd.length > 0) {
      await this.writeHashRows(newCube, hashesToAdd);
    }

    // If GSI data changed, we need to update ALL existing hash rows with new sort keys
    // This happens when follower count, name, or card count changes
    if (gsiDataChanged && hashesToDelete.length === 0 && hashesToAdd.length === 0) {
      // The set of hashes didn't change, but the GSI keys need updating
      // We can just rewrite all existing hashes with the new cube data
      const unchangedHashes = oldHashes.filter((hash) => newHashes.includes(hash));
      if (unchangedHashes.length > 0) {
        await this.writeHashRows(newCube, unchangedHashes);
      }
    }
  }

  /**
   * Update raw DynamoDB fields for a cube without hydration.
   * Useful for fixing data issues like null owners during migrations.
   *
   * @param cubeId - The cube ID to update
   * @param updates - Object with fields to update
   */
  public async updateRaw(cubeId: string, updates: Record<string, any>): Promise<void> {
    const PK = `CUBE#${cubeId}`;
    const SK = 'CUBE';

    // Build update expression
    const updateExpressionParts: string[] = [];
    const expressionAttributeNames: Record<string, string> = {};
    const expressionAttributeValues: Record<string, any> = {};

    let index = 0;
    for (const [key, value] of Object.entries(updates)) {
      const nameKey = `#field${index}`;
      const valueKey = `:value${index}`;
      updateExpressionParts.push(`${nameKey} = ${valueKey}`);
      expressionAttributeNames[nameKey] = key;
      expressionAttributeValues[valueKey] = value;
      index += 1;
    }

    await this.dynamoClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK, SK },
        UpdateExpression: `SET ${updateExpressionParts.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
      }),
    );
  }

  /**
   * Creates hash rows for a cube with GSI keys for sorting.
   * Each hash row has the hash as PK, cube ID as SK, and GSI keys for sorting.
   * GSI1: Sort by followers (popularity)
   * GSI2: Sort by name (alphabetical)
   * GSI3: Sort by card count
   * GSI4: Sort by date (most recent first)
   */
  protected async createHashRows(cube: Cube): Promise<any[]> {
    const hashStrings = await this.getHashStrings(cube);

    const cubeLikes = cube.likeCount ?? 0;
    return hashStrings.map((hashString) => ({
      PK: `HASH#${this.partitionKey(cube)}`,
      SK: hashString,
      GSI1PK: hashString,
      GSI1SK: `FOLLOWERS#${String(cubeLikes).padStart(10, '0')}`,
      GSI2PK: hashString,
      GSI2SK: `NAME#${cube.name.toLowerCase()}`,
      GSI3PK: hashString,
      GSI3SK: `CARDS#${String(cube.cardCount).padStart(10, '0')}`,
      GSI4PK: hashString,
      GSI4SK: `DATE#${String(cube.dateLastUpdated).padStart(15, '0')}`,
      // Store metadata for quick access without needing to hydrate the full cube
      cubeName: cube.name,
      cubeFollowers: cubeLikes,
      cubeCardCount: cube.cardCount,
    }));
  }

  /**
   * Gets hash strings for a cube based on metadata.
   */
  protected async getHashStrings(cube: Cube): Promise<string[]> {
    const hashes: string[] = [];

    // generic hash
    hashes.push(await this.hash({ type: 'cube', value: 'all' }));

    // ShortId hash
    if (cube.shortId && cube.shortId.length > 0) {
      hashes.push(await this.hash({ type: 'shortid', value: cube.shortId }));
    }

    // Featured hash - only create hash if cube is featured
    if (cube.featured) {
      hashes.push(await this.hash({ type: 'featured', value: 'true' }));
    }

    // Category hashes
    if (cube.categoryOverride) {
      hashes.push(await this.hash({ type: 'category', value: cube.categoryOverride.toLowerCase() }));

      for (const prefix of cube.categoryPrefixes || []) {
        hashes.push(await this.hash({ type: 'category', value: prefix.toLowerCase() }));
      }
    }

    // Tag hashes
    for (const tag of cube.tags || []) {
      hashes.push(await this.hash({ type: 'tag', value: tag.toLowerCase() }));
    }

    // Keyword hashes (from cube name)
    if (cube.name) {
      const namewords = cube.name
        .replace(/[^\w\s]/gi, '')
        .toLowerCase()
        .split(' ')
        .filter((keyword: string) => keyword.length > 0);

      for (let i = 0; i < namewords.length; i++) {
        for (let j = i + 1; j < namewords.length + 1; j++) {
          const slice = namewords.slice(i, j);
          hashes.push(await this.hash({ type: 'keywords', value: slice.join(' ') }));
        }
      }
    }

    return Array.from(new Set(hashes));
  }

  /**
   * Gets hash strings for a cube including card-derived categories.
   * This should be used when we have access to the cube's cards and need complete hashes.
   */
  protected async getHashStringsWithCards(cube: Cube, cards: CubeCards): Promise<string[]> {
    const hashes = await this.getHashStrings(cube);

    // If there's no categoryOverride, we need to calculate categories from cards
    // and add those category hashes
    if (!cube.categoryOverride && cards.mainboard.length > 0) {
      const categories = this.calculateCategoriesFromCards(cards);
      for (const category of categories) {
        const categoryHash = await this.hash({ type: 'category', value: category.toLowerCase() });
        hashes.push(categoryHash);
      }
    }

    return Array.from(new Set(hashes));
  }

  /**
   * Calculates cube categories based on card legalities.
   *
   * Kept in sync with getCubeTypes in serverutils/cubefn, which cannot be reused
   * here: cubefn imports serverutils/util, which imports dynamo/daos, closing an
   * import cycle back onto this file.
   */
  private calculateCategoriesFromCards(cards: CubeCards): string[] {
    const FORMATS = ['Vintage', 'Legacy', 'Modern', 'Pioneer', 'Standard'];
    const VINTAGE = 0;

    // Restricted cards are playable (one copy); banned cards are not.
    const isPlayable = (details: any, format: string) =>
      details.legalities[format] === 'legal' || details.legalities[format] === 'restricted';

    let pauper = true;
    let peasant = false;
    // Every format is evaluated independently because legality does not nest:
    // Deathrite Shaman is playable in Pioneer yet banned in the wider Modern.
    // Vintage is never checked, so it remains the catch-all floor.
    const eligible = FORMATS.map(() => true);

    for (const card of cards.mainboard) {
      const cardDetails = cardFromId(card.cardID);

      // Check pauper legality
      if (pauper && !isPlayable(cardDetails, 'Pauper')) {
        pauper = false;
        peasant = true;
      }

      // Check peasant (uncommon or common in at least one printing)
      if (!pauper && peasant && cardDetails.rarity !== 'common' && cardDetails.rarity !== 'uncommon') {
        peasant = false;
      }

      FORMATS.forEach((format, index) => {
        if (index !== VINTAGE && eligible[index] && !isPlayable(cardDetails, format)) {
          eligible[index] = false;
        }
      });
    }

    const categories: string[] = [];

    // FORMATS runs least to most restrictive, so the last eligible entry is the
    // tightest format the whole cube fits in.
    let baseFormat = FORMATS[VINTAGE] as string;
    for (let index = FORMATS.length - 1; index >= 0; index -= 1) {
      if (eligible[index]) {
        baseFormat = FORMATS[index] as string;
        break;
      }
    }
    categories.push(baseFormat);

    // Add modifiers
    if (pauper) {
      categories.push('Pauper');
    } else if (peasant) {
      categories.push('Peasant');
    }

    return categories;
  }

  /**
   * Gets hashes for a cube (for backward compatibility with base class).
   */
  protected async getHashes(cube: Cube): Promise<string[]> {
    return this.getHashStrings(cube);
  }

  /**
   * Rewrites the cube's metadata hash rows so their GSI sort keys match the given cube.
   * For counter changes (likes) that write the cube row directly: update() only refreshes
   * hash rows when the stored value differs, and by then the counter has already landed.
   */
  public async refreshHashRowSortKeys(cube: Cube): Promise<void> {
    await this.writeHashRows(cube, await this.getHashes(cube));
  }

  /**
   * Builds a hash row with GSI sort keys taken from the given cube.
   */
  private buildHashRow(cube: Cube, hashString: string) {
    // Safely access fields that might be undefined
    const cubeName = cube.name;
    const cubeFollowers = cube.likeCount ?? 0;
    const cubeCardCount = cube.cardCount || 0;
    const cubeDate = cube.dateLastUpdated || cube.date || Date.now();

    // Use NEW hash row structure: PK = HASH#CUBE#{id}, SK = hashString
    return {
      PK: `HASH#${this.partitionKey(cube)}`,
      SK: hashString,
      GSI1PK: hashString,
      GSI1SK: `FOLLOWERS#${String(cubeFollowers).padStart(10, '0')}`,
      GSI2PK: hashString,
      GSI2SK: `NAME#${cubeName.toLowerCase()}`,
      GSI3PK: hashString,
      GSI3SK: `CARDS#${String(cubeCardCount).padStart(10, '0')}`,
      GSI4PK: hashString,
      GSI4SK: `DATE#${String(cubeDate).padStart(15, '0')}`,
      cubeName: cubeName,
      cubeFollowers: cubeFollowers,
      cubeCardCount: cubeCardCount,
    };
  }

  /**
   * Writes hash rows with GSI sort keys taken from the given cube.
   */
  private async writeHashRows(cube: Cube, hashes: string[]): Promise<void> {
    if (hashes.length === 0) {
      return;
    }

    const hashRows = hashes.map((hashString) => this.buildHashRow(cube, hashString));

    // Batch writes in chunks of 25 (DynamoDB limit)
    const BATCH_SIZE = 25;
    for (let i = 0; i < hashRows.length; i += BATCH_SIZE) {
      const batch = hashRows.slice(i, i + BATCH_SIZE);

      await this.dynamoClient.send(
        new BatchWriteCommand({
          RequestItems: {
            [this.tableName]: batch.map((hashRow) => ({
              PutRequest: {
                Item: hashRow,
              },
            })),
          },
        }),
      );
    }
  }

  /**
   * Updates hash rows when cards change (oracle hashes and category hashes).
   */
  private async updateHashRows(cube: Cube, oldCards: CubeCards, newCards: CubeCards): Promise<void> {
    let hashesToDelete: string[] = [];
    let hashesToAdd: string[] = [];

    // Handle oracle hash changes only if MAINTAIN_CUBE_CARD_HASHES is enabled
    if (process.env.MAINTAIN_CUBE_CARD_HASHES === 'true') {
      const oldOracleIds = this.getOracleIds(oldCards);
      const newOracleIds = this.getOracleIds(newCards);

      const oraclesToDelete = oldOracleIds.filter((id) => !newOracleIds.includes(id));
      const oraclesToAdd = newOracleIds.filter((id) => !oldOracleIds.includes(id));

      const oracleHashesToDelete = await Promise.all(
        oraclesToDelete.map((oracleId) => this.hash({ type: 'oracle', value: oracleId })),
      );

      const oracleHashesToAdd = await Promise.all(
        oraclesToAdd.map((oracleId) => this.hash({ type: 'oracle', value: oracleId })),
      );

      hashesToDelete = oracleHashesToDelete;
      hashesToAdd = oracleHashesToAdd;
    }

    // Handle category hash changes (if cube doesn't have categoryOverride)
    // Categories are derived from cards, so they might change when cards change
    if (!cube.categoryOverride) {
      const oldCategories = this.calculateCategoriesFromCards(oldCards);
      const newCategories = this.calculateCategoriesFromCards(newCards);

      const categoriesToDelete = oldCategories.filter((cat) => !newCategories.includes(cat));
      const categoriesToAdd = newCategories.filter((cat) => !oldCategories.includes(cat));

      const categoryHashesToDelete = await Promise.all(
        categoriesToDelete.map((category) => this.hash({ type: 'category', value: category.toLowerCase() })),
      );

      const categoryHashesToAdd = await Promise.all(
        categoriesToAdd.map((category) => this.hash({ type: 'category', value: category.toLowerCase() })),
      );

      hashesToDelete.push(...categoryHashesToDelete);
      hashesToAdd.push(...categoryHashesToAdd);
    }

    if (hashesToDelete.length > 0) {
      await this.deleteHashesBySK(this.partitionKey(cube), hashesToDelete);
    }

    if (hashesToAdd.length > 0) {
      await this.writeHashRows(cube, hashesToAdd);
    }
  }

  /**
   * Gets unique oracle IDs from cube cards.
   */
  private getOracleIds(cards: CubeCards): string[] {
    const oracleIds: string[] = [];

    for (const card of cards.mainboard) {
      const oracle = cardFromId(card.cardID)?.oracle_id;
      if (oracle) {
        oracleIds.push(oracle);
      }
    }

    return Array.from(new Set(oracleIds));
  }

  /**
   * Adds card details to cards for display.
   */
  private addDetails(cards: any[]): void {
    for (let i = 0; i < cards.length; i++) {
      if (cards[i]) {
        cards[i].details = {
          ...cardFromId(cards[i].cardID),
        };
        cards[i].index = i;

        // Resolve details for voucher card contents
        if (cards[i].voucher_cards && Array.isArray(cards[i].voucher_cards)) {
          for (const vc of cards[i].voucher_cards) {
            if (vc.cardID) {
              vc.details = { ...cardFromId(vc.cardID) };
            }
          }
        }
      } else {
        cards[i] = {
          details: getPlaceholderCard(''),
          index: i,
        };
      }
    }
  }

  /**
   * Strips card details before storage.
   */
  private stripDetails(cards: any[]): void {
    cards.forEach((card: any) => {
      delete card.details;
      delete card.index;
      delete card.board;
      delete card.editIndex;

      if (card.tags) {
        card.tags = card.tags.map((tag: any) => {
          if (typeof tag === 'object') {
            return tag.text;
          }
          return tag;
        });
      }

      // Strip details from voucher cards (they are resolved at runtime)
      if (card.voucher_cards && Array.isArray(card.voucher_cards)) {
        card.voucher_cards.forEach((vc: any) => {
          delete vc.details;
        });
      }
    });
  }

  /**
   * Counts null cards in an array.
   */
  private countNullCards(arr: any[]): number {
    const serialized = JSON.stringify(arr);
    const parsed = JSON.parse(serialized);
    return parsed.filter((card: any) => card === null).length;
  }

  /**
   * Applies a card count filter to an array of cubes.
   * Returns filtered cubes (or all cubes if no filter provided).
   * Used internally by query methods to support card count filtering.
   */
  private filterByCardCount(cubes: Cube[], filter?: { operator: 'eq' | 'gt' | 'lt'; value: number }): Cube[] {
    if (!filter) {
      return cubes;
    }

    return cubes.filter((cube) => {
      const count = cube.cardCount || 0;
      switch (filter.operator) {
        case 'eq':
          return count === filter.value;
        case 'gt':
          return count > filter.value;
        case 'lt':
          return count < filter.value;
        default:
          return true;
      }
    });
  }

  /**
   * Queries featured cubes with sorting.
   * Note: Only featured cubes have hash rows, so this only returns featured=true cubes.
   */
  public async queryByFeatured(
    sortBy: SortOrder = 'popularity',
    ascending: boolean = false,
    lastKey?: Record<string, any>,
    limit?: number,
    cardCountFilter?: { operator: 'eq' | 'gt' | 'lt'; value: number },
  ): Promise<QueryResult> {
    const hashString = await this.hash({ type: 'featured', value: 'true' });

    return this.queryByHashWithSort(hashString, sortBy, ascending, lastKey, limit, cardCountFilter);
  }

  /**
   * Queries cubes by category with sorting.
   */
  public async queryByCategory(
    category: string,
    sortBy: SortOrder = 'popularity',
    ascending: boolean = false,
    lastKey?: Record<string, any>,
    limit?: number,
    cardCountFilter?: { operator: 'eq' | 'gt' | 'lt'; value: number },
  ): Promise<QueryResult> {
    const hashString = await this.hash({ type: 'category', value: category });

    return this.queryByHashWithSort(hashString, sortBy, ascending, lastKey, limit, cardCountFilter);
  }

  /**
   * Queries cubes by tag with sorting.
   */
  public async queryByTag(
    tag: string,
    sortBy: SortOrder = 'popularity',
    ascending: boolean = false,
    lastKey?: Record<string, any>,
    limit?: number,
    cardCountFilter?: { operator: 'eq' | 'gt' | 'lt'; value: number },
  ): Promise<QueryResult> {
    const hashString = await this.hash({ type: 'tag', value: tag.toLowerCase() });

    return this.queryByHashWithSort(hashString, sortBy, ascending, lastKey, limit, cardCountFilter);
  }

  /**
   * Queries cubes by keyword(s) with sorting.
   * Normalizes the search keywords to match how cube names are stored.
   */
  public async queryByKeyword(
    keywords: string,
    sortBy: SortOrder = 'popularity',
    ascending: boolean = false,
    lastKey?: Record<string, any>,
    limit?: number,
    cardCountFilter?: { operator: 'eq' | 'gt' | 'lt'; value: number },
  ): Promise<QueryResult> {
    // Normalize keywords the same way we normalize cube names when storing hashes
    const normalizedKeywords = keywords
      .replace(/[^\w\s]/gi, '')
      .toLowerCase()
      .trim();

    const hashString = await this.hash({ type: 'keywords', value: normalizedKeywords });

    return this.queryByHashWithSort(hashString, sortBy, ascending, lastKey, limit, cardCountFilter);
  }

  /**
   * Queries cubes by oracle ID (cards containing this card) with sorting.
   */
  public async queryByOracleId(
    oracleId: string,
    sortBy: SortOrder = 'popularity',
    ascending: boolean = false,
    lastKey?: Record<string, any>,
    limit?: number,
    cardCountFilter?: { operator: 'eq' | 'gt' | 'lt'; value: number },
  ): Promise<QueryResult> {
    const hashString = await this.hash({ type: 'oracle', value: oracleId });

    return this.queryByHashWithSort(hashString, sortBy, ascending, lastKey, limit, cardCountFilter);
  }

  /**
   * Queries all public cubes using the global 'cube:all' hash with sorting and pagination.
   * This is the preferred method for getting all cubes with full sort support.
   */
  public async queryAllCubes(
    sortBy: SortOrder = 'popularity',
    ascending: boolean = false,
    lastKey?: Record<string, any>,
    limit?: number,
    cardCountFilter?: { operator: 'eq' | 'gt' | 'lt'; value: number },
  ): Promise<QueryResult> {
    const hashString = await this.hash({ type: 'cube', value: 'all' });
    return this.queryByHashWithSort(hashString, sortBy, ascending, lastKey, limit, cardCountFilter);
  }

  /**
   * Queries cubes that match ALL provided hash criteria (intersection).
   * Uses a two-phase approach:
   * 1. Query the first hash to get a page of candidates (using GSI for sorting)
   * 2. Point-look-up the remaining hashes on each candidate and keep the cubes that carry them all
   * 3. Apply card count filter in memory if provided
   * 4. Return results once we have hits, or continue up to 10 pages
   *
   * DynamoDB cannot intersect hash rows, so this emulates the join in the application. Scanning is
   * capped at MAX_PAGES: a sparse query gives up and reports exhaustion rather than running until
   * the request times out.
   *
   * @param hashes - Array of hash strings to query. First hash should be most restrictive.
   * @param sortBy - How to sort the results from the first hash query (uses appropriate GSI)
   * @param ascending - Sort direction
   * @param lastKey - Pagination key from previous query
   * @param cardCountFilter - Optional filter for card count { operator: 'eq' | 'gt' | 'lt', value: number }
   * @returns Query result with cubes and pagination key; `scanExhausted` when the page cap stopped the scan
   */
  public async queryByMultipleHashes(
    hashes: string[],
    sortBy: SortOrder = 'popularity',
    ascending: boolean = false,
    lastKey?: Record<string, any>,
    cardCountFilter?: { operator: 'eq' | 'gt' | 'lt'; value: number },
  ): Promise<QueryResult> {
    if (hashes.length === 0) {
      return { items: [] };
    }

    if (hashes.length === 1) {
      // Single hash - use the optimized single-hash query
      const parsed = splitHash(hashes[0]!);
      if (!parsed) {
        return { items: [] };
      }
      const hashString = await this.hash(parsed);
      return this.queryByHashWithSort(hashString, sortBy, ascending, lastKey);
    }

    // Convert all hash strings
    const hashStrings = await Promise.all(
      hashes.map(async (hash) => {
        const parsed = splitHash(hash);
        if (!parsed) {
          return null;
        }
        return this.hash(parsed);
      }),
    );

    // Filter out invalid hashes
    const validHashStrings = hashStrings.filter((h): h is string => h !== null);
    if (validHashStrings.length === 0) {
      return { items: [] };
    }

    // First hash is the primary query (should be most restrictive)
    const primaryHash = validHashStrings[0]!;
    // Remaining hashes every candidate must also carry
    const requiredHashes = Array.from(new Set(validHashStrings.slice(1)));

    const MAX_PAGES = 10;
    const PAGE_SIZE = 100;
    let pagesChecked = 0;
    let currentLastKey = lastKey;
    const matchingCubes: Cube[] = [];

    // Keep querying pages until we find matches or hit the page limit
    while (pagesChecked < MAX_PAGES) {
      pagesChecked += 1;

      // Query one page of candidates from the first hash using the appropriate GSI for sorting
      const candidatesResult = await this.queryByHashForIdsOnly(
        primaryHash,
        sortBy,
        ascending,
        currentLastKey,
        PAGE_SIZE,
      );

      // Always advance to the cursor past everything just scanned, including on an empty page:
      // handing back the cursor we were given would make the caller re-read the same page forever.
      currentLastKey = candidatesResult.lastKey;

      if (candidatesResult.cubeIds.length > 0) {
        const matchingIds = await this.cubeIdsHavingAllHashes(candidatesResult.cubeIds, requiredHashes);

        if (matchingIds.length > 0) {
          // Found matches! Hydrate cubes
          const cubes = await this.batchGet(matchingIds);

          // Apply card count filter using shared helper
          matchingCubes.push(...this.filterByCardCount(cubes, cardCountFilter));
        }
      }

      if (!currentLastKey) {
        // DynamoDB has no more candidates for the primary hash: whatever we have is the whole tail.
        return { items: matchingCubes };
      }

      if (matchingCubes.length > 0) {
        return {
          items: matchingCubes,
          lastKey: currentLastKey,
        };
      }
    }

    // The page cap stopped the scan with nothing to show. This is exhaustion, not an error: a Next
    // click deep into a sparse search must end the list cleanly rather than surface a failure. The
    // cursor is dropped with it, so the caller stops here instead of re-entering a scan that already
    // burned MAX_PAGES without a hit; `scanExhausted` lets the route explain why the list ended.
    return { items: [], scanExhausted: true };
  }

  /**
   * Returns the subset of `cubeIds` whose hash partition carries every one of `requiredHashes`,
   * preserving the order it was given.
   *
   * Membership is tested with point lookups on the exact rows in question rather than by reading
   * each candidate's full hash set. A cube has one hash row per mainboard card, so a large cube's
   * hash partition spans several DynamoDB pages; a single unpaginated read of it silently drops the
   * tail, and the membership test then misses hashes the cube really has — the cube disappears from
   * search results with no error anywhere. Fetching only the rows being tested is bounded by the
   * number of filter hashes instead of the size of the cube, and cannot truncate.
   */
  private async cubeIdsHavingAllHashes(cubeIds: string[], requiredHashes: string[]): Promise<string[]> {
    if (requiredHashes.length === 0 || cubeIds.length === 0) {
      return cubeIds;
    }

    const rowKey = (cubeId: string, hash: string) => `HASH#${this.typedKey(cubeId)}|${hash}`;

    // Deduplicated: BatchGetItem rejects a request that asks for the same key twice.
    const keys = new Map<string, { PK: string; SK: string }>();
    for (const cubeId of cubeIds) {
      for (const hash of requiredHashes) {
        keys.set(rowKey(cubeId, hash), { PK: `HASH#${this.typedKey(cubeId)}`, SK: hash });
      }
    }

    const BATCH_SIZE = 100; // DynamoDB BatchGetItem limit
    const MAX_ATTEMPTS = 5;
    const allKeys = Array.from(keys.values());
    const found = new Set<string>();

    const chunks: { PK: string; SK: string }[][] = [];
    for (let i = 0; i < allKeys.length; i += BATCH_SIZE) {
      chunks.push(allKeys.slice(i, i + BATCH_SIZE));
    }

    // In parallel: this runs on the search path, where every extra round trip is latency the user
    // waits through, and a candidate page of 100 cubes needs several batches.
    await Promise.all(
      chunks.map(async (chunk) => {
        let pending = chunk;
        let attempts = 0;

        while (pending.length > 0) {
          const response = await this.dynamoClient.send(
            new BatchGetCommand({
              RequestItems: {
                [this.tableName]: {
                  Keys: pending,
                  // Only the keys matter; the row's sort attributes would be dead weight on the wire.
                  ProjectionExpression: 'PK, SK',
                },
              },
            }),
          );

          for (const item of response.Responses?.[this.tableName] ?? []) {
            found.add(`${item.PK}|${item.SK}`);
          }

          pending = (response.UnprocessedKeys?.[this.tableName]?.Keys ?? []) as { PK: string; SK: string }[];
          attempts += 1;

          if (pending.length === 0) {
            break;
          }

          // An unprocessed key is throttling, not absence. Treating it as a miss would hide cubes
          // the same way the truncated read did, so retry and then give up loudly rather than
          // quietly dropping results.
          if (attempts >= MAX_ATTEMPTS) {
            throw new Error(
              `Hash membership lookup incomplete: ${pending.length} keys still unprocessed after ${MAX_ATTEMPTS} attempts`,
            );
          }

          // Exponential backoff with jitter, matching the rest of the DAO's contention handling.
          const backoffMs = Math.pow(2, attempts - 1) * 50 + Math.floor(Math.random() * 50);
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
        }
      }),
    );

    return cubeIds.filter((cubeId) => requiredHashes.every((hash) => found.has(rowKey(cubeId, hash))));
  }

  /**
   * Sorts cubes according to the specified sort order.
   */
  private sortCubes(cubes: Cube[], sortBy: SortOrder, ascending: boolean): Cube[] {
    const sorted = [...cubes];

    switch (sortBy) {
      case 'popularity':
        sorted.sort((a, b) => {
          const diff = (a.likeCount ?? 0) - (b.likeCount ?? 0);
          return ascending ? diff : -diff;
        });
        break;
      case 'alphabetical':
        sorted.sort((a, b) => {
          const diff = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
          return ascending ? diff : -diff;
        });
        break;
      case 'cards':
        sorted.sort((a, b) => {
          const diff = a.cardCount - b.cardCount;
          return ascending ? diff : -diff;
        });
        break;
      case 'date':
        sorted.sort((a, b) => {
          const diff = a.dateLastUpdated - b.dateLastUpdated;
          return ascending ? diff : -diff;
        });
        break;
    }

    return sorted;
  }

  /**
   * Helper method to query by hash with sorting using GSI.
   */
  private async queryByHashWithSort(
    hash: string,
    sortBy: SortOrder,
    ascending: boolean,
    lastKey?: Record<string, any>,
    limit?: number,
    cardCountFilter?: { operator: 'eq' | 'gt' | 'lt'; value: number },
  ): Promise<QueryResult> {
    let indexName: string;
    let gsiPK: string;

    switch (sortBy) {
      case 'popularity':
        indexName = 'GSI1';
        gsiPK = 'GSI1PK';
        break;
      case 'alphabetical':
        indexName = 'GSI2';
        gsiPK = 'GSI2PK';
        break;
      case 'cards':
        indexName = 'GSI3';
        gsiPK = 'GSI3PK';
        break;
      case 'date':
        indexName = 'GSI4';
        gsiPK = 'GSI4PK';
        break;
      default:
        indexName = 'GSI1';
        gsiPK = 'GSI1PK';
    }

    const targetLimit = limit || 36;
    const matchingCubes: Cube[] = [];
    let currentLastKey = lastKey;
    const MAX_PAGES = 10;
    let pagesChecked = 0;

    // When filtering by card count, we need to loop through DynamoDB pages
    // until we accumulate enough matching results, since the filter is applied
    // after fetching and may discard most items from each page.
    while (matchingCubes.length < targetLimit && pagesChecked < MAX_PAGES) {
      pagesChecked += 1;

      const params: QueryCommandInput = {
        TableName: this.tableName,
        IndexName: indexName,
        KeyConditionExpression: `${gsiPK} = :hash`,
        ExpressionAttributeValues: {
          ':hash': hash,
        },
        ScanIndexForward: ascending,
        Limit: cardCountFilter ? targetLimit * 3 : targetLimit,
        ExclusiveStartKey: currentLastKey,
      };

      const queryResult = await this.dynamoClient.send(new QueryCommand(params));

      if (!queryResult.Items || queryResult.Items.length === 0) {
        // No more results in DynamoDB
        return { items: matchingCubes };
      }

      const cubeIds = queryResult.Items.map((item) => {
        const pk = item.PK as string;
        return pk.replace('HASH#CUBE#', '');
      });

      const cubes = await this.batchGet(cubeIds);
      const filteredCubes = this.filterByCardCount(cubes, cardCountFilter);
      matchingCubes.push(...filteredCubes);

      currentLastKey = queryResult.LastEvaluatedKey;

      if (!currentLastKey) {
        // No more pages available
        return { items: matchingCubes };
      }

      // If no card count filter, one page is sufficient
      if (!cardCountFilter) {
        break;
      }
    }

    // Return everything accumulated, even if that overshoots targetLimit. currentLastKey points past every
    // row scanned, so trimming the page here would leave the trimmed matches in neither this page nor the
    // next one. Callers window the results themselves, so an over-long page is harmless.
    return {
      items: matchingCubes,
      lastKey: currentLastKey,
    };
  }

  /**
   * Helper method to query by hash and return only cube IDs (no hydration).
   * Used by queryByMultipleHashes to avoid hydrating cubes that will be filtered out.
   */
  private async queryByHashForIdsOnly(
    hash: string,
    sortBy: SortOrder,
    ascending: boolean,
    lastKey?: Record<string, any>,
    limit?: number,
  ): Promise<{ cubeIds: string[]; lastKey?: Record<string, any> }> {
    let indexName: string;
    let gsiPK: string;

    switch (sortBy) {
      case 'popularity':
        indexName = 'GSI1';
        gsiPK = 'GSI1PK';
        break;
      case 'alphabetical':
        indexName = 'GSI2';
        gsiPK = 'GSI2PK';
        break;
      case 'cards':
        indexName = 'GSI3';
        gsiPK = 'GSI3PK';
        break;
      case 'date':
        indexName = 'GSI4';
        gsiPK = 'GSI4PK';
        break;
      default:
        indexName = 'GSI1';
        gsiPK = 'GSI1PK';
    }

    const params: QueryCommandInput = {
      TableName: this.tableName,
      IndexName: indexName,
      KeyConditionExpression: `${gsiPK} = :hash`,
      ExpressionAttributeValues: {
        ':hash': hash,
      },
      ScanIndexForward: ascending,
      Limit: limit,
      ExclusiveStartKey: lastKey,
    };

    try {
      // Query hash rows
      const queryResult = await this.dynamoClient.send(new QueryCommand(params));

      if (!queryResult.Items || queryResult.Items.length === 0) {
        return { cubeIds: [] };
      }

      // Extract cube IDs from hash rows (no hydration)
      // Filter out old format rows (where PK is a 64-char hex hash instead of HASH#CUBE#{id})
      const cubeIds = queryResult.Items.filter((item) => {
        const pk = item.PK as string;
        // Only include new format rows that start with 'HASH#CUBE#'
        return pk && pk.startsWith('HASH#CUBE#');
      }).map((item) => {
        // PK contains the cube partition key: HASH#CUBE#{id}
        const pk = item.PK as string;
        if (!pk) {
          console.error('[queryByHashForIdsOnly] Item missing PK:', item);
          throw new Error('Hash row missing PK field');
        }
        // Remove 'HASH#CUBE#' prefix to get the cube ID
        return pk.replace('HASH#CUBE#', '');
      });

      return {
        cubeIds,
        lastKey: queryResult.LastEvaluatedKey || undefined,
      };
    } catch (error: any) {
      console.error('[queryByHashForIdsOnly] Error during query:', {
        error: error.message,
        stack: error.stack,
        params,
      });
      throw error;
    }
  }

  // =====================
  // CUBE ANALYTICS METHODS
  // =====================

  /**
   * Gets analytics for a specific cube from S3.
   *
   * @param cubeId - The ID of the cube to get analytics for
   * @returns The cube analytics, or an empty object if not found
   */
  public async getAnalytics(cubeId: string): Promise<CubeAnalytic> {
    try {
      return await getObject(process.env.DATA_BUCKET as string, `cube_analytic/${cubeId}.json`);
    } catch {
      // Analytics don't exist yet (e.g. a cube that's never been drafted). Return a
      // valid empty CubeAnalytic so callers can rely on `.cards` always being an array.
      return { cube: cubeId, cards: [] };
    }
  }

  /**
   * Updates analytics for a single cube in S3.
   *
   * @param cubeId - The ID of the cube
   * @param analytic - The analytics data to save
   */
  public async putAnalytics(cubeId: string, analytic: CubeAnalytic): Promise<void> {
    await putObject(process.env.DATA_BUCKET as string, `cube_analytic/${cubeId}.json`, analytic);
  }

  /**
   * Batch updates analytics for multiple cubes in S3.
   * Processes all cubes in parallel for efficiency.
   *
   * @param analytics - Dictionary mapping cube IDs to their analytics
   */
  public async batchPutAnalytics(analytics: { [cubeId: string]: CubeAnalytic }): Promise<void> {
    await Promise.all(
      Object.keys(analytics).map(async (cubeId) => {
        await putObject(process.env.DATA_BUCKET as string, `cube_analytic/${cubeId}.json`, analytics[cubeId]);
      }),
    );
  }

  /**
   * Deletes analytics for a specific cube from S3.
   *
   * @param cubeId - The ID of the cube to delete analytics for
   */
  public async deleteAnalytics(cubeId: string): Promise<void> {
    await deleteObject(process.env.DATA_BUCKET as string, `cube_analytic/${cubeId}.json`);
  }

  /**
   * Checks if analytics exist for a specific cube.
   *
   * @param cubeId - The ID of the cube to check
   * @returns True if analytics exist, false otherwise
   */
  public async analyticsExist(cubeId: string): Promise<boolean> {
    try {
      const result = await getObject(process.env.DATA_BUCKET as string, `cube_analytic/${cubeId}.json`);
      return Object.keys(result).length > 0;
    } catch {
      return false;
    }
  }

  /**
   * Gets all hash rows for a specific cube.
   * This is useful for cleanup/sweeper operations to verify or remove stale hashes.
   *
   * Pages through the cube's whole hash partition, which also holds its LIKE# and PIN# rows;
   * those are skipped (as are INVITE# rows), so only search hash rows come back. Do not use this for membership
   * tests — see `cubeIdsHavingAllHashes`, which reads only the rows it is testing.
   *
   * @param cubeId - The ID of the cube to get hashes for
   * @returns Promise with array of hash strings and their metadata
   */
  public async getHashesForCube(cubeId: string): Promise<{
    hashes: Array<{
      hash: string;
      cubeName?: string;
      cubeFollowers?: number;
      cubeCardCount?: number;
      GSI1SK?: string;
      GSI2SK?: string;
      GSI3SK?: string;
      GSI4SK?: string;
    }>;
  }> {
    const cubePK = this.typedKey(cubeId);
    const hashPK = `HASH#${cubePK}`;

    const hashes = [];
    let lastKey: Record<string, any> | undefined;
    do {
      const queryResult = await this.dynamoClient.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: 'PK = :pk',
          ExpressionAttributeValues: {
            ':pk': hashPK,
          },
          ExclusiveStartKey: lastKey,
        }),
      );

      for (const item of queryResult.Items || []) {
        // Search hash rows are keyed by a SHA-256 hex digest; anything else is a like, pin or invite row.
        if (!/^[0-9a-f]{64}$/.test(item.SK)) {
          continue;
        }

        hashes.push({
          hash: item.SK as string,
          cubeName: item.cubeName,
          cubeFollowers: item.cubeFollowers,
          cubeCardCount: item.cubeCardCount,
          GSI1SK: item.GSI1SK,
          GSI2SK: item.GSI2SK,
          GSI3SK: item.GSI3SK,
          GSI4SK: item.GSI4SK,
        });
      }

      lastKey = queryResult.LastEvaluatedKey;
    } while (lastKey);

    return { hashes };
  }

  /**
   * Deletes all hash rows for a specific cube.
   * This is useful for cleanup operations when removing a cube or resetting its hashes.
   *
   * @param cubeId - The ID of the cube to delete hash rows for
   * @returns Promise with the number of hash rows deleted
   */
  public async deleteHashRowsForCube(cubeId: string): Promise<number> {
    // Get all hash rows for this cube
    const hashesResult = await this.getHashesForCube(cubeId);

    if (hashesResult.hashes.length === 0) {
      return 0;
    }

    // Extract just the hash strings
    const hashStrings = hashesResult.hashes.map((h) => h.hash);

    // Delete all hash rows
    const cubePK = this.typedKey(cubeId);
    await this.deleteHashesBySK(cubePK, hashStrings);

    return hashStrings.length;
  }

  /**
   * Repairs hash rows for a cube by comparing current hashes with expected hashes
   * and writing the delta (removing stale hashes and adding missing ones), then
   * rewriting any remaining rows whose GSI sort keys no longer match the cube.
   * This includes both metadata hashes and card (oracle) hashes.
   * This is useful for cleanup operations when hash logic changes or data becomes inconsistent.
   *
   * @param cubeId - The ID of the cube to repair hashes for
   * @param fixOwner - Optional owner ID to fix if cube has null/undefined owner
   * @returns Promise with repair statistics
   */
  public async repairHashes(
    cubeId: string,
    fixOwner?: string,
  ): Promise<{
    added: number;
    removed: number;
    unchanged: number;
    refreshed: number;
    ownerFixed: boolean;
  }> {
    // Get the cube
    const cube = await this.getById(cubeId);

    if (!cube) {
      throw new Error(`Cube not found: ${cubeId}`);
    }

    let ownerFixed = false;

    // Fix owner if needed - check for null, undefined, or empty string owner ID
    const ownerId = typeof cube.owner === 'string' ? cube.owner : cube.owner?.id;
    if (fixOwner && (!ownerId || ownerId === null || ownerId === undefined)) {
      await this.updateRaw(cubeId, { owner: fixOwner });
      // Update the owner in the cube object for hash calculation
      cube.owner = fixOwner as any;
      ownerFixed = true;
    }

    // Get current hash rows
    const currentHashesResult = await this.getHashesForCube(cubeId);
    const currentRows = new Map(currentHashesResult.hashes.map((h) => [h.hash, h]));
    const currentHashes = new Set(currentRows.keys());

    // Calculate expected hashes (metadata + oracle + card-derived categories)
    const expectedHashes = new Set<string>();

    // Get cards first so we can calculate card-derived hashes
    const cards = await this.getCards(cubeId);

    // Add metadata hashes (including card-derived categories)
    const metadataHashes = await this.getHashStringsWithCards(cube, cards);
    metadataHashes.forEach((hash) => expectedHashes.add(hash));

    // Add oracle hashes from cards only if MAINTAIN_CUBE_CARD_HASHES is enabled
    if (process.env.MAINTAIN_CUBE_CARD_HASHES === 'true') {
      const oracleIds = this.getOracleIds(cards);
      const oracleHashes = await Promise.all(
        oracleIds.map((oracleId) => this.hash({ type: 'oracle', value: oracleId })),
      );
      oracleHashes.forEach((hash) => expectedHashes.add(hash));
    }

    // Find hashes to add and remove
    const hashesToAdd = Array.from(expectedHashes).filter((hash) => !currentHashes.has(hash));
    const hashesToRemove = Array.from(currentHashes).filter((hash) => !expectedHashes.has(hash));
    const unchanged = Array.from(expectedHashes).filter((hash) => currentHashes.has(hash));

    // Rows that exist but carry outdated sort keys (like count, name, card count, date)
    const hashesToRefresh = unchanged.filter((hash) => {
      const current = currentRows.get(hash)!;
      const expected = this.buildHashRow(cube, hash);
      return (['GSI1SK', 'GSI2SK', 'GSI3SK', 'GSI4SK'] as const).some((key) => current[key] !== expected[key]);
    });

    // Remove stale hashes
    if (hashesToRemove.length > 0) {
      await this.deleteHashesBySK(this.partitionKey(cube), hashesToRemove);
    }

    // Add missing hashes and rewrite outdated ones
    if (hashesToAdd.length > 0 || hashesToRefresh.length > 0) {
      await this.writeHashRows(cube, [...hashesToAdd, ...hashesToRefresh]);
    }

    return {
      added: hashesToAdd.length,
      removed: hashesToRemove.length,
      unchanged: unchanged.length,
      refreshed: hashesToRefresh.length,
      ownerFixed,
    };
  }

  /**
   * Deletes hash rows by their SK (hash string) values.
   * This is used by repairHashes to remove specific hash rows.
   *
   * @param itemPK - The partition key of the cube (CUBE#{id})
   * @param hashes - The hash strings (SK values) to delete
   */
  private async deleteHashesBySK(itemPK: string, hashes: string[]): Promise<void> {
    if (hashes.length === 0) {
      return;
    }

    const hashPK = `HASH#${itemPK}`;
    const hashRows: HashRow[] = hashes.map((hash) => ({
      PK: hashPK,
      SK: hash,
    }));

    // Batch deletes in chunks of 25 (DynamoDB limit)
    const BATCH_SIZE = 25;
    for (let i = 0; i < hashRows.length; i += BATCH_SIZE) {
      const batch = hashRows.slice(i, i + BATCH_SIZE);

      await this.dynamoClient.send(
        new BatchWriteCommand({
          RequestItems: {
            [this.tableName]: batch.map((hashRow) => ({
              DeleteRequest: {
                Key: hashRow,
              },
            })),
          },
        }),
      );
    }
  }

  // ---------- Cube Like relationships ----------
  // A user liking a cube is stored as a single row on the cube's hash partition:
  //   PK = HASH#CUBE#{cubeId}
  //   SK = LIKE#{userId}
  //   GSI1PK = LIKE-BY#{userId}   (for "what cubes does this user like" via GSI)
  //   GSI1SK = DATE#{timestamp}   (for sorting)
  // Counters on Cube.likeCount and User.likedCubesCount are kept in sync by callers.

  private likeSK(userId: string): string {
    return `LIKE#${userId}`;
  }

  private likeByGSI1PK(userId: string): string {
    return `LIKE-BY#${userId}`;
  }

  /**
   * Writes a like row for (cubeId, userId). Idempotent (overwrites if exists).
   */
  public async writeLike(cubeId: string, userId: string, timestamp: number = Date.now()): Promise<void> {
    await this.dynamoClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `HASH#${this.typedKey(cubeId)}`,
          SK: this.likeSK(userId),
          GSI1PK: this.likeByGSI1PK(userId),
          GSI1SK: `DATE#${String(timestamp).padStart(15, '0')}`,
          userId,
          cubeId,
          likedAt: timestamp,
        },
      }),
    );
  }

  /**
   * Deletes a like row for (cubeId, userId). Idempotent.
   */
  public async deleteLike(cubeId: string, userId: string): Promise<void> {
    await this.dynamoClient.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: {
          PK: `HASH#${this.typedKey(cubeId)}`,
          SK: this.likeSK(userId),
        },
      }),
    );
  }

  /**
   * Returns true if the user currently likes the cube.
   */
  public async getLike(cubeId: string, userId: string): Promise<boolean> {
    const result = await this.dynamoClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `HASH#${this.typedKey(cubeId)}`,
          SK: this.likeSK(userId),
        },
      }),
    );
    return !!result.Item;
  }

  /**
   * Lists user IDs that like the given cube, paginated by most recent.
   */
  public async queryLikersOfCube(
    cubeId: string,
    lastKey?: Record<string, any>,
    limit: number = 36,
  ): Promise<{ userIds: string[]; lastKey?: Record<string, any> }> {
    const params: QueryCommandInput = {
      TableName: this.tableName,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
      ExpressionAttributeValues: {
        ':pk': `HASH#${this.typedKey(cubeId)}`,
        ':prefix': 'LIKE#',
      },
      ScanIndexForward: false,
      ExclusiveStartKey: lastKey,
      Limit: limit,
    };

    const result = await this.dynamoClient.send(new QueryCommand(params));
    const userIds = (result.Items || []).map((item: any) => item.userId).filter(Boolean);
    return { userIds, lastKey: result.LastEvaluatedKey };
  }

  /**
   * Counts users that like the cube.
   */
  public async countLikersOfCube(cubeId: string): Promise<number> {
    let total = 0;
    let lastKey: Record<string, any> | undefined;
    do {
      const result = await this.dynamoClient.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
          ExpressionAttributeValues: {
            ':pk': `HASH#${this.typedKey(cubeId)}`,
            ':prefix': 'LIKE#',
          },
          Select: 'COUNT',
          ExclusiveStartKey: lastKey,
        }),
      );
      total += result.Count || 0;
      lastKey = result.LastEvaluatedKey;
    } while (lastKey);
    return total;
  }

  /**
   * Lists cube IDs that the user likes, paginated by most recent.
   */
  public async queryCubesLikedBy(
    userId: string,
    lastKey?: Record<string, any>,
    limit: number = 36,
  ): Promise<{ cubeIds: string[]; lastKey?: Record<string, any> }> {
    const params: QueryCommandInput = {
      TableName: this.tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: {
        ':pk': this.likeByGSI1PK(userId),
      },
      ScanIndexForward: false,
      ExclusiveStartKey: lastKey,
      Limit: limit,
    };

    const result = await this.dynamoClient.send(new QueryCommand(params));
    const cubeIds = (result.Items || []).map((item: any) => item.cubeId).filter(Boolean);
    return { cubeIds, lastKey: result.LastEvaluatedKey };
  }

  /**
   * Counts cubes a user likes.
   */
  public async countCubesLikedBy(userId: string): Promise<number> {
    let total = 0;
    let lastKey: Record<string, any> | undefined;
    do {
      const result = await this.dynamoClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: 'GSI1',
          KeyConditionExpression: 'GSI1PK = :pk',
          ExpressionAttributeValues: {
            ':pk': this.likeByGSI1PK(userId),
          },
          Select: 'COUNT',
          ExclusiveStartKey: lastKey,
        }),
      );
      total += result.Count || 0;
      lastKey = result.LastEvaluatedKey;
    } while (lastKey);
    return total;
  }

  /**
   * Enumerates all user IDs that like a cube. Pages through internally — fine for
   * notification fanouts where the count is bounded; avoid on truly massive cubes.
   */
  public async getAllLikers(cubeId: string): Promise<string[]> {
    const ids: string[] = [];
    let lastKey: Record<string, any> | undefined;
    do {
      const page = await this.queryLikersOfCube(cubeId, lastKey, 200);
      ids.push(...page.userIds);
      lastKey = page.lastKey;
    } while (lastKey);
    return ids;
  }

  /**
   * Increments cube.likeCount atomically (allows ± deltas).
   */
  public async incrementLikeCount(cubeId: string, delta: number): Promise<number> {
    const result = await this.dynamoClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: this.typedKey(cubeId), SK: this.itemType() },
        UpdateExpression: 'ADD #item.#likeCount :delta',
        ExpressionAttributeNames: {
          '#item': 'item',
          '#likeCount': 'likeCount',
        },
        ExpressionAttributeValues: {
          ':delta': delta,
        },
        ReturnValues: 'UPDATED_NEW',
      }),
    );
    return result.Attributes?.item?.likeCount ?? 0;
  }

  // ---------- Cube Pin relationships ----------
  // An owner pinning their own cube is stored as a single row on the cube's hash
  // partition, mirroring the like-row pattern:
  //   PK = HASH#CUBE#{cubeId}
  //   SK = PIN#{userId}
  //   GSI1PK = PIN-BY#{userId}   (for "what cubes has this user pinned" via GSI)
  //   GSI1SK = DATE#{timestamp}  (most recently pinned first)
  // Pins are private to the owner and not counted on the cube.

  private pinSK(userId: string): string {
    return `PIN#${userId}`;
  }

  private pinByGSI1PK(userId: string): string {
    return `PIN-BY#${userId}`;
  }

  /**
   * Writes a pin row for (cubeId, userId). Idempotent (overwrites if exists).
   */
  public async writePin(cubeId: string, userId: string, timestamp: number = Date.now()): Promise<void> {
    await this.dynamoClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `HASH#${this.typedKey(cubeId)}`,
          SK: this.pinSK(userId),
          GSI1PK: this.pinByGSI1PK(userId),
          GSI1SK: `DATE#${String(timestamp).padStart(15, '0')}`,
          userId,
          cubeId,
          pinnedAt: timestamp,
        },
      }),
    );
  }

  /**
   * Deletes a pin row for (cubeId, userId). Idempotent.
   */
  public async deletePin(cubeId: string, userId: string): Promise<void> {
    await this.dynamoClient.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: {
          PK: `HASH#${this.typedKey(cubeId)}`,
          SK: this.pinSK(userId),
        },
      }),
    );
  }

  /**
   * Returns true if the user currently pins the cube.
   */
  public async getPin(cubeId: string, userId: string): Promise<boolean> {
    const result = await this.dynamoClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `HASH#${this.typedKey(cubeId)}`,
          SK: this.pinSK(userId),
        },
      }),
    );
    return !!result.Item;
  }

  /**
   * Lists cube IDs that the user has pinned, paginated by most recently pinned.
   */
  public async queryCubesPinnedBy(
    userId: string,
    lastKey?: Record<string, any>,
    limit: number = 20,
  ): Promise<{ cubeIds: string[]; lastKey?: Record<string, any> }> {
    const params: QueryCommandInput = {
      TableName: this.tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: {
        ':pk': this.pinByGSI1PK(userId),
      },
      ScanIndexForward: false,
      ExclusiveStartKey: lastKey,
      Limit: limit,
    };

    const result = await this.dynamoClient.send(new QueryCommand(params));
    const cubeIds = (result.Items || []).map((item: any) => item.cubeId).filter(Boolean);
    return { cubeIds, lastKey: result.LastEvaluatedKey };
  }

  // ---------- Collaborator invites ----------
  // A pending invite for a user to collaborate on a cube is stored as a single row
  // on the cube's hash partition, mirroring the pin-row pattern:
  //   PK = HASH#CUBE#{cubeId}
  //   SK = INVITE#{userId}
  //   GSI1PK = INVITE-FOR#{userId}   (for "what invites does this user have" via GSI)
  //   GSI1SK = DATE#{timestamp}      (most recent invite first)

  private inviteSK(userId: string): string {
    return `INVITE#${userId}`;
  }

  private inviteForGSI1PK(userId: string): string {
    return `INVITE-FOR#${userId}`;
  }

  private toInvite(item: Record<string, any>): CollaboratorInvite {
    return {
      cubeId: item.cubeId,
      userId: item.userId,
      invitedBy: item.invitedBy,
      invitedAt: item.invitedAt,
    };
  }

  /**
   * Writes an invite row for (cubeId, userId). Idempotent (overwrites if exists).
   */
  public async writeInvite(
    cubeId: string,
    userId: string,
    invitedBy: string,
    timestamp: number = Date.now(),
  ): Promise<void> {
    await this.dynamoClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `HASH#${this.typedKey(cubeId)}`,
          SK: this.inviteSK(userId),
          GSI1PK: this.inviteForGSI1PK(userId),
          GSI1SK: `DATE#${String(timestamp).padStart(15, '0')}`,
          cubeId,
          userId,
          invitedBy,
          invitedAt: timestamp,
        },
      }),
    );
  }

  /**
   * Deletes the invite row for (cubeId, userId). Idempotent.
   */
  public async deleteInvite(cubeId: string, userId: string): Promise<void> {
    await this.dynamoClient.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: {
          PK: `HASH#${this.typedKey(cubeId)}`,
          SK: this.inviteSK(userId),
        },
      }),
    );
  }

  /**
   * Returns the pending invite for (cubeId, userId), or undefined if there is none.
   */
  public async getInvite(cubeId: string, userId: string): Promise<CollaboratorInvite | undefined> {
    const result = await this.dynamoClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `HASH#${this.typedKey(cubeId)}`,
          SK: this.inviteSK(userId),
        },
      }),
    );
    return result.Item ? this.toInvite(result.Item) : undefined;
  }

  /**
   * Lists every pending invite on a cube.
   */
  public async queryInvitesForCube(cubeId: string): Promise<CollaboratorInvite[]> {
    const invites: CollaboratorInvite[] = [];
    let lastKey: Record<string, any> | undefined;
    do {
      const result = await this.dynamoClient.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
          ExpressionAttributeValues: {
            ':pk': `HASH#${this.typedKey(cubeId)}`,
            ':prefix': 'INVITE#',
          },
          ExclusiveStartKey: lastKey,
        }),
      );
      invites.push(...(result.Items || []).map((item) => this.toInvite(item)));
      lastKey = result.LastEvaluatedKey;
    } while (lastKey);
    return invites;
  }

  /**
   * Lists every pending invite addressed to a user, most recent first.
   */
  public async queryInvitesForUser(userId: string): Promise<CollaboratorInvite[]> {
    const invites: CollaboratorInvite[] = [];
    let lastKey: Record<string, any> | undefined;
    do {
      const result = await this.dynamoClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: 'GSI1',
          KeyConditionExpression: 'GSI1PK = :pk',
          ExpressionAttributeValues: {
            ':pk': this.inviteForGSI1PK(userId),
          },
          ScanIndexForward: false,
          ExclusiveStartKey: lastKey,
        }),
      );
      invites.push(...(result.Items || []).map((item) => this.toInvite(item)));
      lastKey = result.LastEvaluatedKey;
    } while (lastKey);
    return invites;
  }

  /**
   * Deletes every pending invite on a cube.
   */
  public async deleteInvitesForCube(cubeId: string): Promise<void> {
    await this.batchDeleteInvites(await this.queryInvitesForCube(cubeId));
  }

  /**
   * Deletes every pending invite addressed to a user.
   */
  public async deleteInvitesForUser(userId: string): Promise<void> {
    await this.batchDeleteInvites(await this.queryInvitesForUser(userId));
  }

  private async batchDeleteInvites(invites: CollaboratorInvite[]): Promise<void> {
    // Batch deletes in chunks of 25 (DynamoDB limit)
    const BATCH_SIZE = 25;
    for (let i = 0; i < invites.length; i += BATCH_SIZE) {
      const batch = invites.slice(i, i + BATCH_SIZE);
      await this.dynamoClient.send(
        new BatchWriteCommand({
          RequestItems: {
            [this.tableName]: batch.map((invite) => ({
              DeleteRequest: {
                Key: {
                  PK: `HASH#${this.typedKey(invite.cubeId)}`,
                  SK: this.inviteSK(invite.userId),
                },
              },
            })),
          },
        }),
      );
    }
  }
}
