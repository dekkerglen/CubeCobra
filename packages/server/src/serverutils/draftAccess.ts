import type Draft from '@utils/datatypes/Draft';

import type { Request } from '../types/express';

declare module 'express-session' {
  interface SessionData {
    // Drafts this browser started while logged out, newest last.
    anonymousDrafts?: string[];
  }
}

// The id the draft DAO gives drafts that no account owns (see DraftDynamoDao.createDraft).
const ANONYMOUS_OWNER_ID = '404';

// Enough for every draft anyone will have open at once, without growing the session forever.
const MAX_ANONYMOUS_DRAFTS = 20;

const ownerIdOf = (draft: Pick<Draft, 'owner'>): string | undefined =>
  typeof draft.owner === 'string' ? draft.owner : draft.owner?.id;

/** True for drafts started while logged out. */
export const isAnonymousDraft = (draft: Pick<Draft, 'owner'>): boolean => {
  const ownerId = ownerIdOf(draft);
  return !ownerId || ownerId === ANONYMOUS_OWNER_ID;
};

/** Lets this browser's session play a draft it started while logged out. */
export const rememberAnonymousDraft = (req: Request, draftId: string): void => {
  if (!req.session) return;
  const drafts = (req.session.anonymousDrafts ?? []).filter((id) => id !== draftId);
  drafts.push(draftId);
  req.session.anonymousDrafts = drafts.slice(-MAX_ANONYMOUS_DRAFTS);
};

/**
 * Whether the request comes from whoever started the draft: its owner's account, or for a draft
 * started while logged out, the session that started it.
 */
export const isDraftOwner = (req: Request, draft: Pick<Draft, 'id' | 'owner'>): boolean => {
  if (isAnonymousDraft(draft)) {
    return (req.session?.anonymousDrafts ?? []).includes(draft.id);
  }
  return !!req.user && ownerIdOf(draft) === req.user.id;
};
