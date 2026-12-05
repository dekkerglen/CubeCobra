import User from '@utils/datatypes/User';
import { isAnonymousDraft, isDraftOwner, rememberAnonymousDraft } from 'serverutils/draftAccess';

import { createUser } from '../test-utils/data';
import { createMockRequest } from '../test-utils/transport';

const ANONYMOUS = { id: '404', username: 'Anonymous' } as User;

describe('draftAccess', () => {
  it('treats drafts with no account owner as anonymous', () => {
    expect(isAnonymousDraft({ owner: ANONYMOUS })).toBe(true);
    expect(isAnonymousDraft({ owner: '404' })).toBe(true);
    expect(isAnonymousDraft({ owner: undefined })).toBe(true);
    expect(isAnonymousDraft({ owner: createUser() })).toBe(false);
  });

  it('remembers drafts newest last, without duplicates, up to a limit', () => {
    const req = createMockRequest({ session: {} } as any);
    for (let i = 0; i < 25; i += 1) {
      rememberAnonymousDraft(req, `draft-${i}`);
    }
    rememberAnonymousDraft(req, 'draft-10');

    const remembered = req.session.anonymousDrafts!;
    expect(remembered).toHaveLength(20);
    expect(remembered[remembered.length - 1]).toBe('draft-10');
    expect(remembered.filter((id) => id === 'draft-10')).toHaveLength(1);
    expect(remembered).not.toContain('draft-0');
  });

  it('lets only the starting session own an anonymous draft', () => {
    const req = createMockRequest({ session: {} } as any);
    const draft = { id: 'draft-1', owner: ANONYMOUS };
    expect(isDraftOwner(req, draft)).toBe(false);

    rememberAnonymousDraft(req, draft.id);
    expect(isDraftOwner(req, draft)).toBe(true);
    expect(isDraftOwner(createMockRequest({ session: {} } as any), draft)).toBe(false);
  });

  it('lets only the owning account own an account draft, whatever the session holds', () => {
    const owner = createUser();
    const draft = { id: 'draft-1', owner };

    expect(isDraftOwner(createMockRequest({ user: owner }), draft)).toBe(true);
    expect(isDraftOwner(createMockRequest({ user: createUser() }), draft)).toBe(false);
    expect(isDraftOwner(createMockRequest({ session: { anonymousDrafts: ['draft-1'] } } as any), draft)).toBe(false);
  });
});
