import User from '@utils/datatypes/User';
import * as render from 'serverutils/render';

import { cubeDao, draftDao } from '../../src/dynamo/daos';
import { handler as draftPageHandler } from '../../src/router/routes/draft';
import { createCompletedSoloDraft as createDraft, createCube, createUser } from '../test-utils/data';
import { call } from '../test-utils/transport';

jest.mock('../../src/dynamo/daos', () => ({
  cubeDao: { getById: jest.fn() },
  draftDao: { getById: jest.fn() },
}));
jest.mock('serverutils/cubefn', () => ({
  abbreviate: jest.fn((name: string) => name),
  isCubeViewable: jest.fn().mockReturnValue(true),
}));
jest.mock('serverutils/meta', () => jest.fn(() => []));
jest.mock('serverutils/render', () => ({
  handleRouteError: jest.fn(),
  redirect: jest.fn(),
  render: jest.fn(),
}));

describe('Draft page', () => {
  const owner = createUser({ id: 'owner-id' });
  const cube = createCube();

  beforeEach(() => {
    jest.clearAllMocks();
    (cubeDao.getById as jest.Mock).mockResolvedValue(cube);
  });

  const expectCopyOffered = (draft: { id: string }) => {
    expect(render.redirect).not.toHaveBeenCalled();
    expect(render.render).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'CubeDraftCopyPage',
      { cube, draftId: draft.id },
      expect.anything(),
    );
  };

  it('renders for the account that started it', async () => {
    const draft = createDraft({ owner });
    (draftDao.getById as jest.Mock).mockResolvedValue(draft);

    await call(draftPageHandler).as(owner).withParams({ id: draft.id }).send();

    expect(render.render).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'CubeDraftPage',
      expect.objectContaining({ draft }),
      expect.anything(),
    );
  });

  it('offers another user following a shared link a copy', async () => {
    const draft = createDraft({ owner });
    (draftDao.getById as jest.Mock).mockResolvedValue(draft);

    await call(draftPageHandler)
      .as(createUser({ id: 'someone-else' }))
      .withParams({ id: draft.id })
      .send();

    expectCopyOffered(draft);
  });

  it('offers a logged out visitor a copy', async () => {
    const draft = createDraft({ owner });
    (draftDao.getById as jest.Mock).mockResolvedValue(draft);

    await call(draftPageHandler).withParams({ id: draft.id }).send();

    expectCopyOffered(draft);
  });

  describe('started while logged out', () => {
    const anonymous = createDraft({ owner: { id: '404', username: 'Anonymous' } as User });

    beforeEach(() => {
      (draftDao.getById as jest.Mock).mockResolvedValue(anonymous);
    });

    it('renders for the session that started it', async () => {
      await call(draftPageHandler)
        .withRequest({ session: { anonymousDrafts: [anonymous.id] } } as any)
        .withParams({ id: anonymous.id })
        .send();

      expect(render.render).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'CubeDraftPage',
        expect.objectContaining({ draft: anonymous }),
        expect.anything(),
      );
    });

    it('offers any other session a copy', async () => {
      await call(draftPageHandler)
        .withRequest({ session: {} } as any)
        .withParams({ id: anonymous.id })
        .send();

      expectCopyOffered(anonymous);
    });
  });
});
