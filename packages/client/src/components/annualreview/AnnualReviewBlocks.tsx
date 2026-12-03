import React, { useContext, useEffect, useState } from 'react';

import { cdnUrl } from '@utils/cdnUrl';
import type {
  AnnualReviewCardDisplay,
  AnnualReviewCubeDisplay,
  AnnualReviewLabelCount,
} from '@utils/datatypes/AnnualReview';
import classNames from 'classnames';
import { animate, motion, useReducedMotion } from 'framer-motion';

import UserContext from 'contexts/UserContext';

import { colorLabelName, deckColorSymbols, formatNumber, heatLevels, MONTHS } from './annualReviewFormat';

/** Slide content fades up in order; `index` staggers it. */
export const Reveal: React.FC<{ index?: number; className?: string; children: React.ReactNode }> = ({
  index = 0,
  className,
  children,
}) => (
  <motion.div
    className={className}
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.4, delay: 0.12 + index * 0.09, ease: [0.22, 1, 0.36, 1] }}
  >
    {children}
  </motion.div>
);

export const Kicker: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-xs uppercase font-bold text-text-secondary tracking-wide">{children}</div>
);

export const Headline: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <h2 className={classNames('text-2xl md:text-4xl font-bold text-text leading-tight text-balance', className)}>
    {children}
  </h2>
);

export const Subtitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="mt-2 text-base md:text-lg text-text-secondary text-balance">{children}</p>
);

export const Accent: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="text-button-primary">{children}</span>
);

export const Badge: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="inline-block rounded-full bg-button-primary px-4 py-1.5 font-semibold text-button-text">
    {children}
  </span>
);

const useAnimationsOff = (): boolean => {
  const user = useContext(UserContext);
  const reduced = useReducedMotion();
  return !!user?.disableAnimations || !!reduced;
};

/** A large number that counts up when its slide opens. */
export const BigNumber: React.FC<{ value: number; prefix?: string; suffix?: string; className?: string }> = ({
  value,
  prefix = '',
  suffix = '',
  className,
}) => {
  const animationsOff = useAnimationsOff();
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (animationsOff) return undefined;
    const controls = animate(0, value, {
      duration: 0.9,
      delay: 0.15,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setShown(Math.round(latest)),
    });
    return () => controls.stop();
  }, [value, animationsOff]);

  return (
    <div
      className={classNames(
        'text-6xl md:text-8xl font-extrabold tabular-nums tracking-tight text-button-primary',
        className,
      )}
    >
      {prefix}
      {formatNumber(animationsOff ? value : shown)}
      {suffix}
    </div>
  );
};

export interface CardTileEntry {
  oracle: string;
  caption: React.ReactNode;
}

export const CardRow: React.FC<{ entries: CardTileEntry[]; cards: Record<string, AnnualReviewCardDisplay> }> = ({
  entries,
  cards,
}) => (
  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 md:gap-3 w-full">
    {entries.map((entry, index) => {
      const card = cards[entry.oracle];
      return (
        <Reveal key={entry.oracle} index={index + 1} className="flex flex-col gap-1 min-w-0">
          <a href={`/tool/card/${encodeURIComponent(entry.oracle)}`} className="block">
            <img
              src={card?.image || cdnUrl('/content/default_card.png')}
              alt={card?.name ?? ''}
              className="w-full rounded-[4.75%/3.5%] shadow-md transition-transform duration-200 hover:-translate-y-1"
              loading="lazy"
            />
          </a>
          <div className="text-sm font-semibold text-text truncate" title={card?.name}>
            {card?.name}
          </div>
          <div className="text-xs text-text-secondary leading-snug">{entry.caption}</div>
        </Reveal>
      );
    })}
  </div>
);

export interface CubeRowEntry {
  cube: string;
  detail: React.ReactNode;
}

const CubeThumb: React.FC<{ cube?: AnnualReviewCubeDisplay; className?: string }> = ({ cube, className }) =>
  cube?.image ? (
    <img src={cube.image} alt="" className={classNames('object-cover', className)} loading="lazy" />
  ) : (
    <div className={classNames('bg-bg-active', className)} />
  );

const CubeName: React.FC<{ cube?: AnnualReviewCubeDisplay; className?: string }> = ({ cube, className }) =>
  cube?.href ? (
    <a href={cube.href} className={classNames('text-link hover:text-link-active', className)}>
      {cube.name}
    </a>
  ) : (
    <span className={className}>{cube?.name}</span>
  );

export const CubeList: React.FC<{ entries: CubeRowEntry[]; cubes: Record<string, AnnualReviewCubeDisplay> }> = ({
  entries,
  cubes,
}) => (
  <ol className="flex flex-col gap-2 w-full text-left">
    {entries.map((entry, index) => {
      const cube = cubes[entry.cube];
      return (
        <Reveal key={entry.cube} index={index + 1}>
          <li className="flex items-center gap-3 rounded-md border border-border bg-bg p-2">
            <span className="w-6 text-center text-lg font-bold text-text-secondary tabular-nums">{index + 1}</span>
            <CubeThumb cube={cube} className="h-12 w-16 shrink-0 rounded" />
            <CubeName cube={cube} className="min-w-0 flex-1 truncate font-semibold" />
            <span className="shrink-0 text-sm font-semibold text-button-primary tabular-nums">{entry.detail}</span>
          </li>
        </Reveal>
      );
    })}
  </ol>
);

/** One cube, shown large. */
export const CubeHero: React.FC<{ cube?: AnnualReviewCubeDisplay; children?: React.ReactNode }> = ({
  cube,
  children,
}) => (
  <div className="relative w-full max-w-sm overflow-hidden rounded-lg border border-border shadow-md md:max-w-md">
    <CubeThumb cube={cube} className="aspect-[1.37] w-full" />
    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/60 to-transparent px-4 pb-3 pt-10">
      <CubeName cube={cube} className="block truncate text-xl md:text-2xl font-bold !text-white" />
      {children && <div className="text-sm text-white/80">{children}</div>}
    </div>
  </div>
);

export const ColorBreakdown: React.FC<{ colors: AnnualReviewLabelCount[] }> = ({ colors }) => {
  const total = colors.reduce((sum, entry) => sum + entry.count, 0) || 1;
  const max = colors[0]?.count ?? 1;
  return (
    <div className="flex flex-col gap-3 w-full">
      {colors.map((entry, index) => (
        <Reveal key={entry.label} index={index + 1}>
          <div className="flex items-center gap-2 text-sm">
            <span className="flex shrink-0 gap-0.5">
              {deckColorSymbols(entry.label).map((symbol, symbolIndex) => (
                <img
                  key={`${symbol}-${symbolIndex}`}
                  src={cdnUrl(`/content/symbols/${symbol.toLowerCase()}.png`)}
                  alt={symbol}
                  className="h-4 w-4"
                />
              ))}
            </span>
            <span className="flex-1 truncate font-semibold text-text">{colorLabelName(entry.label)}</span>
            <span className="text-text-secondary tabular-nums">{Math.round((entry.count / total) * 100)}%</span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-bg-active">
            <motion.div
              className="h-full rounded-full bg-button-primary"
              initial={{ width: 0 }}
              animate={{ width: `${(entry.count / max) * 100}%` }}
              transition={{ duration: 0.7, delay: 0.25 + index * 0.09, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </Reveal>
      ))}
    </div>
  );
};

export const CountList: React.FC<{ entries: { key: string; label: React.ReactNode; detail: React.ReactNode }[] }> = ({
  entries,
}) => (
  <ol className="flex flex-col gap-2 w-full text-left">
    {entries.map((entry, index) => (
      <Reveal key={entry.key} index={index + 1}>
        <li className="flex items-center gap-3 rounded-md border border-border bg-bg px-3 py-2">
          <span className="w-6 text-center text-lg font-bold text-text-secondary tabular-nums">{index + 1}</span>
          <span className="min-w-0 flex-1 truncate font-semibold text-text">{entry.label}</span>
          <span className="shrink-0 text-sm font-semibold text-button-primary tabular-nums">{entry.detail}</span>
        </li>
      </Reveal>
    ))}
  </ol>
);

export const UserLink: React.FC<{ id: string; users: Record<string, string> }> = ({ id, users }) => (
  <a href={`/user/view/${encodeURIComponent(id)}`} className="text-link hover:text-link-active">
    {users[id] ?? 'Anonymous'}
  </a>
);

/** One card, shown large. */
export const SingleCard: React.FC<{ card?: AnnualReviewCardDisplay; children?: React.ReactNode }> = ({
  card,
  children,
}) => (
  <div className="flex flex-col items-center gap-3">
    <a href={card ? `/tool/card/${encodeURIComponent(card.oracle)}` : undefined} className="block w-48 md:w-60">
      <img
        src={card?.image || cdnUrl('/content/default_card.png')}
        alt={card?.name ?? ''}
        className="w-full rounded-[4.75%/3.5%] shadow-lg"
      />
    </a>
    <div className="text-lg font-semibold text-text">{card?.name}</div>
    {children && <div className="text-sm text-text-secondary">{children}</div>}
  </div>
);

const HEAT_LEVELS = [
  'bg-bg-active',
  'bg-button-primary/30',
  'bg-button-primary/55',
  'bg-button-primary/80',
  'bg-button-primary',
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Weeks [fromWeek, toWeek) of a year's heatmap: a column per week, Sunday on top. */
const HeatGrid: React.FC<{ year: number; activity: number[]; levels: number[]; fromWeek: number; toWeek: number }> = ({
  year,
  activity,
  levels,
  fromWeek,
  toWeek,
}) => {
  const yearStart = Date.UTC(year, 0, 1);
  const offset = new Date(yearStart).getUTCDay();
  const columnStyle = { gridTemplateColumns: `repeat(${toWeek - fromWeek}, minmax(0, 1fr))` };
  const months = MONTHS.map((month, index) => ({
    month,
    week: Math.floor((offset + Math.round((Date.UTC(year, index, 1) - yearStart) / DAY_MS)) / 7),
  })).filter(({ week }) => week >= fromWeek && week < toWeek);

  return (
    <div>
      <div className="grid gap-[2px] text-[10px] md:text-xs text-text-secondary" style={columnStyle}>
        {months.map(({ month, week }) => (
          <span key={month} className="truncate" style={{ gridColumn: `${week - fromWeek + 1} / span 4` }}>
            {month}
          </span>
        ))}
      </div>
      <motion.div
        className="mt-1 grid grid-flow-col grid-rows-7 gap-[2px]"
        style={columnStyle}
        initial={{ clipPath: 'inset(0 100% 0 0)' }}
        animate={{ clipPath: 'inset(0 0% 0 0)' }}
        transition={{ duration: 1.1, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
      >
        {Array.from({ length: (toWeek - fromWeek) * 7 }, (_, cell) => {
          const day = fromWeek * 7 + cell - offset;
          if (day < 0 || day >= activity.length) return <span key={cell} />;
          const date = new Date(yearStart + day * DAY_MS);
          const count = activity[day] ?? 0;
          return (
            <span
              key={cell}
              title={`${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}: ${formatNumber(count)} ${count === 1 ? 'change' : 'changes'}`}
              className={classNames('aspect-square rounded-[2px]', HEAT_LEVELS[levels[day] ?? 0])}
            />
          );
        })}
      </motion.div>
    </div>
  );
};

/** GitHub-style grid of a year's daily changes. Phones get the year in two halves. */
export const ActivityHeatmap: React.FC<{ year: number; activity: number[] }> = ({ year, activity }) => {
  const offset = new Date(Date.UTC(year, 0, 1)).getUTCDay();
  const weeks = Math.ceil((offset + activity.length) / 7);
  const half = Math.ceil(weeks / 2);
  const levels = heatLevels(activity);
  const props = { year, activity, levels };

  return (
    <div className="w-full overflow-hidden rounded-lg border border-border bg-bg p-3 md:p-4">
      <div className="hidden md:block">
        <HeatGrid {...props} fromWeek={0} toWeek={weeks} />
      </div>
      <div className="flex flex-col gap-3 md:hidden">
        <HeatGrid {...props} fromWeek={0} toWeek={half} />
        <HeatGrid {...props} fromWeek={half} toWeek={weeks} />
      </div>
    </div>
  );
};
