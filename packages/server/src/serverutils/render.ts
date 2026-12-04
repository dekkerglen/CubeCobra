import { cdnUrl } from '@utils/cdnUrl';
import CubeType from '@utils/datatypes/Cube';
import { DailyGameKey } from '@utils/datatypes/DailyGameStats';
import Image from '@utils/datatypes/Image';
import { NotificationStatus } from '@utils/datatypes/Notification';
import User, { UserRoles, YourCubesSortOrder } from '@utils/datatypes/User';
import fs from 'fs';
import path from 'path';
import serialize from 'serialize-javascript';

import 'dotenv/config';

import { SortOrder } from '../dynamo/dao/CubeDynamoDao';
import { collaboratorIndexDao, cubeDao, notificationDao, patronDao } from '../dynamo/daos';
import { CubeTooLargeError } from '../errors/CubeTooLargeError';
import { Request, Response } from '../types/express';
import { getCatalogVersion } from './cardCatalog';
import { isCubeViewable } from './cubefn';
import { getArchetypeData, getServedModelVersion } from './modelPointer';
import { getBaseUrl } from './util';

// Vite emits a manifest keyed by source path (e.g. "src/pages/DraftPage.tsx"). Each entry lists
// its own hashed `file` plus the shared chunks it `imports` (React, layout, etc.); CSS hangs off
// whichever chunk imported it. We walk that graph to gather the entry module, its shared chunks
// (for modulepreload), and all CSS for the page. Production only — dev loads modules straight
// from the Vite dev server (see main.pug).
interface ViteChunk {
  file: string;
  name?: string;
  src?: string;
  isEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  css?: string[];
}
type ViteManifest = Record<string, ViteChunk>;

// URL prefix the built assets are served under: Express serves packages/server/public, so
// /app/* maps to public/app/*. Must match `base` in packages/client/vite.config.ts.
const VITE_BASE = '/app/';

let viteManifest: ViteManifest | null = null;
const loadManifest = (): ViteManifest => {
  if (process.env.NODE_ENV !== 'production') {
    return {};
  }
  if (!viteManifest) {
    try {
      const manifestPath = path.join(__dirname, '../../public/app/.vite/manifest.json');
      viteManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ViteManifest;
    } catch (err) {
      console.error('Failed to load Vite manifest:', (err as Error).message);
      viteManifest = {};
    }
  }
  return viteManifest || {};
};

interface PageAssets {
  entry: string | null;
  preload: string[];
  css: string[];
}

// Walk the manifest from a page entry: collect the entry module, its (recursive) static-import
// chunks for <link rel=modulepreload>, and every CSS file in the graph. cdnUrl prepends
// CDN_BASE_URL in prod so these resolve to CloudFront; same-origin otherwise.
const getPageAssets = (page: string): PageAssets => {
  const manifest = loadManifest();
  const entryKey = `src/pages/${page}.tsx`;
  const entryChunk = manifest[entryKey];
  if (!entryChunk) {
    return { entry: null, preload: [], css: [] };
  }

  const seen = new Set<string>();
  const preload = new Set<string>();
  const css = new Set<string>();

  const walk = (key: string): void => {
    if (seen.has(key)) return;
    seen.add(key);
    const chunk = manifest[key];
    if (!chunk) return;
    (chunk.css || []).forEach((file) => css.add(file));
    (chunk.imports || []).forEach((imp) => {
      const importedChunk = manifest[imp];
      if (importedChunk) {
        preload.add(importedChunk.file);
      }
      walk(imp);
    });
  };
  walk(entryKey);

  return {
    entry: cdnUrl(VITE_BASE + entryChunk.file),
    preload: [...preload].map((file) => cdnUrl(VITE_BASE + file)),
    css: [...css].map((file) => cdnUrl(VITE_BASE + file)),
  };
};

export const getCubesSortValues = (user: User): { sort: SortOrder; ascending: boolean } => {
  if (user.yourCubesSortOrder === YourCubesSortOrder.ALPHA) {
    return { sort: 'alphabetical', ascending: true };
  } else {
    return { sort: 'date', ascending: false };
  }
};

// Only the uri is sent: the artist and id on CubeImage exist for attribution on pages that show
// the full art, which the cube listings in the nav never do.
export type TrimmedCube = Pick<CubeType, 'id' | 'shortId' | 'name'> & {
  imageUri?: string;
  pinnedByCurrentUser?: boolean;
};

const trimCube = (cube: CubeType): TrimmedCube => ({
  id: cube.id,
  shortId: cube.shortId,
  name: cube.name,
  imageUri: cube.image?.uri,
  ...(cube.pinnedByCurrentUser ? { pinnedByCurrentUser: true } : {}),
});

const DROPDOWN_CUBE_LIMIT = 20;

const EMPTY_PINS = (): { pinnedCubes: CubeType[]; pinnedIds: Set<string> } => ({
  pinnedCubes: [],
  pinnedIds: new Set(),
});

/**
 * Resolves the cubes a user has pinned, in most-recently-pinned order, each flagged
 * `pinnedByCurrentUser`. Pins are private, so this returns nothing unless the viewer is that
 * user. A pin only counts while the user still owns or collaborates on the cube and can view
 * it; pins left behind by a removed collaborator drop out here. Callers hoist these to the top
 * of cube listings.
 */
export const getPinnedCubesForUser = async (
  userId: string,
  viewer: { id: string } | undefined,
  limit = 200,
): Promise<{ pinnedCubes: CubeType[]; pinnedIds: Set<string> }> => {
  if (!viewer || viewer.id !== userId) {
    return EMPTY_PINS();
  }

  const pinnedResult = await cubeDao.queryCubesPinnedBy(userId, undefined, limit);
  if (pinnedResult.cubeIds.length === 0) {
    return EMPTY_PINS();
  }

  const fetched = await cubeDao.batchGet(pinnedResult.cubeIds);
  const byId = new Map(fetched.map((cube) => [cube.id, cube]));
  const pinnedCubes = pinnedResult.cubeIds
    .map((id) => byId.get(id))
    .filter(
      (cube): cube is CubeType =>
        cube !== undefined &&
        (cube.owner?.id === userId || (cube.collaborators ?? []).includes(userId)) &&
        isCubeViewable(cube, viewer),
    )
    .map((cube) => ({ ...cube, pinnedByCurrentUser: true }));

  return { pinnedCubes, pinnedIds: new Set(pinnedCubes.map((cube) => cube.id)) };
};

// Hands the callback the navbar's cube list along with the pinned ids, so render can keep
// pinned collaborations out of the collaborating list without looking the pins up again.
const getCubes = async (req: Request, callback: (cubes: CubeType[], pinnedIds: Set<string>) => void): Promise<void> => {
  if (!req.user) {
    callback([], new Set());
    return;
  }

  const { sort, ascending } = getCubesSortValues(req.user);
  const userId = req.user.id;

  // Query the user's owned cubes and their pinned cubes in parallel, then merge:
  // pinned cubes first (most recently pinned), then the rest of the owned cubes,
  // deduped, capped at the dropdown limit.
  const [ownerQuery, { pinnedCubes, pinnedIds }] = await Promise.all([
    cubeDao.queryByOwner(userId, sort, ascending, undefined, DROPDOWN_CUBE_LIMIT),
    getPinnedCubesForUser(userId, req.user, DROPDOWN_CUBE_LIMIT),
  ]);

  const rest = ownerQuery.items.filter((cube) => !pinnedIds.has(cube.id));

  callback([...pinnedCubes, ...rest].slice(0, DROPDOWN_CUBE_LIMIT), pinnedIds);
};

const redirect = (req: Request, res: Response, to: string): void => {
  if (req.session) {
    req.session.save(() => {
      res.redirect(to);
    });
  } else {
    res.redirect(to);
  }
};

const sha256 = async (data: string): Promise<string> => {
  const buffer = new TextEncoder().encode(data);
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hash));
  const hashHex = hashArray.map((b) => ('00' + b.toString(16)).slice(-2)).join('');
  return hashHex;
};

interface MetadataItem {
  property: string;
  content: string;
}

interface RenderOptions {
  metadata?: MetadataItem[];
  title?: string;
  noindex?: boolean;
}

interface ReactProps {
  user?: {
    id: string;
    username: string;
    email?: string;
    about?: string;
    followerCount?: number;
    followingCount?: number;
    image?: Image;
    roles?: UserRoles[];
    // Patreon tier info, so the client can gate tier-locked features (e.g. image hosting).
    patronLevel?: number;
    patronStatus?: string;
    profileHostedImageId?: string;
    profileImageUrl?: string;
    theme?: string;
    hideFeatured?: boolean;
    cubes: TrimmedCube[];
    collaboratingCubes?: TrimmedCube[];
    notifications?: any[];
    defaultPrinting?: string;
    gridTightness?: string;
    autoBlog?: boolean;
    consentToHashedEmail?: boolean;
    email_token: string;
    yourCubesSortOrder?: YourCubesSortOrder;
    disableAnimations?: boolean;
    useTextOverIcons?: boolean;
    disableCubeTray?: boolean;
    hideUniversesBeyond?: boolean;
    hiddenDailyGames?: DailyGameKey[];
  };
  nitroPayEnabled?: boolean;
  // The page component's name, e.g. CubeListPage; the ad telemetry reports by it.
  pageName?: string;
  baseUrl?: string;
  captchaSiteKey?: string;
  csrfToken?: string;
  // Git commit of the bundle that rendered this page. Baked in at page-load time, so
  // a long-open (stale) tab keeps the version it was served with — lets error reports
  // distinguish which frontend build actually threw, independent of the server version.
  version?: string;
  // Version of the card data this server has loaded; the client's card details cache
  // uses it to drop entries for cards whose data is still settling (see cardCatalog).
  cardDbVersion?: string;
  // ML model version this environment serves (see modelPointer); the browser draft bot
  // loads its models from /model/<modelVersion>/ on the CDN.
  modelVersion?: string;
  // Whether the served version has archetype topics; without them nothing is classified.
  topicArchetypes?: boolean;
  [key: string]: any;
}

const render = (
  req: Request,
  res: Response,
  page: string,
  reactProps: ReactProps = {},
  options: RenderOptions = {},
): void => {
  getCubes(req, async (cubes, pinnedIds) => {
    if (req.user) {
      const [notifications, collaboratingCubeIds, patron] = await Promise.all([
        notificationDao.getByToAndStatus(req.user.id, NotificationStatus.UNREAD),
        collaboratorIndexDao.getCubeIdsForUser(req.user.id),
        // Patron level is only needed to gate optional perks. A Patron-table hiccup must not
        // take down every authenticated page render, so degrade to "no patron" on failure.
        patronDao.getById(req.user.id).catch(() => undefined),
      ]);
      const unpinnedCollaboratingIds = collaboratingCubeIds.filter((id) => !pinnedIds.has(id));
      const collaboratingCubes =
        unpinnedCollaboratingIds.length > 0 ? await cubeDao.batchGet(unpinnedCollaboratingIds) : [];

      reactProps.user = {
        id: req.user.id,
        username: req.user.username,
        email: req.user.email,
        about: req.user.about,
        followerCount: req.user.followerCount,
        followingCount: req.user.followingCount,
        image: req.user.image,
        roles: req.user.roles,
        patronLevel: patron?.level,
        patronStatus: patron?.status,
        // Sent so the profile form can round-trip a custom avatar without clearing it.
        profileHostedImageId: req.user.profileHostedImageId,
        profileImageUrl: req.user.profileImageUrl,
        theme: req.user.theme,
        hideFeatured: req.user.hideFeatured,
        cubes: cubes.map(trimCube),
        collaboratingCubes: collaboratingCubes.map(trimCube),
        notifications: notifications.items,
        defaultPrinting: req.user.defaultPrinting,
        gridTightness: req.user.gridTightness,
        autoBlog: req.user.autoBlog,
        consentToHashedEmail: req.user.consentToHashedEmail,
        email_token: req.user.consentToHashedEmail && req.user.email ? await sha256(req.user.email) : '',
        yourCubesSortOrder: req.user.yourCubesSortOrder,
        disableAnimations: req.user.disableAnimations,
        useTextOverIcons: req.user.useTextOverIcons,
        disableCubeTray: req.user.disableCubeTray,
        hideUniversesBeyond: req.user.hideUniversesBeyond,
        hiddenDailyGames: req.user.hiddenDailyGames,
      };
    }

    reactProps.nitroPayEnabled = process.env.NITROPAY_ENABLED === 'true';
    reactProps.pageName = page;
    reactProps.baseUrl = getBaseUrl();
    reactProps.cdnBaseUrl = process.env.CDN_BASE_URL || '';
    reactProps.modelVersion = getServedModelVersion();
    reactProps.topicArchetypes = getArchetypeData() !== null;
    reactProps.captchaSiteKey = process.env.CAPTCHA_SITE_KEY;
    reactProps.version = process.env.CUBECOBRA_VERSION;
    reactProps.cardDbVersion = getCatalogVersion();
    if (res.locals.csrfToken) {
      reactProps.csrfToken = res.locals.csrfToken;
    }

    if (!options.metadata) {
      options.metadata = [];
    }
    // One string drives the <title>, og:title and twitter:title, so a page can never
    // present one name to the tab and a different one to a link preview. Routes supply
    // only the page-specific part and the site name is appended here; a route that
    // passes no title at all falls back to the bare site name (the landing page).
    const pageTitle = options.title ? `${options.title} - Cube Cobra` : 'Cube Cobra';
    for (const property of ['og:title', 'twitter:title']) {
      const existing = options.metadata.find((data) => data.property === property);
      if (!existing) {
        options.metadata.push({ property, content: pageTitle });
      } else if (!existing.content) {
        existing.content = pageTitle;
      }
    }
    // Every page is an Open Graph "website" unless a route said otherwise. Beyond
    // spec correctness, some in-app browsers / link-preview scrapers inject a script
    // that reads meta[property='og:type'].content and throws when it's absent.
    if (!options.metadata.some((data) => data.property === 'og:type')) {
      options.metadata.push({ property: 'og:type', content: 'website' });
    }
    // og:image must be an absolute URL for crawlers; baseUrl + cdnUrl handles
    // both cases (CloudFront when CDN_BASE_URL is set, otherwise same-origin).
    const stickerPath = cdnUrl('/content/sticker.png');
    const fallbackImage = stickerPath.startsWith('http') ? stickerPath : `${getBaseUrl()}${stickerPath}`;
    const existingOgImage = options.metadata.find((data) => data.property === 'og:image');
    if (!existingOgImage) {
      options.metadata.push({ property: 'og:image', content: fallbackImage });
    } else if (!existingOgImage.content) {
      existingOgImage.content = fallbackImage;
    }
    // Mirror the fallback onto twitter:image so both crawlers get a usable image.
    const existingTwitterImage = options.metadata.find((data) => data.property === 'twitter:image');
    if (existingTwitterImage && !existingTwitterImage.content) {
      existingTwitterImage.content = fallbackImage;
    }

    // Every render is per-visitor, so none of them may be stored by a browser or an
    // intermediary. A signed-in render embeds that user's identity, cube list and CSRF
    // token in reactProps. A signed-out one is no safer: dynamic_flash.pug bakes the
    // session's flash messages into the HTML, and an anonymous GET still issues a
    // connect.sid Set-Cookie -- so a cached copy hands the next visitor someone else's
    // error message and session id. The 2026-08-20 incident proved an edge cache will
    // happily keep one of these if nothing says otherwise (a Cloudflare rule overrode
    // this in both directions that night); the header is still the correct default and
    // stops any other proxy repeating it.
    //
    // Vary: Cookie is belt-and-braces for caches that honour it but ignore no-store.
    //
    // This is deliberately unconditional. If a genuinely public, flash-free page ever
    // wants edge caching, it should opt in explicitly at the route rather than relying
    // on the absence of a header here -- that absence is what made the incident possible.
    res.setHeader('Cache-Control', 'private, no-store');
    // res.vary appends; setHeader would drop the Accept-Encoding that compression sets.
    res.vary('Cookie');

    try {
      const theme = (req && req.user && req.user.theme) || 'system';
      const disableAnimations = req && req.user && req.user.disableAnimations;
      const htmlClasses = [theme, disableAnimations && 'disable-animations'].filter(Boolean).join(' ');
      res.render('main', {
        reactHTML: null, // TODO renable ReactDOMServer.renderToString(React.createElement(page, reactProps)),
        reactProps: serialize(reactProps),
        // In dev, main.pug loads the page entry straight from the Vite dev server (HMR); in prod it
        // uses the manifest-resolved hashed module + shared-chunk preloads + css from pageAssets.
        viteDev: process.env.NODE_ENV !== 'production',
        vitePage: page,
        viteDevOrigin: process.env.VITE_DEV_ORIGIN || 'http://localhost:5173',
        viteBase: VITE_BASE,
        pageAssets: getPageAssets(page),
        metadata: options.metadata,
        title: pageTitle,
        patron: req.user && (req.user.roles || []).includes(UserRoles.PATRON),
        notice: process.env.NOTICE,
        theme,
        htmlClasses,
        noindex: options.noindex || false,
      });
    } catch {
      res.status(500).send('Error rendering page');
    }
  });
};

const handleRouteError = function (req: Request, res: Response, err: any, reroute: string): void {
  if (err instanceof Error === false) {
    err = new Error('Unknown error');
  }

  // A too-large cube can't be rendered by ANY card-loading route, so redirecting (the
  // normal error path) bounces between them (list <-> about) into a redirect storm. Render
  // a terminal page explaining it instead, and don't log it as a server error — it's a
  // known, non-actionable condition, not a fault.
  if (err instanceof CubeTooLargeError) {
    res.status(413);
    render(
      req,
      res,
      'ErrorPage',
      {
        error: `This cube is too large to display: it has ${err.cardCount.toLocaleString()} cards, which exceeds the maximum of ${err.limit.toLocaleString()}.`,
        requestId: req.uuid,
        title: 'Cube too large',
      },
      { noindex: true },
    );
    return;
  }

  req.logger.error(err.message, err.stack);
  req.flash('danger', userFacingMessage(err, req.uuid));
  redirect(req, res, reroute);
};

/**
 * Plain `new Error('Cube not found')` messages are written for users. Anything else — AWS SDK
 * exceptions (which name tables, roles and account IDs), TypeErrors and other runtime errors —
 * is an internal detail, so users get a generic message with the request ID instead.
 */
function userFacingMessage(err: Error, requestId?: string): string {
  const isPlainError = err?.name === 'Error' && !(err as any).$metadata;
  if (isPlainError && err.message) {
    return err.message;
  }
  return `Something went wrong. If this keeps happening, contact us with request ID ${requestId ?? 'unknown'}.`;
}

export { handleRouteError, redirect, render };

export default {
  render,
  redirect,
  handleRouteError,
};
