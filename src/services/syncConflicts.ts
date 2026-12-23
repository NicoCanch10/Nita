import { MonthData } from '../types/budget';

export interface MonthConflictInfo {
  local: MonthData;
  remote: MonthData;
  reason: 'orphan_local_divergence' | 'concurrent_modification';
  detectedAt: string;
}

export const USER_CONFLICTS_STORAGE_KEY_PREFIX = 'nita_user_conflicts_';

export function getUserConflictsKey(userId: string): string {
  return `${USER_CONFLICTS_STORAGE_KEY_PREFIX}${userId}`;
}

/**
 * Loads persisted unresolved month conflicts from localStorage for this user.
 * Preserves durability across app reloads, tab closures, and offline sessions.
 */
export function getPendingConflicts(userId?: string | null): Record<string, MonthConflictInfo> {
  if (!userId) return {};
  try {
    const raw = localStorage.getItem(getUserConflictsKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, MonthConflictInfo>;
    }
    return {};
  } catch (e) {
    console.error('Error loading pending conflicts from localStorage:', e);
    return {};
  }
}

/**
 * Persists active unresolved month conflicts to localStorage for this user.
 * If empty, cleanly removes the storage key.
 */
export function savePendingConflicts(userId: string, conflicts: Record<string, MonthConflictInfo>): boolean {
  try {
    const key = getUserConflictsKey(userId);
    if (!conflicts || Object.keys(conflicts).length === 0) {
      localStorage.removeItem(key);
      return true;
    }
    localStorage.setItem(key, JSON.stringify(conflicts));
    return true;
  } catch (e) {
    console.error('Error saving pending conflicts to localStorage:', e);
    return false;
  }
}

/**
 * Clears an individual resolved month conflict for a user.
 */
export function clearPendingConflict(userId: string, monthKey: string): boolean {
  try {
    const current = getPendingConflicts(userId);
    if (!current[monthKey]) return true;
    delete current[monthKey];
    return savePendingConflicts(userId, current);
  } catch (e) {
    console.error('Error clearing pending conflict:', e);
    return false;
  }
}

