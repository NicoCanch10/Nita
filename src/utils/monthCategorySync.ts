import type { MonthData } from '../types/budget';

/**
 * Returns all month keys whose object reference changed between `prevMap` and `nextMap`.
 */
export function collectChangedMonthKeys(
  prevMap: Record<string, MonthData>,
  nextMap: Record<string, MonthData>
): string[] {
  const changed: string[] = [];
  for (const [key, nextVal] of Object.entries(nextMap)) {
    if (prevMap[key] !== nextVal) {
      changed.push(key);
    }
  }
  return changed;
}

/**
 * Parses a YYYY-MM month key into `{ year, month }` (0-indexed month) or null if invalid.
 */
export function parseMonthKeyParts(monthKey: string): { year: number; month: number } | null {
  const match = /^([0-9]{4})-(0[1-9]|1[0-2])$/.exec(monthKey.trim());
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10) - 1;
  if (Number.isNaN(year) || Number.isNaN(month) || month < 0 || month > 11) {
    return null;
  }
  return { year, month };
}
