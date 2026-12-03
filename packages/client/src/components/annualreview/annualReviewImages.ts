import { cdnUrl } from '@utils/cdnUrl';
import type { AnnualReviewPageData } from '@utils/datatypes/AnnualReview';

import { colorLabelName, deckColorSymbols, formatNumber, heatLevels, MONTHS, percent } from './annualReviewFormat';

/**
 * Shareable PNGs for the last Your Year in Cube slide. Drawn on a canvas in the site's dark palette,
 * independent of the viewer's theme. Remote images go through the same-origin image proxy so
 * the canvas never gets CORS-tainted (a tainted canvas can't be exported); anything that fails
 * to load is left out rather than failing the whole image.
 */

export type AnnualReviewImageKind = 'summary' | 'activity' | 'cards' | 'habits' | 'colors' | 'cube';

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 72;

const COLORS = {
  background: '#24292e',
  panel: '#343a40',
  tile: '#3f454c',
  border: '#4a5057',
  accent: '#28a743',
  text: '#f0f0f0',
  textSecondary: '#a0a8b0',
};

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const font = (weight: 'normal' | 'bold', size: number) => `${weight} ${size}px ${FONT}`;

// Same-origin paths load directly; anything else goes through the proxy.
const proxied = (url: string): string => {
  try {
    const parsed = new URL(url, window.location.href);
    if (parsed.origin === window.location.origin || parsed.protocol === 'data:') return parsed.href;
    return `/tool/imageproxy?url=${encodeURIComponent(parsed.href)}`;
  } catch {
    return url;
  }
};

const loadImage = (url: string | undefined): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = proxied(url);
  });

const fitText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string => {
  let fitted = text;
  while (ctx.measureText(fitted).width > maxWidth && fitted.length > 2) {
    fitted = `${fitted.slice(0, -2)}…`;
  }
  return fitted;
};

const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
};

// Cover-fits an image into a rounded rect.
const drawCover = (
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) => {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
  ctx.restore();
};

interface Frame {
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  // Top of the space between the header and the footer.
  top: number;
  bottom: number;
}

const startFrame = async (year: number, username: string, title: string): Promise<Frame> => {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas is not supported');
  }

  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = COLORS.accent;
  ctx.fillRect(0, 0, WIDTH, 12);

  const logo = await loadImage(cdnUrl('/content/banner.png'));
  if (logo) {
    const logoHeight = 64;
    ctx.drawImage(logo, MARGIN, MARGIN, (logo.width / logo.height) * logoHeight, logoHeight);
  }

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.accent;
  ctx.font = font('bold', 40);
  ctx.fillText(fitText(ctx, `Your Year in Cube ${year}`, WIDTH - MARGIN * 2 - 440), WIDTH - MARGIN, MARGIN + 46);

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = font('normal', 32);
  ctx.fillText(fitText(ctx, username, WIDTH - MARGIN * 2), MARGIN, MARGIN + 140);
  ctx.fillStyle = COLORS.text;
  ctx.font = font('bold', 60);
  ctx.fillText(fitText(ctx, title, WIDTH - MARGIN * 2), MARGIN, MARGIN + 212);

  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = font('normal', 30);
  ctx.textAlign = 'center';
  ctx.fillText(window.location.host, WIDTH / 2, HEIGHT - MARGIN + 10);
  ctx.textAlign = 'left';

  return { ctx, canvas, top: MARGIN + 270, bottom: HEIGHT - MARGIN - 50 };
};

const finish = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Failed to render image'))), 'image/png');
  });

interface Stat {
  value: number;
  label: string;
}

const summaryStats = ({ review }: AnnualReviewPageData): Stat[] => {
  const stats: Stat[] = [];
  if (review.tinkering) {
    stats.push({ value: review.tinkering.changes, label: 'cube changes' });
    stats.push({ value: review.tinkering.added, label: 'cards added' });
  }
  if (review.drafting) {
    stats.push({ value: review.drafting.drafts, label: 'drafts' });
    stats.push({ value: review.drafting.cubes, label: 'cubes drafted' });
  }
  if (review.cubeOwner) {
    stats.push({ value: review.cubeOwner.drafts, label: 'drafts of my cubes' });
    if (review.cubeOwner.drafters > 0)
      stats.push({ value: review.cubeOwner.drafters, label: 'people drafted my cubes' });
  }
  return stats.slice(0, 6);
};

const renderSummary = async (data: AnnualReviewPageData, username: string): Promise<Blob> => {
  const { review } = data;
  const { ctx, canvas, top, bottom } = await startFrame(review.year, username, 'My highlights');

  const stats = summaryStats(data);
  const columns = 2;
  const gap = 28;
  const tileWidth = (WIDTH - MARGIN * 2 - gap) / columns;
  const tileHeight = 180;
  stats.forEach((stat, index) => {
    const x = MARGIN + (index % columns) * (tileWidth + gap);
    const y = top + Math.floor(index / columns) * (tileHeight + gap);
    ctx.fillStyle = COLORS.tile;
    roundRect(ctx, x, y, tileWidth, tileHeight, 20);
    ctx.fill();
    ctx.fillStyle = COLORS.accent;
    ctx.font = font('bold', 92);
    ctx.fillText(fitText(ctx, formatNumber(stat.value), tileWidth - 56), x + 32, y + 100);
    ctx.fillStyle = COLORS.textSecondary;
    ctx.font = font('normal', 32);
    ctx.fillText(fitText(ctx, stat.label, tileWidth - 56), x + 32, y + 148);
  });

  const badges: string[] = [];
  if (review.tinkering) badges.push(`Top ${review.tinkering.topPercent}% of tinkerers`);
  if (review.drafting) badges.push(`Top ${review.drafting.topPercent}% of drafters`);
  // Badges sit side by side along the bottom, wrapping only if they don't fit on one line.
  const badgeHeight = 72;
  const badgeGap = 20;
  ctx.font = font('bold', 36);
  const rows: { text: string; width: number }[][] = [];
  for (const text of badges) {
    const badge = { text, width: ctx.measureText(text).width + 64 };
    const row = rows.at(-1);
    const rowWidth = row ? row.reduce((sum, item) => sum + item.width + badgeGap, 0) : 0;
    if (row && rowWidth + badge.width <= WIDTH - MARGIN * 2) row.push(badge);
    else rows.push([badge]);
  }
  rows.forEach((row, rowIndex) => {
    const y = bottom - 40 - (rows.length - rowIndex) * (badgeHeight + badgeGap) + badgeGap;
    let x = MARGIN;
    for (const badge of row) {
      ctx.fillStyle = COLORS.accent;
      roundRect(ctx, x, y, badge.width, badgeHeight, badgeHeight / 2);
      ctx.fill();
      ctx.fillStyle = COLORS.text;
      ctx.fillText(badge.text, x + 32, y + 48);
      x += badge.width + badgeGap;
    }
  });

  return finish(canvas);
};

const renderCards = async (data: AnnualReviewPageData, username: string): Promise<Blob> => {
  const { review, cards } = data;
  const drafted = (review.drafting?.topPicks.length ?? 0) > 0;
  const entries = (drafted ? review.drafting!.topPicks : (review.tinkering?.topAdded ?? [])).slice(0, 4);
  const { ctx, canvas, top, bottom } = await startFrame(
    review.year,
    username,
    drafted ? 'My most drafted cards' : 'Cards I added the most',
  );

  const gap = 24;
  const rowHeight = Math.min(200, (bottom - top - gap * (entries.length - 1)) / Math.max(1, entries.length));
  const arts = await Promise.all(entries.map((entry) => loadImage(cards[entry.oracle]?.art)));
  entries.forEach((entry, index) => {
    const y = top + index * (rowHeight + gap);
    ctx.fillStyle = COLORS.tile;
    roundRect(ctx, MARGIN, y, WIDTH - MARGIN * 2, rowHeight, 20);
    ctx.fill();

    const artWidth = rowHeight * 1.37;
    const art = arts[index];
    if (art) drawCover(ctx, art, MARGIN, y, artWidth, rowHeight, 20);

    const textX = MARGIN + artWidth + 36;
    const textWidth = WIDTH - MARGIN - 32 - textX;
    ctx.fillStyle = COLORS.text;
    ctx.font = font('bold', 42);
    ctx.fillText(fitText(ctx, cards[entry.oracle]?.name ?? '', textWidth), textX, y + rowHeight / 2 - 4);
    ctx.fillStyle = COLORS.accent;
    ctx.font = font('bold', 34);
    ctx.fillText(
      `${drafted ? 'Drafted' : 'Added'} ${formatNumber(entry.count)} ${entry.count === 1 ? 'time' : 'times'}`,
      textX,
      y + rowHeight / 2 + 48,
    );
  });

  return finish(canvas);
};

interface Habit {
  label: string;
  oracle: string;
  lines: string[];
}

const habits = ({ review }: AnnualReviewPageData): Habit[] => {
  const drafting = review.drafting;
  const list: Habit[] = [];
  if (drafting?.weakness) {
    const { oracle, userRate, seen } = drafting.weakness;
    list.push({
      label: 'Biggest weakness',
      oracle,
      lines: [`Taken ${formatNumber(Math.round(userRate * seen))} of ${formatNumber(seen)}`, 'times offered'],
    });
  }
  if (drafting?.hotTake) {
    const { oracle, userPick, communityPick } = drafting.hotTake;
    list.push({
      label: 'Hottest take',
      oracle,
      lines: [`You: pick ${userPick.toFixed(1)}`, `Everyone: pick ${communityPick.toFixed(1)}`],
    });
  }
  if (drafting?.notForYou) {
    const { oracle, userRate, communityRate } = drafting.notForYou;
    list.push({
      label: 'Not for you',
      oracle,
      lines: [`You: ${percent(userRate)}`, `Everyone: ${percent(communityRate)}`],
    });
  }
  return list;
};

const renderHabits = async (data: AnnualReviewPageData, username: string): Promise<Blob> => {
  const { review, cards } = data;
  const list = habits(data);
  const { ctx, canvas, top, bottom } = await startFrame(review.year, username, 'My drafting habits');

  const gap = 24;
  const cardWidth = (WIDTH - MARGIN * 2 - gap * 2) / 3;
  const cardHeight = cardWidth * (680 / 488);
  const blockHeight = 44 + cardHeight + 150;
  const blockTop = top + Math.max(0, (bottom - top - blockHeight) / 2);
  // Fewer than three habits sit centered.
  const left = (WIDTH - (list.length * cardWidth + (list.length - 1) * gap)) / 2;
  const images = await Promise.all(list.map((habit) => loadImage(cards[habit.oracle]?.image)));

  ctx.textAlign = 'center';
  list.forEach((habit, index) => {
    const x = left + index * (cardWidth + gap);
    const center = x + cardWidth / 2;

    ctx.fillStyle = COLORS.accent;
    ctx.font = font('bold', 28);
    ctx.fillText(fitText(ctx, habit.label, cardWidth), center, blockTop + 28);

    const cardTop = blockTop + 44;
    const image = images[index];
    if (image) {
      drawCover(ctx, image, x, cardTop, cardWidth, cardHeight, 14);
    } else {
      ctx.fillStyle = COLORS.tile;
      roundRect(ctx, x, cardTop, cardWidth, cardHeight, 14);
      ctx.fill();
    }

    let y = cardTop + cardHeight + 52;
    ctx.fillStyle = COLORS.text;
    ctx.font = font('bold', 30);
    ctx.fillText(fitText(ctx, cards[habit.oracle]?.name ?? '', cardWidth), center, y);
    ctx.fillStyle = COLORS.textSecondary;
    ctx.font = font('normal', 26);
    for (const line of habit.lines) {
      y += 40;
      ctx.fillText(fitText(ctx, line, cardWidth), center, y);
    }
  });
  ctx.textAlign = 'left';

  return finish(canvas);
};

const renderColors = async (data: AnnualReviewPageData, username: string): Promise<Blob> => {
  const { review } = data;
  const colors = (review.drafting?.colors ?? []).slice(0, 6);
  const { ctx, canvas, top, bottom } = await startFrame(review.year, username, 'The colors I drafted');

  const symbols = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    [...new Set(colors.flatMap((entry) => deckColorSymbols(entry.label)))].map(async (symbol) => {
      symbols.set(symbol, await loadImage(cdnUrl(`/content/symbols/${symbol.toLowerCase()}.png`)));
    }),
  );

  const total = colors.reduce((sum, entry) => sum + entry.count, 0) || 1;
  const max = colors[0]?.count ?? 1;
  const rowHeight = 118;
  const barLeft = MARGIN;
  const barWidth = WIDTH - MARGIN * 2;
  colors.forEach((entry, index) => {
    const y = top + index * (rowHeight + 24);
    if (y + rowHeight > bottom) return;

    let x = barLeft;
    for (const symbol of deckColorSymbols(entry.label)) {
      const img = symbols.get(symbol);
      if (img) ctx.drawImage(img, x, y, 44, 44);
      x += 52;
    }
    ctx.fillStyle = COLORS.text;
    ctx.font = font('bold', 34);
    ctx.fillText(fitText(ctx, colorLabelName(entry.label), barWidth - (x - barLeft) - 140), x + 8, y + 35);
    ctx.fillStyle = COLORS.textSecondary;
    ctx.font = font('normal', 32);
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round((entry.count / total) * 100)}%`, barLeft + barWidth, y + 35);
    ctx.textAlign = 'left';

    ctx.fillStyle = COLORS.tile;
    roundRect(ctx, barLeft, y + 62, barWidth, 36, 18);
    ctx.fill();
    ctx.fillStyle = COLORS.accent;
    roundRect(ctx, barLeft, y + 62, Math.max(36, (entry.count / max) * barWidth), 36, 18);
    ctx.fill();
  });

  return finish(canvas);
};

const renderCube = async (data: AnnualReviewPageData, username: string): Promise<Blob> => {
  const { review, cubes } = data;
  const cubeOwner = review.cubeOwner!;
  const cube = cubes[cubeOwner.mostDrafted.cube];
  const { ctx, canvas, top, bottom } = await startFrame(review.year, username, 'My most drafted cube');

  const imageHeight = 520;
  const art = await loadImage(cube?.image);
  if (art) {
    drawCover(ctx, art, MARGIN, top, WIDTH - MARGIN * 2, imageHeight, 24);
  } else {
    ctx.fillStyle = COLORS.tile;
    roundRect(ctx, MARGIN, top, WIDTH - MARGIN * 2, imageHeight, 24);
    ctx.fill();
  }

  let y = top + imageHeight + 84;
  ctx.fillStyle = COLORS.text;
  ctx.font = font('bold', 56);
  ctx.fillText(fitText(ctx, cube?.name ?? '', WIDTH - MARGIN * 2), MARGIN, y);

  const { count, drafters, topPercent } = cubeOwner.mostDrafted;
  const lines = [
    `Drafted ${formatNumber(count)} ${count === 1 ? 'time' : 'times'}`,
    `by ${formatNumber(drafters)} ${drafters === 1 ? 'drafter' : 'drafters'}`,
  ];
  ctx.font = font('bold', 44);
  ctx.fillStyle = COLORS.accent;
  for (const line of lines) {
    y += 70;
    ctx.fillText(line, MARGIN, y);
  }

  y += 60;
  if (y + 72 <= bottom) {
    const badge = `Top ${topPercent}% of cubes`;
    ctx.font = font('bold', 38);
    const width = ctx.measureText(badge).width + 64;
    ctx.fillStyle = COLORS.tile;
    roundRect(ctx, MARGIN, y, width, 72, 36);
    ctx.fill();
    ctx.fillStyle = COLORS.text;
    ctx.fillText(badge, MARGIN + 32, y + 49);
  }

  return finish(canvas);
};

const HEAT_ALPHAS = [0, 0.3, 0.55, 0.8, 1];

const renderActivity = async (data: AnnualReviewPageData, username: string): Promise<Blob> => {
  const { review } = data;
  const activity = review.tinkering?.activity ?? [];
  const { ctx, canvas, top } = await startFrame(review.year, username, 'My cube edits');

  // Two half-year bands, GitHub-style: a column per week, Sunday on top.
  const offset = new Date(Date.UTC(review.year, 0, 1)).getUTCDay();
  const weeks = Math.ceil((offset + activity.length) / 7);
  const bandWeeks = Math.ceil(weeks / 2);
  const gap = 5;
  const cell = (WIDTH - MARGIN * 2 - gap * (bandWeeks - 1)) / bandWeeks;
  const labelHeight = 40;
  const bandHeight = labelHeight + 7 * (cell + gap) + 40;
  const levels = heatLevels(activity);
  const position = (week: number) => ({
    x: MARGIN + (week % bandWeeks) * (cell + gap),
    y: top + Math.floor(week / bandWeeks) * bandHeight + labelHeight,
  });

  ctx.font = font('normal', 24);
  ctx.fillStyle = COLORS.textSecondary;
  for (let month = 0; month < 12; month++) {
    const day = Math.round((Date.UTC(review.year, month, 1) - Date.UTC(review.year, 0, 1)) / 86400000);
    const { x, y } = position(Math.floor((offset + day) / 7));
    ctx.fillText(MONTHS[month]!, x, y - 12);
  }

  for (let day = 0; day < activity.length; day++) {
    const slot = day + offset;
    const { x, y: bandTop } = position(Math.floor(slot / 7));
    const y = bandTop + (slot % 7) * (cell + gap);
    const level = levels[day] ?? 0;
    ctx.fillStyle = level === 0 ? COLORS.tile : COLORS.accent;
    ctx.globalAlpha = level === 0 ? 1 : HEAT_ALPHAS[level]!;
    roundRect(ctx, x, y, cell, cell, 4);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const activeDays = activity.filter((count) => count > 0).length;
  const changes = review.tinkering?.changes ?? 0;
  const statsTop = top + 2 * bandHeight + 40;
  ctx.fillStyle = COLORS.text;
  ctx.font = font('bold', 44);
  ctx.fillText(`Edited my cubes on ${formatNumber(activeDays)} ${activeDays === 1 ? 'day' : 'days'}`, MARGIN, statsTop);
  ctx.fillStyle = COLORS.accent;
  ctx.font = font('bold', 92);
  ctx.fillText(formatNumber(changes), MARGIN, statsTop + 120);
  const changesWidth = ctx.measureText(formatNumber(changes)).width;
  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = font('normal', 36);
  ctx.fillText(changes === 1 ? 'change' : 'changes', MARGIN + changesWidth + 20, statsTop + 120);

  return finish(canvas);
};

/** The share images this year in cube has something to put on. */
export const availableImages = (data: AnnualReviewPageData): AnnualReviewImageKind[] => {
  const { review } = data;
  const kinds: AnnualReviewImageKind[] = ['summary'];
  if (review.tinkering?.activity.some((count) => count > 0)) kinds.push('activity');
  if ((review.drafting?.topPicks.length ?? 0) > 0 || (review.tinkering?.topAdded.length ?? 0) > 0) {
    kinds.push('cards');
  }
  if (habits(data).length > 0) kinds.push('habits');
  if ((review.drafting?.colors.length ?? 0) > 0) kinds.push('colors');
  if (review.cubeOwner && review.cubeOwner.mostDrafted.count > 0) kinds.push('cube');
  return kinds;
};

export const renderAnnualReviewImage = (
  kind: AnnualReviewImageKind,
  data: AnnualReviewPageData,
  username: string,
): Promise<Blob> => {
  switch (kind) {
    case 'summary':
      return renderSummary(data, username);
    case 'activity':
      return renderActivity(data, username);
    case 'cards':
      return renderCards(data, username);
    case 'habits':
      return renderHabits(data, username);
    case 'colors':
      return renderColors(data, username);
    case 'cube':
      return renderCube(data, username);
  }
};
