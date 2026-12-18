import miscutil from '@utils/Util';
import { cubeDao } from 'dynamo/daos';
import { abbreviate, isCubeViewable } from 'serverutils/cubefn';
import { buildConjuredMap, buildTokenMap } from 'serverutils/cubeTokens';
import generateMeta from 'serverutils/meta';
import { handleRouteError, redirect, render } from 'serverutils/render';
import { getBaseUrl } from 'serverutils/util';

import { Request, Response } from '../../../types/express';

export const analysisHandler = async (req: Request, res: Response) => {
  try {
    const cube = await cubeDao.getById(req.params.id!);

    if (!isCubeViewable(cube, req.user) || !cube) {
      req.flash('danger', 'Cube not found');
      return redirect(req, res, '/404');
    }

    const cards = await cubeDao.getCards(cube.id, undefined, { populate: false });
    const cardIds = Object.entries(cards)
      .filter(([boardname]) => boardname !== 'id')
      .flatMap(([, list]) => (list as { cardID: string }[]).map((card) => card.cardID));
    const tokenMap = buildTokenMap(cardIds);
    const conjuredMap = buildConjuredMap(cardIds);

    const cubeAnalytics = await cubeDao.getAnalytics(cube.id);

    const baseUrl = getBaseUrl();
    return render(
      req,
      res,
      'CubeAnalysisPage',
      {
        cube,
        cards,
        tokenMap,
        conjuredMap,
        cubeAnalytics: cubeAnalytics || { cards: [] },
        cubeID: req.params.id,
      },
      {
        metadata: generateMeta(
          miscutil.getCubeDescription(cube),
          cube.image.uri,
          `${baseUrl}/cube/analysis/${req.params.id}`,
        ),
        title: `${abbreviate(cube.name)} - Analysis`,
      },
    );
  } catch (err) {
    return handleRouteError(req, res, err as Error, `/cube/list/${req.params.id}`);
  }
};

export const routes = [
  {
    path: '/:id',
    method: 'get',
    handler: [analysisHandler],
  },
];
