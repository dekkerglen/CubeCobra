// Load Environment Variables
import dotenv from 'dotenv';
import path from 'path';

import 'module-alias/register';
// Configure dotenv with explicit path to jobs package .env
dotenv.config({ path: path.resolve(process.cwd(), 'packages', 'jobs', '.env') });

import {
  changelogDao,
  cubeDao,
  draftDao,
  notificationDao,
  annualReviewDao,
  annualReviewTaskDao,
} from '@server/dynamo/daos';
import type { Draft } from '@server/dynamo/dao/DraftDynamoDao';
import { initializeCardDb } from '@server/serverutils/cardCatalog';
import { cardFromId, getVersionsByOracleId } from '@server/serverutils/carddb';
import type DraftType from '@utils/datatypes/Draft';
import { DRAFT_TYPES, REVERSE_TYPES } from '@utils/datatypes/Draft';
import type Notification from '@utils/datatypes/Notification';
import { NotificationStatus, NotificationType } from '@utils/datatypes/Notification';
import type User from '@utils/datatypes/User';
import { assessColors } from '@utils/drafting/assessColors';
import { getSeatActionStates } from '@utils/draftutil';

import {
  parseDeckLabel,
  type AnnualReviewCardInfo,
  AnnualReviewBuilder,
  type AnnualReviewDraftInput,
  type AnnualReviewSeatInput,
} from './utils/annualReview';

/**
 * Your Year in Cube: run by hand from the admin dashboard (Card Updates > Your Year in Cube) over
 * the year's changelogs and drafts so far. Writes one annual review row per user and notifies each
 * of them. Pass
 * --year=YYYY to rebuild a past year.
 */

process.on('unhandledRejection', (reason, p) => {
  console.log('Unhandled Rejection at: Promise ', p, ' reason: ', reason);
});

const privateDir = path.join(__dirname, '..', '..', 'server', 'private');
const DAY_MS = 24 * 60 * 60 * 1000;
const CHANGELOG_BATCH_SIZE = 500;
const CUBE_BATCH_SIZE = 100;
const DRAFT_PAGE_SIZE = 100;
const WRITE_DELAY_MS = 100;
// Draft types where users pick cards. Sealed pools and uploaded decks aren't drafts.
const DRAFTED_TYPES = [DRAFT_TYPES.DRAFT, DRAFT_TYPES.GRID, DRAFT_TYPES.HOUSMAN];
// Cubes their owner hosts but didn't design (modovintage mirrors MTGO's Vintage Cube). Drafts of
// them still count for the drafters, but not toward the owner's cube stats or anyone's favorite
// designer. Short IDs, resolved when the job starts.
const UNDESIGNED_CUBES = ['modovintage'];
const undesignedCubeIds = new Set<string>();
// Hydration stands in for deleted users with this id.
const ANONYMOUS_ID = '404';

// Set by the admin dashboard's trigger, which created this run's task record.
const taskId = process.env.ANNUAL_REVIEW_TASK_ID;
let currentStep = 'Initializing';
const reportStep = async (step: string) => {
  currentStep = step;
  console.log(`== ${step}`);
  if (taskId) await annualReviewTaskDao.updateStep(taskId, step);
};

const parseYear = (): number => {
  const arg = process.argv.find((value) => value.startsWith('--year='));
  const year = arg ? Number(arg.slice('--year='.length)) : new Date().getFullYear();
  if (!Number.isInteger(year) || year < 2019) {
    throw new Error(`Invalid year: ${arg}`);
  }
  return year;
};

const YEAR = parseYear();

// Set types that release new cards for regular play: no Secret Lairs, promos or Commander decks.
const NEW_CARD_SET_TYPES = new Set(['expansion', 'core', 'draft_innovation']);

// Printings that don't count as where a card comes from: promos, tokens, memorabilia and
// digital-only sets. A card printed only in those falls back to its earliest printing of any kind.
const SIDE_SET_TYPES = new Set(['promo', 'token', 'memorabilia', 'alchemy', 'minigame']);

interface CardOrigin {
  // The set the card was first printed in.
  first: { set: string; name: string };
  // The expansion that introduced the card, if that happened in YEAR.
  debut?: { set: string; name: string };
}

const originCache = new Map<string, CardOrigin | null>();
const cardOrigin = (oracle: string): CardOrigin | undefined => {
  if (originCache.has(oracle)) return originCache.get(oracle) ?? undefined;

  const printings = getVersionsByOracleId(oracle)
    .map((id) => cardFromId(id))
    .filter((details) => details.released_at)
    .sort((a, b) => a.released_at.localeCompare(b.released_at));
  const earliest = printings[0];
  const first =
    printings.find((details) => !details.digital && !SIDE_SET_TYPES.has(details.set_type ?? '')) ?? earliest;
  const expansion = printings.find((details) => NEW_CARD_SET_TYPES.has(details.set_type ?? ''));
  const origin = first
    ? {
        first: { set: first.set, name: first.set_name },
        debut:
          earliest && expansion && new Date(earliest.released_at).getUTCFullYear() === YEAR
            ? { set: expansion.set, name: expansion.set_name }
            : undefined,
      }
    : null;
  originCache.set(oracle, origin);
  return origin ?? undefined;
};

const cardInfoCache = new Map<string, AnnualReviewCardInfo | undefined>();
const lookupCard = (cardID: string): AnnualReviewCardInfo | undefined => {
  if (cardInfoCache.has(cardID)) return cardInfoCache.get(cardID);
  const details = cardFromId(cardID);
  const origin = details?.oracle_id ? cardOrigin(details.oracle_id) : undefined;
  const info = details?.oracle_id
    ? {
        oracle: details.oracle_id,
        set: origin?.first.set ?? details.set,
        setName: origin?.first.name ?? details.set_name,
        basic: (details.type ?? '').includes('Basic'),
        cubeCount: details.cubeCount,
        debut: origin?.debut,
      }
    : undefined;
  cardInfoCache.set(cardID, info);
  return info;
};

const userId = (user: string | User | undefined): string | undefined => {
  const id = typeof user === 'string' ? user : user?.id;
  return id && id !== ANONYMOUS_ID ? id : undefined;
};

const dayStarts = (start: number, end: number): number[] => {
  const days: number[] = [];
  for (
    let day = new Date(start);
    day.valueOf() < end;
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  ) {
    days.push(day.valueOf());
  }
  return days;
};

const cubeOwners = new Map<string, string | undefined>();
const resolveCubeOwners = async (cubeIds: string[]) => {
  const missing = [...new Set(cubeIds)].filter((id) => !cubeOwners.has(id));
  for (let i = 0; i < missing.length; i += CUBE_BATCH_SIZE) {
    const batch = missing.slice(i, i + CUBE_BATCH_SIZE);
    const cubes = await cubeDao.batchGet(batch);
    for (const id of batch) cubeOwners.set(id, undefined);
    for (const cube of cubes) cubeOwners.set(cube.id, userId(cube.owner));
  }
};

const processChangelogs = async (builder: AnnualReviewBuilder, days: number[]) => {
  let total = 0;
  for (const dayStart of days) {
    const day = new Date(dayStart);
    let rows: Awaited<ReturnType<typeof changelogDao.queryByDay>>['items'] = [];
    let lastKey: Record<string, any> | undefined;
    do {
      const result = await changelogDao.queryByDay(day.getFullYear(), day.getMonth() + 1, day.getDate(), lastKey);
      rows = rows.concat(result.items);
      lastKey = result.lastKey;
    } while (lastKey);

    await resolveCubeOwners(rows.map((row) => row.cube));

    for (let i = 0; i < rows.length; i += CHANGELOG_BATCH_SIZE) {
      const batch = rows.slice(i, i + CHANGELOG_BATCH_SIZE).filter((row) => cubeOwners.get(row.cube));
      const bodies = await changelogDao.batchGet(batch.map((row) => ({ cube: row.cube, id: row.id })));
      batch.forEach((row, index) => {
        const changes = bodies[index];
        const owner = cubeOwners.get(row.cube);
        if (changes && owner) {
          builder.addChangelog({ cube: row.cube, owner, date: row.date, changes });
        }
      });
    }

    total += rows.length;
    console.log(`Changelogs ${day.toISOString().slice(0, 10)}: ${rows.length} (${total} total)`);
  }
};

const seatLabel = (draft: Draft, seatIndex: number): { colors?: string; archetype?: string } => {
  const seat = draft.seats[seatIndex];
  const parsed = parseDeckLabel(draft.seatNames?.[seatIndex] ?? seat?.name);
  if (parsed.colors || !seat) return parsed;

  // Older decks have no stored name; work out their colors the way deck names do.
  const cards = (seat.mainboard ?? [])
    .flat(3)
    .map((index) => draft.cards[index]?.details)
    .filter((details) => details !== undefined)
    .map((details) => ({
      isLand: (details.type ?? '').includes('Land'),
      colorIdentity: details.color_identity ?? [],
      parsedCost: details.parsed_cost,
    }));
  return cards.length > 0 ? { colors: assessColors(cards).join('') } : {};
};

const toDraftInput = (draft: Draft): AnnualReviewDraftInput => {
  const oracleAt = (index: number | undefined): string | undefined => {
    const cardID = index === undefined ? undefined : draft.cards[index]?.cardID;
    if (!cardID) return undefined;
    const info = lookupCard(cardID);
    return info && !info.basic ? info.oracle : undefined;
  };
  const replayable = draft.type === DRAFT_TYPES.DRAFT && (draft.InitialState?.length ?? 0) > 0;

  const seats: AnnualReviewSeatInput[] = [];
  draft.seats.forEach((seat, seatIndex) => {
    const owner = seat.bot ? undefined : userId(seat.owner);
    if (!owner) return;

    let packs: AnnualReviewSeatInput['packs'] = [];
    if (replayable) {
      try {
        packs = getSeatActionStates(draft as unknown as DraftType, seatIndex).flatMap((action) => {
          const picked = action.action === 'pick' ? oracleAt(action.selection) : undefined;
          if (!picked) return [];
          const others = action.cardsInPack
            .filter((index) => index !== action.selection)
            .map(oracleAt)
            .filter((oracle): oracle is string => oracle !== undefined);
          return [{ picked, pick: action.pick ?? 1, others }];
        });
      } catch (err) {
        console.log(`Could not replay draft ${draft.id} seat ${seatIndex}: ${(err as Error).message}`);
      }
    }

    seats.push({
      owner,
      picks: (seat.pickorder ?? []).map(oracleAt).filter((oracle): oracle is string => oracle !== undefined),
      packs,
      ...seatLabel(draft, seatIndex),
    });
  });

  const cubeOwner = undesignedCubeIds.has(draft.cube) ? undefined : userId(draft.cubeOwner);
  return { cube: draft.cube, cubeOwner, seats };
};

const processDrafts = async (builder: AnnualReviewBuilder, days: number[]) => {
  for (const type of DRAFTED_TYPES) {
    await reportStep(`Processing ${REVERSE_TYPES[type]}s`);
    let total = 0;
    for (const dayStart of days) {
      let count = 0;
      let lastKey: Record<string, any> | undefined;
      do {
        const result = await draftDao.queryCompleteByTypeInDateKeyRange(
          type,
          { from: dayStart, to: dayStart + DAY_MS - 1 },
          lastKey,
          DRAFT_PAGE_SIZE,
        );
        for (const draft of result.items) {
          builder.addDraft(toDraftInput(draft));
        }
        count += result.items.length;
        lastKey = result.lastKey;
      } while (lastKey);

      total += count;
      console.log(`Drafts (${type}) ${new Date(dayStart).toISOString().slice(0, 10)}: ${count} (${total} total)`);
    }
  }
};

const run = async () => {
  const year = YEAR;
  const start = new Date(year, 0, 1).valueOf();
  const end = Math.min(new Date(year + 1, 0, 1).valueOf(), Date.now());
  const days = dayStarts(start, end);
  console.log(`Building annual reviews for ${year}: ${days.length} days`);

  for (const shortId of UNDESIGNED_CUBES) {
    const cube = await cubeDao.getById(shortId);
    if (cube) {
      undesignedCubeIds.add(cube.id);
      console.log(`Not crediting ${shortId} (${cube.id}) to its owner`);
    } else {
      console.log(`Cube ${shortId} not found`);
    }
  }

  await reportStep('Loading Card Database');
  await initializeCardDb(privateDir);

  const builder = new AnnualReviewBuilder(year, lookupCard);
  await reportStep('Processing Changelogs');
  await processChangelogs(builder, days);
  await processDrafts(builder, days);

  await reportStep('Building Reviews');
  const items = builder.build();
  await reportStep('Writing Reviews');
  console.log(`Writing ${items.length} annual review rows`);
  const WRITE_CHUNK = 1000;
  for (let i = 0; i < items.length; i += WRITE_CHUNK) {
    await annualReviewDao.batchPut(items.slice(i, i + WRITE_CHUNK), WRITE_DELAY_MS);
    console.log(`  Written ${Math.min(i + WRITE_CHUNK, items.length)} / ${items.length}`);
  }

  // One notification per review, from the site account like the other system notifications. The id
  // is fixed per user and year, so running the job again replaces the notification instead of
  // sending a second one.
  const now = Date.now();
  const notifications: Notification[] = items.map((item) => ({
    id: `annual-review-${year}-${item.owner}`,
    date: now,
    to: item.owner,
    from: '5d1125b00e0713602c55d967',
    fromUsername: 'Dekkaru',
    url: `/annualreview/${year}`,
    body: `Your Year in Cube ${year} is here! Relive a year of drafting and designing.`,
    type: NotificationType.ANNUAL_REVIEW,
    status: NotificationStatus.UNREAD,
    toStatusComp: `${item.owner}:${NotificationStatus.UNREAD}`,
    dateCreated: now,
    dateLastUpdated: now,
  }));
  await reportStep('Sending Notifications');
  console.log(`Sending ${notifications.length} annual review notifications`);
  for (let i = 0; i < notifications.length; i += WRITE_CHUNK) {
    await notificationDao.batchPut(notifications.slice(i, i + WRITE_CHUNK));
    console.log(`  Sent ${Math.min(i + WRITE_CHUNK, notifications.length)} / ${notifications.length}`);
  }

  if (taskId) await annualReviewTaskDao.markAsCompleted(taskId);
  console.log('Complete');
};

run()
  .then(() => process.exit(0))
  .catch(async (err: unknown) => {
    // Recorded here so the admin dashboard shows the step it failed in. A crash this can't catch
    // (an out-of-memory kill) is marked failed by the card update monitor from the exit code.
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Failed during ${currentStep}:`, err);
    if (taskId) {
      await annualReviewTaskDao.markAsFailed(taskId, `${currentStep}: ${message}`).catch(() => undefined);
    }
    process.exit(1);
  });
