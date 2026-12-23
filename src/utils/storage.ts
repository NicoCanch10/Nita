import { 
  BudgetState, 
  MonthData, 
  MonthTimestamp,
  FixedExpense, 
  VariableExpense, 
  ExtraIncome,
  CurrencyCode, 
  CategoryInfo, 
  getMonthKey 
} from '../types/budget';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_EXTRA_INCOME_CATEGORIES,
  normalizeDefaultCategories,
  normalizeDefaultCategoryLabel,
  normalizeDefaultExtraIncomeCategories,
} from './currency';

// Legacy keys to be kept untouched and protected from automatic migration
export const LEGACY_STORAGE_KEY = 'nita_distribuidor_app_data_v4';
export const LEGACY_CATEGORIES_STORAGE_KEY = 'nita_global_categories_v2';

// Identity-isolated storage keys
export const GUEST_STORAGE_KEY = 'nita_guest_app_data_v1';
export const GUEST_CATEGORIES_STORAGE_KEY = 'nita_guest_categories_v1';
export const GUEST_EXTRA_INCOME_CATEGORIES_KEY = 'nita_guest_extra_categories_v1';
export const PENDING_SYNC_QUEUE_KEY = 'nita_pending_sync_queue_v1';
export const USER_TOMBSTONES_STORAGE_KEY_PREFIX = 'nita_user_tombstones_';

export function getUserStorageKey(userId: string): string {
  return `nita_user_data_${userId}`;
}

export function getUserCategoriesKey(userId: string): string {
  return `nita_user_categories_${userId}`;
}

export function getUserExtraIncomeCategoriesKey(userId: string): string {
  return `nita_user_extra_categories_${userId}`;
}

export function getUserTombstonesKey(userId: string): string {
  return `${USER_TOMBSTONES_STORAGE_KEY_PREFIX}${userId}`;
}

export interface DeletionTombstones {
  fixed: Map<string, number>;
  expenses: Map<string, number>;
  extraIncomes: Map<string, number>;
}

const TOMBSTONE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function deserializeTombstoneEntries(raw: unknown, now: number): Map<string, number> {
  const map = new Map<string, number>();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return map;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const ts = Number(v);
    if (typeof k === 'string' && k.length > 0 && Number.isFinite(ts) && ts > 0 && now - ts < TOMBSTONE_MAX_AGE_MS) {
      map.set(k, ts);
    }
  }
  return map;
}

export function loadDeletionTombstones(userId?: string | null): DeletionTombstones {
  const empty: DeletionTombstones = {
    fixed: new Map(),
    expenses: new Map(),
    extraIncomes: new Map(),
  };
  if (!userId || typeof userId !== 'string' || !userId.trim() || typeof localStorage === 'undefined') {
    return empty;
  }
  try {
    const raw = localStorage.getItem(getUserTombstonesKey(userId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as {
      fixed?: Record<string, unknown>;
      expenses?: Record<string, unknown>;
      extraIncomes?: Record<string, unknown>;
    };
    const now = Date.now();
    return {
      fixed: deserializeTombstoneEntries(parsed?.fixed, now),
      expenses: deserializeTombstoneEntries(parsed?.expenses, now),
      extraIncomes: deserializeTombstoneEntries(parsed?.extraIncomes, now),
    };
  } catch (e) {
    console.error('Error loading deletion tombstones from localStorage:', e);
    return empty;
  }
}

export function saveDeletionTombstones(
  userId: string | null | undefined,
  tombstones: DeletionTombstones
): boolean {
  if (!userId || typeof userId !== 'string' || !userId.trim() || typeof localStorage === 'undefined') {
    return false;
  }
  try {
    const key = getUserTombstonesKey(userId);
    const fixedObj = Object.fromEntries(tombstones.fixed.entries());
    const expensesObj = Object.fromEntries(tombstones.expenses.entries());
    const extraIncomesObj = Object.fromEntries(tombstones.extraIncomes.entries());
    const isEmpty =
      Object.keys(fixedObj).length === 0 &&
      Object.keys(expensesObj).length === 0 &&
      Object.keys(extraIncomesObj).length === 0;
    if (isEmpty) {
      localStorage.removeItem(key);
      return true;
    }
    localStorage.setItem(
      key,
      JSON.stringify({
        fixed: fixedObj,
        expenses: expensesObj,
        extraIncomes: extraIncomesObj,
      })
    );
    return true;
  } catch (e) {
    console.error('Error saving deletion tombstones to localStorage:', e);
    return false;
  }
}

export function resolveStorageKeys(
  userId?: string | null, 
  isGuest?: boolean
): { dataKey: string | null; categoriesKey: string | null; extraIncomeCategoriesKey: string | null } {
  if (userId && typeof userId === 'string' && userId.trim().length > 0) {
    return {
      dataKey: getUserStorageKey(userId),
      categoriesKey: getUserCategoriesKey(userId),
      extraIncomeCategoriesKey: getUserExtraIncomeCategoriesKey(userId),
    };
  }
  if (isGuest) {
    return {
      dataKey: GUEST_STORAGE_KEY,
      categoriesKey: GUEST_CATEGORIES_STORAGE_KEY,
      extraIncomeCategoriesKey: GUEST_EXTRA_INCOME_CATEGORIES_KEY,
    };
  }
  return {
    dataKey: null,
    categoriesKey: null,
    extraIncomeCategoriesKey: null,
  };
}

export interface PendingSyncItem {
  id: string;
  userId: string;
  type: 'month' | 'categories' | 'extraIncomeCategories' | 'preferences';
  opId?: string;
  monthKey?: string;
  year?: number;
  month?: number;
  data?: MonthData;
  baseData?: MonthData;
  categories?: CategoryInfo[];
  preferences?: { currency?: CurrencyCode; language?: string };
  timestamp: number;
}

export function generateOpId(): string {
  return `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

export function getPendingSyncQueue(userId?: string): PendingSyncItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PENDING_SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    if (userId) {
      return parsed.filter(item => item.userId === userId);
    }
    return parsed;
  } catch (e) {
    console.error('Error loading pending sync queue:', e);
    return [];
  }
}

export function savePendingSyncQueue(queue: PendingSyncItem[]): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(PENDING_SYNC_QUEUE_KEY, JSON.stringify(queue));
    return true;
  } catch (e) {
    console.error('Error saving pending sync queue:', e);
    return false;
  }
}

export function enqueuePendingMonth(
  userId: string,
  monthKey: string,
  year: number,
  month: number,
  data: MonthData,
  opId?: string,
  options?: { baseData?: MonthData; replaceBaseData?: boolean }
): string | null {
  const finalOpId = opId || generateOpId();
  try {
    const currentQueue = getPendingSyncQueue();
    const id = `${userId}_month_${monthKey}`;
    const existing = currentQueue.find(q => q.id === id);
    const resolvedBaseData = options?.replaceBaseData
      ? options.baseData
      : (existing?.baseData ?? options?.baseData);
    const item: PendingSyncItem = {
      id,
      userId,
      type: 'month',
      opId: finalOpId,
      monthKey,
      year,
      month,
      data,
      ...(resolvedBaseData ? { baseData: resolvedBaseData } : {}),
      timestamp: Date.now(),
    };
    // Upsert: replace previous pending copy of this month with latest state
    const filtered = currentQueue.filter(q => q.id !== id);
    filtered.push(item);
    const persisted = savePendingSyncQueue(filtered);
    if (!persisted) {
      return null;
    }
    return finalOpId;
  } catch (e) {
    console.error('Error enqueuing pending month:', e);
    return null;
  }
}

export function enqueuePendingCategories(
  userId: string, 
  categories: CategoryInfo[],
  opId?: string
): string | null {
  const finalOpId = opId || generateOpId();
  try {
    const currentQueue = getPendingSyncQueue();
    const id = `${userId}_categories`;
    const item: PendingSyncItem = {
      id,
      userId,
      type: 'categories',
      opId: finalOpId,
      categories,
      timestamp: Date.now(),
    };
    const filtered = currentQueue.filter(q => q.id !== id);
    filtered.push(item);
    const persisted = savePendingSyncQueue(filtered);
    if (!persisted) {
      return null;
    }
    return finalOpId;
  } catch (e) {
    console.error('Error enqueuing pending categories:', e);
    return null;
  }
}

export function enqueuePendingExtraIncomeCategories(
  userId: string,
  categories: CategoryInfo[],
  opId?: string
): string | null {
  const finalOpId = opId || generateOpId();
  try {
    const currentQueue = getPendingSyncQueue();
    const id = `${userId}_extraIncomeCategories`;
    const item: PendingSyncItem = {
      id,
      userId,
      type: 'extraIncomeCategories',
      opId: finalOpId,
      categories,
      timestamp: Date.now(),
    };
    const filtered = currentQueue.filter(q => q.id !== id);
    filtered.push(item);
    const persisted = savePendingSyncQueue(filtered);
    if (!persisted) {
      return null;
    }
    return finalOpId;
  } catch (e) {
    console.error('Error enqueuing pending extra income categories:', e);
    return null;
  }
}

export function enqueuePendingPreferences(
  userId: string,
  preferences: { currency?: CurrencyCode; language?: string },
  opId?: string
): string | null {
  const finalOpId = opId || generateOpId();
  try {
    const currentQueue = getPendingSyncQueue();
    const id = `${userId}_preferences`;
    const existing = currentQueue.find(q => q.id === id);
    const mergedPreferences = {
      ...(existing?.preferences || {}),
      ...preferences,
    };
    const item: PendingSyncItem = {
      id,
      userId,
      type: 'preferences',
      opId: finalOpId,
      preferences: mergedPreferences,
      timestamp: Date.now(),
    };
    const filtered = currentQueue.filter(q => q.id !== id);
    filtered.push(item);
    const persisted = savePendingSyncQueue(filtered);
    if (!persisted) {
      return null;
    }
    return finalOpId;
  } catch (e) {
    console.error('Error enqueuing pending preferences:', e);
    return null;
  }
}

export function removePendingSyncItemIfMatch(itemId: string, expectedOpId?: string | null): boolean {
  try {
    const currentQueue = getPendingSyncQueue();
    const currentItem = currentQueue.find(q => q.id === itemId);
    if (!currentItem) return false;

    // Regla de seguridad estricta:
    // 1. Si se proporciona expectedOpId (no null ni undefined):
    //    Solo se remueve si currentItem.opId coincide exactamente.
    //    Si currentItem no tiene opId (legacy), se trata como discrepancia y se conserva.
    const targetOpId = (expectedOpId !== null && expectedOpId !== undefined) ? expectedOpId : undefined;
    if (targetOpId !== undefined) {
      if (currentItem.opId !== targetOpId) {
        return false;
      }
    } else {
      // 2. Si NO se proporciona expectedOpId (operación antigua/legacy que no conocía opId):
      //    Solo se permite remover si currentItem en la cola TAMPOCO tiene opId.
      //    Si currentItem tiene un opId (nueva mutación ocurrida durante el await),
      //    la operación antigua sin opId NO puede eliminarla.
      if (currentItem.opId !== undefined) {
        return false;
      }
    }

    const filtered = currentQueue.filter(q => q.id !== itemId);
    return savePendingSyncQueue(filtered);
  } catch (e) {
    console.error('Error conditionally removing pending sync item:', e);
    return false;
  }
}

/**
 * Eliminación incondicional explícita para compatibilidad o limpieza manual,
 * separada de la vía condicional protegida por opId.
 */
export function removePendingSyncItemUnconditionally(itemId: string): boolean {
  try {
    const currentQueue = getPendingSyncQueue();
    const filtered = currentQueue.filter(q => q.id !== itemId);
    return savePendingSyncQueue(filtered);
  } catch (e) {
    console.error('Error unconditionally removing pending sync item:', e);
    return false;
  }
}

export function removePendingSyncItem(itemId: string): void {
  removePendingSyncItemIfMatch(itemId);
}

export function removePendingMonthFromQueue(userId: string, monthKey: string, expectedOpId?: string | null): boolean {
  return removePendingSyncItemIfMatch(`${userId}_month_${monthKey}`, expectedOpId);
}

export function hasPendingSync(userId: string): boolean {
  return getPendingSyncQueue(userId).length > 0;
}

export function areCategoryListsEqual(
  a: CategoryInfo[] | null | undefined,
  b: CategoryInfo[] | null | undefined
): boolean {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ca = a[i];
    const cb = b[i];
    if (
      !ca ||
      !cb ||
      ca.id !== cb.id ||
      ca.label !== cb.label ||
      ca.color !== cb.color ||
      Boolean(ca.isCustom) !== Boolean(cb.isCustom) ||
      (ca.badgeBg ?? '') !== (cb.badgeBg ?? '') ||
      (ca.badgeText ?? '') !== (cb.badgeText ?? '')
    ) {
      return false;
    }
  }
  return true;
}

export function verifyGlobalCategoriesPersisted(
  expectedCategories: CategoryInfo[],
  userId?: string | null,
  isGuest?: boolean
): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    if (!Array.isArray(expectedCategories)) return false;
    const { categoriesKey } = resolveStorageKeys(userId, isGuest);
    if (!categoriesKey) return false;
    const raw = localStorage.getItem(categoriesKey);
    if (raw === null) return false;
    const parsed = JSON.parse(raw);
    return areCategoryListsEqual(parsed, expectedCategories);
  } catch {
    return false;
  }
}

export function loadGlobalCategories(userId?: string | null, isGuest?: boolean): CategoryInfo[] {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_CATEGORIES.map(c => ({ ...c }));
  }
  try {
    const { categoriesKey } = resolveStorageKeys(userId, isGuest);
    if (categoriesKey) {
      const raw = localStorage.getItem(categoriesKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return normalizeDefaultCategories(parsed);
        }
      }
    }
  } catch (error) {
    console.error('Error loading global categories from localStorage', error);
  }
  return DEFAULT_CATEGORIES.map(c => ({ ...c }));
}

export function saveGlobalCategories(
  categories: CategoryInfo[], 
  userId?: string | null, 
  isGuest?: boolean
): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const { categoriesKey } = resolveStorageKeys(userId, isGuest);
    if (!categoriesKey) return false;
    if (!Array.isArray(categories)) return false;
    const serialized = JSON.stringify(categories);
    localStorage.setItem(categoriesKey, serialized);
    const verifiedRaw = localStorage.getItem(categoriesKey);
    if (verifiedRaw === null) return false;
    const parsed = JSON.parse(verifiedRaw);
    return areCategoryListsEqual(parsed, categories);
  } catch (error) {
    console.error('Error saving global categories to localStorage', error);
    return false;
  }
}

export function verifyExtraIncomeCategoriesPersisted(
  expectedCategories: CategoryInfo[],
  userId?: string | null,
  isGuest?: boolean
): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    if (!Array.isArray(expectedCategories)) return false;
    const { extraIncomeCategoriesKey } = resolveStorageKeys(userId, isGuest);
    if (!extraIncomeCategoriesKey) return false;
    const raw = localStorage.getItem(extraIncomeCategoriesKey);
    if (raw === null) return false;
    const parsed = JSON.parse(raw);
    return areCategoryListsEqual(parsed, expectedCategories);
  } catch {
    return false;
  }
}

export function loadExtraIncomeCategories(
  userId?: string | null,
  isGuest?: boolean
): CategoryInfo[] {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_EXTRA_INCOME_CATEGORIES.map(c => ({ ...c }));
  }
  try {
    const { extraIncomeCategoriesKey } = resolveStorageKeys(userId, isGuest);
    if (extraIncomeCategoriesKey) {
      const raw = localStorage.getItem(extraIncomeCategoriesKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return normalizeDefaultExtraIncomeCategories(parsed);
        }
      }
    }
  } catch (error) {
    console.error('Error loading extra income categories from localStorage', error);
  }
  return DEFAULT_EXTRA_INCOME_CATEGORIES.map(c => ({ ...c }));
}

export function saveExtraIncomeCategories(
  categories: CategoryInfo[],
  userId?: string | null,
  isGuest?: boolean
): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const { extraIncomeCategoriesKey } = resolveStorageKeys(userId, isGuest);
    if (!extraIncomeCategoriesKey) return false;
    if (!Array.isArray(categories)) return false;
    const serialized = JSON.stringify(categories);
    localStorage.setItem(extraIncomeCategoriesKey, serialized);
    const verifiedRaw = localStorage.getItem(extraIncomeCategoriesKey);
    if (verifiedRaw === null) return false;
    const parsed = JSON.parse(verifiedRaw);
    return areCategoryListsEqual(parsed, categories);
  } catch (error) {
    console.error('Error saving extra income categories to localStorage', error);
    return false;
  }
}

/**
 * Creates empty month data starting completely from 0 for new months or identities
 */
export function createFreshMonthData(baseCategories?: CategoryInfo[]): MonthData {
  const cats = baseCategories && baseCategories.length > 0
    ? baseCategories.map(c => ({ ...c }))
    : DEFAULT_CATEGORIES.map(c => ({ ...c }));

  return {
    income: 0,
    savingsRate: 0,
    extraDaysPosition: 'end',
    categories: cats,
    fixedExpenses: [],
    variableExpenses: [],
    extraIncomes: [],
  };
}

export function getInitialBudgetState(baseCategories?: CategoryInfo[]): BudgetState {
  const today = new Date();
  const currentMonth = today.getMonth();
  const currentYear = today.getFullYear();
  const currentKey = getMonthKey(currentYear, currentMonth);

  return {
    month: currentMonth,
    year: currentYear,
    currency: 'ARS',
    monthsData: {
      [currentKey]: createFreshMonthData(baseCategories),
    },
  };
}

/**
 * Loads budget state scoped to identity (authenticated uid or guest).
 * If no identity is provided, returns an initial blank state and touches no storage.
 * NEVER reads or imports from legacy keys or another identity.
 */
export function loadBudgetState(userId?: string | null, isGuest?: boolean): BudgetState {
  if (typeof localStorage === 'undefined') {
    return getInitialBudgetState();
  }
  try {
    const { dataKey } = resolveStorageKeys(userId, isGuest);
    const globalCats = loadGlobalCategories(userId, isGuest);
    const now = new Date();
    const currentOngoingMonth = now.getMonth();
    const currentOngoingYear = now.getFullYear();
    const currentOngoingKey = getMonthKey(currentOngoingYear, currentOngoingMonth);

    if (dataKey) {
      const raw = localStorage.getItem(dataKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.monthsData && typeof parsed.monthsData === 'object') {
          // Ensure all loaded months have categories updated to match global labels & colors
          Object.keys(parsed.monthsData).forEach(mKey => {
            const mData = parsed.monthsData[mKey];
            if (mData && Array.isArray(mData.categories)) {
              const updatedCategories: CategoryInfo[] = [...mData.categories];

              globalCats.forEach(gCat => {
                const existingIdx = updatedCategories.findIndex(c => c.id === gCat.id);
                if (existingIdx >= 0) {
                  updatedCategories[existingIdx] = {
                    ...updatedCategories[existingIdx],
                    label: gCat.label,
                    color: gCat.color,
                    ...(typeof gCat.isCustom === 'boolean' ? { isCustom: gCat.isCustom } : {}),
                    ...(gCat.badgeBg !== undefined ? { badgeBg: gCat.badgeBg } : {}),
                    ...(gCat.badgeText !== undefined ? { badgeText: gCat.badgeText } : {}),
                  };
                } else {
                  updatedCategories.push({ ...gCat });
                }
              });

              mData.categories = normalizeDefaultCategories(updatedCategories);
            }
          });

          if (!parsed.monthsData[currentOngoingKey]) {
            parsed.monthsData[currentOngoingKey] = createFreshMonthData(globalCats);
          }

          return {
            month: currentOngoingMonth,
            year: currentOngoingYear,
            currency: parsed.currency ?? 'ARS',
            monthsData: parsed.monthsData,
          };
        }
      }

      // No data exists yet for this identity: start cleanly from zero
      const freshState = getInitialBudgetState(globalCats);
      saveBudgetState(freshState, userId, isGuest);
      return freshState;
    }

    // Default clean state if identity is unauthenticated / transitional
    return getInitialBudgetState(globalCats);
  } catch (error) {
    console.error('Error loading budget state from localStorage', error);
    return getInitialBudgetState();
  }
}

/**
 * Saves budget state strictly scoped to identity.
 * Protects against saving into unauthenticated or ambiguous storage.
 */
export function saveBudgetState(
  state: BudgetState, 
  userId?: string | null, 
  isGuest?: boolean
): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const { dataKey } = resolveStorageKeys(userId, isGuest);
    if (!dataKey) return false; // Do not write if identity is unauthenticated / transitional
    localStorage.setItem(dataKey, JSON.stringify(state));
    return true;
  } catch (error) {
    console.error('Error saving budget state to localStorage', error);
    return false;
  }
}


// Re-exports from split submodules to preserve full public API compatibility
export {
  checkHasLegacyUnassignedData,
  exportLegacyDataBackup,
  prepareSafeLegacyRecovery,
  executeSafeLegacyRecovery,
  explicitlyMigrateLegacyDataToUser,
} from './storageLegacyMigration';
export type {
  LegacyRecoveryConflictType,
  LegacyRecoveryConflict,
  LegacyBackupPayload,
  LegacyRecoveryOptions,
  LegacyRecoveryStatus,
  LegacyRecoveryPlan,
  LegacyRecoveryExecutionResult,
} from './storageLegacyMigration';
export {
  hasRealUserContent,
  mergeMonthData,
  buildCopiedMonthFromPrevious,
  buildResetMonthData,
  recoverLocalDataSources,
} from './storageMonthOps';
