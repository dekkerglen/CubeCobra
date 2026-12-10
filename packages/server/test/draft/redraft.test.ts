import * as render from 'serverutils/render';

import { cubeDao, draftDao } from '../../src/dynamo/daos';
import { handler as redraftHandler } from '../../src/router/routes/draft/redraft';
import { createCompletedSoloDraft as createDraft, createCube, createUser } from '../test-utils/data';
import { call } from '../test-utils/transport';

jest.mock('../../src/dynamo/daos', () => ({
  cubeDao: { getById: jest.fn() },
  draftDao: { getById: jest.fn(), createDraft: jest.fn() },
}));
jest.mock('serverutils/cubefn', () => ({
  isCubeViewable: jest.fn().mockReturnValue(true),
}));
jest.mock('serverutils/render', () => ({
  handleRouteError: jest.fn(),
  redirect: jest.fn(),
}));

describe('Copy a draft', () => {
  const owner = createUser({ id: 'owner-id' });
  const cube = createCube();
  const base = createDraft({
    owner,
    cube: cube.id,
    basicsBoard: 'Basics',
    LoreSeekerPacks: [{ source: 3, cards: [20, 21], steps: [{ action: 'pick', amount: 1 }] }],
    seed: 'seed-1',
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (cubeDao.getById as jest.Mock).mockResolvedValue(cube);
    (draftDao.getById as jest.Mock).mockResolvedValue(base);
    (draftDao.createDraft as jest.Mock).mockResolvedValue('copy-id');
  });

  it('starts a fresh draft of the same packs for the requester', async () => {
    const someoneElse = createUser({ id: 'someone-else' });

    await call(redraftHandler).as(someoneElse).withParams({ id: base.id }).send();

    expect(draftDao.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        cube: cube.id,
        owner: someoneElse.id,
        type: base.type,
        cards: base.cards,
        InitialState: base.InitialState,
        LoreSeekerPacks: base.LoreSeekerPacks,
        basics: base.basics,
        basicsBoard: 'Basics',
        seed: 'seed-1',
        complete: false,
      }),
    );
    const copy = (draftDao.createDraft as jest.Mock).mock.calls[0][0];
    expect(copy.seats).toHaveLength(base.seats.length);
    expect(copy.seats[0].owner).toBe(someoneElse.id);
    expect(copy.seats.every((seat: any) => seat.pickorder.length === 0)).toBe(true);
    expect(render.redirect).toHaveBeenCalledWith(expect.anything(), expect.anything(), '/draft/copy-id');
  });

  it('lets a logged out session play the copy it started', async () => {
    const session: { anonymousDrafts?: string[] } = {};

    await call(redraftHandler)
      .withRequest({ session } as any)
      .withParams({ id: base.id })
      .send();

    expect(session.anonymousDrafts).toEqual(['copy-id']);
    expect(render.redirect).toHaveBeenCalledWith(expect.anything(), expect.anything(), '/draft/copy-id');
  });
});
