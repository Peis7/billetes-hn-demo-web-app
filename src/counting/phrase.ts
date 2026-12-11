// Builds the spoken total, e.g. "Tienes 150 lempiras: 1 de 100 y 1 de 50."
// Pure logic; wording comes from src/i18n/es.ts.
import { ES } from '../i18n/es';
import { classValue } from '../models/manifest';

/** Bill counts by class name, e.g. { L100: 1, L50: 1 }. */
export type Counts = Readonly<Record<string, number>>;

export function countClasses(classNames: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const c of classNames) counts[c] = (counts[c] ?? 0) + 1;
  return counts;
}

export function totalOf(counts: Counts): number {
  let t = 0;
  for (const [c, n] of Object.entries(counts)) t += classValue(c) * n;
  return t;
}

/** Joins items Spanish-style: "a", "a y b", "a, b y c". */
export function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(ES.listSep)}${ES.listAnd}${items[items.length - 1]}`;
}

/** Spoken total ordered from the highest bill value to the lowest; null if empty. */
export function totalPhrase(counts: Counts): string | null {
  const entries = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([c, n]) => [classValue(c), n] as const)
    .sort((a, b) => b[0] - a[0]);
  if (entries.length === 0) return null;
  const total = entries.reduce((t, [v, n]) => t + v * n, 0);
  return ES.total(total, joinList(entries.map(([v, n]) => ES.totalItem(n, v))));
}
