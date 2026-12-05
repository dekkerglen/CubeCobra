import { State } from '@utils/datatypes/DraftState';
import { DraftLogEntry, replayLog } from '@utils/drafting/draftEngine';
import { NotificationType } from '@utils/datatypes/Notification';
import User from '@utils/datatypes/User';
import { cubeDao, draftDao } from 'dynamo/daos';
import Joi from 'joi';
import { applyNaiveBotLayout, buildBotDecks } from 'serverutils/botDeckBuilder';
import { buildDeckbuildJob, writeDeckbuildJob } from 'serverutils/deckbuildJob';
import { publishBotDeckBuild } from 'serverutils/deckbuildQueue';
import { isAnonymousDraft, isDraftOwner } from 'serverutils/draftAccess';
import { recordSiteActivity } from 'serverutils/siteActivity';
import { addNotification } from 'serverutils/util';

import { NextFunction, Request, Response } from '../../../types/express';

interface FinishDraftBody {
  state: State;
  mainboard: number[][][];
  sideboard: number[][][];
  // Every decision of the draft (see drafting/draftEngine). Absent from older clients.
  log?: DraftLogEntry[];
}

// A long draft with plenty of seats and added packs stays well under this.
const MAX_LOG_ENTRIES = 20000;

const FinishDraftBodySchema = Joi.object({
  state: Joi.object({
    seats: Joi.array()
      .items(
        Joi.object({
          picks: Joi.array().items(Joi.number()).required(),
          trashed: Joi.array().items(Joi.number()).required(),
          pack: Joi.array().items(Joi.number()).required(),
        }),
      )
      .required(),
    pack: Joi.number().required(),
    pick: Joi.number().required(),
  })
    .required()
    .unknown(true),
  mainboard: Joi.array()
    .items(Joi.array().items(Joi.array().items(Joi.number())))
    .required(),
  sideboard: Joi.array()
    .items(Joi.array().items(Joi.array().items(Joi.number())))
    .required(),
  log: Joi.array()
    .items(
      Joi.object({
        t: Joi.number().required(),
        d: Joi.object().pattern(Joi.string(), Joi.object().unknown(true)),
        c: Joi.object().unknown(true),
      }),
    )
    .max(MAX_LOG_ENTRIES),
}).unknown(true); // allow additional fields (e.g. legacy `botDecks` from older clients)

export const validateBody = (req: Request, res: Response, next: NextFunction) => {
  const { error } = FinishDraftBodySchema.validate(req.body);
  if (error) {
    res.status(400).json({ error: error.details[0]?.message || 'Validation error' });
    return;
  }
  next();
};

export const handler = async (req: Request, res: Response) => {
  try {
    const body = req.body as FinishDraftBody;

    if (!req.params.id) {
      return res.status(400).send({
        success: false,
        message: 'Draft ID is required',
      });
    }

    const draft = await draftDao.getById(req.params.id);

    if (!draft) {
      return res.status(404).send({
        success: false,
        message: 'Draft not found',
      });
    }

    if (!isDraftOwner(req, draft)) {
      return res.status(401).send({
        success: false,
        message: 'You do not own this draft',
      });
    }

    // Persist each seat's pick/trash order — the async bot-deckbuild Lambda rebuilds bot
    // decks from seat.pickorder, so this must be saved before we enqueue the build. With
    // a decision log, everything comes from replaying it, so the stored draft and its
    // log can't disagree; without one (older clients), from the submitted state.
    if (!applyLog(draft, body.log, req)) {
      for (let i = 0; i < body.state.seats.length; i += 1) {
        const seat = draft.seats[i];
        const stateSeat = body.state.seats[i];
        if (seat && stateSeat) {
          seat.pickorder = stateSeat.picks;
          seat.trashorder = stateSeat.trashed;
        }
      }
    }

    const firstSeat = draft.seats[0];
    if (firstSeat) {
      firstSeat.mainboard = body.mainboard;
      firstSeat.sideboard = body.sideboard;
    }
    // Finishing again resubmits the same draft, so only the first finish is counted.
    const firstFinish = !draft.complete;
    draft.complete = true;

    const cube = await cubeDao.getById(draft.cube);
    const buildOpts = { maxSpells: cube?.deckbuildSpells ?? 23, maxLands: cube?.deckbuildLands ?? 17 };
    const queueEnabled = !!process.env.BOT_DECKBUILD_TOPIC_ARN;

    // Build the async job from the intact draft BEFORE naive layout / update mutate it.
    const job = queueEnabled ? buildDeckbuildJob(draft, buildOpts) : null;

    // Give bot seats a cheap naive layout now so the draft is immediately viewable.
    applyNaiveBotLayout(draft);

    // Deployed, the ML build is handed off to the async pipeline below, which replaces the
    // naive decks and clears the pending flag. That flag is written separately from this draft
    // save — draftDao.update() deliberately ignores the caller's bot-deck state so a stale copy
    // can never revert what the pipeline wrote.
    if (!queueEnabled) {
      // Local dev / self-hosted without the pipeline: build inline so there's no queue to
      // wait on and no banner that never resolves. ML failures keep the naive layout.
      try {
        await buildBotDecks(draft, buildOpts);
      } catch (err) {
        req.logger.error('Inline bot deckbuild failed; keeping naive layout', err);
      }
    }

    //Draft.update changes the draft object, replacing objects with ids, so store these to use after
    const cubeOwner = draft.cubeOwner;
    const cubeId = draft.cube;
    const draftOwner = draft.owner;

    await draftDao.update(draft);
    if (firstFinish) {
      recordSiteActivity('draftsFinished', req.logger);
    }

    // Decks drafted while logged out belong to no account, so nobody can build them. Shown on
    // the deck page the client goes to next.
    if (isAnonymousDraft({ owner: draftOwner })) {
      req.flash('info', 'Create an account to build your decks in the future.');
    }

    if (queueEnabled && job) {
      // Write the claim-check job to S3, then enqueue just the draft id. If that fails, the
      // draft would otherwise be stuck pending forever — mark it failed so the client shows a
      // terminal state instead of polling indefinitely.
      try {
        // Mark pending before enqueueing: a build that finished first would otherwise have its
        // cleared flag overwritten here, leaving the draft pending with nothing left to clear it.
        await draftDao.markBotDecksPending(draft.id);
        await writeDeckbuildJob(job);
        await publishBotDeckBuild(draft.id);
      } catch (err) {
        req.logger.error('Failed to enqueue bot deckbuild; marking failed', err);
        await draftDao.markBotDecksFailed(draft.id);
      }
    }

    //Annoying guard since the values will be objects
    if (typeof cubeOwner !== 'string' && draftOwner && typeof draftOwner !== 'string') {
      await sendDraftNotification(draft.id, cubeOwner, draftOwner, cubeId);
    }

    return res.status(200).send({
      success: true,
    });
  } catch (err) {
    req.logger.error('Error finishing draft', err);
    return res.status(500).json({ error: 'Error finishing draft' });
  }
};

// Replays a submitted decision log and stores its results on the draft. Returns
// false (and leaves the draft untouched) if there's no log or it doesn't replay.
const applyLog = (
  draft: Awaited<ReturnType<typeof draftDao.getById>>,
  log: DraftLogEntry[] | undefined,
  req: Request,
): boolean => {
  if (!draft || !log || log.length === 0) return false;
  try {
    const { state } = replayLog({ ...draft, DraftLog: log });
    if (!state.done) throw new Error('the log ends before the draft does');
    state.seats.forEach((engineSeat, index) => {
      const seat = draft.seats[index];
      if (!seat) return;
      // Stored newest first, like the old engine.
      seat.pickorder = engineSeat.pool.slice().reverse();
      seat.trashorder = engineSeat.trashed.slice().reverse();
      seat.removedorder = engineSeat.removed.slice().reverse();
      seat.draftNotes = engineSeat.notes;
    });
    draft.DraftLog = log;
    return true;
  } catch (err) {
    req.logger.error('Draft log did not replay; using the submitted picks', err);
    return false;
  }
};

const sendDraftNotification = async (draftId: string, cubeOwner: User, draftOwner: User, cubeId: string) => {
  const cubeOwnerId = cubeOwner.id;
  const draftOwnerId = draftOwner.id;
  if (cubeOwnerId === draftOwnerId) {
    return;
  }

  const cube = await cubeDao.getById(cubeId);
  if (!cube) {
    return;
  }

  if (cube.disableAlerts) {
    return;
  }

  //Type guard should be unnecessary in real life
  if (typeof draftOwner !== 'string') {
    //Takes User objects
    await addNotification(
      cubeOwner,
      draftOwner,
      `/cube/deck/${draftId}`,
      `${draftOwner?.username} drafted your cube: ${cube.name}`,
      { type: NotificationType.DRAFT, subject: cube.id, subjectName: cube.name },
    );
  }
};

export const routes = [
  {
    path: '/:id',
    method: 'post',
    handler: [validateBody, handler],
  },
];
