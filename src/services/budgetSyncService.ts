import { 
  doc, 
  setDoc, 
  getDoc, 
  getDocFromServer,
  getDocs, 
  getDocsFromServer,
  collection, 
  onSnapshot, 
  Timestamp,
  Unsubscribe 
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, logFirestoreListenerError, OperationType } from '../lib/firebase';
import { isSyncSessionValidatedForUser } from '../lib/syncSessionGate';
import { 
  BudgetState, 
  MonthData, 
  MonthTimestamp,
  CategoryInfo, 
  CurrencyCode,
  FixedExpense,
  VariableExpense,
  ExtraIncome,
  ExtraIncomeImpactTarget,
  getMonthKey
} from '../types/budget';
import { 
  loadBudgetState, 
  loadGlobalCategories, 
  saveBudgetState, 
  saveGlobalCategories,
  createFreshMonthData,
  getPendingSyncQueue,
  enqueuePendingMonth,
  removePendingSyncItem,
  removePendingSyncItemIfMatch,
  removePendingMonthFromQueue,
  hasPendingSync,
  generateOpId,
  hasRealUserContent,
  mergeMonthData,
  recoverLocalDataSources,
  areCategoryListsEqual
} from '../utils/storage';
import {
  CURRENCIES,
  DEFAULT_CATEGORIES,
  normalizeDefaultCategoryLabel,
  normalizeDefaultExtraIncomeCategoryLabel,
  normalizeDefaultExtraIncomeCategories,
} from '../utils/currency';
import { normalizeIsoDateToMonthBounds } from '../utils/calendar';

export interface UserProfileDoc {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
  currency?: CurrencyCode;
  language?: string;
  updatedAt: string;
}

export interface UserCategoriesDoc {
  userId: string;
  categories: CategoryInfo[];
  updatedAt: string;
}

export interface UserMonthDoc {
  userId: string;
  monthKey: string;
  year: number;
  month: number;
  income: number;
  savingsRate: number;
  extraDaysPosition: 'start' | 'end';
  categories: CategoryInfo[];
  fixedExpenses: unknown[];
  variableExpenses: unknown[];
  extraIncomes?: unknown[];
  jarAdjustments?: Record<string | number, number>;
  lastJarAdjustmentLog?: MonthData['lastJarAdjustmentLog'] | null;
  createdAt?: MonthTimestamp;
  updatedAt: string;
}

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

export interface FirestoreSyncAdapter {
  fetchUserDoc?: (userId: string) => Promise<UserProfileDoc | null>;
  fetchMonths?: (userId: string) => Promise<Record<string, MonthData>>;
  fetchCategories?: (userId: string) => Promise<CategoryInfo[] | null>;
  saveUserDoc?: (userId: string, data: any) => Promise<void>;
  saveCategoriesDoc?: (userId: string, data: any) => Promise<void>;
}

export interface SyncResult {
  months: Record<string, MonthData>;
  categories: CategoryInfo[];
  currency?: CurrencyCode;
  language?: string;
  source: 'cloud' | 'local_migrated';
  conflicts?: Record<string, MonthConflictInfo>;
  storageFailed?: boolean;
}

/**
 * Recursively cleans objects and arrays so that NO `undefined` values reach Google Cloud Firestore.
 * Firestore strictly forbids `undefined` and will throw:
 * "Unsupported field value: undefined"
 */
export function isFirestoreTimestampLike(
  val: unknown
): val is Timestamp | { seconds: number; nanoseconds: number; toDate?: () => Date } {
  if (val instanceof Timestamp) return true;
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const candidate = val as { seconds?: unknown; nanoseconds?: unknown };
  return (
    typeof candidate.seconds === 'number' &&
    Number.isFinite(candidate.seconds) &&
    typeof candidate.nanoseconds === 'number' &&
    Number.isFinite(candidate.nanoseconds)
  );
}

/**
 * Recursively cleans objects and arrays so that NO `undefined` values reach Google Cloud Firestore.
 * Preserves Firestore Timestamp instances untouched instead of flattening them into plain maps.
 */
export function cleanForFirestore<T>(data: T): T {
  if (data === null || data === undefined) {
    return null as unknown as T;
  }
  if (data instanceof Timestamp) {
    return data;
  }
  if (isFirestoreTimestampLike(data) && typeof (data as { toDate?: unknown }).toDate === 'function') {
    return data;
  }
  if (Array.isArray(data)) {
    return data.map(item => cleanForFirestore(item)) as unknown as T;
  }
  if (typeof data === 'object') {
    const result: Record<string, any> = {};
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        result[key] = cleanForFirestore(value);
      }
    }
    return result as T;
  }
  return data;
}

export function toSafeNonNegativeNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export const MAX_SYNCED_CATEGORIES = 100;

const ALLOWED_JAR_ADJUSTMENT_KEYS = new Set(['1', '2', '3', '4', '5', '101', '102', '103', '104', '105']);
const ISO_TIMESTAMP_REGEX =
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,9})?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)?)?$/;
const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function sanitizeJarAdjustments(adj: unknown): Record<number, number> {
  const result: Record<number, number> = {};
  if (!adj || typeof adj !== 'object' || Array.isArray(adj)) return result;
  for (const [key, val] of Object.entries(adj as Record<string, unknown>)) {
    const trimmedKey = key.trim();
    if (!ALLOWED_JAR_ADJUSTMENT_KEYS.has(trimmedKey)) continue;
    const numKey = Number(trimmedKey);
    const numVal = Number(val);
    if (Number.isInteger(numKey) && Number.isFinite(numVal)) {
      result[numKey] = numVal;
    }
  }
  return result;
}

export function sanitizeMonthTimestamp(ts: unknown): string | undefined {
  if (typeof ts !== 'string') return undefined;
  const trimmed = ts.trim();
  if (trimmed.length < 10 || trimmed.length > 50) return undefined;
  if (!ISO_TIMESTAMP_REGEX.test(trimmed)) return undefined;
  return trimmed;
}

export function sanitizeMonthCreatedAt(ts: unknown): MonthTimestamp | undefined {
  const iso = sanitizeMonthTimestamp(ts);
  if (iso) return iso;
  if (ts instanceof Timestamp) return ts;
  if (isFirestoreTimestampLike(ts)) {
    return new Timestamp(Math.trunc(ts.seconds), Math.trunc(ts.nanoseconds));
  }
  return undefined;
}

export function cleanJarAdjustmentLog(
  log: MonthData['lastJarAdjustmentLog'] | unknown
): MonthData['lastJarAdjustmentLog'] | null {
  if (!log || typeof log !== 'object' || Array.isArray(log)) return null;
  const raw = log as Record<string, unknown>;
  const diffNum = Number(raw.diff);

  let cleanDate = sanitizeMonthTimestamp(raw.date);
  if (!cleanDate && typeof raw.date === 'string' && raw.date.trim()) {
    const parsedTime = Date.parse(raw.date.trim());
    if (Number.isFinite(parsedTime)) {
      const parsedYear = new Date(parsedTime).getUTCFullYear();
      if (parsedYear >= 1970 && parsedYear <= 2200) {
        cleanDate = new Date(parsedTime).toISOString();
      }
    }
  }
  if (!cleanDate) {
    cleanDate = new Date().toISOString();
  }

  const cleaned: NonNullable<MonthData['lastJarAdjustmentLog']> = {
    date: cleanDate,
    exceededJarTitle: typeof raw.exceededJarTitle === 'string' ? safeTruncate(raw.exceededJarTitle, 100) : '',
    diff: Number.isFinite(diffNum) ? diffNum : 0,
  };
  if (typeof raw.transferredToNextMonth === 'boolean') {
    cleaned.transferredToNextMonth = raw.transferredToNextMonth;
  }
  if (typeof raw.nextMonthKey === 'string') {
    const trimmedKey = raw.nextMonthKey.trim();
    if (MONTH_KEY_REGEX.test(trimmedKey)) {
      cleaned.nextMonthKey = trimmedKey;
    }
  }
  return cleaned;
}

function stripUnpairedSurrogates(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += input[i] + input[i + 1];
        i++;
      }
    } else if (code < 0xdc00 || code > 0xdfff) {
      out += input[i];
    }
  }
  return out;
}

function safeTruncate(value: unknown, maxLen: number): string {
  const raw = typeof value === 'string' ? value : String(value ?? '');
  const str = stripUnpairedSurrogates(raw);
  if (str.length <= maxLen) return str;
  let sliced = str.slice(0, maxLen);
  if (sliced.length > 0) {
    const lastCode = sliced.charCodeAt(sliced.length - 1);
    if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
      sliced = sliced.slice(0, -1);
    }
  }
  return sliced;
}

function sanitizeEntityId(rawId: unknown, prefix: string): string {
  const trimmed = typeof rawId === 'string' ? rawId.trim() : '';
  if (trimmed) {
    const truncated = safeTruncate(trimmed, 64);
    if (truncated) return truncated;
  }
  return safeTruncate(`${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, 64);
}

function toValidDateString(rawDate: unknown, fallbackMonthKey?: string): string {
  let cleanDate = String(rawDate || '').trim();
  if (cleanDate.includes('T')) {
    cleanDate = cleanDate.split('T')[0];
  } else if (cleanDate.includes(' ')) {
    cleanDate = cleanDate.split(' ')[0];
  }
  const normalizedDate = normalizeIsoDateToMonthBounds(cleanDate);
  if (normalizedDate) return normalizedDate;
  if (fallbackMonthKey && MONTH_KEY_REGEX.test(fallbackMonthKey)) {
    return `${fallbackMonthKey}-01`;
  }
  const today = new Date().toISOString().split('T')[0];
  return normalizeIsoDateToMonthBounds(today) || '2026-01-01';
}

/**
 * Sanitizes FixedExpense for Google Cloud Firestore.
 * The expiration date (`dueDate`) is completely OPTIONAL for all fixed expense categories:
 * - If provided (1-31), it is saved as a number.
 * - If NOT provided or empty, `dueDate` is omitted, guaranteeing synchronization NEVER fails!
 */
export function cleanFixedExpense(expense: FixedExpense | Record<string, any>): Record<string, any> {
  const src = expense && typeof expense === 'object' ? expense : {};
  const item: Record<string, any> = {
    id: sanitizeEntityId(src.id, 'f'),
    name: safeTruncate(String(src.name || '').trim(), 150),
    amount: toSafeNonNegativeNumber(src.amount),
    category: safeTruncate(src.category || 'other', 64),
    isPaid: Boolean(src.isPaid),
  };

  // Solo incluir dueDate si es un número válido entre 1 y 31; nunca enviar undefined a Google Cloud
  const parsedDue = typeof src.dueDate === 'number'
    ? src.dueDate
    : (src.dueDate ? parseInt(String(src.dueDate), 10) : NaN);

  if (Number.isFinite(parsedDue) && parsedDue >= 1 && parsedDue <= 31) {
    item.dueDate = Math.round(parsedDue);
  }

  if (typeof src.notes === 'string' && src.notes.trim()) {
    item.notes = safeTruncate(src.notes.trim(), 500);
  }

  return item;
}

export function cleanVariableExpense(expense: VariableExpense | Record<string, any>, fallbackMonthKey?: string): Record<string, any> {
  const src = expense && typeof expense === 'object' ? expense : {};
  return {
    id: sanitizeEntityId(src.id, 'v'),
    date: toValidDateString(src.date, fallbackMonthKey),
    description: safeTruncate(String(src.description || (src as any).name || '').trim(), 200),
    amount: toSafeNonNegativeNumber(src.amount),
    category: safeTruncate(src.category || 'other', 64),
  };
}

export function cleanExtraIncome(incomeItem: ExtraIncome | Record<string, any>, fallbackMonthKey?: string): Record<string, any> {
  const src = incomeItem && typeof incomeItem === 'object' ? incomeItem : {};
  const impactTarget: ExtraIncomeImpactTarget =
    src.impactTarget === 'income' ? 'income' : 'jar';
  const rawJarNum = Number((src as any).targetJarNumber);
  const targetJarNumber =
    impactTarget === 'jar' &&
    Number.isInteger(rawJarNum) &&
    rawJarNum >= 1 &&
    rawJarNum <= 5
      ? rawJarNum
      : undefined;

  return {
    id: sanitizeEntityId(src.id, 'ei'),
    date: toValidDateString(src.date, fallbackMonthKey),
    description: safeTruncate(String(src.description || (src as any).name || '').trim(), 200),
    amount: toSafeNonNegativeNumber(src.amount),
    category: safeTruncate(src.category || 'extra_interest', 64),
    impactTarget,
    ...(targetJarNumber !== undefined ? { targetJarNumber } : {}),
  };
}

export function cleanCategory(cat: CategoryInfo | Record<string, any>): CategoryInfo {
  const src = cat && typeof cat === 'object' ? cat : {};
  const safeId = sanitizeEntityId(src.id, 'c');
  const normalized = normalizeDefaultCategoryLabel({
    id: safeId,
    label: safeTruncate(src.label || safeId || 'Categoría', 100),
    color: safeTruncate(src.color || '#6366f1', 32),
    ...(typeof src.isCustom === 'boolean' ? { isCustom: src.isCustom } : {}),
  });
  const item: CategoryInfo = {
    id: safeTruncate(normalized.id, 64),
    label: safeTruncate(normalized.label, 100),
    color: safeTruncate(normalized.color, 32),
  };
  if (typeof src.isCustom === 'boolean') {
    item.isCustom = src.isCustom;
  }
  if (src.badgeBg) {
    item.badgeBg = safeTruncate(src.badgeBg, 64);
  }
  if (src.badgeText) {
    item.badgeText = safeTruncate(src.badgeText, 64);
  }
  return item;
}

const VALID_DATE_ONLY_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const VALID_ENTITY_ID_REGEX = /^[a-zA-Z0-9_.-]+$/;
const ALLOWED_MONTH_ROOT_KEYS = new Set([
  'userId', 'monthKey', 'year', 'month', 'income', 'savingsRate',
  'extraDaysPosition', 'categories', 'fixedExpenses', 'variableExpenses',
  'extraIncomes', 'jarAdjustments', 'lastJarAdjustmentLog', 'updatedAt', 'createdAt',
  'currency', 'id', 'syncStatus', 'isSynced',
]);
const ALLOWED_CATEGORY_KEYS = new Set(['id', 'label', 'color', 'isCustom', 'badgeBg', 'badgeText']);
const ALLOWED_FIXED_EXPENSE_KEYS = new Set(['id', 'name', 'amount', 'category', 'isPaid', 'dueDate', 'notes']);
const ALLOWED_VARIABLE_EXPENSE_KEYS = new Set(['id', 'amount', 'category', 'date', 'description']);
const ALLOWED_EXTRA_INCOME_KEYS = new Set(['id', 'amount', 'category', 'date', 'description', 'impactTarget', 'targetJarNumber']);
const ALLOWED_JAR_LOG_KEYS = new Set(['date', 'exceededJarTitle', 'diff', 'transferredToNextMonth', 'nextMonthKey']);

export function validateMonthPayloadForFirestoreRules(
  payload: Record<string, unknown>
): { valid: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, reasons: ['payload must be a plain object'] };
  }

  for (const key of Object.keys(payload)) {
    if (!ALLOWED_MONTH_ROOT_KEYS.has(key)) {
      reasons.push(`unexpected root key: ${key}`);
    }
  }

  if (
    typeof payload.userId !== 'string' ||
    payload.userId.length < 1 ||
    payload.userId.length > 128 ||
    !VALID_ENTITY_ID_REGEX.test(payload.userId)
  ) {
    reasons.push(`invalid userId`);
  }

  const monthKey = typeof payload.monthKey === 'string' ? payload.monthKey : '';
  if (!MONTH_KEY_REGEX.test(monthKey)) {
    reasons.push(`invalid monthKey: ${String(payload.monthKey)}`);
  }
  const year = payload.year;
  const month = payload.month;
  if (
    typeof year !== 'number' ||
    !Number.isInteger(year) ||
    year < 1970 ||
    year > 2200 ||
    (monthKey && String(year) !== monthKey.slice(0, 4))
  ) {
    reasons.push(`incoherent year: ${String(year)} vs ${monthKey}`);
  }
  if (
    typeof month !== 'number' ||
    !Number.isInteger(month) ||
    month < 0 ||
    month > 11 ||
    (monthKey && String(101 + month).slice(1, 3) !== monthKey.slice(5, 7))
  ) {
    reasons.push(`incoherent month: ${String(month)} vs ${monthKey}`);
  }
  if (typeof payload.income !== 'number' || !Number.isFinite(payload.income) || payload.income < 0) {
    reasons.push(`invalid income: ${String(payload.income)}`);
  }
  if (
    typeof payload.savingsRate !== 'number' ||
    !Number.isFinite(payload.savingsRate) ||
    payload.savingsRate < 0 ||
    payload.savingsRate > 100
  ) {
    reasons.push(`invalid savingsRate: ${String(payload.savingsRate)}`);
  }
  if (payload.extraDaysPosition !== 'start' && payload.extraDaysPosition !== 'end') {
    reasons.push(`invalid extraDaysPosition: ${String(payload.extraDaysPosition)}`);
  }
  if (payload.currency !== undefined && payload.currency !== null) {
    if (typeof payload.currency !== 'string' || !(payload.currency in CURRENCIES)) {
      reasons.push(`invalid currency: ${String(payload.currency)}`);
    }
  }
  if (payload.id !== undefined) {
    if (typeof payload.id !== 'string' || payload.id.length < 1 || payload.id.length > 64) {
      reasons.push('invalid id');
    }
  }
  if (payload.syncStatus !== undefined) {
    if (typeof payload.syncStatus !== 'string' || payload.syncStatus.length > 32) {
      reasons.push('invalid syncStatus');
    }
  }
  if (payload.isSynced !== undefined && typeof payload.isSynced !== 'boolean') {
    reasons.push('invalid isSynced');
  }
  if (payload.updatedAt !== undefined && !sanitizeMonthTimestamp(payload.updatedAt)) {
    reasons.push('invalid updatedAt timestamp');
  }
  if (payload.createdAt !== undefined && !sanitizeMonthCreatedAt(payload.createdAt)) {
    reasons.push('invalid createdAt timestamp');
  }

  if (payload.jarAdjustments !== undefined && payload.jarAdjustments !== null) {
    if (typeof payload.jarAdjustments !== 'object' || Array.isArray(payload.jarAdjustments)) {
      reasons.push('jarAdjustments must be an object');
    } else {
      const entries = Object.entries(payload.jarAdjustments as Record<string, unknown>);
      if (entries.length > 10) {
        reasons.push(`jarAdjustments exceeds max size 10: ${entries.length}`);
      }
      for (const [k, v] of entries) {
        if (!ALLOWED_JAR_ADJUSTMENT_KEYS.has(k)) {
          reasons.push(`jarAdjustments unexpected key: ${k}`);
        }
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          reasons.push(`jarAdjustments[${k}] invalid number`);
        }
      }
    }
  }

  if (payload.lastJarAdjustmentLog !== undefined && payload.lastJarAdjustmentLog !== null) {
    if (typeof payload.lastJarAdjustmentLog !== 'object' || Array.isArray(payload.lastJarAdjustmentLog)) {
      reasons.push('lastJarAdjustmentLog must be an object');
    } else {
      const log = payload.lastJarAdjustmentLog as Record<string, unknown>;
      for (const key of Object.keys(log)) {
        if (!ALLOWED_JAR_LOG_KEYS.has(key)) {
          reasons.push(`lastJarAdjustmentLog unexpected key: ${key}`);
        }
      }
      if ('date' in log && !sanitizeMonthTimestamp(log.date)) {
        reasons.push('lastJarAdjustmentLog.date invalid');
      }
      if (
        'exceededJarTitle' in log &&
        (typeof log.exceededJarTitle !== 'string' || log.exceededJarTitle.length > 100)
      ) {
        reasons.push('lastJarAdjustmentLog.exceededJarTitle invalid');
      }
      if ('diff' in log && (typeof log.diff !== 'number' || !Number.isFinite(log.diff))) {
        reasons.push('lastJarAdjustmentLog.diff invalid');
      }
      if ('transferredToNextMonth' in log && typeof log.transferredToNextMonth !== 'boolean') {
        reasons.push('lastJarAdjustmentLog.transferredToNextMonth invalid');
      }
      if (
        'nextMonthKey' in log &&
        log.nextMonthKey !== null &&
        (typeof log.nextMonthKey !== 'string' || !MONTH_KEY_REGEX.test(log.nextMonthKey))
      ) {
        reasons.push('lastJarAdjustmentLog.nextMonthKey invalid');
      }
    }
  }

  const checkAllowedKeys = (name: string, idx: number, entry: Record<string, unknown>, allowed: Set<string>) => {
    for (const key of Object.keys(entry)) {
      if (!allowed.has(key)) {
        reasons.push(`${name}[${idx}] unexpected key: ${key}`);
      }
    }
  };

  const checkList = (name: string, arr: unknown, max: number, itemFn: (x: any, idx: number) => void) => {
    if (!Array.isArray(arr)) {
      reasons.push(`${name} must be an array`);
      return;
    }
    if (arr.length > max) {
      reasons.push(`${name} exceeds max length ${max}: ${arr.length}`);
    }
    arr.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        reasons.push(`${name}[${idx}] must be an object`);
        return;
      }
      itemFn(entry, idx);
    });
  };

  checkList('categories', payload.categories, MAX_SYNCED_CATEGORIES, (c, idx) => {
    checkAllowedKeys('categories', idx, c, ALLOWED_CATEGORY_KEYS);
    if (typeof c.id !== 'string' || c.id.length < 1 || c.id.length > 64) reasons.push(`categories[${idx}].id invalid`);
    if (typeof c.label !== 'string' || c.label.length > 100) reasons.push(`categories[${idx}].label invalid`);
    if (typeof c.color !== 'string' || c.color.length > 32) reasons.push(`categories[${idx}].color invalid`);
    if ('isCustom' in c && typeof c.isCustom !== 'boolean') reasons.push(`categories[${idx}].isCustom invalid`);
    if ('badgeBg' in c && (typeof c.badgeBg !== 'string' || c.badgeBg.length > 64)) reasons.push(`categories[${idx}].badgeBg invalid`);
    if ('badgeText' in c && (typeof c.badgeText !== 'string' || c.badgeText.length > 64)) reasons.push(`categories[${idx}].badgeText invalid`);
  });

  checkList('fixedExpenses', payload.fixedExpenses, 300, (f, idx) => {
    checkAllowedKeys('fixedExpenses', idx, f, ALLOWED_FIXED_EXPENSE_KEYS);
    if (typeof f.id !== 'string' || f.id.length < 1 || f.id.length > 64) reasons.push(`fixedExpenses[${idx}].id invalid`);
    if (typeof f.name !== 'string' || f.name.length > 150) reasons.push(`fixedExpenses[${idx}].name invalid`);
    if (typeof f.amount !== 'number' || !Number.isFinite(f.amount) || f.amount < 0) reasons.push(`fixedExpenses[${idx}].amount invalid`);
    if (typeof f.category !== 'string' || f.category.length > 64) reasons.push(`fixedExpenses[${idx}].category invalid`);
    if (typeof f.isPaid !== 'boolean') reasons.push(`fixedExpenses[${idx}].isPaid invalid`);
    if ('dueDate' in f && (typeof f.dueDate !== 'number' || !Number.isFinite(f.dueDate) || f.dueDate < 0 || f.dueDate > 31)) {
      reasons.push(`fixedExpenses[${idx}].dueDate invalid`);
    }
    if ('notes' in f && (typeof f.notes !== 'string' || f.notes.length > 500)) {
      reasons.push(`fixedExpenses[${idx}].notes invalid`);
    }
  });

  checkList('variableExpenses', payload.variableExpenses, 1500, (v, idx) => {
    checkAllowedKeys('variableExpenses', idx, v, ALLOWED_VARIABLE_EXPENSE_KEYS);
    if (typeof v.id !== 'string' || v.id.length < 1 || v.id.length > 64) reasons.push(`variableExpenses[${idx}].id invalid`);
    if (typeof v.date !== 'string' || !VALID_DATE_ONLY_REGEX.test(v.date)) reasons.push(`variableExpenses[${idx}].date invalid`);
    if (typeof v.amount !== 'number' || !Number.isFinite(v.amount) || v.amount < 0) reasons.push(`variableExpenses[${idx}].amount invalid`);
    if (typeof v.category !== 'string' || v.category.length > 64) reasons.push(`variableExpenses[${idx}].category invalid`);
    if ('description' in v && (typeof v.description !== 'string' || v.description.length > 200)) {
      reasons.push(`variableExpenses[${idx}].description invalid`);
    }
  });

  if (payload.extraIncomes !== undefined && payload.extraIncomes !== null) {
    checkList('extraIncomes', payload.extraIncomes, 1500, (ei, idx) => {
      checkAllowedKeys('extraIncomes', idx, ei, ALLOWED_EXTRA_INCOME_KEYS);
      if (typeof ei.id !== 'string' || ei.id.length < 1 || ei.id.length > 64) reasons.push(`extraIncomes[${idx}].id invalid`);
      if (typeof ei.date !== 'string' || !VALID_DATE_ONLY_REGEX.test(ei.date)) reasons.push(`extraIncomes[${idx}].date invalid`);
      if (typeof ei.amount !== 'number' || !Number.isFinite(ei.amount) || ei.amount < 0) reasons.push(`extraIncomes[${idx}].amount invalid`);
      if (typeof ei.category !== 'string' || ei.category.length > 64) reasons.push(`extraIncomes[${idx}].category invalid`);
      if ('description' in ei && (typeof ei.description !== 'string' || ei.description.length > 200)) {
        reasons.push(`extraIncomes[${idx}].description invalid`);
      }
      if (ei.impactTarget !== undefined && ei.impactTarget !== 'jar' && ei.impactTarget !== 'income') {
        reasons.push(`extraIncomes[${idx}].impactTarget invalid`);
      }
      if (
        ei.targetJarNumber !== undefined &&
        (!Number.isInteger(ei.targetJarNumber) || ei.targetJarNumber < 1 || ei.targetJarNumber > 5)
      ) {
        reasons.push(`extraIncomes[${idx}].targetJarNumber invalid`);
      }
    });
  }

  return { valid: reasons.length === 0, reasons };
}

export function buildMonthFirestorePayload(params: {
  userId: string;
  monthKey: string;
  year: number;
  month: number;
  data: MonthData;
  updatedAt?: string;
  fallbackCategories?: CategoryInfo[];
}): Record<string, any> {
  const { userId, monthKey, year, month, data, updatedAt, fallbackCategories } = params;
  const sourceCategories =
    Array.isArray(data?.categories) && data.categories.length > 0
      ? data.categories
      : (Array.isArray(fallbackCategories) && fallbackCategories.length > 0 ? fallbackCategories : DEFAULT_CATEGORIES);
  const createdAt = sanitizeMonthCreatedAt(data?.createdAt);

  const [keyYearStr, keyMonthStr] = typeof monthKey === 'string' ? monthKey.split('-') : ['', ''];
  const parsedKeyYear = parseInt(keyYearStr, 10);
  const parsedKeyMonth = parseInt(keyMonthStr, 10) - 1;
  const safeYear =
    Number.isInteger(parsedKeyYear) && parsedKeyYear >= 1970 && parsedKeyYear <= 2200
      ? parsedKeyYear
      : (Number.isInteger(year) ? year : new Date().getFullYear());
  const safeMonth =
    Number.isInteger(parsedKeyMonth) && parsedKeyMonth >= 0 && parsedKeyMonth <= 11
      ? parsedKeyMonth
      : (Number.isInteger(month) && month >= 0 && month <= 11 ? month : 0);

  const filterObjects = <T>(arr: unknown): T[] =>
    Array.isArray(arr) ? arr.filter((entry): entry is T => Boolean(entry && typeof entry === 'object' && !Array.isArray(entry))) : [];

  const payload: Record<string, any> = {
    userId,
    monthKey,
    year: safeYear,
    month: safeMonth,
    income: toSafeNonNegativeNumber(data?.income),
    savingsRate: Math.min(100, toSafeNonNegativeNumber(data?.savingsRate)),
    extraDaysPosition: data?.extraDaysPosition === 'start' ? 'start' : 'end',
    categories: filterObjects<CategoryInfo>(sourceCategories).slice(0, MAX_SYNCED_CATEGORIES).map(cleanCategory),
    fixedExpenses: filterObjects<FixedExpense>(data?.fixedExpenses).slice(0, 300).map(cleanFixedExpense),
    variableExpenses: filterObjects<VariableExpense>(data?.variableExpenses).slice(0, 1500).map(v => cleanVariableExpense(v, monthKey)),
    extraIncomes: filterObjects<ExtraIncome>(data?.extraIncomes).slice(0, 1500).map(ei => cleanExtraIncome(ei, monthKey)),
    jarAdjustments: sanitizeJarAdjustments(data?.jarAdjustments),
    lastJarAdjustmentLog: cleanJarAdjustmentLog(data?.lastJarAdjustmentLog),
    updatedAt: sanitizeMonthTimestamp(updatedAt) || new Date().toISOString(),
  };

  if (createdAt) {
    payload.createdAt = createdAt;
  }

  return cleanForFirestore(payload);
}

export function parseFixedExpenses(raw: unknown): FixedExpense[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((e: any) => ({
    id: String(e.id || `f_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
    name: String(e.name || ''),
    amount: toSafeNonNegativeNumber(e.amount),
    category: String(e.category || 'other'),
    dueDate: typeof e.dueDate === 'number' && Number.isFinite(e.dueDate) && e.dueDate >= 1 && e.dueDate <= 31
      ? Math.round(e.dueDate)
      : undefined,
    isPaid: Boolean(e.isPaid),
    notes: e.notes ? String(e.notes) : undefined,
  }));
}

export function parseVariableExpenses(raw: unknown): VariableExpense[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((v: any) => {
    const rawDate = String(v.date || '');
    const normalized = rawDate ? normalizeIsoDateToMonthBounds(rawDate) : null;
    return {
      id: String(v.id || `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
      date: normalized || rawDate,
      description: String(v.description || ''),
      amount: toSafeNonNegativeNumber(v.amount),
      category: String(v.category || 'other'),
    };
  });
}

export function parseExtraIncomes(raw: unknown): ExtraIncome[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((ei: any) => {
    const rawDate = String(ei.date || '');
    const normalized = rawDate ? normalizeIsoDateToMonthBounds(rawDate) : null;
    const impactTarget: ExtraIncomeImpactTarget = ei.impactTarget === 'income' ? 'income' : 'jar';
    const rawJarNum = Number(ei.targetJarNumber);
    const targetJarNumber =
      impactTarget === 'jar' &&
      Number.isInteger(rawJarNum) &&
      rawJarNum >= 1 &&
      rawJarNum <= 5
        ? rawJarNum
        : undefined;
    return {
      id: String(ei.id || `ei_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
      date: normalized || rawDate,
      description: String(ei.description || ''),
      amount: toSafeNonNegativeNumber(ei.amount),
      category: String(ei.category || 'extra_interest'),
      impactTarget,
      ...(targetJarNumber !== undefined ? { targetJarNumber } : {}),
    };
  });
}

export function parseCategories(raw: unknown): CategoryInfo[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((c: any) =>
    normalizeDefaultCategoryLabel({
      id: String(c.id),
      label: String(c.label || ''),
      color: String(c.color || '#6366f1'),
      ...(typeof c.isCustom === 'boolean' ? { isCustom: c.isCustom } : {}),
      ...(c.badgeBg ? { badgeBg: String(c.badgeBg) } : {}),
      ...(c.badgeText ? { badgeText: String(c.badgeText) } : {}),
    })
  );
}

/**
 * Deep equality comparison for MonthData to detect divergence between local and remote datasets.
 * Compares all financial fields, categories, category metadata, fixed/variable expenses,
 * jar adjustments, and jar adjustment logs.
 */
export function areMonthDataEqual(a: MonthData | null | undefined, b: MonthData | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;

  if (Number(a.income || 0) !== Number(b.income || 0)) return false;
  if (Number(a.savingsRate || 0) !== Number(b.savingsRate || 0)) return false;
  if ((a.extraDaysPosition ?? 'end') !== (b.extraDaysPosition ?? 'end')) return false;

  // Compare categories including optional metadata (badgeBg, badgeText, isCustom)
  const aCats = a.categories || [];
  const bCats = b.categories || [];
  if (aCats.length !== bCats.length) return false;
  for (let i = 0; i < aCats.length; i++) {
    const ac = aCats[i];
    const bc = bCats.find(c => c.id === ac.id);
    if (
      !bc ||
      ac.label !== bc.label ||
      ac.color !== bc.color ||
      Boolean(ac.isCustom) !== Boolean(bc.isCustom) ||
      (ac.badgeBg ?? '') !== (bc.badgeBg ?? '') ||
      (ac.badgeText ?? '') !== (bc.badgeText ?? '')
    ) {
      return false;
    }
  }

  // Compare fixed expenses
  const aFixed = a.fixedExpenses || [];
  const bFixed = b.fixedExpenses || [];
  if (aFixed.length !== bFixed.length) return false;
  for (const af of aFixed) {
    const bf = bFixed.find(f => f.id === af.id);
    if (!bf) return false;
    if (
      af.name !== bf.name ||
      Number(af.amount || 0) !== Number(bf.amount || 0) ||
      af.category !== bf.category ||
      Boolean(af.isPaid) !== Boolean(bf.isPaid) ||
      (af.dueDate ?? null) !== (bf.dueDate ?? null) ||
      (af.notes ?? '') !== (bf.notes ?? '')
    ) {
      return false;
    }
  }

  // Compare variable expenses
  const aVar = a.variableExpenses || [];
  const bVar = b.variableExpenses || [];
  if (aVar.length !== bVar.length) return false;
  for (const av of aVar) {
    const bv = bVar.find(v => v.id === av.id);
    if (!bv) return false;
    if (
      av.date !== bv.date ||
      av.description !== bv.description ||
      Number(av.amount || 0) !== Number(bv.amount || 0) ||
      av.category !== bv.category
    ) {
      return false;
    }
  }

  // Compare extra incomes
  const aExtra = a.extraIncomes || [];
  const bExtra = b.extraIncomes || [];
  if (aExtra.length !== bExtra.length) return false;
  for (const ae of aExtra) {
    const be = bExtra.find(ei => ei.id === ae.id);
    if (!be) return false;
    const aTarget = ae.impactTarget ?? 'jar';
    const bTarget = be.impactTarget ?? 'jar';
    const aJar = aTarget === 'jar' && Number.isInteger(Number(ae.targetJarNumber)) ? Number(ae.targetJarNumber) : null;
    const bJar = bTarget === 'jar' && Number.isInteger(Number(be.targetJarNumber)) ? Number(be.targetJarNumber) : null;
    if (
      ae.date !== be.date ||
      ae.description !== be.description ||
      Number(ae.amount || 0) !== Number(be.amount || 0) ||
      ae.category !== be.category ||
      aTarget !== bTarget ||
      aJar !== bJar
    ) {
      return false;
    }
  }

  // Compare jar adjustments
  const aAdj = (a.jarAdjustments || {}) as Record<string, number>;
  const bAdj = (b.jarAdjustments || {}) as Record<string, number>;
  const aAdjKeys = Object.keys(aAdj);
  const bAdjKeys = Object.keys(bAdj);
  if (aAdjKeys.length !== bAdjKeys.length) return false;
  for (const k of aAdjKeys) {
    if (Number(aAdj[k] || 0) !== Number(bAdj[k] || 0)) return false;
  }

  // Compare lastJarAdjustmentLog including all optional fields
  const aLog = a.lastJarAdjustmentLog;
  const bLog = b.lastJarAdjustmentLog;
  if (Boolean(aLog) !== Boolean(bLog)) return false;
  if (aLog && bLog) {
    if (
      aLog.date !== bLog.date ||
      aLog.exceededJarTitle !== bLog.exceededJarTitle ||
      Number(aLog.diff || 0) !== Number(bLog.diff || 0) ||
      Boolean(aLog.transferredToNextMonth) !== Boolean(bLog.transferredToNextMonth) ||
      (aLog.nextMonthKey ?? '') !== (bLog.nextMonthKey ?? '')
    ) {
      return false;
    }
  }

  return true;
}

export interface MergeQueuedMonthParams {
  monthKey: string;
  localData: MonthData;
  remoteData: MonthData;
  baseData?: MonthData;
  pendingExpenseIds?: Set<string>;
  pendingFixedIds?: Set<string>;
  pendingExtraIncomeIds?: Set<string>;
  deletedExpenseIds?: Map<string, number>;
  deletedFixedIds?: Map<string, number>;
  deletedExtraIncomeIds?: Map<string, number>;
  modifiedFixedIds?: Map<string, number>;
  isMonthInQueue?: boolean;
  now?: number;
}

function sumIncomeTargetedExtraIncomes(extraIncomes?: ExtraIncome[]): number {
  return (extraIncomes || []).reduce(
    (sum, ei) => (ei?.impactTarget === 'income' ? sum + toSafeNonNegativeNumber(ei.amount) : sum),
    0
  );
}

function areJarAdjustmentsEqual(
  a?: Record<string | number, number>,
  b?: Record<string | number, number>
): boolean {
  const normA = sanitizeJarAdjustments(a);
  const normB = sanitizeJarAdjustments(b);
  const keysA = Object.keys(normA);
  const keysB = Object.keys(normB);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(k => Number(normA[Number(k)] || 0) === Number(normB[Number(k)] || 0));
}

function areJarAdjustmentLogsEqual(
  a?: MonthData['lastJarAdjustmentLog'] | null,
  b?: MonthData['lastJarAdjustmentLog'] | null
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.date === b.date &&
    a.exceededJarTitle === b.exceededJarTitle &&
    Number(a.diff || 0) === Number(b.diff || 0) &&
    Boolean(a.transferredToNextMonth) === Boolean(b.transferredToNextMonth) &&
    (a.nextMonthKey ?? '') === (b.nextMonthKey ?? '')
  );
}

/**
 * Merges a locally queued/pending MonthData with a server-confirmed remote MonthData
 * without losing additions/edits from either device while honoring active deletion tombstones
 * (including indefinite offline deletions while the month remains queued) and preserving
 * the server's immutable createdAt timestamp.
 */
export function mergeQueuedMonthWithRemote(params: MergeQueuedMonthParams): MonthData {
  const {
    monthKey,
    localData,
    remoteData,
    baseData,
    pendingExpenseIds,
    pendingFixedIds,
    pendingExtraIncomeIds,
    deletedExpenseIds,
    deletedFixedIds,
    deletedExtraIncomeIds,
    modifiedFixedIds,
    isMonthInQueue = true,
    now = Date.now(),
  } = params;

  const getTombstoneEntry = (
    map: Map<string, number> | undefined,
    id: string
  ): { key: string; deletedAt: number } | null => {
    if (!map) return null;
    const scopedKey = `${monthKey}::${id}`;
    const scopedTs = map.get(scopedKey);
    if (scopedTs !== undefined) return { key: scopedKey, deletedAt: scopedTs };
    const bareTs = map.get(id);
    if (bareTs !== undefined) return { key: id, deletedAt: bareTs };
    return null;
  };
  const hasTombstoneEntry = (map: Map<string, number> | undefined, id: string): boolean =>
    Boolean(map && (map.has(`${monthKey}::${id}`) || map.has(id)));

  const cleanRemoteFixed = (remoteData.fixedExpenses || []).filter(e => {
    const entry = getTombstoneEntry(deletedFixedIds, e.id);
    if (!entry) return true;
    if (isMonthInQueue || now - entry.deletedAt < 60000) return false;
    deletedFixedIds?.delete(entry.key);
    return true;
  });

  const cleanRemoteVar = (remoteData.variableExpenses || []).filter(e => {
    const entry = getTombstoneEntry(deletedExpenseIds, e.id);
    if (!entry) return true;
    if (isMonthInQueue || now - entry.deletedAt < 60000) return false;
    deletedExpenseIds?.delete(entry.key);
    return true;
  });

  const cleanRemoteExtraInc = (remoteData.extraIncomes || []).filter(e => {
    const entry = getTombstoneEntry(deletedExtraIncomeIds, e.id);
    if (!entry) return true;
    if (isMonthInQueue || now - entry.deletedAt < 60000) return false;
    deletedExtraIncomeIds?.delete(entry.key);
    return true;
  });

  const cleanRemoteFixIds = new Set(cleanRemoteFixed.map(e => e.id));
  const pendingFixExpenses = (localData.fixedExpenses || []).filter(
    e =>
      (Boolean(pendingFixedIds?.has(e.id)) || isMonthInQueue) &&
      !cleanRemoteFixIds.has(e.id) &&
      !hasTombstoneEntry(deletedFixedIds, e.id)
  );
  cleanRemoteFixed.forEach(e => pendingFixedIds?.delete(e.id));

  const reconciledFixed = cleanRemoteFixed.map(rExp => {
    const modifiedAt = modifiedFixedIds?.get(rExp.id);
    const localExp = (localData.fixedExpenses || []).find(l => l.id === rExp.id);
    if (localExp && (isMonthInQueue || (modifiedAt && now - modifiedAt < 60000))) {
      return localExp;
    }
    return rExp;
  });

  const cleanRemoteVarIds = new Set(cleanRemoteVar.map(e => e.id));
  const pendingVarExpenses = (localData.variableExpenses || []).filter(
    e =>
      (Boolean(pendingExpenseIds?.has(e.id)) || isMonthInQueue) &&
      !cleanRemoteVarIds.has(e.id) &&
      !hasTombstoneEntry(deletedExpenseIds, e.id)
  );
  const reconciledVar = cleanRemoteVar.map(rExp => {
    const localExp = (localData.variableExpenses || []).find(l => l.id === rExp.id);
    if (localExp && (isMonthInQueue || pendingExpenseIds?.has(rExp.id))) {
      return localExp;
    }
    return rExp;
  });
  cleanRemoteVar.forEach(e => pendingExpenseIds?.delete(e.id));

  const cleanRemoteExtraIncIds = new Set(cleanRemoteExtraInc.map(e => e.id));
  const pendingExtraInc = (localData.extraIncomes || []).filter(
    e =>
      (Boolean(pendingExtraIncomeIds?.has(e.id)) || isMonthInQueue) &&
      !cleanRemoteExtraIncIds.has(e.id) &&
      !hasTombstoneEntry(deletedExtraIncomeIds, e.id)
  );
  const reconciledExtraInc = cleanRemoteExtraInc.map(rExp => {
    const localExp = (localData.extraIncomes || []).find(l => l.id === rExp.id);
    if (localExp && (isMonthInQueue || pendingExtraIncomeIds?.has(rExp.id))) {
      return localExp;
    }
    return rExp;
  });
  cleanRemoteExtraInc.forEach(e => pendingExtraIncomeIds?.delete(e.id));

  const mergedExtraIncomes = [...reconciledExtraInc, ...pendingExtraInc];

  // 3-way resolution for scalar fields, categories, and jar adjustments when baseData is known
  let resolvedIncome: number;
  if (baseData) {
    const baseWithoutExtraIncome = Math.max(
      0,
      toSafeNonNegativeNumber(baseData.income) - sumIncomeTargetedExtraIncomes(baseData.extraIncomes)
    );
    const localWithoutExtraIncome = Math.max(
      0,
      toSafeNonNegativeNumber(localData.income) - sumIncomeTargetedExtraIncomes(localData.extraIncomes)
    );
    const remoteWithoutExtraIncome = Math.max(
      0,
      toSafeNonNegativeNumber(remoteData.income) - sumIncomeTargetedExtraIncomes(remoteData.extraIncomes)
    );

    const localChangedBaseIncome = localWithoutExtraIncome !== baseWithoutExtraIncome;
    const remoteChangedBaseIncome = remoteWithoutExtraIncome !== baseWithoutExtraIncome;
    const resolvedBaseIncome = localChangedBaseIncome
      ? localWithoutExtraIncome
      : remoteChangedBaseIncome
        ? remoteWithoutExtraIncome
        : baseWithoutExtraIncome;

    resolvedIncome = Math.max(
      0,
      resolvedBaseIncome + sumIncomeTargetedExtraIncomes(mergedExtraIncomes as ExtraIncome[])
    );
  } else {
    resolvedIncome = toSafeNonNegativeNumber(localData.income);
  }

  let resolvedSavingsRate: number;
  if (baseData) {
    const baseRate = Math.min(100, toSafeNonNegativeNumber(baseData.savingsRate));
    const localRate = Math.min(100, toSafeNonNegativeNumber(localData.savingsRate));
    const remoteRate = Math.min(100, toSafeNonNegativeNumber(remoteData.savingsRate));
    resolvedSavingsRate =
      localRate !== baseRate ? localRate : remoteRate !== baseRate ? remoteRate : baseRate;
  } else {
    resolvedSavingsRate = Math.min(100, toSafeNonNegativeNumber(localData.savingsRate));
  }

  const localPos = localData.extraDaysPosition === 'start' ? 'start' : 'end';
  const remotePos = remoteData.extraDaysPosition === 'start' ? 'start' : 'end';
  let resolvedExtraDaysPosition: 'start' | 'end' = localPos;
  if (baseData) {
    const basePos = baseData.extraDaysPosition === 'start' ? 'start' : 'end';
    resolvedExtraDaysPosition =
      localPos !== basePos ? localPos : remotePos !== basePos ? remotePos : basePos;
  }

  const localCats = Array.isArray(localData.categories)
    ? localData.categories.map(cleanCategory)
    : [];
  const remoteCats = Array.isArray(remoteData.categories)
    ? remoteData.categories.map(cleanCategory)
    : [];
  let resolvedCategories: CategoryInfo[];
  if (baseData) {
    const baseCats = Array.isArray(baseData.categories)
      ? baseData.categories.map(cleanCategory)
      : [];
    const localCatsChanged = !areCategoryListsEqual(localCats, baseCats);
    const remoteCatsChanged = !areCategoryListsEqual(remoteCats, baseCats);
    if (!localCatsChanged && remoteCatsChanged) {
      resolvedCategories = remoteCats;
    } else if (localCatsChanged && remoteCatsChanged) {
      const mergedCatMap = new Map<string, CategoryInfo>();
      remoteCats.forEach(c => mergedCatMap.set(c.id, c));
      localCats.forEach(c => {
        const existing = mergedCatMap.get(c.id);
        mergedCatMap.set(c.id, existing ? { ...existing, ...c } : c);
      });
      resolvedCategories = Array.from(mergedCatMap.values());
    } else {
      resolvedCategories = localCats.length > 0 ? localCats : remoteCats;
    }
  } else {
    resolvedCategories = Array.isArray(localData.categories) ? localCats : remoteCats;
  }

  const localAdj = sanitizeJarAdjustments(localData.jarAdjustments);
  const remoteAdj = sanitizeJarAdjustments(remoteData.jarAdjustments);
  let resolvedJarAdjustments: Record<number, number> = localAdj;
  if (baseData) {
    const baseAdj = sanitizeJarAdjustments(baseData.jarAdjustments);
    const localAdjChanged = !areJarAdjustmentsEqual(localAdj, baseAdj);
    const remoteAdjChanged = !areJarAdjustmentsEqual(remoteAdj, baseAdj);
    if (!localAdjChanged && remoteAdjChanged) {
      resolvedJarAdjustments = remoteAdj;
    } else if (localAdjChanged && remoteAdjChanged) {
      resolvedJarAdjustments = { ...remoteAdj, ...localAdj };
    }
  }

  const localLog = localData.lastJarAdjustmentLog
    ? (cleanJarAdjustmentLog(localData.lastJarAdjustmentLog) ?? undefined)
    : undefined;
  const remoteLog = remoteData.lastJarAdjustmentLog
    ? (cleanJarAdjustmentLog(remoteData.lastJarAdjustmentLog) ?? undefined)
    : undefined;
  let resolvedLog = localLog;
  if (baseData) {
    const baseLog = baseData.lastJarAdjustmentLog
      ? (cleanJarAdjustmentLog(baseData.lastJarAdjustmentLog) ?? undefined)
      : undefined;
    const localLogChanged = !areJarAdjustmentLogsEqual(localLog, baseLog);
    const remoteLogChanged = !areJarAdjustmentLogsEqual(remoteLog, baseLog);
    if (!localLogChanged && remoteLogChanged) {
      resolvedLog = remoteLog;
    }
  }

  const preservedCreatedAt =
    sanitizeMonthCreatedAt(remoteData.createdAt) ?? sanitizeMonthCreatedAt(localData.createdAt);

  return {
    income: resolvedIncome,
    savingsRate: resolvedSavingsRate,
    extraDaysPosition: resolvedExtraDaysPosition,
    categories: resolvedCategories,
    variableExpenses: [...reconciledVar, ...pendingVarExpenses],
    fixedExpenses: [...reconciledFixed, ...pendingFixExpenses],
    extraIncomes: mergedExtraIncomes,
    jarAdjustments: resolvedJarAdjustments,
    lastJarAdjustmentLog: resolvedLog,
    ...(preservedCreatedAt ? { createdAt: preservedCreatedAt } : {}),
  };
}

export interface ReconcileManualSyncMonthsParams {
  remoteMonths: Record<string, MonthData>;
  localMonths: Record<string, MonthData>;
  queuedMonths?: Record<string, MonthData>;
  queuedBaseMonths?: Record<string, MonthData>;
  activeConflicts: Record<string, MonthConflictInfo>;
  pendingMonthKeys: Set<string>;
  dirtyMonthKeys?: Set<string>;
  pendingExpenseIds?: Set<string>;
  pendingFixedIds?: Set<string>;
  pendingExtraIncomeIds?: Set<string>;
  deletedExpenseIds?: Map<string, number>;
  deletedFixedIds?: Map<string, number>;
  deletedExtraIncomeIds?: Map<string, number>;
  modifiedFixedIds?: Map<string, number>;
  now?: number;
}

export interface ReconcileManualSyncMonthsResult {
  mergedMonths: Record<string, MonthData>;
  monthsToUpload: Record<string, MonthData>;
  updatedConflicts: Record<string, MonthConflictInfo>;
}

/**
 * Pure pull-first reconciliation for manual sync:
 * 1. Starts from server-fetched `remoteMonths` as the authoritative cloud baseline.
 * 2. Protects unresolved conflicts without uploading them automatically.
 * 3. For months with pending queue items or confirmed local financial edits (`dirtyMonthKeys`),
 *    merges local additions with `remoteMonths[mKey]` via `mergeQueuedMonthWithRemote` and
 *    marks only changed/missing months in `monthsToUpload`.
 * 4. For untouched clean months (`!pending && !dirty`), adopts `remoteMonths[mKey]` directly
 *    and NEVER overwrites newer cloud records with stale local caches.
 * 5. Only uploads unqueued local months if Firestore has no record of them and they contain
 *    real user content (or an explicitly queued reset month).
 */
export function reconcileManualSyncMonths(
  params: ReconcileManualSyncMonthsParams
): ReconcileManualSyncMonthsResult {
  const {
    remoteMonths,
    localMonths,
    queuedMonths = {},
    queuedBaseMonths = {},
    activeConflicts,
    pendingMonthKeys,
    dirtyMonthKeys = new Set<string>(),
    pendingExpenseIds,
    pendingFixedIds,
    pendingExtraIncomeIds,
    deletedExpenseIds,
    deletedFixedIds,
    deletedExtraIncomeIds,
    modifiedFixedIds,
    now = Date.now(),
  } = params;

  const mergedMonths: Record<string, MonthData> = { ...remoteMonths };
  const monthsToUpload: Record<string, MonthData> = {};
  const updatedConflicts: Record<string, MonthConflictInfo> = { ...activeConflicts };

  const allKeys = new Set<string>([
    ...Object.keys(remoteMonths),
    ...Object.keys(localMonths),
    ...Object.keys(queuedMonths),
    ...Array.from(pendingMonthKeys),
  ]);

  for (const mKey of allKeys) {
    const remoteMonth = remoteMonths[mKey];
    const localMonth = localMonths[mKey] ?? queuedMonths[mKey];

    // 1. Respect existing unresolved conflicts without blind overwrite in either direction
    if (updatedConflicts[mKey]) {
      if (!hasRealUserContent(updatedConflicts[mKey].local)) {
        delete updatedConflicts[mKey];
      } else {
        mergedMonths[mKey] = localMonth || updatedConflicts[mKey].local;
        if (remoteMonth && updatedConflicts[mKey].remote !== remoteMonth) {
          updatedConflicts[mKey] = {
            ...updatedConflicts[mKey],
            remote: remoteMonth,
          };
        }
        continue;
      }
    }

    const hasPendingLocalChanges = pendingMonthKeys.has(mKey) || dirtyMonthKeys.has(mKey);

    if (hasPendingLocalChanges) {
      const candidateLocal = localMonths[mKey] || queuedMonths[mKey];
      if (!candidateLocal) {
        if (remoteMonth) {
          mergedMonths[mKey] = remoteMonth;
        }
        continue;
      }

      if (remoteMonth) {
        const merged = mergeQueuedMonthWithRemote({
          monthKey: mKey,
          localData: candidateLocal,
          remoteData: remoteMonth,
          baseData: queuedBaseMonths[mKey],
          pendingExpenseIds,
          pendingFixedIds,
          pendingExtraIncomeIds,
          deletedExpenseIds,
          deletedFixedIds,
          deletedExtraIncomeIds,
          modifiedFixedIds,
          isMonthInQueue: true,
          now,
        });
        mergedMonths[mKey] = merged;
        if (!areMonthDataEqual(merged, remoteMonth)) {
          monthsToUpload[mKey] = merged;
        }
      } else {
        mergedMonths[mKey] = candidateLocal;
        if (hasRealUserContent(candidateLocal) || pendingMonthKeys.has(mKey)) {
          monthsToUpload[mKey] = candidateLocal;
        }
      }
      continue;
    }

    // No local pending changes for this month: cloud is authoritative when present
    if (remoteMonth) {
      mergedMonths[mKey] = remoteMonth;
    } else if (localMonth) {
      mergedMonths[mKey] = localMonth;
      if (hasRealUserContent(localMonth)) {
        monthsToUpload[mKey] = localMonth;
      }
    }
  }

  return {
    mergedMonths,
    monthsToUpload,
    updatedConflicts,
  };
}

/**
 * Processes incoming real-time remote months, protecting any months with unresolved conflicts.
 * Requisito 2: Proteger el mes en subscribeToUserMonths.
 * - Comprobar si el mes afectado tiene un conflicto huérfano sin resolver.
 * - Si existe: NO reemplazar el mes local protegido con el remoto, NO persistir una versión
 *   que descarte cambios locales y mantener actualizado el remote en el descriptor.
 * - Los meses sin conflictos continúan sincronizándose normalmente.
 */
export function processRemoteMonthsSnapshot(
  remoteMonths: Record<string, MonthData>,
  prevMonths: Record<string, MonthData>,
  activeConflicts: Record<string, MonthConflictInfo>,
  pendingExpenseIds: Set<string>,
  pendingFixedIds: Set<string>,
  deletedExpenseIds: Map<string, number>,
  deletedFixedIds: Map<string, number>,
  modifiedFixedIds?: Map<string, number>,
  userId?: string | null,
  pendingExtraIncomeIds?: Set<string>,
  deletedExtraIncomeIds?: Map<string, number>
): {
  updatedMonths: Record<string, MonthData>;
  updatedConflicts: Record<string, MonthConflictInfo>;
  conflictCount: number;
} {
  const updatedMonths: Record<string, MonthData> = { ...prevMonths };
  const updatedConflicts: Record<string, MonthConflictInfo> = { ...activeConflicts };
  const now = Date.now();

  const pendingItems = userId ? getPendingSyncQueue(userId) : [];
  const pendingMonthKeys = new Set(
    pendingItems.filter(item => item.type === 'month' && item.monthKey).map(item => item.monthKey as string)
  );

  for (const [mKey, remoteData] of Object.entries(remoteMonths)) {
    // Si este mes tiene un conflicto huérfano pendiente:
    if (updatedConflicts[mKey]) {
      // Si la versión local registrada en el descriptor carece de contenido real del usuario
      // (plantilla vacía con 0 ingresos y sin gastos), no constituye un conflicto genuino.
      const localConflict = updatedConflicts[mKey].local;
      const hasConflictLocal = (Number(localConflict?.income) > 0) ||
        Boolean(localConflict?.fixedExpenses && localConflict.fixedExpenses.length > 0) ||
        Boolean(localConflict?.variableExpenses && localConflict.variableExpenses.length > 0) ||
        Boolean(localConflict?.extraIncomes && localConflict.extraIncomes.length > 0);

      if (!hasConflictLocal) {
        delete updatedConflicts[mKey];
        updatedMonths[mKey] = remoteData;
        continue;
      }

      // 1. Conservar intacto el mes local protegido
      updatedMonths[mKey] = prevMonths[mKey] || remoteData;
      // 2. Mantener la versión remota actualizada en el descriptor para permitir resolución informada
      if (updatedConflicts[mKey].remote !== remoteData) {
        updatedConflicts[mKey] = {
          ...updatedConflicts[mKey],
          remote: remoteData,
        };
      }
      continue;
    }

    const localData = prevMonths[mKey];
    if (!localData) {
      updatedMonths[mKey] = remoteData;
      continue;
    }

    const isMonthInQueue = pendingMonthKeys.has(mKey);

    // Regla obligatoria: Cuando un snapshot remoto esté confirmado y no existan cambios locales pendientes
    // ni conflictos que protejan ese mes, el dispositivo adopta exactamente el contenido remoto:
    // ingresos en 0, ahorros en 0, gastos eliminados, isPaid en false, y listas vacías.
    if (!isMonthInQueue) {
      const remoteFixedIds = new Set((remoteData.fixedExpenses || []).map(e => e.id));
      const remoteVarIds = new Set((remoteData.variableExpenses || []).map(e => e.id));
      const remoteExtraIncIds = new Set((remoteData.extraIncomes || []).map(e => e.id));

      (remoteData.fixedExpenses || []).forEach(e => {
        pendingFixedIds.delete(e.id);
        modifiedFixedIds?.delete(e.id);
        deletedFixedIds.delete(e.id);
        deletedFixedIds.delete(`${mKey}::${e.id}`);
      });
      (remoteData.variableExpenses || []).forEach(e => {
        pendingExpenseIds.delete(e.id);
        deletedExpenseIds.delete(e.id);
        deletedExpenseIds.delete(`${mKey}::${e.id}`);
      });
      (remoteData.extraIncomes || []).forEach(e => {
        pendingExtraIncomeIds?.delete(e.id);
        deletedExtraIncomeIds?.delete(e.id);
        deletedExtraIncomeIds?.delete(`${mKey}::${e.id}`);
      });

      const scopedPrefix = `${mKey}::`;
      for (const k of Array.from(deletedFixedIds.keys())) {
        if (k.startsWith(scopedPrefix) && !remoteFixedIds.has(k.slice(scopedPrefix.length))) {
          deletedFixedIds.delete(k);
        }
      }
      for (const k of Array.from(deletedExpenseIds.keys())) {
        if (k.startsWith(scopedPrefix) && !remoteVarIds.has(k.slice(scopedPrefix.length))) {
          deletedExpenseIds.delete(k);
        }
      }
      if (deletedExtraIncomeIds) {
        for (const k of Array.from(deletedExtraIncomeIds.keys())) {
          if (k.startsWith(scopedPrefix) && !remoteExtraIncIds.has(k.slice(scopedPrefix.length))) {
            deletedExtraIncomeIds.delete(k);
          }
        }
      }

      const remoteCreatedAt = sanitizeMonthCreatedAt(remoteData.createdAt);
      updatedMonths[mKey] = {
        income: toSafeNonNegativeNumber(remoteData.income),
        savingsRate: Math.min(100, toSafeNonNegativeNumber(remoteData.savingsRate)),
        extraDaysPosition: remoteData.extraDaysPosition === 'start' ? 'start' : 'end',
        categories: (remoteData.categories || []).map(cleanCategory),
        fixedExpenses: (remoteData.fixedExpenses || []).map(cleanFixedExpense) as FixedExpense[],
        variableExpenses: (remoteData.variableExpenses || []).map(v => cleanVariableExpense(v, mKey)) as VariableExpense[],
        extraIncomes: (remoteData.extraIncomes || []).map(ei => cleanExtraIncome(ei, mKey)) as ExtraIncome[],
        jarAdjustments: sanitizeJarAdjustments(remoteData.jarAdjustments),
        lastJarAdjustmentLog: remoteData.lastJarAdjustmentLog ? (cleanJarAdjustmentLog(remoteData.lastJarAdjustmentLog) ?? undefined) : undefined,
        ...(remoteCreatedAt ? { createdAt: remoteCreatedAt } : {}),
      };
      continue;
    }

    updatedMonths[mKey] = mergeQueuedMonthWithRemote({
      monthKey: mKey,
      localData,
      remoteData,
      pendingExpenseIds,
      pendingFixedIds,
      pendingExtraIncomeIds,
      deletedExpenseIds,
      deletedFixedIds,
      deletedExtraIncomeIds,
      modifiedFixedIds,
      isMonthInQueue,
      now,
    });
  }

  return {
    updatedMonths,
    updatedConflicts,
    conflictCount: Object.keys(updatedConflicts).length,
  };
}

/**
 * Direct fetch of all months from Google Firestore for a user.
 * Prefers server reads (`getDocsFromServer`) when online to avoid stale local IndexedDB cache reads.
 * Used for instant on-demand and foreground multi-device synchronization.
 */
export async function fetchMonthsFromFirestore(
  userId: string,
  options?: { fromServer?: boolean }
): Promise<Record<string, MonthData>> {
  verifyUserAuthorization(userId);
  const monthsColRef = collection(db, 'users', userId, 'months');
  const remoteMonths: Record<string, MonthData> = {};
  const useServerRead =
    options?.fromServer !== false &&
    typeof getDocsFromServer === 'function' &&
    (typeof navigator === 'undefined' || navigator.onLine !== false);
  try {
    const monthsSnap = await withTimeout(
      useServerRead ? getDocsFromServer(monthsColRef) : getDocs(monthsColRef),
      25000
    );
    monthsSnap.forEach((dSnap) => {
      const d = dSnap.data() as UserMonthDoc;
      if (d && d.monthKey) {
        const remoteCreatedAt = sanitizeMonthCreatedAt(d.createdAt);
        remoteMonths[d.monthKey] = {
          income: toSafeNonNegativeNumber(d.income),
          savingsRate: Math.min(100, toSafeNonNegativeNumber(d.savingsRate)),
          extraDaysPosition: d.extraDaysPosition === 'start' ? 'start' : 'end',
          categories: parseCategories(d.categories),
          fixedExpenses: parseFixedExpenses(d.fixedExpenses),
          variableExpenses: parseVariableExpenses(d.variableExpenses),
          extraIncomes: parseExtraIncomes(d.extraIncomes),
          jarAdjustments: sanitizeJarAdjustments(d.jarAdjustments),
          lastJarAdjustmentLog: d.lastJarAdjustmentLog ? (cleanJarAdjustmentLog(d.lastJarAdjustmentLog) ?? undefined) : undefined,
          ...(remoteCreatedAt ? { createdAt: remoteCreatedAt } : {}),
        };
      }
    });
  } catch (error) {
    console.warn(`[Sync] Could not fetch months for user ${userId}:`, error);
    throw error;
  }
  return remoteMonths;
}

/**
 * Fetches user data from Cloud Firestore upon login, merging and preserving any non-empty data.
 * Guarantees that when logging into Google across two devices simultaneously:
 * 1. Values already in Firestore or entered by the user are ALWAYS preserved.
 * 2. An empty/fresh device never overwrites the user's existing data with zeros.
 * 3. Both devices initialize with the exact same synchronized dataset.
 * 4. Orphan local changes (e.g. from failed queue persistence) are protected from silent overwrite.
 */
export async function fetchAndSyncUserData(
  userId: string,
  userMeta?: { email?: string | null; displayName?: string | null; photoURL?: string | null },
  adapter?: FirestoreSyncAdapter
): Promise<SyncResult> {
  const nowIso = new Date().toISOString();
  const userDocRef = doc(db, 'users', userId);
  const monthsColRef = collection(db, 'users', userId, 'months');
  const catsDocRef = doc(db, 'users', userId, 'categories', 'global');

  // Load strictly isolated local cache for this specific authenticated user
  const localBudgetState = loadBudgetState(userId, false);
  const localCategories = loadGlobalCategories(userId, false);

  // If the device is currently offline, return this user's isolated local budget state and any persisted conflicts
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const storedConflicts = getPendingConflicts(userId);
    return {
      months: localBudgetState.monthsData || {},
      categories: localCategories || [],
      currency: localBudgetState.currency,
      source: 'cloud',
      conflicts: Object.keys(storedConflicts).length > 0 ? storedConflicts : undefined,
    };
  }

  // 1. Fetch cloud user document
  let remoteUserDoc: UserProfileDoc | null = null;
  if (adapter?.fetchUserDoc) {
    remoteUserDoc = await adapter.fetchUserDoc(userId);
  } else {
    try {
      const uSnap = await getDoc(userDocRef);
      if (uSnap.exists()) {
        remoteUserDoc = uSnap.data() as UserProfileDoc;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${userId}`);
    }
  }

  // 2. Fetch all cloud months
  const remoteMonths: Record<string, MonthData> = {};
  if (adapter?.fetchMonths) {
    const fetched = await adapter.fetchMonths(userId);
    Object.assign(remoteMonths, fetched);
  } else {
    try {
      const fetched = await fetchMonthsFromFirestore(userId);
      Object.assign(remoteMonths, fetched);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `users/${userId}/months`);
    }
  }

  // 3. Fetch global categories
  let remoteCategories: CategoryInfo[] | null = null;
  if (adapter?.fetchCategories) {
    remoteCategories = await adapter.fetchCategories(userId);
  } else {
    try {
      const catsSnap = await getDoc(catsDocRef);
      if (catsSnap.exists()) {
        const cData = catsSnap.data() as UserCategoriesDoc;
        if (Array.isArray(cData.categories) && cData.categories.length > 0) {
          remoteCategories = parseCategories(cData.categories);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${userId}/categories/global`);
    }
  }

  const hasRemoteMonths = Object.keys(remoteMonths).length > 0;

  // Retrieve any pending offline changes that were added by THIS user while connection was interrupted
  const pendingItems = getPendingSyncQueue(userId);
  const pendingMonthKeys = new Set(
    pendingItems
      .filter(item => item.type === 'month' && item.monthKey)
      .map(item => item.monthKey as string)
  );
  const hasPendingCategories = pendingItems.some(item => item.type === 'categories');

  // Case A: User ALREADY has existing cloud data in Google Firestore (e.g. from previous session or other device)
  if (hasRemoteMonths || remoteUserDoc) {
    // Cloud is authoritative base, but preserve any pending offline edits specifically made by this user
    let finalMonths: Record<string, MonthData> = { ...remoteMonths };
    const storedConflicts = getPendingConflicts(userId);
    const conflicts: Record<string, MonthConflictInfo> = { ...storedConflicts };

    if (localBudgetState.monthsData) {
      for (const [mKey, localData] of Object.entries(localBudgetState.monthsData)) {
        if (!localData) continue;
        const remoteMonth = remoteMonths[mKey];

        if (pendingMonthKeys.has(mKey)) {
          // Caso 1: El mes tiene una operación pendiente registrada en cola -> Conservar protección existente
          // H-9: No eliminar prematuramente de conflicts hasta confirmar convergencia idéntica
          if (!remoteMonth) {
            finalMonths[mKey] = localData;
          } else {
            const localVarIds = new Set((localData.variableExpenses || []).map(e => e.id));
            const localFixIds = new Set((localData.fixedExpenses || []).map(e => e.id));
            const localExtraIncIds = new Set((localData.extraIncomes || []).map(e => e.id));

            // Variable expenses: keep all local (including new and edited), plus any remote not in local
            const remoteOnlyVar = (remoteMonth.variableExpenses || []).filter(e => !localVarIds.has(e.id));
            const mergedVar = [...(localData.variableExpenses || []), ...remoteOnlyVar];

            // Extra incomes: keep all local (including new and edited), plus any remote not in local
            const remoteOnlyExtraInc = (remoteMonth.extraIncomes || []).filter(e => !localExtraIncIds.has(e.id));
            const mergedExtraInc = [...(localData.extraIncomes || []), ...remoteOnlyExtraInc];

            // Fixed expenses: keep all local (preserves isPaid: true, amounts, new additions), plus any remote not in local
            const remoteOnlyFix = (remoteMonth.fixedExpenses || []).filter(e => !localFixIds.has(e.id));
            const mergedFix = [...(localData.fixedExpenses || []), ...remoteOnlyFix];

            const preservedCreatedAt =
              sanitizeMonthCreatedAt(remoteMonth.createdAt) ?? sanitizeMonthCreatedAt(localData.createdAt);
            finalMonths[mKey] = {
              ...remoteMonth,
              ...localData,
              variableExpenses: mergedVar,
              fixedExpenses: mergedFix,
              extraIncomes: mergedExtraInc,
              ...(preservedCreatedAt ? { createdAt: preservedCreatedAt } : {}),
            };
          }
        } else if (!remoteMonth) {
          // Caso 2: El mes no existe en Firestore (creado localmente mientras estaba desconectado) -> Preservar localmente y subir a la nube
          finalMonths[mKey] = localData;
          const hasLocalContent = (Number(localData.income) > 0) ||
            (localData.fixedExpenses && localData.fixedExpenses.length > 0) ||
            (localData.variableExpenses && localData.variableExpenses.length > 0) ||
            (localData.extraIncomes && localData.extraIncomes.length > 0);
          if (hasLocalContent && !pendingMonthKeys.has(mKey)) {
            const [yStr, moStr] = mKey.split('-');
            const parsedY = parseInt(yStr, 10);
            const parsedM = parseInt(moStr, 10) - 1;
            const mYear = !isNaN(parsedY) ? parsedY : new Date().getFullYear();
            const mMonth = !isNaN(parsedM) ? parsedM : new Date().getMonth();
            enqueuePendingMonth(userId, mKey, mYear, mMonth, localData, generateOpId());
          }
        } else {
          // Caso 3: No tiene operación pendiente en cola, pero existe tanto local como remoto
          const isIdentical = areMonthDataEqual(localData, remoteMonth);
          if (isIdentical) {
            // Caso 3A: Idénticos -> Sincronización normal y remoción de conflicto previo si existía
            delete conflicts[mKey];
            finalMonths[mKey] = remoteMonth;
          } else {
            const isRemoteEmpty = !hasRealUserContent(remoteMonth);
            const hasLocalContent = hasRealUserContent(localData);

            if (isRemoteEmpty && hasLocalContent) {
              // El remoto es una cáscara vacía (ej. creada al abrir por primera vez en otra pestaña o PC).
              // Preservar los datos reales del usuario y subir a Google Firestore inmediatamente.
              delete conflicts[mKey];
              const remoteCreatedAt = sanitizeMonthCreatedAt(remoteMonth.createdAt);
              const preservedLocal: MonthData =
                remoteCreatedAt && !localData.createdAt
                  ? { ...localData, createdAt: remoteCreatedAt }
                  : localData;
              finalMonths[mKey] = preservedLocal;
              if (!pendingMonthKeys.has(mKey)) {
                const [yStr, moStr] = mKey.split('-');
                const parsedY = parseInt(yStr, 10);
                const parsedM = parseInt(moStr, 10) - 1;
                const mYear = !isNaN(parsedY) ? parsedY : new Date().getFullYear();
                const mMonth = !isNaN(parsedM) ? parsedM : new Date().getMonth();
                enqueuePendingMonth(userId, mKey, mYear, mMonth, preservedLocal, generateOpId());
              }
            } else if (!hasLocalContent) {
              // El local es solo una plantilla vacía (este dispositivo aún no tenía datos o recién inicia sesión).
              // Adoptar directamente los datos remotos de Google Cloud sin generar falsos conflictos.
              delete conflicts[mKey];
              finalMonths[mKey] = remoteMonth;
            } else {
              // Caso 3B: Difieren sin operación pendiente (cambio huérfano o discrepancia concurrente)
              // 1. No asumir que los datos locales son obsoletos.
              // 2. No sobrescribir silenciosamente los datos locales con los remotos.
              // 3. No sobrescribir automáticamente los datos remotos con los locales.
              // 4. Preservar ambas versiones señalando conflicto.
              conflicts[mKey] = {
                local: localData,
                remote: remoteMonth,
                reason: 'orphan_local_divergence',
                detectedAt: storedConflicts[mKey]?.detectedAt || nowIso,
              };
              // Se preserva localData en el estado activo del usuario para evitar pérdida de datos en pantalla
              finalMonths[mKey] = localData;
            }
          }
        }
      }
    }

    // Final categories: prefer pending local categories if this user modified them offline, otherwise remote
    const finalCategories = hasPendingCategories && localCategories && localCategories.length > 0
      ? (localCategories || []).map(cleanCategory)
      : (remoteCategories && remoteCategories.length > 0) 
        ? remoteCategories 
        : (localCategories && localCategories.length > 0 ? localCategories.map(cleanCategory) : DEFAULT_CATEGORIES.map(c => ({ ...c })));

    if (!remoteCategories && finalCategories.length > 0) {
      if (adapter?.saveCategoriesDoc) {
        await adapter.saveCategoriesDoc(userId, finalCategories);
      } else {
        try {
          await setDoc(catsDocRef, cleanForFirestore({
            userId,
            categories: finalCategories.map(cleanCategory),
            updatedAt: nowIso,
          }));
        } catch (e) {
          console.error('Failed to save categories to Google Firestore:', e);
        }
      }
    }

    // Ensure user profile document exists in Google Firestore
    if (!remoteUserDoc) {
      if (adapter?.saveUserDoc) {
        await adapter.saveUserDoc(userId, { uid: userId });
      } else {
        try {
          await setDoc(userDocRef, cleanForFirestore({
            uid: userId,
            email: userMeta?.email || null,
            displayName: userMeta?.displayName || null,
            photoURL: userMeta?.photoURL || null,
            currency: localBudgetState.currency || 'ARS',
            updatedAt: nowIso,
          }), { merge: true });
        } catch (e) {
          console.error('Failed to create user doc in Google Firestore:', e);
        }
      }
    }

    // Save strictly to this user's isolated local cache
    const budgetSaved = saveBudgetState({
      month: localBudgetState.month,
      year: localBudgetState.year,
      currency: remoteUserDoc?.currency || localBudgetState.currency || 'ARS',
      monthsData: finalMonths,
    }, userId, false);
    if (!budgetSaved) {
      console.warn(`[Sync] Advertencia: Fallo al persistir presupuesto en localStorage`);
    }
    saveGlobalCategories(finalCategories, userId, false);

    // Requisito 3 & H-11: Persistir descriptor de conflictos de manera durable y verificar resultado
    const conflictsSaved = savePendingConflicts(userId, conflicts);
    if (!conflictsSaved && Object.keys(conflicts).length > 0) {
      console.warn(`[Sync] Advertencia: Fallo al persistir ${Object.keys(conflicts).length} conflictos en localStorage`);
    }

    // If there are pending items for this user (including newly enqueued unsynced months), flush queue in background
    const activeQueue = getPendingSyncQueue(userId);
    if (activeQueue.length > 0) {
      setTimeout(() => {
        processPendingSyncQueue(userId).catch(err => {
          console.warn('Initial pending sync flush error:', err);
        });
      }, 500);
    }

    return {
      months: finalMonths,
      categories: finalCategories,
      currency: remoteUserDoc?.currency || localBudgetState.currency,
      language: remoteUserDoc?.language,
      source: 'cloud',
      conflicts: Object.keys(conflicts).length > 0 ? conflicts : undefined,
      storageFailed: !budgetSaved || (!conflictsSaved && Object.keys(conflicts).length > 0),
    };
  }

  // Case B: Completely new user in Cloud OR initial upload pending.
  // Check if this user already has local user data or pending sync items on this device.
  const hasLocalUserData = Boolean(
    localBudgetState.monthsData &&
    Object.keys(localBudgetState.monthsData).length > 0 &&
    Object.values(localBudgetState.monthsData).some(m =>
      (m.variableExpenses && m.variableExpenses.length > 0) ||
      (m.fixedExpenses && m.fixedExpenses.length > 0) ||
      (m.extraIncomes && m.extraIncomes.length > 0) ||
      (m.income && m.income > 0)
    )
  );

  const now = new Date();
  const currentOngoingYear = now.getFullYear();
  const currentOngoingMonth = now.getMonth();
  const currentOngoingKey = getMonthKey(currentOngoingYear, currentOngoingMonth);

  let finalCategories = DEFAULT_CATEGORIES.map(c => ({ ...c }));
  let finalMonths: Record<string, MonthData>;

  if (hasLocalUserData || pendingItems.length > 0) {
    // Preserve local user data that was created on this device (e.g. while offline or pending initial upload)
    finalMonths = localBudgetState.monthsData || { [currentOngoingKey]: createFreshMonthData(finalCategories) };
    if (localBudgetState.monthsData && Object.values(localBudgetState.monthsData)[0]?.categories?.length) {
      finalCategories = Object.values(localBudgetState.monthsData)[0].categories;
    }
  } else {
    // Fresh new user without any existing local data starting at 0
    finalMonths = {
      [currentOngoingKey]: createFreshMonthData(finalCategories),
    };
  }

  try {
    await setDoc(userDocRef, cleanForFirestore({
      uid: userId,
      email: userMeta?.email || null,
      displayName: userMeta?.displayName || null,
      photoURL: userMeta?.photoURL || null,
      currency: localBudgetState.currency || 'ARS',
      updatedAt: nowIso,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${userId}`);
  }

  try {
    await setDoc(catsDocRef, cleanForFirestore({
      userId,
      categories: finalCategories.map(cleanCategory),
      updatedAt: nowIso,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${userId}/categories/global`);
  }

  for (const [mKey, mData] of Object.entries(finalMonths)) {
    const [yStr, moStr] = mKey.split('-');
    const parsedY = parseInt(yStr, 10);
    const parsedM = parseInt(moStr, 10) - 1;
    const mYear = !isNaN(parsedY) ? parsedY : currentOngoingYear;
    const mMonth = !isNaN(parsedM) ? parsedM : currentOngoingMonth;
    try {
      const payload = buildMonthFirestorePayload({
        userId,
        monthKey: mKey,
        year: mYear,
        month: mMonth,
        data: mData,
        updatedAt: nowIso,
        fallbackCategories: finalCategories,
      });
      await setDoc(doc(db, 'users', userId, 'months', mKey), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${userId}/months/${mKey}`);
    }
  }

  if (pendingItems.length > 0) {
    setTimeout(() => {
      processPendingSyncQueue(userId).catch(err => {
        console.warn('Initial pending sync flush error:', err);
      });
    }, 500);
  }

  // Save isolated local cache for this user
  const budgetSaved = saveBudgetState({
    month: currentOngoingMonth,
    year: currentOngoingYear,
    currency: localBudgetState.currency || 'ARS',
    monthsData: finalMonths,
  }, userId, false);
  saveGlobalCategories(finalCategories, userId, false);
  const conflictsSaved = savePendingConflicts(userId, {});

  return {
    months: finalMonths,
    categories: finalCategories,
    currency: localBudgetState.currency || 'ARS',
    source: 'cloud',
    storageFailed: !budgetSaved || !conflictsSaved,
  };
}

/**
 * Wraps an async Firestore promise with a network timeout (default 25s)
 * to prevent hanging indefinitely while allowing full completion over slow mobile networks.
 */
export function withTimeout<T>(promise: Promise<T>, timeoutMs = 25000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout de red (${timeoutMs}ms) al comunicarse con Google Firestore`));
    }, timeoutMs);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * Valida la autorización de lectura y escritura para el recurso de un usuario en Firestore.
 * Todas las cuentas operan con sesión activa de Firebase Authentication (`auth.currentUser`),
 * por lo que se exige sesión activa cuyo `uid` coincida exactamente con el recurso solicitado.
 */
export function verifyUserAuthorization(userId: string): void {
  if (!userId || typeof userId !== 'string' || userId.trim() === '') {
    throw new Error(`Operación no autorizada en Firestore: identificador de usuario inválido (${userId})`);
  }
  if (!auth.currentUser) {
    throw new Error(`Operación no autorizada en Firestore: no hay sesión activa de Firebase Authentication para el recurso (${userId})`);
  }
  if (auth.currentUser.uid !== userId) {
    throw new Error(`Operación no autorizada en Firestore: la sesión de Firebase (${auth.currentUser.uid}) no coincide con el recurso (${userId})`);
  }
}

export function resolveMonthCreatedAtRetryPayload(
  payload: Record<string, any>,
  remoteData: Partial<UserMonthDoc> | undefined
): Record<string, any> | null {
  const remoteCreatedAt = sanitizeMonthCreatedAt(remoteData?.createdAt);
  if (remoteCreatedAt !== undefined) {
    const localCreatedAt = payload.createdAt;
    const alreadySame =
      typeof localCreatedAt === 'string' && typeof remoteCreatedAt === 'string'
        ? localCreatedAt === remoteCreatedAt
        : localCreatedAt instanceof Timestamp &&
          remoteCreatedAt instanceof Timestamp &&
          localCreatedAt.seconds === remoteCreatedAt.seconds &&
          localCreatedAt.nanoseconds === remoteCreatedAt.nanoseconds;
    if (!('createdAt' in payload) || !alreadySame) {
      return { ...payload, createdAt: remoteCreatedAt };
    }
    return null;
  }

  // Server doc has no valid createdAt (missing or null/corrupted legacy value): strip stale client createdAt
  if ('createdAt' in payload) {
    const cleanedRetryPayload = { ...payload };
    delete cleanedRetryPayload.createdAt;
    return cleanedRetryPayload;
  }

  return null;
}

/**
 * Saves a single month data record to Firestore.
 * Automatically sanitizes fixedExpenses and all fields so that omitted due dates
 * NEVER throw "Unsupported field value: undefined" errors to Google Cloud.
 * Uses withTimeout to guard against silent cellular network drops.
 */
export async function saveMonthToFirestore(
  userId: string,
  monthKey: string,
  year: number,
  month: number,
  data: MonthData
): Promise<void> {
  verifyUserAuthorization(userId);
  const path = `users/${userId}/months/${monthKey}`;
  try {
    const [keyYearStr, keyMonthStr] = monthKey.split('-');
    const derivedYear = parseInt(keyYearStr, 10);
    const derivedMonth = parseInt(keyMonthStr, 10) - 1;
    const effectiveYear = !isNaN(derivedYear) ? derivedYear : year;
    const effectiveMonth = !isNaN(derivedMonth) ? derivedMonth : month;

    const monthDocRef = doc(db, 'users', userId, 'months', monthKey);
    const payload = buildMonthFirestorePayload({
      userId,
      monthKey,
      year: effectiveYear,
      month: effectiveMonth,
      data,
    });

    try {
      await withTimeout(setDoc(monthDocRef, payload), 25000);
    } catch (writeError) {
      const errMsg = writeError instanceof Error ? writeError.message : String(writeError);
      const errCode = (writeError as { code?: string })?.code || '';
      const isPermissionError =
        errCode === 'permission-denied' ||
        errCode === 'firestore/permission-denied' ||
        errMsg.includes('Missing or insufficient permissions') ||
        errMsg.includes('permission-denied') ||
        errMsg.includes('PERMISSION_DENIED');

      // Self-heal if remote server doc carries a different/immutable/missing/corrupted `createdAt` vs local state
      if (isPermissionError) {
        let diagnosticPayload = payload;
        let finalError: unknown = writeError;
        let retryAttempted = false;
        let retryErrorCode = '';
        let serverGetErr = '';
        let existingSnap = await withTimeout(getDocFromServer(monthDocRef), 10000).catch((err) => {
          serverGetErr = err instanceof Error ? err.message : String(err);
          return null;
        });
        if (!existingSnap) {
          existingSnap = await withTimeout(getDoc(monthDocRef), 10000).catch(() => null);
        }
        const serverData = existingSnap?.exists()
          ? (existingSnap.data() as Partial<UserMonthDoc> | undefined)
          : undefined;
        if (existingSnap?.exists()) {
          const retryPayload = resolveMonthCreatedAtRetryPayload(payload, serverData);
          if (retryPayload) {
            diagnosticPayload = retryPayload;
            retryAttempted = true;
            try {
              await withTimeout(setDoc(monthDocRef, retryPayload), 25000);
              return;
            } catch (retryError) {
              finalError = retryError;
              retryErrorCode = String((retryError as { code?: unknown })?.code || '');
            }
          }
        }
        const preflight = validateMonthPayloadForFirestoreRules(diagnosticPayload);
        const summarizeItem = (item: unknown) => {
          if (!item || typeof item !== 'object' || Array.isArray(item)) return typeof item;
          const obj = item as Record<string, unknown>;
          return {
            k: Object.keys(obj).sort(),
            idLen: typeof obj.id === 'string' ? obj.id.length : typeof obj.id,
            amtOk: typeof obj.amount === 'number' && Number.isFinite(obj.amount) && obj.amount >= 0,
            dateOk: 'date' in obj ? (typeof obj.date === 'string' && VALID_DATE_ONLY_REGEX.test(obj.date)) : undefined,
            dueOk: 'dueDate' in obj ? `${typeof obj.dueDate}:${String(obj.dueDate)}` : undefined,
            jarOk: 'targetJarNumber' in obj ? `${typeof obj.targetJarNumber}:${String(obj.targetJarNumber)}` : undefined,
          };
        };
        const vArr = Array.isArray(diagnosticPayload.variableExpenses) ? diagnosticPayload.variableExpenses : [];
        const cArr = Array.isArray(diagnosticPayload.categories) ? diagnosticPayload.categories : [];
        const fArr = Array.isArray(diagnosticPayload.fixedExpenses) ? diagnosticPayload.fixedExpenses : [];
        const eArr = Array.isArray(diagnosticPayload.extraIncomes) ? diagnosticPayload.extraIncomes : [];
        const jarLog = diagnosticPayload.lastJarAdjustmentLog as Record<string, unknown> | null | undefined;
        const diagInfo = {
          preflightValid: preflight.valid,
          reasons: preflight.reasons.slice(0, 6),
          counts: {
            c: Array.isArray(diagnosticPayload.categories) ? diagnosticPayload.categories.length : -1,
            f: Array.isArray(diagnosticPayload.fixedExpenses) ? diagnosticPayload.fixedExpenses.length : -1,
            v: Array.isArray(diagnosticPayload.variableExpenses) ? diagnosticPayload.variableExpenses.length : -1,
            e: Array.isArray(diagnosticPayload.extraIncomes) ? diagnosticPayload.extraIncomes.length : -1,
          },
          scalarCheck: {
            year: diagnosticPayload.year,
            month: diagnosticPayload.month,
            incomeOk: typeof diagnosticPayload.income === 'number' && Number.isFinite(diagnosticPayload.income) && diagnosticPayload.income >= 0,
            savingsRate: diagnosticPayload.savingsRate,
            extraDays: diagnosticPayload.extraDaysPosition,
            updatedAtOk: typeof diagnosticPayload.updatedAt === 'string' && ISO_TIMESTAMP_REGEX.test(diagnosticPayload.updatedAt),
          },
          jarAdjMeta:
            diagnosticPayload.jarAdjustments && typeof diagnosticPayload.jarAdjustments === 'object'
              ? Object.entries(diagnosticPayload.jarAdjustments as Record<string, unknown>).map(
                  ([k, v]) => `${k}:${typeof v}:${typeof v === 'number' && Number.isFinite(v)}`
                )
              : typeof diagnosticPayload.jarAdjustments,
          jarLogShape:
            jarLog === null || jarLog === undefined
              ? String(jarLog)
              : typeof jarLog === 'object'
                ? {
                    k: Object.keys(jarLog).sort(),
                    dateOk: 'date' in jarLog ? typeof jarLog.date === 'string' && ISO_TIMESTAMP_REGEX.test(jarLog.date) : 'absent',
                    diffType: typeof jarLog.diff,
                  }
                : typeof jarLog,
          samples: {
            c0: cArr.length > 0 ? summarizeItem(cArr[0]) : null,
            cLast: cArr.length > 1 ? summarizeItem(cArr[cArr.length - 1]) : null,
            f0: fArr.length > 0 ? summarizeItem(fArr[0]) : null,
            fLast: fArr.length > 1 ? summarizeItem(fArr[fArr.length - 1]) : null,
            v0: vArr.length > 0 ? summarizeItem(vArr[0]) : null,
            vLast: vArr.length > 1 ? summarizeItem(vArr[vArr.length - 1]) : null,
            e0: eArr.length > 0 ? summarizeItem(eArr[0]) : null,
          },
          serverSnapOk: existingSnap !== null,
          serverFromCache: Boolean(existingSnap?.metadata?.fromCache),
          serverGetErr: serverGetErr ? serverGetErr.slice(0, 120) : '',
          serverHasDoc: Boolean(existingSnap?.exists()),
          serverUserIdMatch: serverData && 'userId' in serverData ? serverData.userId === userId : 'absent',
          serverMonthKeyMatch: serverData && 'monthKey' in serverData ? serverData.monthKey === monthKey : 'absent',
          serverKeys: serverData ? Object.keys(serverData).sort() : [],
          payloadKeys: Object.keys(diagnosticPayload).sort(),
          serverCreatedAtType: serverData && 'createdAt' in serverData
            ? (serverData.createdAt === null ? 'null' : isFirestoreTimestampLike(serverData.createdAt) ? 'Timestamp' : typeof serverData.createdAt)
            : 'absent',
          payloadCreatedAtType: 'createdAt' in diagnosticPayload
            ? (isFirestoreTimestampLike(diagnosticPayload.createdAt) ? 'Timestamp' : typeof diagnosticPayload.createdAt)
            : 'absent',
          retryAttempted,
          retryErrorCode,
          errCode,
        };
        console.warn('[Firestore Rules Preflight Diagnostic]', { monthKey, ...diagInfo });
        const finalMsg = finalError instanceof Error ? finalError.message : String(finalError);
        const enrichedMsg = finalMsg.includes('diag=')
          ? finalMsg
          : `${finalMsg} | diag=${JSON.stringify(diagInfo)}`;
        throw new Error(enrichedMsg);
      }

      throw writeError;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Saves global categories to Firestore with timeout guard
 */
export async function saveGlobalCategoriesToFirestore(
  userId: string,
  categories: CategoryInfo[]
): Promise<void> {
  verifyUserAuthorization(userId);
  const path = `users/${userId}/categories/global`;
  try {
    const catsRef = doc(db, 'users', userId, 'categories', 'global');
    const payload = cleanForFirestore({
      userId,
      categories: (categories || []).slice(0, MAX_SYNCED_CATEGORIES).map(cleanCategory),
      updatedAt: new Date().toISOString(),
    });
    await withTimeout(setDoc(catsRef, payload), 25000);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Fetches authoritative global categories from Firestore (/users/{userId}/categories/global)
 * Returns CategoryInfo[] if the document exists, or null if it has not been created yet.
 * Re-throws on network/permission errors so callers do not falsely declare 'synced'.
 */
export async function fetchGlobalCategoriesFromFirestore(
  userId: string,
  options?: { fromServer?: boolean }
): Promise<CategoryInfo[] | null> {
  verifyUserAuthorization(userId);
  const path = `users/${userId}/categories/global`;
  const useServerRead =
    options?.fromServer !== false &&
    typeof getDocFromServer === 'function' &&
    (typeof navigator === 'undefined' || navigator.onLine !== false);
  try {
    const catsRef = doc(db, 'users', userId, 'categories', 'global');
    const catsSnap = await withTimeout(
      useServerRead ? getDocFromServer(catsRef) : getDoc(catsRef),
      25000
    );
    if (!catsSnap.exists()) {
      return null;
    }
    const cData = catsSnap.data() as UserCategoriesDoc;
    if (cData && Array.isArray(cData.categories)) {
      return cData.categories.map(normalizeDefaultCategoryLabel);
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function cleanExtraIncomeCategory(cat: CategoryInfo | Record<string, any>): CategoryInfo {
  const src = cat && typeof cat === 'object' ? cat : {};
  const safeId = sanitizeEntityId(src.id, 'cat');
  const normalized = normalizeDefaultExtraIncomeCategoryLabel({
    id: safeId,
    label: safeTruncate(src.label || safeId || 'Categoría', 100),
    color: safeTruncate(src.color || '#0d9488', 32),
    ...(typeof src.isCustom === 'boolean' ? { isCustom: src.isCustom } : {}),
  });
  const item: CategoryInfo = {
    id: safeTruncate(normalized.id, 64),
    label: safeTruncate(normalized.label, 100),
    color: safeTruncate(normalized.color, 32),
  };
  if (typeof src.isCustom === 'boolean') {
    item.isCustom = src.isCustom;
  }
  if (src.badgeBg) {
    item.badgeBg = safeTruncate(src.badgeBg, 64);
  }
  if (src.badgeText) {
    item.badgeText = safeTruncate(src.badgeText, 64);
  }
  return item;
}

/**
 * Saves Extra Income categories to Firestore (/users/{userId}/categories/extraIncomes)
 */
export async function saveExtraIncomeCategoriesToFirestore(
  userId: string,
  categories: CategoryInfo[]
): Promise<void> {
  verifyUserAuthorization(userId);
  const path = `users/${userId}/categories/extraIncomes`;
  try {
    const catsRef = doc(db, 'users', userId, 'categories', 'extraIncomes');
    const payload = cleanForFirestore({
      userId,
      categories: (categories || []).slice(0, MAX_SYNCED_CATEGORIES).map(cleanExtraIncomeCategory),
      updatedAt: new Date().toISOString(),
    });
    await withTimeout(setDoc(catsRef, payload), 25000);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Fetches Extra Income categories from Firestore (/users/{userId}/categories/extraIncomes)
 */
export async function fetchExtraIncomeCategoriesFromFirestore(
  userId: string,
  options?: { fromServer?: boolean }
): Promise<CategoryInfo[] | null> {
  verifyUserAuthorization(userId);
  const path = `users/${userId}/categories/extraIncomes`;
  const useServerRead =
    options?.fromServer !== false &&
    typeof getDocFromServer === 'function' &&
    (typeof navigator === 'undefined' || navigator.onLine !== false);
  try {
    const catsRef = doc(db, 'users', userId, 'categories', 'extraIncomes');
    const catsSnap = await withTimeout(
      useServerRead ? getDocFromServer(catsRef) : getDoc(catsRef),
      25000
    );
    if (!catsSnap.exists()) {
      return null;
    }
    const cData = catsSnap.data() as UserCategoriesDoc;
    if (cData && Array.isArray(cData.categories)) {
      return normalizeDefaultExtraIncomeCategories(cData.categories);
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchUserProfileFromFirestore(
  userId: string,
  options?: { fromServer?: boolean }
): Promise<UserProfileDoc | null> {
  verifyUserAuthorization(userId);
  const path = `users/${userId}`;
  const useServerRead =
    options?.fromServer !== false &&
    typeof getDocFromServer === 'function' &&
    (typeof navigator === 'undefined' || navigator.onLine !== false);
  try {
    const userDocRef = doc(db, 'users', userId);
    const snap = await withTimeout(
      useServerRead ? getDocFromServer(userDocRef) : getDoc(userDocRef),
      25000
    );
    if (!snap.exists()) {
      return null;
    }
    return snap.data() as UserProfileDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Saves user preferences (e.g. currency) to Firestore with timeout guard
 */
export async function saveUserPreferencesToFirestore(
  userId: string,
  preferences: { currency?: CurrencyCode; language?: string }
): Promise<void> {
  verifyUserAuthorization(userId);
  const path = `users/${userId}`;
  try {
    const userDocRef = doc(db, 'users', userId);
    await withTimeout(
      setDoc(userDocRef, cleanForFirestore({
        uid: userId,
        ...preferences,
        updatedAt: new Date().toISOString(),
      }), { merge: true }),
      25000
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// In-flight mutex map to serialize writes per monthKey and prevent race conditions
const inFlightMonthWrites = new Map<string, Promise<void>>();

/**
 * Saves month document to Firestore serialized by monthKey.
 * Guarantees that concurrent writes to the same monthKey execute sequentially,
 * preventing stale promises from overwriting newer updates.
 */
export async function saveMonthToFirestoreSerialized(
  userId: string,
  monthKey: string,
  year: number,
  month: number,
  data: MonthData
): Promise<void> {
  const mutexKey = `${userId}_${monthKey}`;
  const previousWrite = inFlightMonthWrites.get(mutexKey) || Promise.resolve();

  const currentWrite = previousWrite
    .catch(() => {}) // never break serialization chain if previous write failed
    .then(() => saveMonthToFirestore(userId, monthKey, year, month, data));

  inFlightMonthWrites.set(mutexKey, currentWrite);

  try {
    await currentWrite;
  } finally {
    if (inFlightMonthWrites.get(mutexKey) === currentWrite) {
      inFlightMonthWrites.delete(mutexKey);
    }
  }
}

/**
 * 3-way reconciliation function for MonthData.
 * Fuses local changes, remote changes, and common base (if available),
 * strictly respecting tombstones and non-destructively preserving financial fields.
 *
 * POLÍTICA DE RESOLUCIÓN Y ASIMETRÍA DE CONFLICTOS:
 * 1. Si únicamente un extremo modificó un valor respecto a la base (localChanged XOR remoteChanged),
 *    la función es simétrica y adopta la modificación correspondiente.
 * 2. Si ambos extremos modificaron el mismo valor escalar concurrentemente (localChanged AND remoteChanged),
 *    se aplica una política determinista de "Preferencia de Intención Local" (Local-Intent Preference)
 *    para no anular las ediciones directas del usuario en este dispositivo. Esta política es
 *    contextualmente asimétrica cuando se intercambian los roles (local vs remote).
 * 3. Gastos (fijos y variables): se realiza unión por ID. Si el mismo ID existe en ambos lados con
 *    atributos modificados, prevalece la versión local. Si un ID está en tombstones, se excluye.
 *
 * NOTA DE SEGURIDAD: Esta función es PURA en memoria y NO realiza escrituras a Firestore.
 */
export function reconcileMonthData(
  base: MonthData | null | undefined,
  local: MonthData,
  remote: MonthData,
  tombstones?: Set<string> | Map<string, number>
): MonthData {
  const tombstoneMap = tombstones instanceof Map 
    ? tombstones 
    : tombstones instanceof Set 
      ? new Map(Array.from(tombstones).map(id => [id, Date.now()])) 
      : new Map<string, number>();

  // 1. Income: resolución 3-way determinista
  let income = remote.income;
  if (base) {
    const localChanged = local.income !== base.income;
    const remoteChanged = remote.income !== base.income;
    if (localChanged && !remoteChanged) {
      income = local.income;
    } else if (!localChanged && remoteChanged) {
      income = remote.income;
    } else if (localChanged && remoteChanged) {
      // Conflicto concurrente directo: prevalece local por política de intención
      income = local.income;
    } else {
      income = base.income;
    }
  } else {
    income = local.income !== 0 ? local.income : remote.income;
  }

  // 2. Savings rate: resolución 3-way determinista
  let savingsRate = remote.savingsRate;
  if (base) {
    const localChanged = (local.savingsRate ?? 0) !== (base.savingsRate ?? 0);
    const remoteChanged = (remote.savingsRate ?? 0) !== (base.savingsRate ?? 0);
    if (localChanged && !remoteChanged) {
      savingsRate = local.savingsRate;
    } else if (!localChanged && remoteChanged) {
      savingsRate = remote.savingsRate;
    } else if (localChanged && remoteChanged) {
      savingsRate = local.savingsRate;
    } else {
      savingsRate = base.savingsRate ?? 0;
    }
  } else {
    savingsRate = (local.savingsRate ?? 0) > 0 ? local.savingsRate : remote.savingsRate;
  }

  // 3. Extra days position: resolución 3-way determinista
  let extraDaysPosition = remote.extraDaysPosition;
  if (base) {
    const localChanged = local.extraDaysPosition !== base.extraDaysPosition;
    const remoteChanged = remote.extraDaysPosition !== base.extraDaysPosition;
    if (localChanged && !remoteChanged) {
      extraDaysPosition = local.extraDaysPosition;
    } else if (!localChanged && remoteChanged) {
      extraDaysPosition = remote.extraDaysPosition;
    } else if (localChanged && remoteChanged) {
      extraDaysPosition = local.extraDaysPosition;
    } else {
      extraDaysPosition = base.extraDaysPosition;
    }
  }

  // 4. Categories: union by id, preserving custom badges and labels
  const categoryMap = new Map<string, CategoryInfo>();
  (remote.categories || []).forEach(c => categoryMap.set(c.id, { ...c }));
  (local.categories || []).forEach(c => {
    const existing = categoryMap.get(c.id);
    if (!existing) {
      categoryMap.set(c.id, { ...c });
    } else {
      categoryMap.set(c.id, { ...existing, ...c });
    }
  });

  // 5. Fixed Expenses: union by id, excluding active tombstones
  const fixedMap = new Map<string, FixedExpense>();
  (remote.fixedExpenses || []).forEach(f => {
    if (!tombstoneMap.has(f.id)) {
      fixedMap.set(f.id, { ...f });
    }
  });
  (local.fixedExpenses || []).forEach(f => {
    if (!tombstoneMap.has(f.id)) {
      fixedMap.set(f.id, { ...f });
    }
  });

  // 6. Variable Expenses: union by id, excluding active tombstones
  const variableMap = new Map<string, VariableExpense>();
  (remote.variableExpenses || []).forEach(v => {
    if (!tombstoneMap.has(v.id)) {
      variableMap.set(v.id, { ...v });
    }
  });
  (local.variableExpenses || []).forEach(v => {
    if (!tombstoneMap.has(v.id)) {
      variableMap.set(v.id, { ...v });
    }
  });

  // 6b. Extra Incomes: union by id, excluding active tombstones
  const extraIncMap = new Map<string, ExtraIncome>();
  (remote.extraIncomes || []).forEach(ei => {
    if (!tombstoneMap.has(ei.id)) {
      extraIncMap.set(ei.id, { ...ei });
    }
  });
  (local.extraIncomes || []).forEach(ei => {
    if (!tombstoneMap.has(ei.id)) {
      extraIncMap.set(ei.id, { ...ei });
    }
  });

  // 7. Jar Adjustments: merge map entries
  const jarAdjustments = {
    ...(remote.jarAdjustments || {}),
    ...(local.jarAdjustments || {}),
  };

  // 8. Last Jar Adjustment Log: prefer local if present, else remote
  const lastJarAdjustmentLog = local.lastJarAdjustmentLog ?? remote.lastJarAdjustmentLog;
  const createdAt =
    sanitizeMonthCreatedAt(remote.createdAt) ??
    sanitizeMonthCreatedAt(local.createdAt) ??
    sanitizeMonthCreatedAt(base?.createdAt);

  return {
    income,
    savingsRate,
    extraDaysPosition: extraDaysPosition === 'start' ? 'start' : 'end',
    categories: Array.from(categoryMap.values()),
    fixedExpenses: Array.from(fixedMap.values()),
    variableExpenses: Array.from(variableMap.values()),
    extraIncomes: Array.from(extraIncMap.values()),
    jarAdjustments: Object.keys(jarAdjustments).length > 0 ? jarAdjustments : undefined,
    lastJarAdjustmentLog: lastJarAdjustmentLog ?? undefined,
    ...(createdAt ? { createdAt } : {}),
  };
}

export interface ProcessPendingSyncQueueOptions {
  authUser?: { uid: string } | null;
  isSessionValidated?: boolean;
  skipMonthKeys?: Set<string>;
  saveMonthFn?: (
    userId: string,
    monthKey: string,
    year: number,
    month: number,
    data: MonthData
  ) => Promise<void>;
  saveCategoriesFn?: (userId: string, categories: CategoryInfo[]) => Promise<void>;
  saveExtraIncomeCategoriesFn?: (userId: string, categories: CategoryInfo[]) => Promise<void>;
  savePreferencesFn?: (
    userId: string,
    preferences: { currency?: CurrencyCode; language?: string }
  ) => Promise<void>;
}

/**
 * Processes and flushes all pending offline sync items to Google Firestore.
 * Automatically runs when internet connectivity is re-established, on window focus,
 * or upon app launch. Fails closed unless connectivity, matching authenticated UID,
 * and online-validated session state are all confirmed.
 */
export async function processPendingSyncQueue(
  userId: string,
  options?: ProcessPendingSyncQueueOptions
): Promise<{ syncedCount: number; remainingCount: number }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const q = getPendingSyncQueue(userId);
    return { syncedCount: 0, remainingCount: q.length };
  }

  const activeAuthUser = options?.authUser !== undefined ? options.authUser : auth.currentUser;
  if (!userId || typeof userId !== 'string' || !activeAuthUser || activeAuthUser.uid !== userId) {
    const q = getPendingSyncQueue(userId);
    return { syncedCount: 0, remainingCount: q.length };
  }

  const sessionValidated =
    options?.isSessionValidated !== undefined
      ? options.isSessionValidated
      : isSyncSessionValidatedForUser(userId);
  if (!sessionValidated) {
    const q = getPendingSyncQueue(userId);
    return { syncedCount: 0, remainingCount: q.length };
  }

  const queue = getPendingSyncQueue(userId);
  if (queue.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  const saveMonthFn = options?.saveMonthFn ?? saveMonthToFirestoreSerialized;
  const saveCategoriesFn = options?.saveCategoriesFn ?? saveGlobalCategoriesToFirestore;
  const saveExtraIncomeCategoriesFn = options?.saveExtraIncomeCategoriesFn ?? saveExtraIncomeCategoriesToFirestore;
  const savePreferencesFn = options?.savePreferencesFn ?? saveUserPreferencesToFirestore;

  let synced = 0;
  for (const item of queue) {
    try {
      // Re-verify that item is still in the pending queue (not removed or updated by subsequent user action)
      const currentQueue = getPendingSyncQueue(userId);
      const currentItem = currentQueue.find(q => q.id === item.id);
      if (!currentItem) continue;

      if (
        currentItem.type === 'month' &&
        currentItem.monthKey &&
        options?.skipMonthKeys?.has(currentItem.monthKey)
      ) {
        continue;
      }

      const itemOpId = currentItem.opId;

      if (currentItem.type === 'month' && currentItem.monthKey && currentItem.data && typeof currentItem.year === 'number' && typeof currentItem.month === 'number') {
        await saveMonthFn(currentItem.userId, currentItem.monthKey, currentItem.year, currentItem.month, currentItem.data);
        const removed = removePendingSyncItemIfMatch(currentItem.id, itemOpId);
        if (removed) {
          synced++;
        }
      } else if (currentItem.type === 'categories' && currentItem.categories) {
        await saveCategoriesFn(currentItem.userId, currentItem.categories);
        const removed = removePendingSyncItemIfMatch(currentItem.id, itemOpId);
        if (removed) {
          synced++;
        }
      } else if (currentItem.type === 'extraIncomeCategories' && currentItem.categories) {
        await saveExtraIncomeCategoriesFn(currentItem.userId, currentItem.categories);
        const removed = removePendingSyncItemIfMatch(currentItem.id, itemOpId);
        if (removed) {
          synced++;
        }
      } else if (currentItem.type === 'preferences' && currentItem.preferences) {
        await savePreferencesFn(currentItem.userId, currentItem.preferences);
        const removed = removePendingSyncItemIfMatch(currentItem.id, itemOpId);
        if (removed) {
          synced++;
        }
      }
    } catch (err) {
      console.warn(`[SyncQueue] Interrupted while uploading pending item ${item.id}:`, err);
      // Stop on network failure to avoid hammer; remaining items stay in queue
      break;
    }
  }

  const remaining = getPendingSyncQueue(userId).length;
  return { syncedCount: synced, remainingCount: remaining };
}

/**
 * Processes a Firestore QuerySnapshot for user months and forwards to onMonthsUpdate.
 * Transmits (monthsMap, hasPendingWrites, fromCache) in that exact order without simulated values.
 */
export function handleUserMonthsSnapshot(
  snapshot: {
    metadata: { hasPendingWrites: boolean; fromCache: boolean };
    forEach: (cb: (docSnap: { data: () => any }) => void) => void;
  },
  onMonthsUpdate: (months: Record<string, MonthData>, hasPendingWrites: boolean, fromCache: boolean) => void
): void {
  const hasPendingWrites = Boolean(snapshot.metadata.hasPendingWrites);
  const fromCache = Boolean(snapshot.metadata.fromCache);
  const monthsMap: Record<string, MonthData> = {};
  snapshot.forEach((docSnap) => {
    const d = docSnap.data() as UserMonthDoc;
    if (d && d.monthKey) {
      const remoteCreatedAt = sanitizeMonthCreatedAt(d.createdAt);
      monthsMap[d.monthKey] = {
        income: toSafeNonNegativeNumber(d.income),
        savingsRate: Math.min(100, toSafeNonNegativeNumber(d.savingsRate)),
        extraDaysPosition: d.extraDaysPosition === 'start' ? 'start' : 'end',
        categories: parseCategories(d.categories),
        fixedExpenses: parseFixedExpenses(d.fixedExpenses),
        variableExpenses: parseVariableExpenses(d.variableExpenses),
        extraIncomes: parseExtraIncomes(d.extraIncomes),
        jarAdjustments: sanitizeJarAdjustments(d.jarAdjustments),
        lastJarAdjustmentLog: d.lastJarAdjustmentLog ? (cleanJarAdjustmentLog(d.lastJarAdjustmentLog) ?? undefined) : undefined,
        ...(remoteCreatedAt ? { createdAt: remoteCreatedAt } : {}),
      };
    }
  });
  onMonthsUpdate(monthsMap, hasPendingWrites, fromCache);
}

/**
 * Sets up real-time listener for user months collection.
 * Triggers callback whenever any month is modified on another device.
 * Transmits monthsMap, hasPendingWrites, and fromCache.
 */
export function subscribeToUserMonths(
  userId: string,
  onMonthsUpdate: (months: Record<string, MonthData>, hasPendingWrites: boolean, fromCache: boolean) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const colPath = `users/${userId}/months`;
  const monthsColRef = collection(db, 'users', userId, 'months');

  return onSnapshot(
    monthsColRef,
    { includeMetadataChanges: true },
    (snapshot) => {
      handleUserMonthsSnapshot(snapshot, onMonthsUpdate);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, colPath);
      if (onError) {
        onError(error);
      }
    }
  );
}

/**
 * Sets up real-time listener for global categories.
 * Correctly transmits empty category lists ([]) as valid updates.
 */
/**
 * Processes a Firestore DocumentSnapshot for global categories and forwards to onCategoriesUpdate.
 * Transmits (categories, fromCache).
 * Strictly preserves the distinction between nonexistent document and existing document with empty categories list [].
 */
export function handleGlobalCategoriesSnapshot(
  docSnap: {
    exists: () => boolean;
    data: () => any;
    metadata: { fromCache: boolean };
  },
  onCategoriesUpdate: (categories: CategoryInfo[], fromCache: boolean) => void
): void {
  const fromCache = Boolean(docSnap.metadata.fromCache);
  if (docSnap.exists()) {
    const data = docSnap.data() as UserCategoriesDoc;
    if (data && Array.isArray(data.categories)) {
      onCategoriesUpdate(data.categories.map(normalizeDefaultCategoryLabel), fromCache);
    }
  }
}

/**
 * Sets up real-time listener for global categories.
 * Correctly transmits empty category lists ([]) as valid updates.
 */
export function subscribeToGlobalCategories(
  userId: string,
  onCategoriesUpdate: (categories: CategoryInfo[], fromCache: boolean) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const path = `users/${userId}/categories/global`;
  const docRef = doc(db, 'users', userId, 'categories', 'global');

  return onSnapshot(
    docRef,
    { includeMetadataChanges: true },
    (docSnap) => {
      handleGlobalCategoriesSnapshot(docSnap, onCategoriesUpdate);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.GET, path);
      if (onError) {
        onError(error);
      }
    }
  );
}

/**
 * Processes a Firestore DocumentSnapshot for extra income categories (/users/{userId}/categories/extraIncomes).
 */
export function handleExtraIncomeCategoriesSnapshot(
  docSnap: {
    exists: () => boolean;
    data: () => any;
    metadata: { fromCache: boolean };
  },
  onCategoriesUpdate: (categories: CategoryInfo[], fromCache: boolean) => void
): void {
  const fromCache = Boolean(docSnap.metadata.fromCache);
  if (docSnap.exists()) {
    const data = docSnap.data() as UserCategoriesDoc;
    if (data && Array.isArray(data.categories)) {
      onCategoriesUpdate(normalizeDefaultExtraIncomeCategories(data.categories), fromCache);
    }
  }
}

/**
 * Sets up real-time listener for Extra Income categories (/users/{userId}/categories/extraIncomes).
 */
export function subscribeToExtraIncomeCategories(
  userId: string,
  onCategoriesUpdate: (categories: CategoryInfo[], fromCache: boolean) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const path = `users/${userId}/categories/extraIncomes`;
  const docRef = doc(db, 'users', userId, 'categories', 'extraIncomes');

  return onSnapshot(
    docRef,
    { includeMetadataChanges: true },
    (docSnap) => {
      handleExtraIncomeCategoriesSnapshot(docSnap, onCategoriesUpdate);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.GET, path);
      if (onError) {
        onError(error);
      }
    }
  );
}

/**
 * Sets up real-time listener for user profile settings (currency, language)
 */
export function subscribeToUserProfile(
  userId: string,
  onProfileUpdate: (profile: UserProfileDoc) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const path = `users/${userId}`;
  const docRef = doc(db, 'users', userId);

  return onSnapshot(
    docRef,
    (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as UserProfileDoc;
        onProfileUpdate(data);
      }
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.GET, path);
      if (onError) {
        onError(error);
      }
    }
  );
}
