/**
 * UserDynamoDao - Data Access Object for User entities in a single-table DynamoDB design.
 *
 * STORAGE STRATEGY:
 * - User data: Stored in DynamoDB with PK = USER#{id}, SK = USER
 * - Sensitive data (password hash, email, verification and email-change tokens, session version)
 *   is preserved but stripped for most operations
 *
 * QUERY PATTERNS:
 * - getById(id): Get user by ID
 * - getByIdWithSensitiveData(id): Get user with password hash and email
 * - getByIdForSession(id): Get user plus their session version (for passport)
 * - getByUsername(username): Get user by username (case-insensitive)
 * - getByEmail(email): Get user by email (case-insensitive)
 * - getByIdOrUsername(idOrUsername): Get user by ID first, fallback to username
 * - batchGet(ids): Get multiple users by IDs
 * - listByRole(role): Every user with a role, from their role rows
 *
 * GSI STRUCTURE:
 * - GSI1: Query by username (usernameLower)
 * - GSI2: Query by email (case-insensitive)
 */

import {
  BatchGetCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  QueryCommandInput,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { cdnUrl } from '@utils/cdnUrl';
import { createHash } from 'crypto';
import { BaseObject } from '@utils/datatypes/BaseObject';
import { DefaultPrintingPreference } from '@utils/datatypes/Card';
import User, {
  DefaultGridTightnessPreference,
  DefaultYourCubesSortOrder,
  UnhydratedUser,
  UserRoles,
  UserWithSensitiveInformation,
} from '@utils/datatypes/User';
import { hostedImageToImageData } from '@utils/hostedImagesUtil';
import { getImageData } from 'serverutils/imageutil';

import { DaoError } from '../../../errors/DaoError';
import { ErrorCode } from '../../../errors/errorCodes';
import { BaseDynamoDao } from './BaseDynamoDao';

// Hashed-email matching expects the address trimmed and lowercased before hashing.
export const hashEmail = (email: string): string =>
  createHash('sha256').update(email.trim().toLowerCase()).digest('hex');

/**
 * Extended User type with BaseObject fields for DAO operations
 */
export type UserWithBaseFields = User & BaseObject;

/**
 * Extended UserWithSensitiveInformation type with BaseObject fields for storage
 */
export type StoredUserWithSensitiveInfo = UserWithSensitiveInformation & BaseObject;

/**
 * Number of shards for the GSI3 "enumerate all users" index. Unlike patrons (which
 * fit under a single static partition), the user population is large enough that a
 * single partition would be a write hot key, so writes are spread across N shards —
 * mirroring the cube sharding strategy. Enumeration queries all shards and unions.
 */
export const USER_ENUMERATION_SHARDS = 20;

/**
 * Computes the enumeration shard (0..USER_ENUMERATION_SHARDS-1) for a user id.
 * Mirrors the cube approach (last-character char code modulo shard count).
 */
export const userEnumerationShard = (id: string): number => id.charCodeAt(id.length - 1) % USER_ENUMERATION_SHARDS;

export class UserDynamoDao extends BaseDynamoDao<UserWithBaseFields, StoredUserWithSensitiveInfo> {
  constructor(dynamoClient: DynamoDBDocumentClient, tableName: string) {
    super(dynamoClient, tableName);
  }

  protected itemType(): string {
    return 'USER';
  }

  /**
   * The GSI3 partition key for an enumeration shard.
   */
  public shardPartitionKey(shard: number): string {
    return `${this.itemType()}#SHARD#${shard}`;
  }

  /**
   * Gets the partition key for a user.
   */
  protected partitionKey(item: UserWithBaseFields): string {
    return this.typedKey(item.id);
  }

  /**
   * Gets the GSI keys for the user.
   * GSI1: Query by username (case-insensitive)
   * GSI2: Query by email (case-insensitive)
   */
  protected GSIKeys(item: UserWithBaseFields): {
    GSI1PK: string | undefined;
    GSI1SK: string | undefined;
    GSI2PK: string | undefined;
    GSI2SK: string | undefined;
    GSI3PK: string | undefined;
    GSI3SK: string | undefined;
    GSI4PK: string | undefined;
    GSI4SK: string | undefined;
  } {
    const usernameLower = item.username?.toLowerCase();
    // For UserWithSensitiveInformation, email is always present; for User, it may be stripped
    const email = (item as any).email?.toLowerCase();

    return {
      GSI1PK: usernameLower ? `${this.itemType()}#USERNAME#${usernameLower}` : undefined,
      GSI1SK: this.itemType(),
      GSI2PK: email ? `${this.itemType()}#EMAIL#${email}` : undefined,
      GSI2SK: this.itemType(),
      // GSI3: sharded enumeration of all users (see USER_ENUMERATION_SHARDS).
      GSI3PK: item.id ? this.shardPartitionKey(userEnumerationShard(item.id)) : undefined,
      GSI3SK: item.id,
      GSI4PK: undefined,
      GSI4SK: undefined,
    };
  }

  /**
   * Dehydrates a User to StoredUserWithSensitiveInfo for storage.
   * This is used when we have sensitive data to store.
   */
  protected dehydrateItem(item: UserWithBaseFields): StoredUserWithSensitiveInfo {
    const dehydrated: any = {
      id: item.id,
      username: item.username,
      usernameLower: item.username?.toLowerCase(),
      cubes: item.cubes?.map((cube) => (typeof cube === 'string' ? cube : cube.id)),
      about: item.about,
      followerCount: item.followerCount,
      followingCount: item.followingCount,
      likedCubesCount: item.likedCubesCount,
      imageName: item.imageName,
      profileHostedImageId: item.profileHostedImageId,
      profileImageUrl: item.profileImageUrl,
      roles: item.roles,
      theme: item.theme,
      hideFeatured: item.hideFeatured,
      patron: item.patron,
      defaultPrinting: item.defaultPrinting,
      gridTightness: item.gridTightness,
      autoBlog: item.autoBlog,
      consentToHashedEmail: item.consentToHashedEmail,
      dateCreated: item.dateCreated,
      dateLastUpdated: item.dateLastUpdated,
      // update() skips undefined fields, so callers clear these by setting '' / 0; dropping
      // falsy values here keeps the cleared attributes off the stored row.
      token: item?.token || undefined,
      emailVerified: item?.emailVerified,
      pendingEmail: item.pendingEmail || undefined,
      pendingEmailToken: item.pendingEmailToken || undefined,
      pendingEmailExpires: item.pendingEmailExpires || undefined,
      sessionVersion: item.sessionVersion,
      yourCubesSortOrder: item?.yourCubesSortOrder,
      disableAnimations: item.disableAnimations,
      useTextOverIcons: item.useTextOverIcons,
      disableFollowAlerts: item.disableFollowAlerts,
      disableCubeTray: item.disableCubeTray,
      hideUniversesBeyond: item.hideUniversesBeyond,
      hiddenDailyGames: item.hiddenDailyGames,
    };

    // Preserve sensitive data if it exists
    if ((item as any).passwordHash) {
      dehydrated.passwordHash = (item as any).passwordHash;
    }
    if ((item as any).email) {
      dehydrated.email = (item as any).email;
    }

    return dehydrated;
  }

  /**
   * Strips sensitive data from a user object. Hydrated users end up in page props and API
   * responses about other people, so anything that proves control of the account (the
   * verification and email-change tokens) or describes its security state stays out.
   */
  private stripSensitiveData(user: StoredUserWithSensitiveInfo): UnhydratedUser & BaseObject {
    const sanitized = { ...user };
    //@ts-expect-error -- Typescript says property must be optional to delete, but we are switching types so not relevant
    delete sanitized.passwordHash;
    //@ts-expect-error --  Ditto
    delete sanitized.email;
    delete sanitized.token;
    delete sanitized.emailVerified;
    delete sanitized.pendingEmail;
    delete sanitized.pendingEmailToken;
    delete sanitized.pendingEmailExpires;
    delete sanitized.sessionVersion;

    return sanitized;
  }

  /**
   * sessionVersion only ever goes up. A writer holding an older copy of the user must not roll
   * it back, or sessions that a password or email change just signed out would come back.
   *
   * The follow counters belong to {@link incrementCounter}, an atomic ADD that leaves
   * DynamoVersion alone: a save carries the stored counts forward rather than undo every
   * follow since its copy was read.
   */
  protected refreshFromStored(stored: StoredUserWithSensitiveInfo, item: UserWithBaseFields): void {
    const storedVersion = stored.sessionVersion ?? 0;
    if ((item.sessionVersion ?? 0) < storedVersion) {
      item.sessionVersion = storedVersion;
    }
    item.followerCount = stored.followerCount;
    item.followingCount = stored.followingCount;
    item.likedCubesCount = stored.likedCubesCount;
  }

  /**
   * Hydrates a single StoredUserWithSensitiveInfo to UserWithBaseFields.
   */
  protected async hydrateItem(item: StoredUserWithSensitiveInfo): Promise<UserWithBaseFields> {
    // Strip sensitive data before hydration
    const unhydrated = this.stripSensitiveData(item);

    const hydrated = { ...unhydrated } as UserWithBaseFields;
    // Prefer an uploaded custom avatar (Lotus Cobra perk) over card art.
    if (hydrated.profileImageUrl) {
      hydrated.image = hostedImageToImageData(cdnUrl(hydrated.profileImageUrl), hydrated.profileHostedImageId);
    } else {
      hydrated.image = getImageData(hydrated.imageName || 'Ambush Viper');
    }

    if (!hydrated.defaultPrinting) {
      hydrated.defaultPrinting = DefaultPrintingPreference;
    }
    if (typeof hydrated.autoBlog === 'undefined') {
      hydrated.autoBlog = false;
    }

    if (!hydrated.gridTightness) {
      hydrated.gridTightness = DefaultGridTightnessPreference;
    }

    if (!hydrated.yourCubesSortOrder) {
      hydrated.yourCubesSortOrder = DefaultYourCubesSortOrder;
    }

    if (typeof hydrated.disableAnimations === 'undefined') {
      hydrated.disableAnimations = false;
    }

    if (typeof hydrated.useTextOverIcons === 'undefined') {
      hydrated.useTextOverIcons = false;
    }

    if (typeof hydrated.disableFollowAlerts === 'undefined') {
      hydrated.disableFollowAlerts = false;
    }

    if (typeof hydrated.disableCubeTray === 'undefined') {
      hydrated.disableCubeTray = false;
    }

    if (typeof hydrated.hideUniversesBeyond === 'undefined') {
      hydrated.hideUniversesBeyond = false;
    }

    // Before this setting existed, "hide featured cubes" is what kept Daily P1P1 off the
    // dashboard. Users who have never saved it keep that behavior.
    if (!hydrated.hiddenDailyGames) {
      hydrated.hiddenDailyGames = hydrated.hideFeatured ? ['dailyp1p1'] : [];
    }

    return hydrated;
  }

  /**
   * Hydrates multiple StoredUserWithSensitiveInfo to UserWithBaseFields.
   */
  protected async hydrateItems(items: StoredUserWithSensitiveInfo[]): Promise<UserWithBaseFields[]> {
    return Promise.all(items.map((item) => this.hydrateItem(item)));
  }

  /**
   * Gets a user by ID, stripping sensitive data.
   */
  public async getById(id: string): Promise<User | undefined> {
    return this.get({
      PK: this.typedKey(id),
      SK: this.itemType(),
    });
  }

  /**
   * Gets a user by ID with sensitive information (password hash, email).
   */
  public async getByIdWithSensitiveData(id: string): Promise<StoredUserWithSensitiveInfo | undefined> {
    const dynamoItem = await this.getRaw({
      PK: this.typedKey(id),
      SK: this.itemType(),
    });

    if (!dynamoItem) {
      return undefined;
    }

    return dynamoItem.item;
  }

  /**
   * Gets a user by ID for session deserialization: the usual hydrated user (sensitive data
   * stripped) plus the stored sessionVersion, from a single read. A user who consented to hashed
   * emails also gets emailHash, which pages pass to the ad network (serverutils/render.ts); it's
   * computed here because the hydrated user has no email.
   */
  public async getByIdForSession(
    id: string,
  ): Promise<{ user: User & { emailHash?: string }; sessionVersion: number } | undefined> {
    const stored = await this.getByIdWithSensitiveData(id);

    if (!stored) {
      return undefined;
    }

    const user: User & { emailHash?: string } = await this.hydrateItem(stored);
    if (stored.consentToHashedEmail && stored.email) {
      user.emailHash = hashEmail(stored.email);
    }

    return { user, sessionVersion: stored.sessionVersion ?? 0 };
  }

  /**
   * Queries a user by username (case-insensitive).
   */
  public async getByUsername(username: string): Promise<User | null> {
    const params: QueryCommandInput = {
      TableName: this.tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :username',
      ExpressionAttributeValues: {
        ':username': `${this.itemType()}#USERNAME#${username.toLowerCase()}`,
      },
      Limit: 1,
    };

    const result = await this.query(params);

    if (result.items.length > 0) {
      return result.items[0] ?? null;
    }

    return null;
  }

  /**
   * Queries a user by email (case-insensitive).
   */
  public async getByEmail(email: string): Promise<User | null> {
    const params: QueryCommandInput = {
      TableName: this.tableName,
      IndexName: 'GSI2',
      KeyConditionExpression: 'GSI2PK = :email',
      ExpressionAttributeValues: {
        ':email': `${this.itemType()}#EMAIL#${email.toLowerCase()}`,
      },
      Limit: 1,
    };

    const result = await this.query(params);

    if (result.items.length > 0) {
      return result.items[0] ?? null;
    }

    return null;
  }

  /**
   * Enumerates a single page of users within one GSI3 shard. Requires the GSI3 keys
   * to have been backfilled onto existing rows.
   */
  public async getUsersInShard(
    shard: number,
    lastKey?: Record<string, any>,
    limit: number = 200,
  ): Promise<{ items: User[]; lastKey?: Record<string, any> }> {
    const params: QueryCommandInput = {
      TableName: this.tableName,
      IndexName: 'GSI3',
      KeyConditionExpression: 'GSI3PK = :pk',
      ExpressionAttributeValues: {
        ':pk': this.shardPartitionKey(shard),
      },
      ExclusiveStartKey: lastKey,
      Limit: limit,
    };

    return this.query(params);
  }

  /**
   * Enumerates every user across all enumeration shards. Expensive (the entire user
   * base) — intended for batch jobs only, never the request path.
   */
  public async listAllUsers(perShardLimit: number = 200): Promise<User[]> {
    const users: User[] = [];
    for (let shard = 0; shard < USER_ENUMERATION_SHARDS; shard += 1) {
      let lastKey: Record<string, any> | undefined;
      do {
        const page = await this.getUsersInShard(shard, lastKey, perShardLimit);
        users.push(...page.items);
        lastKey = page.lastKey;
      } while (lastKey);
    }
    return users;
  }

  /**
   * Gets a user by ID or username.
   * First attempts to get by ID (fast direct lookup), then falls back to username query.
   */
  public async getByIdOrUsername(idOrUsername: string): Promise<User | null> {
    // Try to get by ID first
    const userById = await this.getById(idOrUsername);

    if (userById) {
      return userById;
    }

    // Fallback to username lookup
    return this.getByUsername(idOrUsername);
  }

  /**
   * Batch gets multiple users by their IDs.
   */
  public async batchGet(ids: string[]): Promise<User[]> {
    if (ids.length === 0) {
      return [];
    }

    // Deduplicate IDs to avoid DynamoDB validation error
    const uniqueIds = Array.from(new Set(ids));

    // Use the base class method to fetch items
    const keys = uniqueIds.map((id) => ({
      PK: this.typedKey(id),
      SK: this.itemType(),
    }));

    // We need to implement batch get using the dynamoClient directly
    // since BaseDynamoDao doesn't expose a batchGet method by default
    const BATCH_SIZE = 100; // DynamoDB limit
    const allItems: StoredUserWithSensitiveInfo[] = [];

    for (let i = 0; i < keys.length; i += BATCH_SIZE) {
      const batch = keys.slice(i, i + BATCH_SIZE);

      const response = await this.dynamoClient.send(
        new BatchGetCommand({
          RequestItems: {
            [this.tableName]: {
              Keys: batch,
            },
          },
        }),
      );

      const items = response.Responses?.[this.tableName] || [];
      allItems.push(...items.map((item: any) => item.item));
    }

    return this.hydrateItems(allItems);
  }

  /**
   * Batch gets multiple users by their IDs with sensitive information (password hash, email).
   * Returns users with all fields including sensitive data.
   */
  public async batchGetWithSensitiveData(ids: string[]): Promise<StoredUserWithSensitiveInfo[]> {
    if (ids.length === 0) {
      return [];
    }

    // Deduplicate IDs to avoid DynamoDB validation error
    const uniqueIds = Array.from(new Set(ids));

    // Use the base class method to fetch items
    const keys = uniqueIds.map((id) => ({
      PK: this.typedKey(id),
      SK: this.itemType(),
    }));

    // Implement batch get using the dynamoClient directly
    const BATCH_SIZE = 100; // DynamoDB limit
    const allItems: StoredUserWithSensitiveInfo[] = [];

    for (let i = 0; i < keys.length; i += BATCH_SIZE) {
      const batch = keys.slice(i, i + BATCH_SIZE);

      const response = await this.dynamoClient.send(
        new BatchGetCommand({
          RequestItems: {
            [this.tableName]: {
              Keys: batch,
            },
          },
        }),
      );

      const items = response.Responses?.[this.tableName] || [];
      // Return the raw items with sensitive data, no hydration needed
      allItems.push(...items.map((item: any) => item.item));
    }

    return allItems;
  }

  /**
   * Creates a new user, generating an ID if not provided.
   * Uses optimistic locking to prevent duplicate creation.
   *
   * @param user - The user to create (can omit id, it will be generated)
   * @returns The ID of the created user
   */
  public async createUser(
    user:
      | (Omit<User, 'id'> & Partial<Pick<User, 'id'>>)
      | (Omit<UserWithSensitiveInformation, 'id'> & Partial<Pick<UserWithSensitiveInformation, 'id'>>),
  ): Promise<string> {
    const userId = user.id || (await import('uuid')).v4();
    const now = Date.now();

    const userWithId: any = {
      ...user,
      id: userId,
      usernameLower: user.username?.toLowerCase(),
      dateCreated: (user as any).dateCreated ?? now,
      dateLastUpdated: (user as any).dateLastUpdated ?? now,
    };

    await super.put(userWithId);
    await this.syncRoleRows(userId, [], userWithId.roles);

    return userId;
  }

  /**
   * Puts a user.
   */
  public async put(item: User | UserWithSensitiveInformation | UserWithBaseFields): Promise<void> {
    // Ensure usernameLower and BaseObject fields are set
    const now = Date.now();
    const itemWithLower: any = {
      ...item,
      usernameLower: item.username?.toLowerCase(),
      dateCreated: (item as any).dateCreated ?? now,
      dateLastUpdated: (item as any).dateLastUpdated ?? now,
    };

    await super.put(itemWithLower);
    await this.syncRoleRows(item.id, [], item.roles);
  }

  /**
   * Updates a user and merges with existing data.
   */
  public async update(document: User | UserWithBaseFields | UserWithSensitiveInformation): Promise<void> {
    // Fetch existing document to preserve sensitive fields
    const existing = await this.getByIdWithSensitiveData(document.id);

    if (!existing) {
      throw new DaoError('User not found for update', ErrorCode.NOT_FOUND);
    }

    // Merge incoming document with existing, only updating fields that are explicitly set (not undefined)
    // This prevents erasing sensitive fields when updating a user object that was loaded without sensitive data
    const merged: any = { ...existing };

    for (const [key, value] of Object.entries(document)) {
      if (key !== 'id' && value !== undefined) {
        merged[key] = value;
      }
    }

    // Ensure dateLastUpdated is updated
    merged.dateCreated = merged.dateCreated ?? Date.now();
    merged.dateLastUpdated = Date.now();

    await super.update(merged as UserWithBaseFields);
    await this.syncRoleRows(document.id, existing.roles, merged.roles);
  }

  /**
   * Batch puts multiple users.
   * Preserves sensitive data (passwordHash, email) by merging with existing records.
   */
  public async batchPut(documents: User[]): Promise<void> {
    const now = Date.now();

    // Fetch existing users to preserve sensitive data
    const existingUsers = await Promise.all(documents.map((doc) => this.getByIdWithSensitiveData(doc.id)));

    // Merge incoming documents with existing data, preserving sensitive fields
    const normalizedDocs = documents.map((doc, index) => {
      const existing = existingUsers[index];

      if (!existing) {
        // New user - just normalize
        return {
          ...doc,
          usernameLower: doc.username?.toLowerCase(),
          dateCreated: (doc as any).dateCreated ?? now,
          dateLastUpdated: (doc as any).dateLastUpdated ?? now,
        };
      }

      // Existing user - merge to preserve sensitive data
      const merged: any = { ...existing };

      for (const [key, value] of Object.entries(doc)) {
        if (key !== 'id' && value !== undefined) {
          merged[key] = value;
        }
      }

      merged.usernameLower = doc.username?.toLowerCase();
      merged.dateCreated = merged.dateCreated ?? now;
      merged.dateLastUpdated = now;

      return merged;
    }) as UserWithBaseFields[];

    await super.batchPut(normalizedDocs);
    await Promise.all(
      normalizedDocs.map((doc, index) => this.syncRoleRows(doc.id, existingUsers[index]?.roles, doc.roles)),
    );
  }

  /**
   * Batch adds multiple users (alias for batchPut for backwards compatibility).
   */
  public async batchAdd(documents: User[]): Promise<void> {
    return this.batchPut(documents);
  }

  /**
   * Deletes a user by ID.
   */
  public async deleteById(id: string): Promise<void> {
    const user = await this.getById(id);
    if (!user) {
      return;
    }

    const userWithBase = user as UserWithBaseFields;

    await this.delete(userWithBase);
  }

  /**
   * Atomically adjusts a denormalized counter on the user metadata row.
   * Accepts ± deltas (e.g. -1 to decrement).
   */
  private async incrementCounter(
    userId: string,
    field: 'followerCount' | 'followingCount' | 'likedCubesCount',
    delta: number,
  ): Promise<number> {
    const result = await this.dynamoClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: this.typedKey(userId), SK: this.itemType() },
        UpdateExpression: 'ADD #item.#field :delta',
        ExpressionAttributeNames: {
          '#item': 'item',
          '#field': field,
        },
        ExpressionAttributeValues: {
          ':delta': delta,
        },
        ReturnValues: 'UPDATED_NEW',
      }),
    );
    return result.Attributes?.item?.[field] ?? 0;
  }

  public async incrementLikedCubesCount(userId: string, delta: number): Promise<number> {
    return this.incrementCounter(userId, 'likedCubesCount', delta);
  }

  public async incrementFollowerCount(userId: string, delta: number): Promise<number> {
    return this.incrementCounter(userId, 'followerCount', delta);
  }

  public async incrementFollowingCount(userId: string, delta: number): Promise<number> {
    return this.incrementCounter(userId, 'followingCount', delta);
  }

  // ---------- Role rows ----------
  // Each role a user holds is a row on their hash partition, so a role's holders are one query:
  //   PK = HASH#USER#{id}
  //   SK = ROLE#{role}
  //   GSI1PK = USER#ROLE#{role}   (for "who has this role" via GSI)
  //   GSI1SK = {id}
  // put, createUser, update and batchPut keep them in step with User.roles.

  private roleSK(role: UserRoles): string {
    return `ROLE#${role}`;
  }

  private roleGSI1PK(role: UserRoles): string {
    return `${this.itemType()}#ROLE#${role}`;
  }

  /** Writes and deletes role rows to go from the roles in `before` to those in `after`. */
  public async syncRoleRows(userId: string, before: UserRoles[] = [], after: UserRoles[] = []): Promise<void> {
    const added = [...new Set(after)].filter((role) => !before.includes(role));
    const removed = [...new Set(before)].filter((role) => !after.includes(role));
    const PK = `HASH#${this.typedKey(userId)}`;

    await Promise.all([
      ...added.map((role) =>
        this.dynamoClient.send(
          new PutCommand({
            TableName: this.tableName,
            Item: { PK, SK: this.roleSK(role), GSI1PK: this.roleGSI1PK(role), GSI1SK: userId, userId, role },
          }),
        ),
      ),
      ...removed.map((role) =>
        this.dynamoClient.send(new DeleteCommand({ TableName: this.tableName, Key: { PK, SK: this.roleSK(role) } })),
      ),
    ]);
  }

  /** Every user holding `role`. */
  public async listByRole(role: UserRoles): Promise<User[]> {
    const userIds: string[] = [];
    let lastKey: Record<string, any> | undefined;
    do {
      const result = await this.dynamoClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: 'GSI1',
          KeyConditionExpression: 'GSI1PK = :pk',
          ExpressionAttributeValues: { ':pk': this.roleGSI1PK(role) },
          ExclusiveStartKey: lastKey,
        }),
      );
      userIds.push(...(result.Items || []).map((item: any) => item.userId));
      lastKey = result.LastEvaluatedKey;
    } while (lastKey);

    return this.batchGet(userIds);
  }

  // ---------- User Follow relationships ----------
  // Follow A → B stored as a single row on B's hash partition:
  //   PK = HASH#USER#{B.id}
  //   SK = FOLLOWER#{A.id}
  //   GSI1PK = FOLLOWING-BY#{A.id}   (for "who does A follow" via GSI)
  //   GSI1SK = DATE#{timestamp}      (for sorting by recency)
  // Counters on User.followerCount / User.followingCount kept in sync by callers.

  private followSK(followerId: string): string {
    return `FOLLOWER#${followerId}`;
  }

  private followingByGSI1PK(followerId: string): string {
    return `FOLLOWING-BY#${followerId}`;
  }

  public async writeFollow(followerId: string, followedId: string, timestamp: number = Date.now()): Promise<void> {
    await this.dynamoClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `HASH#${this.typedKey(followedId)}`,
          SK: this.followSK(followerId),
          GSI1PK: this.followingByGSI1PK(followerId),
          GSI1SK: `DATE#${String(timestamp).padStart(15, '0')}`,
          followerId,
          followedId,
          followedAt: timestamp,
        },
      }),
    );
  }

  public async deleteFollow(followerId: string, followedId: string): Promise<void> {
    await this.dynamoClient.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: {
          PK: `HASH#${this.typedKey(followedId)}`,
          SK: this.followSK(followerId),
        },
      }),
    );
  }

  public async getFollow(followerId: string, followedId: string): Promise<boolean> {
    const result = await this.dynamoClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `HASH#${this.typedKey(followedId)}`,
          SK: this.followSK(followerId),
        },
      }),
    );
    return !!result.Item;
  }

  /**
   * Lists user IDs that follow the given user, paginated by most recent.
   */
  public async queryFollowersOf(
    userId: string,
    lastKey?: Record<string, any>,
    limit: number = 36,
  ): Promise<{ userIds: string[]; lastKey?: Record<string, any> }> {
    const params: QueryCommandInput = {
      TableName: this.tableName,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
      ExpressionAttributeValues: {
        ':pk': `HASH#${this.typedKey(userId)}`,
        ':prefix': 'FOLLOWER#',
      },
      ScanIndexForward: false,
      ExclusiveStartKey: lastKey,
      Limit: limit,
    };
    const result = await this.dynamoClient.send(new QueryCommand(params));
    const userIds = (result.Items || []).map((item: any) => item.followerId).filter(Boolean);
    return { userIds, lastKey: result.LastEvaluatedKey };
  }

  public async countFollowersOf(userId: string): Promise<number> {
    let total = 0;
    let lastKey: Record<string, any> | undefined;
    do {
      const result = await this.dynamoClient.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
          ExpressionAttributeValues: {
            ':pk': `HASH#${this.typedKey(userId)}`,
            ':prefix': 'FOLLOWER#',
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
   * Lists user IDs that the user follows, paginated by most recent.
   */
  public async queryFollowingOf(
    userId: string,
    lastKey?: Record<string, any>,
    limit: number = 36,
  ): Promise<{ userIds: string[]; lastKey?: Record<string, any> }> {
    const params: QueryCommandInput = {
      TableName: this.tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: {
        ':pk': this.followingByGSI1PK(userId),
      },
      ScanIndexForward: false,
      ExclusiveStartKey: lastKey,
      Limit: limit,
    };
    const result = await this.dynamoClient.send(new QueryCommand(params));
    const userIds = (result.Items || []).map((item: any) => item.followedId).filter(Boolean);
    return { userIds, lastKey: result.LastEvaluatedKey };
  }

  public async countFollowingOf(userId: string): Promise<number> {
    let total = 0;
    let lastKey: Record<string, any> | undefined;
    do {
      const result = await this.dynamoClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: 'GSI1',
          KeyConditionExpression: 'GSI1PK = :pk',
          ExpressionAttributeValues: {
            ':pk': this.followingByGSI1PK(userId),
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
   * Enumerates all user IDs that follow the given user. Pages through internally —
   * intended for bounded fanouts (blog notifications etc.).
   */
  public async getAllFollowers(userId: string): Promise<string[]> {
    const ids: string[] = [];
    let lastKey: Record<string, any> | undefined;
    do {
      const page = await this.queryFollowersOf(userId, lastKey, 200);
      ids.push(...page.userIds);
      lastKey = page.lastKey;
    } while (lastKey);
    return ids;
  }

  /**
   * Enumerates all user IDs that the user follows.
   */
  public async getAllFollowing(userId: string): Promise<string[]> {
    const ids: string[] = [];
    let lastKey: Record<string, any> | undefined;
    do {
      const page = await this.queryFollowingOf(userId, lastKey, 200);
      ids.push(...page.userIds);
      lastKey = page.lastKey;
    } while (lastKey);
    return ids;
  }
}
