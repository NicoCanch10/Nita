import {
  MonthData,
  CategoryInfo,
  CurrencyCode,
  FixedExpense,
  VariableExpense,
  ExtraIncome,
  ExtraIncomeImpactTarget,
} from '../types/budget';
import {
  loadBudgetState,
  loadGlobalCategories,
  saveBudgetState,
  saveGlobalCategories,
  getPendingSyncQueue,
  removePendingMonthFromQueue,
  hasRealUserContent,
  mergeMonthData,
  recoverLocalDataSources,
  areCategoryListsEqual,
} from '../utils/storage';
import {
  MonthConflictInfo,
  getPendingConflicts,
  savePendingConflicts,
  clearPendingConflict,
} from './syncConflicts';
import {
  parseCategories,
  parseFixedExpenses,
  parseVariableExpenses,
  parseExtraIncomes,
  sanitizeJarAdjustments,
  cleanJarAdjustmentLog,
  sanitizeMonthCreatedAt,
  cleanFixedExpense,
  cleanVariableExpense,
  cleanExtraIncome,
  cleanCategory,
  toSafeNonNegativeNumber,
} from './syncPayload';
import type { SyncResult } from './budgetSyncService';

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

