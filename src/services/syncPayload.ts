import { Timestamp } from 'firebase/firestore';
import {
  MonthData,
  MonthTimestamp,
  CategoryInfo,
  FixedExpense,
  VariableExpense,
  ExtraIncome,
  ExtraIncomeImpactTarget,
} from '../types/budget';
import {
  CURRENCIES,
  DEFAULT_CATEGORIES,
  normalizeDefaultCategoryLabel,
} from '../utils/currency';
import { normalizeIsoDateToMonthBounds } from '../utils/calendar';
import type { UserMonthDoc } from './budgetSyncService';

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
export const ISO_TIMESTAMP_REGEX =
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

export function safeTruncate(value: unknown, maxLen: number): string {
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

export function sanitizeEntityId(rawId: unknown, prefix: string): string {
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

export const VALID_DATE_ONLY_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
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
