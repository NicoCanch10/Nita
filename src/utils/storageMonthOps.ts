import {
  MonthData,
  MonthTimestamp,
  FixedExpense,
  VariableExpense,
  ExtraIncome,
  CategoryInfo,
} from '../types/budget';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_EXTRA_INCOME_CATEGORIES,
  normalizeDefaultCategories,
  normalizeDefaultCategoryLabel,
  normalizeDefaultExtraIncomeCategories,
} from './currency';
import {
  LEGACY_STORAGE_KEY,
  GUEST_STORAGE_KEY,
  getUserStorageKey,
  createFreshMonthData,
  loadGlobalCategories,
  getPendingSyncQueue,
} from './storage';

/**
 * Detects whether a MonthData record contains genuine user-entered content
 * (positive income, expenses with amount/description, paid status, or jar adjustments).
 * Returns false for blank/template months initialized with 0s.
 */
export function hasRealUserContent(data?: MonthData | null): boolean {
  if (!data) return false;
  if (Number(data.income) > 0) return true;
  if (data.variableExpenses && data.variableExpenses.length > 0) {
    if (data.variableExpenses.some(v => Number(v.amount) > 0 || (v.description && v.description.trim().length > 0))) {
      return true;
    }
  }
  if (data.extraIncomes && data.extraIncomes.length > 0) {
    if (data.extraIncomes.some(ei => Number(ei.amount) > 0 || (ei.description && ei.description.trim().length > 0))) {
      return true;
    }
  }
  if (data.fixedExpenses && data.fixedExpenses.length > 0) {
    if (data.fixedExpenses.some(f => Number(f.amount) > 0 || f.isPaid || (f.notes && f.notes.trim().length > 0))) {
      return true;
    }
    const defaultIds = new Set(['f_rent', 'f_electricity', 'f_water', 'f_internet', 'f_gas', 'f_phone', 'f_insurance', 'f_other']);
    if (data.fixedExpenses.some(f => !defaultIds.has(f.id))) {
      return true;
    }
  }
  if (data.jarAdjustments && Object.values(data.jarAdjustments).some(v => Number(v) !== 0)) {
    return true;
  }
  return false;
}

/**
 * Intelligently fuses two MonthData objects without loss:
 * - Unites fixed expenses by ID (preferring paid status, non-zero amount, and modified values)
 * - Unites variable expenses by ID (preserving every unique expense from both devices)
 * - Retains active income and savings rate
 * - Merges categories and jar adjustments
 */
export function mergeMonthData(target?: MonthData | null, source?: MonthData | null): MonthData {
  if (!target && !source) return createFreshMonthData();
  if (!target) return source!;
  if (!source) return target;

  const income = Number(target.income) > 0 ? Number(target.income) : (Number(source.income) || 0);
  const savingsRate = Number(target.savingsRate) > 0 ? Number(target.savingsRate) : (Number(source.savingsRate) || 0);
  const extraDaysPosition = target.extraDaysPosition || source.extraDaysPosition || 'end';

  // Fixed expenses: union by ID with non-destructive attribute merge
  const fixedMap = new Map<string, FixedExpense>();
  (source.fixedExpenses || []).forEach(f => {
    if (f && f.id) fixedMap.set(f.id, { ...f });
  });
  (target.fixedExpenses || []).forEach(f => {
    if (f && f.id) {
      const existing = fixedMap.get(f.id);
      if (!existing) {
        fixedMap.set(f.id, { ...f });
      } else {
        fixedMap.set(f.id, {
          ...existing,
          ...f,
          name: f.name?.trim() ? f.name : existing.name,
          amount: Number(f.amount) > 0 ? Number(f.amount) : existing.amount,
          category: f.category || existing.category,
          isPaid: Boolean(f.isPaid || existing.isPaid),
          dueDate: f.dueDate ?? existing.dueDate,
          notes: f.notes || existing.notes,
        });
      }
    }
  });

  // Variable expenses: union by ID preserving all unique entries
  const varMap = new Map<string, VariableExpense>();
  (source.variableExpenses || []).forEach(v => {
    if (v && v.id) varMap.set(v.id, { ...v });
  });
  (target.variableExpenses || []).forEach(v => {
    if (v && v.id) {
      const existing = varMap.get(v.id);
      if (!existing) {
        varMap.set(v.id, { ...v });
      } else {
        varMap.set(v.id, {
          ...existing,
          ...v,
          description: v.description?.trim() ? v.description : existing.description,
          amount: Number(v.amount) > 0 ? Number(v.amount) : existing.amount,
          category: v.category || existing.category,
        });
      }
    }
  });

  // Extra incomes: union by ID preserving all unique entries
  const extraIncMap = new Map<string, ExtraIncome>();
  (source.extraIncomes || []).forEach(ei => {
    if (ei && ei.id) extraIncMap.set(ei.id, { ...ei });
  });
  (target.extraIncomes || []).forEach(ei => {
    if (ei && ei.id) {
      const existing = extraIncMap.get(ei.id);
      if (!existing) {
        extraIncMap.set(ei.id, { ...ei });
      } else {
        extraIncMap.set(ei.id, {
          ...existing,
          ...ei,
          description: ei.description?.trim() ? ei.description : existing.description,
          amount: Number(ei.amount) > 0 ? Number(ei.amount) : existing.amount,
          category: ei.category || existing.category,
          impactTarget: ei.impactTarget || existing.impactTarget,
        });
      }
    }
  });

  // Categories: union by ID
  const catMap = new Map<string, CategoryInfo>();
  (source.categories || []).forEach(c => {
    if (c && c.id) catMap.set(c.id, { ...c });
  });
  (target.categories || []).forEach(c => {
    if (c && c.id) catMap.set(c.id, { ...c });
  });

  const jarAdjustments = {
    ...(source.jarAdjustments || {}),
    ...(target.jarAdjustments || {}),
  };

  const lastJarAdjustmentLog = target.lastJarAdjustmentLog ?? source.lastJarAdjustmentLog;
  const pickCreatedAt = (val: unknown): MonthTimestamp | undefined => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      const isoRegex =
        /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,9})?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)?)?$/;
      return trimmed.length >= 10 && trimmed.length <= 50 && isoRegex.test(trimmed) ? trimmed : undefined;
    }
    if (
      val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      typeof (val as { seconds?: unknown }).seconds === 'number' &&
      Number.isFinite((val as { seconds: number }).seconds) &&
      typeof (val as { nanoseconds?: unknown }).nanoseconds === 'number' &&
      Number.isFinite((val as { nanoseconds: number }).nanoseconds)
    ) {
      return val as MonthTimestamp;
    }
    return undefined;
  };

  const createdAtCandidate = pickCreatedAt(target.createdAt) ?? pickCreatedAt(source.createdAt);

  return {
    income,
    savingsRate,
    extraDaysPosition,
    categories: Array.from(catMap.values()),
    fixedExpenses: Array.from(fixedMap.values()),
    variableExpenses: Array.from(varMap.values()),
    extraIncomes: Array.from(extraIncMap.values()),
    jarAdjustments: Object.keys(jarAdjustments).length > 0 ? jarAdjustments : undefined,
    lastJarAdjustmentLog: lastJarAdjustmentLog ?? undefined,
    ...(createdAtCandidate ? { createdAt: createdAtCandidate } : {}),
  };
}

/**
 * Builds the copied month state from the previous month using globalCategories as
 * authoritative (to avoid resurrecting deleted categories) and re-maps orphaned
 * fixed expense categories to a valid category.
 */
export function buildCopiedMonthFromPrevious(params: {
  currentMonth: MonthData;
  previousMonth: MonthData;
  globalCategories: CategoryInfo[];
  targetDaysInMonth: number;
  extraIncomeCategories?: CategoryInfo[];
  targetYear?: number;
  targetMonth?: number;
}): MonthData {
  const {
    currentMonth,
    previousMonth,
    globalCategories,
    targetDaysInMonth,
    extraIncomeCategories,
    targetYear,
    targetMonth,
  } = params;
  const authoritativeSource =
    Array.isArray(globalCategories) && globalCategories.length > 0
      ? globalCategories
      : previousMonth.categories || [];
  const categoriesMap = new Map<string, CategoryInfo>();
  authoritativeSource.forEach(c => {
    if (c?.id) categoriesMap.set(c.id, { ...c });
  });
  const targetCategories = normalizeDefaultCategories(Array.from(categoriesMap.values()));
  const validCategoryIds = new Set(targetCategories.map(c => c.id));
  const fallbackCategory = validCategoryIds.has('other')
    ? 'other'
    : (targetCategories[0]?.id || 'other');

  const validExtraCategoryPool = normalizeDefaultExtraIncomeCategories(
    Array.isArray(extraIncomeCategories) && extraIncomeCategories.length > 0
      ? extraIncomeCategories
      : DEFAULT_EXTRA_INCOME_CATEGORIES
  );
  const validExtraCategoryIds = new Set(validExtraCategoryPool.map(c => c.id));
  const fallbackExtraCategory = validExtraCategoryIds.has('extra_interest')
    ? 'extra_interest'
    : (validExtraCategoryPool[0]?.id || 'extra_interest');

  const nowTs = Date.now();

  const copiedExtraIncomes: ExtraIncome[] = (previousMonth.extraIncomes || []).map((ei, idx) => {
    const safeAmount =
      Number.isFinite(Number(ei.amount)) && Number(ei.amount) >= 0 ? Number(ei.amount) : 0;
    const impactTarget = ei.impactTarget === 'income' ? 'income' : 'jar';

    let day = 1;
    let fallbackYear = new Date().getFullYear();
    let fallbackMonth = new Date().getMonth();
    if (typeof ei.date === 'string') {
      const parts = ei.date.split('-').map(Number);
      if (parts.length === 3) {
        if (Number.isFinite(parts[0]) && parts[0] >= 1900) fallbackYear = parts[0];
        if (Number.isFinite(parts[1]) && parts[1] >= 1 && parts[1] <= 12) fallbackMonth = parts[1] - 1;
        if (Number.isFinite(parts[2]) && parts[2] >= 1) day = parts[2];
      }
    }
    const resolvedYear =
      typeof targetYear === 'number' && Number.isFinite(targetYear) ? targetYear : fallbackYear;
    const resolvedMonth =
      typeof targetMonth === 'number' && Number.isFinite(targetMonth) ? targetMonth : fallbackMonth;
    const clampedDay = Math.min(Math.max(1, day), targetDaysInMonth);
    const copiedDate = `${resolvedYear}-${String(resolvedMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;

    const rawJarNum = Number(ei.targetJarNumber);
    const hasExtraDaysInTarget = targetDaysInMonth > 28;
    const preservedTargetJar =
      impactTarget === 'jar' &&
      Number.isInteger(rawJarNum) &&
      rawJarNum >= 1 &&
      rawJarNum <= 5 &&
      (rawJarNum !== 1 || hasExtraDaysInTarget)
        ? rawJarNum
        : undefined;

    const copiedItem: ExtraIncome = {
      ...ei,
      id: `ei_${nowTs}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      amount: safeAmount,
      impactTarget,
      category:
        ei.category && validExtraCategoryIds.has(ei.category)
          ? ei.category
          : fallbackExtraCategory,
      date: copiedDate,
    };
    if (preservedTargetJar !== undefined) {
      copiedItem.targetJarNumber = preservedTargetJar;
    } else {
      delete copiedItem.targetJarNumber;
    }
    return copiedItem;
  });

  const copiedIncomeTotal = copiedExtraIncomes.reduce(
    (sum, ei) => sum + (ei.impactTarget === 'income' ? ei.amount : 0),
    0
  );

  return {
    ...currentMonth,
    income: copiedIncomeTotal,
    savingsRate: previousMonth.savingsRate ?? 0,
    extraDaysPosition: previousMonth.extraDaysPosition,
    categories: targetCategories,
    fixedExpenses: (previousMonth.fixedExpenses || []).map((f, idx) => ({
      ...f,
      id: `f_${nowTs}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      category: f.category && validCategoryIds.has(f.category) ? f.category : fallbackCategory,
      dueDate:
        typeof f.dueDate === 'number'
          ? Math.min(Math.max(1, f.dueDate), targetDaysInMonth)
          : f.dueDate,
      isPaid: false,
    })),
    extraIncomes: copiedExtraIncomes,
    jarAdjustments: undefined,
    lastJarAdjustmentLog: undefined,
  };
}

export function buildResetMonthData(currentMonth?: MonthData | null): MonthData {
  const baseCategories = normalizeDefaultCategories(
    Array.isArray(currentMonth?.categories) && currentMonth.categories.length > 0
      ? currentMonth.categories
      : DEFAULT_CATEGORIES
  );

  return {
    income: 0,
    savingsRate: 0,
    extraDaysPosition: currentMonth?.extraDaysPosition === 'start' ? 'start' : 'end',
    categories: baseCategories.map(c => ({ ...c })),
    fixedExpenses: [],
    variableExpenses: [],
    extraIncomes: [],
    jarAdjustments: {},
    lastJarAdjustmentLog: undefined,
    ...(currentMonth?.createdAt !== undefined ? { createdAt: currentMonth.createdAt } : {}),
  };
}

/**
 * Scans strictly user-isolated persistent local storage keys (user cache, user sync queue, user conflicts)
 * to recover any expenses or income entered by this specific authenticated user on this device.
 * NEVER imports guest storage or legacy unassigned data automatically.
 */
export function recoverLocalDataSources(userId?: string | null): Record<string, MonthData> {
  const recovered: Record<string, MonthData> = {};
  if (!userId || typeof localStorage === 'undefined') return recovered;

  const tryMergeCandidate = (candidateMap?: Record<string, MonthData> | null) => {
    if (!candidateMap || typeof candidateMap !== 'object') return;
    for (const [mKey, mData] of Object.entries(candidateMap)) {
      if (mData && typeof mData === 'object') {
        const hasContent = (Number(mData.income) > 0) ||
          (Array.isArray(mData.fixedExpenses) && mData.fixedExpenses.length > 0) ||
          (Array.isArray(mData.variableExpenses) && mData.variableExpenses.length > 0) ||
          (Array.isArray(mData.extraIncomes) && mData.extraIncomes.length > 0);
        if (hasContent) {
          recovered[mKey] = recovered[mKey] ? mergeMonthData(recovered[mKey], mData) : mData;
        }
      }
    }
  };

  try {
    // 1. Current user isolated cache
    const userRaw = localStorage.getItem(getUserStorageKey(userId));
    if (userRaw) {
      const parsed = JSON.parse(userRaw);
      tryMergeCandidate(parsed?.monthsData);
    }

    // 2. Pending sync queue items strictly matching this userId
    const queue = getPendingSyncQueue(userId);
    for (const item of queue) {
      if (item.userId === userId && item.type === 'month' && item.monthKey && item.data) {
        tryMergeCandidate({ [item.monthKey]: item.data });
      }
    }

    // 3. Persisted conflicts descriptor strictly for this userId
    const conflictsRaw = localStorage.getItem(`nita_user_conflicts_${userId}`);
    if (conflictsRaw) {
      const parsed = JSON.parse(conflictsRaw);
      if (parsed && typeof parsed === 'object') {
        for (const [mKey, c] of Object.entries(parsed as Record<string, any>)) {
          if (c?.local) tryMergeCandidate({ [mKey]: c.local });
          if (c?.remote) tryMergeCandidate({ [mKey]: c.remote });
        }
      }
    }
  } catch (e) {
    console.warn('[Storage] Error during isolated user recovery:', e);
  }

  return recovered;
}


