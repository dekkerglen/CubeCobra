import { getColorCombination } from '@utils/sorting/Sort';

/** Mana symbols for a deck color label like 'WU', or 'C' for colorless. */
export const deckColorSymbols = (label: string): string[] => (label === 'C' ? ['C'] : [...label]);

/** 'WU' -> 'Azorius', 'C' -> 'Colorless'. */
export const colorLabelName = (label: string): string => getColorCombination(label === 'C' ? [] : [...label]);

export const formatNumber = (value: number): string => value.toLocaleString('en-US');

export const plural = (count: number, singular: string, pluralForm = `${singular}s`): string =>
  `${formatNumber(count)} ${count === 1 ? singular : pluralForm}`;

export const percent = (rate: number): string => `${Math.round(rate * 100)}%`;

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 0 for no activity, then 1-4 by quartile of the active days. */
export const heatLevels = (activity: number[]): number[] => {
  const active = activity.filter((count) => count > 0).sort((a, b) => a - b);
  const cut = (fraction: number) => active[Math.floor((active.length - 1) * fraction)] ?? 0;
  const [q1, q2, q3] = [cut(0.25), cut(0.5), cut(0.75)];
  return activity.map((count) => (count === 0 ? 0 : count <= q1 ? 1 : count <= q2 ? 2 : count <= q3 ? 3 : 4));
};
