import { cubeDao, draftDao } from 'dynamo/daos';
import { abbreviate, isCubeViewable } from 'serverutils/cubefn';
import { isDraftOwner } from 'serverutils/draftAccess';
import generateMeta from 'serverutils/meta';
import { handleRouteError, redirect, render } from 'serverutils/render';
import { getBaseUrl } from 'serverutils/util';

import { Request, Response } from '../../types/express';

export const handler = async (req: Request, res: Response) => {
  try {
    if (!req.params.id) {
      req.flash('danger', 'Invalid draft ID');
      return redirect(req, res, '/404');
    }

    const draft = await draftDao.getById(req.params.id);

    if (!draft) {
      req.flash('danger', 'Draft not found');
      return redirect(req, res, '/404');
    }

    const cube = await cubeDao.getById(draft.cube);

    if (!cube || !isCubeViewable(cube, req.user)) {
      req.flash('danger', 'Cube not found');
      return redirect(req, res, '/404');
    }

    const baseUrl = getBaseUrl();
    const metadata = generateMeta(cube.brief, cube.image.uri, `${baseUrl}/draft/${encodeURIComponent(req.params.id!)}`);

    // Only whoever started a draft can play it; anyone following a shared link would otherwise
    // draft along and then fail to finish. They're offered a copy of the same packs instead.
    if (!isDraftOwner(req, draft)) {
      return render(
        req,
        res,
        'CubeDraftCopyPage',
        { cube, draftId: draft.id },
        { title: `${abbreviate(cube.name)} - Draft`, metadata },
      );
    }

    return render(
      req,
      res,
      'CubeDraftPage',
      {
        cube,
        draft,
      },
      { title: `${abbreviate(cube.name)} - Draft`, metadata },
    );
  } catch (err) {
    return handleRouteError(req, res, err as Error, '/404');
  }
};

export const routes = [
  {
    path: '/:id',
    method: 'get',
    handler: [handler],
  },
];
