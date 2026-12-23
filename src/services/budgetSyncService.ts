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

import {
  MonthConflictInfo,
  USER_CONFLICTS_STORAGE_KEY_PREFIX,
  getUserConflictsKey,
  getPendingConflicts,
  savePendingConflicts,
  clearPendingConflict,
} from './syncConflicts';
import {
  isFirestoreTimestampLike,
  cleanForFirestore,
  toSafeNonNegativeNumber,
  MAX_SYNCED_CATEGORIES,
  ISO_TIMESTAMP_REGEX,
  VALID_DATE_ONLY_REGEX,
  safeTruncate,
  sanitizeEntityId,
  sanitizeJarAdjustments,
  sanitizeMonthTimestamp,
  sanitizeMonthCreatedAt,
  cleanJarAdjustmentLog,
  cleanFixedExpense,
  cleanVariableExpense,
  cleanExtraIncome,
  cleanCategory,
  validateMonthPayloadForFirestoreRules,
  buildMonthFirestorePayload,
  parseFixedExpenses,
  parseVariableExpenses,
  parseExtraIncomes,
  parseCategories,
} from './syncPayload';
import {
  areMonthDataEqual,
  MergeQueuedMonthParams,
  mergeQueuedMonthWithRemote,
  ReconcileManualSyncMonthsParams,
  ReconcileManualSyncMonthsResult,
  reconcileManualSyncMonths,
  processRemoteMonthsSnapshot,
} from './syncReconcile';

export {
  USER_CONFLICTS_STORAGE_KEY_PREFIX,
  getUserConflictsKey,
  getPendingConflicts,
  savePendingConflicts,
  clearPendingConflict,
  isFirestoreTimestampLike,
  cleanForFirestore,
  toSafeNonNegativeNumber,
  MAX_SYNCED_CATEGORIES,
  sanitizeJarAdjustments,
  sanitizeMonthTimestamp,
  sanitizeMonthCreatedAt,
  cleanJarAdjustmentLog,
  cleanFixedExpense,
  cleanVariableExpense,
  cleanExtraIncome,
  cleanCategory,
  validateMonthPayloadForFirestoreRules,
  buildMonthFirestorePayload,
  parseFixedExpenses,
  parseVariableExpenses,
  parseExtraIncomes,
  parseCategories,
  areMonthDataEqual,
  mergeQueuedMonthWithRemote,
  reconcileManualSyncMonths,
  processRemoteMonthsSnapshot,
};
export type {
  MonthConflictInfo,
  MergeQueuedMonthParams,
  ReconcileManualSyncMonthsParams,
  ReconcileManualSyncMonthsResult,
};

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
 * Wraps an async Firestore promise with a network timeout (default 25s)
 * to prevent hanging indefinitely while allowing full completion over slow mobile networks.
 */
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
