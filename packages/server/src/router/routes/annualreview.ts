import type AnnualReview from '@utils/datatypes/AnnualReview';
import type {
  AnnualReviewCardDisplay,
  AnnualReviewCubeDisplay,
  AnnualReviewPageData,
} from '@utils/datatypes/AnnualReview';
import { cubeDao, userDao, annualReviewDao } from 'dynamo/daos';
import { getReasonableCardByOracle } from 'serverutils/carddb';
import { redirect, render } from 'serverutils/render';

import { Request, Response } from '../../types/express';
import { ensureAuth, matchParam } from 'router/middleware';

const collectOracles = (review: AnnualReview): string[] => {
  const { tinkering, drafting } = review;
  return [
    ...(tinkering?.topAdded ?? []),
    ...(tinkering?.longestCuts ?? []),
    ...(drafting?.topPicks ?? []),
    ...(drafting?.topPasses ?? []),
    ...(drafting?.preferred ?? []),
    ...(drafting?.avoided ?? []),
    ...(tinkering?.deepCuts ?? []),
    ...[drafting?.weakness, drafting?.hotTake, drafting?.notForYou].filter((entry) => entry !== undefined),
  ]
    .map((entry) => entry.oracle)
    .concat(tinkering?.twin?.cards ?? [], drafting?.twin?.cards ?? []);
};

const collectUsers = ({ tinkering, drafting, cubeOwner }: AnnualReview): string[] =>
  [tinkering?.twin, drafting?.twin, drafting?.favoriteDesigner, cubeOwner?.biggestFan]
    .filter((entry) => entry !== undefined)
    .map((entry) => entry.user);

const collectCubes = (review: AnnualReview): string[] => {
  const { tinkering, drafting, cubeOwner } = review;
  return [
    ...(tinkering?.topCubes ?? []),
    ...(tinkering?.longestCuts ?? []),
    ...(drafting?.topCubes ?? []),
    ...(cubeOwner?.topCubes ?? []),
    ...(cubeOwner ? [cubeOwner.mostDrafted] : []),
  ].map((entry) => entry.cube);
};

const resolvePageData = async (review: AnnualReview): Promise<AnnualReviewPageData> => {
  const cards: Record<string, AnnualReviewCardDisplay> = {};
  for (const oracle of new Set(collectOracles(review))) {
    const details = getReasonableCardByOracle(oracle);
    cards[oracle] = {
      oracle,
      name: details.name,
      image: details.image_normal ?? '',
      art: details.art_crop ?? details.image_normal ?? '',
    };
  }

  const cubeIds = [...new Set(collectCubes(review))];
  const found = await cubeDao.batchGet(cubeIds);
  const cubes: Record<string, AnnualReviewCubeDisplay> = {};
  for (const id of cubeIds) {
    cubes[id] = { id, name: 'Deleted Cube' };
  }
  for (const cube of found) {
    cubes[cube.id] = {
      id: cube.id,
      name: cube.name,
      image: cube.image?.uri,
      href: `/cube/overview/${encodeURIComponent(cube.shortId || cube.id)}`,
    };
  }

  const userIds = [...new Set(collectUsers(review))];
  const users: Record<string, string> = {};
  for (const user of userIds.length > 0 ? await userDao.batchGet(userIds) : []) {
    users[user.id] = user.username;
  }

  return { review, cards, cubes, users };
};

const renderAnnualReview = async (req: Request, res: Response, year: number | undefined) => {
  const years = await annualReviewDao.getYearsForOwner(req.user!.id);
  const selected = year ?? years[0];
  const review = selected !== undefined ? await annualReviewDao.getByOwnerAndYear(req.user!.id, selected) : undefined;

  if (year !== undefined && !review) {
    return redirect(req, res, '/annualreview');
  }

  return render(
    req,
    res,
    'AnnualReviewPage',
    {
      years,
      data: review ? await resolvePageData(review) : null,
    },
    { title: review ? `Your Year in Cube ${review.year}` : 'Your Year in Cube' },
  );
};

const latestHandler = async (req: Request, res: Response) => renderAnnualReview(req, res, undefined);

const yearHandler = async (req: Request, res: Response) => renderAnnualReview(req, res, Number(req.params.year));

export const routes = [
  {
    path: '',
    method: 'get',
    handler: [ensureAuth, latestHandler],
  },
  {
    path: '/:year',
    method: 'get',
    handler: [ensureAuth, matchParam('year', /^\d{4}$/), yearHandler],
  },
];
