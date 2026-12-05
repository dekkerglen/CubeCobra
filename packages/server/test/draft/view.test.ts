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

  const expectNotAuthorized = (flash: jest.Mock) => {
    expect(render.render).not.toHaveBeenCalled();
    expect(flash).toHaveBeenCalledWith('danger', 'Not authorized');
    expect(render.redirect).toHaveBeenCalledWith(expect.anything(), expect.anything(), `/cube/playtest/${cube.id}`);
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

  it('turns away another user following a shared link', async () => {
    const draft = createDraft({ owner });
    (draftDao.getById as jest.Mock).mockResolvedValue(draft);
    const flash = jest.fn();

    await call(draftPageHandler)
      .as(createUser({ id: 'someone-else' }))
      .withFlash(flash)
      .withParams({ id: draft.id })
      .send();

    expectNotAuthorized(flash);
  });

  it('turns away a logged out visitor', async () => {
    const draft = createDraft({ owner });
    (draftDao.getById as jest.Mock).mockResolvedValue(draft);
    const flash = jest.fn();

    await call(draftPageHandler).withFlash(flash).withParams({ id: draft.id }).send();

    expectNotAuthorized(flash);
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

    it('turns away any other session', async () => {
      const flash = jest.fn();

      await call(draftPageHandler)
        .withRequest({ session: {} } as any)
        .withFlash(flash)
        .withParams({ id: anonymous.id })
        .send();

      expectNotAuthorized(flash);
    });
  });
});
