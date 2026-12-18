/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  FixedExpense, 
  VariableExpense, 
  ExtraIncome,
  ExtraIncomeImpactTarget,
  CurrencyCode, 
  CategoryInfo, 
  ExtraDaysPosition, 
  MonthData, 
  BudgetState,
  getMonthKey 
} from './types/budget';
import { 
  getDaysInMonth, 
  calculateMonthDistribution, 
  calculateFiveJars, 
  computeTotalMonthlyIncome,
  recalculateMonthFixedExpensesWithJarProtection,
  recalculateMonthIncomeChangeWithJarProtection,
  hasOverbudgetJarAdjustments,
  clearOverbudgetJarAdjustments,
  revertCrossMonthOverbudgetTransfer,
  resolveOverbudgetJarAdjustmentLog,
  getCurrentDayIfActive, 
  normalizeIsoDateToMonthBounds,
  MONTH_NAMES_ES 
} from './utils/calendar';
import { 
  loadBudgetState, 
  saveBudgetState, 
  createFreshMonthData, 
  loadGlobalCategories,
  saveGlobalCategories,
  loadExtraIncomeCategories,
  saveExtraIncomeCategories,
  verifyExtraIncomeCategoriesPersisted,
  enqueuePendingMonth,
  enqueuePendingCategories,
  enqueuePendingExtraIncomeCategories,
  enqueuePendingPreferences,
  removePendingMonthFromQueue,
  removePendingSyncItemIfMatch,
  removePendingSyncItemUnconditionally,
  generateOpId,
  hasPendingSync,
  getPendingSyncQueue,
  buildCopiedMonthFromPrevious,
  buildResetMonthData,
  recoverLocalDataSources,
  hasRealUserContent,
  resolveStorageKeys,
  areCategoryListsEqual,
  loadDeletionTombstones,
  saveDeletionTombstones
} from './utils/storage';
import { useTheme } from './hooks/useTheme';
import { usePWAUpdate } from './hooks/usePWAUpdate';
import { Header } from './components/Header';
import { MetricCards } from './components/MetricCards';
import { FiveJarsSection } from './components/FiveJarsSection';
import { FixedExpensesSection } from './components/FixedExpensesSection';
import { DailyExpensesSection } from './components/DailyExpensesSection';
import { ExtraIncomesSection } from './components/ExtraIncomesSection';
import { DueAlertBanner } from './components/DueAlertBanner';
import { OnboardingModal } from './components/OnboardingModal';
import { JarIcon } from './components/JarIcon';
import { DueDateAlertSettings, loadAlertSettings } from './utils/notifications';
import {
  loadSelectedLanguage,
  saveSelectedLanguage,
  getTranslations,
  getSyllableHyphenationLocale,
} from './utils/languages';
import { formatCurrency } from './utils/currency';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthScreen } from './components/AuthScreen';
import { auth } from './lib/firebase';
import {
  LocalPersistenceController,
  confirmServerInitialSyncPersistence,
  applyPostInitMonthsPersistence,
  applyRemoteGlobalCategoriesPersistence,
  shouldWaitForInitialOnlineSync,
  finalizeManualSyncStatus
} from './utils/persistenceController';
import { 
  MAX_SYNCED_CATEGORIES,
  saveMonthToFirestoreSerialized,
  saveGlobalCategoriesToFirestore,
  saveExtraIncomeCategoriesToFirestore,
  saveUserPreferencesToFirestore,
  fetchMonthsFromFirestore,
  fetchGlobalCategoriesFromFirestore,
  fetchExtraIncomeCategoriesFromFirestore,
  fetchUserProfileFromFirestore,
  subscribeToUserMonths,
  subscribeToGlobalCategories,
  subscribeToExtraIncomeCategories,
  subscribeToUserProfile,
  processPendingSyncQueue,
  getPendingConflicts,
  savePendingConflicts,
  clearPendingConflict,
  processRemoteMonthsSnapshot,
  mergeQueuedMonthWithRemote,
  reconcileManualSyncMonths,
  areMonthDataEqual,
  MonthConflictInfo
} from './services/budgetSyncService';
import {
  clearPasswordResetParamsFromUrl,
  parsePasswordResetLinkParams,
} from './utils/authResetUrl';
import {
  collectChangedMonthKeys,
  parseMonthKeyParts,
} from './utils/monthCategorySync';
import {
  shouldPullRemoteOnResume,
  shouldFlushOnBackgroundHide,
} from './utils/syncLifecycle';
import { 
  LayoutDashboard, 
  Receipt, 
  ShoppingBag, 
  TrendingUp, 
  Copy, 
  Info,
  Sparkles,
  X,
  Loader2,
  AlertTriangle,
  Cloud,
  Smartphone,
  RotateCcw,
  RefreshCw
} from 'lucide-react';

function MainApp() {
  // Authentication & Multi-user state (supports logged in user & guest mode without account)
  const { user, isGuestMode, isOnline, isOfflineSession, isFirebaseAuthActive, verifySessionStatus } = useAuth();
  const isRemoteSyncRef = useRef(false);
  const isFlushingRef = useRef(false);
  const pullSyncInFlightRef = useRef<Promise<void> | null>(null);
  const lastAuthoritativeServerSyncAtRef = useRef<number>(0);
  const consecutiveSyncFailuresRef = useRef<number>(0);
  const nextSyncRetryAtRef = useRef<number>(0);
  const pendingExpenseIdsRef = useRef<Set<string>>(new Set());
  const pendingFixedIdsRef = useRef<Set<string>>(new Set());
  const pendingExtraIncomeIdsRef = useRef<Set<string>>(new Set());
  const initialTombstones = useMemo(
    () => loadDeletionTombstones(isGuestMode ? undefined : user?.uid),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const deletedFixedIdsRef = useRef<Map<string, number>>(initialTombstones.fixed);
  const deletedExpenseIdsRef = useRef<Map<string, number>>(initialTombstones.expenses);
  const deletedExtraIncomeIdsRef = useRef<Map<string, number>>(initialTombstones.extraIncomes);
  const modifiedFixedIdsRef = useRef<Map<string, number>>(new Map());
  const dirtyFinancialMonthKeysRef = useRef<Set<string>>(new Set());
  const unresolvedConflictsRef = useRef<Record<string, MonthConflictInfo>>({});
  const [activeConflicts, setActiveConflicts] = useState<Record<string, MonthConflictInfo>>(() => {
    return user ? getPendingConflicts(user.uid) : {};
  });
  const [isConflictModalOpen, setIsConflictModalOpen] = useState(false);
  const [resolvingConflictMonthKey, setResolvingConflictMonthKey] = useState<string | null>(null);
  const [conflictResolveError, setConflictResolveError] = useState<string | null>(null);
  const [pendingQueueTick, setPendingQueueTick] = useState(0);
  const flushPendingColorChangesToQueueRef = useRef<(overrideUid?: string) => void>(() => {});

  const persistTombstones = useCallback(
    (overrideUid?: string | null) => {
      const targetUid = overrideUid !== undefined ? overrideUid : (isGuestMode ? undefined : user?.uid);
      if (!targetUid) return;
      saveDeletionTombstones(targetUid, {
        fixed: deletedFixedIdsRef.current,
        expenses: deletedExpenseIdsRef.current,
        extraIncomes: deletedExtraIncomeIdsRef.current,
      });
    },
    [user?.uid, isGuestMode]
  );

  useEffect(() => {
    dirtyFinancialMonthKeysRef.current.clear();
    lastAuthoritativeServerSyncAtRef.current = 0;
    consecutiveSyncFailuresRef.current = 0;
    nextSyncRetryAtRef.current = 0;
    const loadedTombstones = loadDeletionTombstones(isGuestMode ? undefined : user?.uid);
    deletedFixedIdsRef.current = loadedTombstones.fixed;
    deletedExpenseIdsRef.current = loadedTombstones.expenses;
    deletedExtraIncomeIdsRef.current = loadedTombstones.extraIncomes;
    const loaded = user ? getPendingConflicts(user.uid) : {};
    unresolvedConflictsRef.current = loaded;
    setActiveConflicts(loaded);
    setIsConflictModalOpen(false);
    setConflictResolveError(null);
    setResolvingConflictMonthKey(null);
    setPendingQueueTick(prev => prev + 1);
  }, [user?.uid, isGuestMode]);

  useEffect(() => {
    if (Object.keys(activeConflicts).length === 0) {
      setIsConflictModalOpen(false);
      setConflictResolveError(null);
      setResolvingConflictMonthKey(null);
    }
  }, [activeConflicts]);

  useEffect(() => {
    if (!isConflictModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !resolvingConflictMonthKey) {
        setIsConflictModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isConflictModalOpen, resolvingConflictMonthKey]);

  // Theme state: light or dark mode (scoped per identity)
  const { theme, toggleTheme } = useTheme(isGuestMode ? undefined : user?.uid, isGuestMode);

  // Interactive Onboarding tutorial modal
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [showUpdateNotice, setShowUpdateNotice] = useState(false);
  const [dismissedUpdatePrompt, setDismissedUpdatePrompt] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    type: 'copy' | 'resetMonth' | 'info';
    title: string;
    message: string;
    confirmLabel?: string;
  } | null>(null);

  // Check if app just updated automatically
  useEffect(() => {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('nita_updated_notice')) {
      sessionStorage.removeItem('nita_updated_notice');
      setShowUpdateNotice(true);
      const timer = setTimeout(() => setShowUpdateNotice(false), 6000);
      return () => clearTimeout(timer);
    }
  }, []);

  const onboardingStorageKey = isGuestMode
    ? 'nita_onboarding_seen_guest'
    : user?.uid
      ? `nita_onboarding_seen_user_${user.uid}`
      : 'nita_onboarding_seen';

  // Check first entrance for onboarding: do not mark as seen until user clicks X or completes it
  useEffect(() => {
    const seen = typeof localStorage !== 'undefined' ? localStorage.getItem(onboardingStorageKey) : null;
    if (!seen) {
      setIsOnboardingOpen(true);
    } else {
      setIsOnboardingOpen(false);
    }
  }, [onboardingStorageKey]);

  const handleCloseOnboarding = () => {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(onboardingStorageKey, 'true');
    }
    setIsOnboardingOpen(false);
  };

  // Load state strictly isolated for current identity (authenticated user or guest)
  const [initialData] = useState(() => {
    const effectiveUid = isGuestMode ? undefined : user?.uid;
    return loadBudgetState(effectiveUid, isGuestMode);
  });

  const [month, setMonth] = useState<number>(initialData.month);
  const [year, setYear] = useState<number>(initialData.year);
  const currentKey = useMemo(() => getMonthKey(year, month), [year, month]);

  useEffect(() => {
    setConfirmDialog(null);
  }, [currentKey]);

  useEffect(() => {
    if (!confirmDialog) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmDialog(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmDialog]);
  const [currency, setCurrency] = useState<CurrencyCode>(initialData.currency);
  const [monthsData, setMonthsData] = useState<Record<string, MonthData>>(initialData.monthsData);
  const [extraIncomeCategories, setExtraIncomeCategories] = useState<CategoryInfo[]>(() =>
    loadExtraIncomeCategories(isGuestMode ? undefined : user?.uid, isGuestMode)
  );
  const extraIncomeCategoriesRef = useRef(extraIncomeCategories);
  extraIncomeCategoriesRef.current = extraIncomeCategories;

  // Active view tab for focused navigation
  type AppTab = 'all' | 'jars' | 'fixed' | 'daily' | 'extraIncomes';
  const [activeTab, setActiveTab] = useState<AppTab>('all');
  const [tabScrollTrigger, setTabScrollTrigger] = useState(0);
  const pendingTabScrollRef = useRef(false);
  const stickyHeaderRef = useRef<HTMLDivElement>(null);
  const desktopTabsRef = useRef<HTMLDivElement>(null);
  const sectionStartRef = useRef<HTMLDivElement>(null);

  const handleSelectTab = useCallback((tab: AppTab) => {
    pendingTabScrollRef.current = true;
    setActiveTab(tab);
    setTabScrollTrigger(prev => prev + 1);
  }, []);

  useEffect(() => {
    if (!pendingTabScrollRef.current) return;
    pendingTabScrollRef.current = false;

    const rafId = window.requestAnimationFrame(() => {
      const headerHeight = stickyHeaderRef.current?.getBoundingClientRect().height ?? 0;
      const desktopTabsEl = desktopTabsRef.current;
      const desktopTabsHeight = desktopTabsEl?.getBoundingClientRect().height ?? 0;
      const isDesktopTabsVisible = Boolean(desktopTabsEl && desktopTabsHeight > 0);
      const anchorEl = sectionStartRef.current;

      const stickyTopOffset = isDesktopTabsVisible
        ? headerHeight + desktopTabsHeight + 24
        : headerHeight + 24;

      const rawTargetTop = anchorEl
        ? Math.max(
            0,
            Math.round(anchorEl.getBoundingClientRect().top + window.scrollY - stickyTopOffset)
          )
        : 0;
      const targetTop = isDesktopTabsVisible && rawTargetTop <= 24 ? 0 : rawTargetTop;

      const prefersReducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      window.scrollTo({
        top: targetTop,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [activeTab, tabScrollTrigger]);

  // Due date alert preferences (configurable in settings wheel, scoped per identity)
  const [alertSettings, setAlertSettings] = useState<DueDateAlertSettings>(() =>
    loadAlertSettings(isGuestMode ? undefined : user?.uid, isGuestMode)
  );

  // App language state (synchronized across settings and sections, scoped per identity)
  const [language, setLanguage] = useState<string>(() =>
    loadSelectedLanguage(isGuestMode ? undefined : user?.uid, isGuestMode)
  );

  useEffect(() => {
    const scopedUid = isGuestMode ? undefined : user?.uid;
    setAlertSettings(loadAlertSettings(scopedUid, isGuestMode));
    const loadedLang = loadSelectedLanguage(scopedUid, isGuestMode);
    setLanguage(loadedLang);
  }, [user?.uid, isGuestMode]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = getSyllableHyphenationLocale(language) || language || 'es';
    }
  }, [language]);

  // PWA update manager (localized to active UI language)
  const {
    updateAvailable,
    isChecking: isCheckingUpdate,
    isUpdating,
    lastCheckMessage,
    checkForUpdate,
    applyUpdate,
    forceCleanReload
  } = usePWAUpdate(language);

  useEffect(() => {
    if (!updateAvailable) {
      setDismissedUpdatePrompt(false);
    }
  }, [updateAvailable]);

  // Track cloud synchronization status across devices
  const [isCloudSyncReady, setIsCloudSyncReady] = useState<boolean>(!user);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error' | 'offline' | 'unauthenticated'>(
    !isOnline || isOfflineSession ? 'offline' : 'idle'
  );
  const [isSyncingManual, setIsSyncingManual] = useState(false);
  const [stickyHeaderHeight, setStickyHeaderHeight] = useState<number>(0);

  // Only block initial render when actively awaiting an online server-confirmed sync;
  // offline/degraded sessions and subscription errors must immediately allow full local access.
  const isWaitingInitialOnlineSync = Boolean(
    shouldWaitForInitialOnlineSync({
      hasUser: Boolean(user),
      userUid: user?.uid,
      authCurrentUid: auth.currentUser?.uid,
      isCloudSyncReady,
      isSyncingManual,
      isOnline,
      isOfflineSession,
      isFirebaseAuthActive,
      syncStatus,
    })
  );

  useEffect(() => {
    const headerEl = stickyHeaderRef.current;
    if (!headerEl) return;

    const updateHeight = () => {
      const nextHeight = Math.round(headerEl.getBoundingClientRect().height);
      setStickyHeaderHeight(prev => (prev !== nextHeight ? nextHeight : prev));
    };

    updateHeight();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateHeight);
      observer.observe(headerEl);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, [isGuestMode, isWaitingInitialOnlineSync, isOnline, isOfflineSession]);

  // Synchronous mutable references to avoid stale closure state across async operations
  const monthsDataRef = useRef(monthsData);
  monthsDataRef.current = monthsData;
  const latestMonthsDataRef = useRef(monthsData);
  latestMonthsDataRef.current = monthsData;
  const currentKeyRef = useRef(currentKey);
  currentKeyRef.current = currentKey;
  const yearRef = useRef(year);
  yearRef.current = year;
  const monthRef = useRef(month);
  monthRef.current = month;
  const currencyRef = useRef(currency);
  currencyRef.current = currency;
  const languageRef = useRef(language);
  languageRef.current = language;
  const syncStatusRef = useRef(syncStatus);
  syncStatusRef.current = syncStatus;
  const isCloudSyncReadyRef = useRef(isCloudSyncReady);
  isCloudSyncReadyRef.current = isCloudSyncReady;
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;
  const isOfflineSessionRef = useRef(isOfflineSession);
  isOfflineSessionRef.current = isOfflineSession;
  const isFirebaseAuthActiveRef = useRef(isFirebaseAuthActive);
  isFirebaseAuthActiveRef.current = isFirebaseAuthActive;

  const verifyStorageExists = useCallback((uId?: string | null, guest?: boolean): boolean => {
    if (typeof localStorage === 'undefined') return false;
    const { dataKey } = resolveStorageKeys(uId, guest);
    if (!dataKey) return false;
    const raw = localStorage.getItem(dataKey);
    return Boolean(raw && raw.length > 5);
  }, []);

  // A-1.5: Inicialización y ciclo de vida de persistencia con vinculación verificable
  const persistenceControllerRef = useRef<LocalPersistenceController>(
    (() => {
      const effectiveUid = isGuestMode ? undefined : user?.uid;
      const { dataKey } = resolveStorageKeys(effectiveUid, isGuestMode);
      const hasRecord = Boolean(dataKey && typeof localStorage !== 'undefined' && localStorage.getItem(dataKey));
      return new LocalPersistenceController(effectiveUid, isGuestMode, hasRecord);
    })()
  );

  // Universal sync validation helper (stabilized with isCloudSyncReadyRef to avoid effect re-triggering loops)
  const canDeclareSyncedHelper = useCallback((): boolean => {
    return persistenceControllerRef.current.canDeclareSynced({
      userId: user?.uid,
      isCloudSyncReady: isCloudSyncReadyRef.current,
      isOnline,
      isOfflineSession,
      hasPendingSync: user ? hasPendingSync(user.uid) : false,
      unresolvedConflictCount: Object.keys(unresolvedConflictsRef.current).length,
    });
  }, [user?.uid, isOnline, isOfflineSession]);

  const canDeclareSyncedHelperRef = useRef(canDeclareSyncedHelper);
  canDeclareSyncedHelperRef.current = canDeclareSyncedHelper;

  // Centralized snapshot persistence commit using inseparable VersionedBudgetSnapshot
  const commitBudgetSnapshot = useCallback((
    nextMonthsData: Record<string, MonthData>,
    version: number,
    options?: { month?: number; year?: number; currency?: CurrencyCode }
  ): boolean => {
    const snapshot: BudgetState = {
      month: options?.month ?? monthRef.current,
      year: options?.year ?? yearRef.current,
      currency: options?.currency ?? currencyRef.current,
      monthsData: nextMonthsData,
    };
    const versionedUnit = persistenceControllerRef.current.createVersionedSnapshot(snapshot, version);
    const success = persistenceControllerRef.current.commitSnapshot(
      versionedUnit,
      saveBudgetState
    );
    if (!success && user) {
      setSyncStatus('error');
    }
    return success;
  }, [user?.uid, isGuestMode]);

  // Reiniciar estado del controlador ante cambio de usuario o cambio de modo invitado
  useEffect(() => {
    const effectiveUid = user?.uid;
    const controller = persistenceControllerRef.current;
    if (
      controller.getCurrentUserId() !== (effectiveUid ?? null) ||
      controller.getIsGuest() !== isGuestMode
    ) {
      const { dataKey } = resolveStorageKeys(effectiveUid, isGuestMode);
      const hasRecord = Boolean(dataKey && typeof localStorage !== 'undefined' && localStorage.getItem(dataKey));
      controller.reset(effectiveUid, isGuestMode, hasRecord, verifyStorageExists);
    }
  }, [user?.uid, isGuestMode, verifyStorageExists]);

  // Si se inicializó con datos predeterminados (no hidratados), persistirlos explícitamente
  useEffect(() => {
    if (!persistenceControllerRef.current.isStateHydrated() && persistenceControllerRef.current.getLastPersistedVersion() === 0) {
      commitBudgetSnapshot(latestMonthsDataRef.current, persistenceControllerRef.current.getMutationVersion(), {
        month: monthRef.current,
        year: yearRef.current,
        currency: currencyRef.current,
      });
    }
  }, [commitBudgetSnapshot]);

  const handleLanguageChange = (code: string) => {
    setLanguage(code);
    languageRef.current = code;
    saveSelectedLanguage(code, isGuestMode ? undefined : user?.uid, isGuestMode);
    if (user && !isGuestMode) {
      if (isOnline && !isOfflineSession && isFirebaseAuthActive && auth.currentUser?.uid === user.uid) {
        const opId = generateOpId();
        enqueuePendingPreferences(user.uid, { language: code }, opId);
        setPendingQueueTick(t => t + 1);
        saveUserPreferencesToFirestore(user.uid, { language: code })
          .then(() => {
            removePendingSyncItemIfMatch(`${user.uid}_preferences`, opId);
            setPendingQueueTick(t => t + 1);
            if (canDeclareSyncedHelperRef.current()) {
              setSyncStatus('synced');
            }
          })
          .catch(() => {
            setSyncStatus(isOnlineRef.current ? 'error' : 'offline');
          });
      } else {
        enqueuePendingPreferences(user.uid, { language: code });
        setPendingQueueTick(t => t + 1);
        if (!isOnline || isOfflineSession) {
          setSyncStatus('offline');
        }
      }
    }
  };

  const handleMonthChange = (newMonth: number) => {
    setMonth(newMonth);
    monthRef.current = newMonth;
    const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
    commitBudgetSnapshot(latestMonthsDataRef.current, targetVersion, { month: newMonth });
  };

  const handleYearChange = (newYear: number) => {
    setYear(newYear);
    yearRef.current = newYear;
    const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
    commitBudgetSnapshot(latestMonthsDataRef.current, targetVersion, { year: newYear });
  };

  const handleMonthYearChange = (newMonth: number, newYear: number) => {
    setMonth(newMonth);
    monthRef.current = newMonth;
    setYear(newYear);
    yearRef.current = newYear;
    const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
    commitBudgetSnapshot(latestMonthsDataRef.current, targetVersion, {
      month: newMonth,
      year: newYear,
    });
  };

  const handleCurrencyChange = (newCurrency: CurrencyCode) => {
    setCurrency(newCurrency);
    currencyRef.current = newCurrency;
    const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
    commitBudgetSnapshot(latestMonthsDataRef.current, targetVersion, { currency: newCurrency });
    if (user && !isGuestMode) {
      if (isOnline && !isOfflineSession && isFirebaseAuthActive && auth.currentUser?.uid === user.uid) {
        const opId = generateOpId();
        enqueuePendingPreferences(user.uid, { currency: newCurrency }, opId);
        setPendingQueueTick(t => t + 1);
        saveUserPreferencesToFirestore(user.uid, { currency: newCurrency })
          .then(() => {
            removePendingSyncItemIfMatch(`${user.uid}_preferences`, opId);
            setPendingQueueTick(t => t + 1);
            if (canDeclareSyncedHelperRef.current()) {
              setSyncStatus('synced');
            }
          })
          .catch(() => {
            setSyncStatus(isOnlineRef.current ? 'error' : 'offline');
          });
      } else {
        enqueuePendingPreferences(user.uid, { currency: newCurrency });
        setPendingQueueTick(t => t + 1);
        if (!isOnline || isOfflineSession) {
          setSyncStatus('offline');
        }
      }
    }
  };

  // Real-time Firestore subscriptions with onSnapshot:
  // Replaces one-off getDoc/getDocs queries with immediate reactive listeners
  // structured at /users/{userId}/months, /users/{userId}/months/{monthKey}, /users/{userId}/categories/global and /users/{userId}.
  useEffect(() => {
    if (!user) {
      setIsCloudSyncReady(true);
      isCloudSyncReadyRef.current = true;
      setSyncStatus('idle');
      return;
    }

    if (!isOnline || isOfflineSession) {
      setIsCloudSyncReady(false);
      isCloudSyncReadyRef.current = false;
      setSyncStatus('offline');
      return;
    }

    if (!isFirebaseAuthActive || !auth.currentUser || auth.currentUser.uid !== user.uid) {
      setIsCloudSyncReady(false);
      isCloudSyncReadyRef.current = false;
      setSyncStatus('unauthenticated');
      return;
    }

    let isMounted = true;
    let isServerConfirmedInitDone = false;
    let initialFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let bufferedGlobalCategories: CategoryInfo[] | null = null;
    let bufferedExtraIncomeCategories: CategoryInfo[] | null = null;
    setIsCloudSyncReady(false);
    isCloudSyncReadyRef.current = false;
    setSyncStatus('syncing');

    const applyIncomingGlobalCategories = (remoteCats: CategoryInfo[]) => {
      const queue = getPendingSyncQueue(user.uid);
      const hasPendingCategories = queue.some(item => item.type === 'categories');
      if (hasPendingCategories) {
        return;
      }

      const catRes = applyRemoteGlobalCategoriesPersistence({
        controller: persistenceControllerRef.current,
        userId: user.uid,
        remoteCats,
        currentMonths: latestMonthsDataRef.current,
        month: monthRef.current,
        year: yearRef.current,
        currency: currencyRef.current,
      });

      if (catRes.ok) {
        isRemoteSyncRef.current = true;
        latestMonthsDataRef.current = catRes.nextMonths;
        setMonthsData(catRes.nextMonths);
        setSyncStatus(canDeclareSyncedHelperRef.current() ? 'synced' : 'error');
      } else {
        setSyncStatus('error');
      }
    };

    const applyIncomingExtraIncomeCategories = (remoteCats: CategoryInfo[]) => {
      const queue = getPendingSyncQueue(user.uid);
      const hasPendingExtraCats = queue.some(item => item.type === 'extraIncomeCategories');
      if (hasPendingExtraCats) {
        return;
      }

      const written = saveExtraIncomeCategories(remoteCats, user.uid, false);
      const verified = written && verifyExtraIncomeCategoriesPersisted(remoteCats, user.uid, false);
      if (verified) {
        persistenceControllerRef.current.setCategoryPersistenceFailure(false);
        extraIncomeCategoriesRef.current = remoteCats;
        setExtraIncomeCategories(remoteCats);
        setSyncStatus(canDeclareSyncedHelperRef.current() ? 'synced' : 'error');
      } else {
        persistenceControllerRef.current.setCategoryPersistenceFailure(true);
        setSyncStatus('error');
      }
    };

    const applyAuthoritativeInitialMonths = (remoteMonths: Record<string, MonthData>) => {
      if (!isMounted || isServerConfirmedInitDone) return;
      if (initialFallbackTimer) {
        clearTimeout(initialFallbackTimer);
        initialFallbackTimer = null;
      }

      const pendingItems = getPendingSyncQueue(user.uid);
      const pendingMonthMap = new Map<string, MonthData>();
      const pendingBaseMonthMap = new Map<string, MonthData>();
      for (const item of pendingItems) {
        if (item.type === 'month' && item.monthKey && item.data) {
          pendingMonthMap.set(item.monthKey, item.data);
          if (item.baseData) {
            pendingBaseMonthMap.set(item.monthKey, item.baseData);
          }
        }
      }
      const pendingMonthKeys = new Set(pendingMonthMap.keys());

      // 1. Base autoritativa: datos confirmados existentes en Firestore
      const finalMonths: Record<string, MonthData> = { ...remoteMonths };
      const nextConflicts: Record<string, MonthConflictInfo> = { ...unresolvedConflictsRef.current };

      // 1b. Proteger meses que ya tienen conflictos sin resolver
      for (const [cKey, conflict] of Object.entries(nextConflicts)) {
        if (conflict && hasRealUserContent(conflict.local)) {
          finalMonths[cKey] = latestMonthsDataRef.current[cKey] || conflict.local;
          if (remoteMonths[cKey] && conflict.remote !== remoteMonths[cKey]) {
            nextConflicts[cKey] = {
              ...conflict,
              remote: remoteMonths[cKey],
            };
          }
        }
      }

      // 2. Meses en cola pendiente (incluidos meses vaciados tras reset/borrado total que omita recoverLocalDataSources)
      // 3. Meses locales recuperados que realmente no existen en Firestore y deben sincronizarse
      const dirtyKeys = dirtyFinancialMonthKeysRef.current;
      const recoveredLocal = recoverLocalDataSources(user.uid);
      const newlyDiscoveredToEnqueue: Array<{ key: string; y: number; m: number; data: MonthData }> = [];

      for (const [mKey, queuedMonth] of pendingMonthMap.entries()) {
        if (nextConflicts[mKey]) continue;
        const localCandidate =
          dirtyKeys.has(mKey) && latestMonthsDataRef.current[mKey]
            ? latestMonthsDataRef.current[mKey]
            : queuedMonth;
        const remoteMonth = remoteMonths[mKey];
        if (remoteMonth) {
          const merged = mergeQueuedMonthWithRemote({
            monthKey: mKey,
            localData: localCandidate,
            remoteData: remoteMonth,
            baseData: pendingBaseMonthMap.get(mKey),
            pendingExpenseIds: pendingExpenseIdsRef.current,
            pendingFixedIds: pendingFixedIdsRef.current,
            pendingExtraIncomeIds: pendingExtraIncomeIdsRef.current,
            deletedExpenseIds: deletedExpenseIdsRef.current,
            deletedFixedIds: deletedFixedIdsRef.current,
            deletedExtraIncomeIds: deletedExtraIncomeIdsRef.current,
            modifiedFixedIds: modifiedFixedIdsRef.current,
            isMonthInQueue: true,
          });
          finalMonths[mKey] = merged;
          if (!areMonthDataEqual(merged, remoteMonth)) {
            const parsed = parseMonthKeyParts(mKey);
            const y = parsed ? parsed.year : yearRef.current;
            const m = parsed ? parsed.month : monthRef.current;
            enqueuePendingMonth(user.uid, mKey, y, m, merged, generateOpId(), {
              baseData: remoteMonth,
              replaceBaseData: true,
            });
          } else {
            removePendingSyncItemUnconditionally(`${user.uid}_month_${mKey}`);
          }
        } else {
          finalMonths[mKey] = localCandidate;
        }
      }

      for (const [mKey, rData] of Object.entries(recoveredLocal)) {
        if (!rData || pendingMonthKeys.has(mKey) || nextConflicts[mKey]) continue;
        if (!finalMonths[mKey] && hasRealUserContent(rData)) {
          // Mes local que realmente NO existe en Firestore: debe sincronizarse
          finalMonths[mKey] = rData;
          const [yStr, moStr] = mKey.split('-');
          const parsedY = parseInt(yStr, 10);
          const parsedM = parseInt(moStr, 10) - 1;
          const y = !isNaN(parsedY) ? parsedY : new Date().getFullYear();
          const m = !isNaN(parsedM) ? parsedM : new Date().getMonth();
          newlyDiscoveredToEnqueue.push({ key: mKey, y, m, data: rData });
        }
      }

      // Proteger modificaciones financieras reales realizadas offline en esta sesión si no figuraban en cola
      if (dirtyKeys.size > 0) {
        for (const mKey of dirtyKeys) {
          const localMonth = latestMonthsDataRef.current[mKey];
          if (!localMonth || pendingMonthKeys.has(mKey) || nextConflicts[mKey]) continue;
          const remoteMonth = remoteMonths[mKey];
          if (!remoteMonth) {
            if (hasRealUserContent(localMonth)) {
              finalMonths[mKey] = localMonth;
              const parsed = parseMonthKeyParts(mKey);
              const y = parsed ? parsed.year : yearRef.current;
              const m = parsed ? parsed.month : monthRef.current;
              if (!newlyDiscoveredToEnqueue.some(i => i.key === mKey)) {
                newlyDiscoveredToEnqueue.push({ key: mKey, y, m, data: localMonth });
              }
            }
          } else if (hasRealUserContent(localMonth) && !areMonthDataEqual(localMonth, remoteMonth)) {
            const preservedLocal =
              remoteMonth.createdAt && !localMonth.createdAt
                ? { ...localMonth, createdAt: remoteMonth.createdAt }
                : localMonth;
            nextConflicts[mKey] = {
              local: preservedLocal,
              remote: remoteMonth,
              reason: 'orphan_local_divergence',
              detectedAt: new Date().toISOString(),
            };
            finalMonths[mKey] = preservedLocal;
          }
        }
      }

      // Incorporar a la cola de sincronización las subidas iniciales de meses locales que no existían
      for (const item of newlyDiscoveredToEnqueue) {
        enqueuePendingMonth(user.uid, item.key, item.y, item.m, item.data, generateOpId());
      }

      const initialSnapshot: BudgetState = {
        month: monthRef.current,
        year: yearRef.current,
        currency: currencyRef.current,
        monthsData: finalMonths,
      };

      const initPersistRes = confirmServerInitialSyncPersistence({
        controller: persistenceControllerRef.current,
        snapshot: initialSnapshot,
        userId: user.uid,
        conflicts: nextConflicts,
        storageVerifier: verifyStorageExists,
        saveBudgetFn: saveBudgetState,
        saveConflictsFn: savePendingConflicts,
      });

      if (!initPersistRes.ok) {
        setSyncStatus('error');
        return;
      }

      // Persistencia local y conflictos confirmados: actualizar estado de React
      persistTombstones(user.uid);
      dirtyFinancialMonthKeysRef.current.clear();
      lastAuthoritativeServerSyncAtRef.current = Date.now();
      isServerConfirmedInitDone = true;
      isRemoteSyncRef.current = true;
      unresolvedConflictsRef.current = nextConflicts;
      setActiveConflicts(nextConflicts);
      setMonthsData(finalMonths);
      latestMonthsDataRef.current = finalMonths;
      setIsCloudSyncReady(true);
      isCloudSyncReadyRef.current = true;

      if (bufferedGlobalCategories !== null) {
        const buffered = bufferedGlobalCategories;
        bufferedGlobalCategories = null;
        applyIncomingGlobalCategories(buffered);
      }
      if (bufferedExtraIncomeCategories !== null) {
        const bufferedExtra = bufferedExtraIncomeCategories;
        bufferedExtraIncomeCategories = null;
        applyIncomingExtraIncomeCategories(bufferedExtra);
      }

      // Procesar cola pendiente si hubiese (incluyendo las subidas encoladas) de forma serializada
      const queue = getPendingSyncQueue(user.uid);
      setPendingQueueTick(t => t + 1);
      if (queue.length > 0) {
        setSyncStatus('syncing');
        if (!isFlushingRef.current) {
          isFlushingRef.current = true;
          processPendingSyncQueue(user.uid)
            .then(() => {
              if (!isMounted) return;
              persistTombstones(user.uid);
              setPendingQueueTick(t => t + 1);
              const canSync = canDeclareSyncedHelperRef.current();
              setSyncStatus(canSync ? 'synced' : 'error');
            })
            .catch(() => {
              if (!isMounted) return;
              setPendingQueueTick(t => t + 1);
              setSyncStatus('error');
            })
            .finally(() => {
              isFlushingRef.current = false;
            });
        }
      } else {
        const canSync = canDeclareSyncedHelperRef.current();
        setSyncStatus(canSync ? 'synced' : 'error');
      }
    };

    // 1. Suscripción en tiempo real a la colección completa /users/{userId}/months
    const unsubMonths = subscribeToUserMonths(
      user.uid,
      (remoteMonths, hasPendingWrites, fromCache) => {
        if (!isMounted) return;

        // No aceptar el primer snapshot como base definitiva si fromCache === true.
        // Tampoco aceptar como base definitiva un snapshot con hasPendingWrites === true.
        // Esperar un snapshot confirmado por el servidor y sin escrituras pendientes.
        // No marcar la inicialización como completada antes de esa confirmación.
        // No subir información local basándose en una lectura de caché.
        if (!isServerConfirmedInitDone) {
          if (fromCache || hasPendingWrites) {
            setSyncStatus('syncing');
            return;
          }
          applyAuthoritativeInitialMonths(remoteMonths);
        } else {
          if (hasPendingWrites) {
            // Si este dispositivo originó la escritura local en vuelo, esperar confirmación del servidor
            return;
          }
          // Actualizaciones en tiempo real posteriores confirmadas por el servidor
          const currentMonths = latestMonthsDataRef.current;
          // Se pasan los conflictos reales de unresolvedConflictsRef.current, NO {}
          const { updatedMonths, updatedConflicts } = processRemoteMonthsSnapshot(
            remoteMonths,
            currentMonths,
            unresolvedConflictsRef.current,
            pendingExpenseIdsRef.current,
            pendingFixedIdsRef.current,
            deletedExpenseIdsRef.current,
            deletedFixedIdsRef.current,
            modifiedFixedIdsRef.current,
            user.uid,
            pendingExtraIncomeIdsRef.current,
            deletedExtraIncomeIdsRef.current
          );

          // Procesar y conservar updatedConflicts; guardar en localStorage ANTES de actualizar refs/estado activo
          const postInitRes = applyPostInitMonthsPersistence<MonthConflictInfo>({
            controller: persistenceControllerRef.current,
            userId: user.uid,
            updatedMonths,
            updatedConflicts,
            month: monthRef.current,
            year: yearRef.current,
            currency: currencyRef.current,
            saveBudgetFn: saveBudgetState,
            saveConflictsFn: savePendingConflicts,
            onConflictsPersisted: (persistedConflicts) => {
              unresolvedConflictsRef.current = persistedConflicts;
              setActiveConflicts(persistedConflicts);
            },
          });

          if (!postInitRes.conflictsSaved || !postInitRes.ok) {
            setSyncStatus('error');
            return;
          }

          if (!fromCache) {
            lastAuthoritativeServerSyncAtRef.current = Date.now();
            persistTombstones(user.uid);
          }
          isRemoteSyncRef.current = true;
          latestMonthsDataRef.current = updatedMonths;
          setMonthsData(updatedMonths);
          setPendingQueueTick(t => t + 1);
          setSyncStatus(canDeclareSyncedHelperRef.current() ? 'synced' : 'error');
        }
      },
      (error) => {
        if (!isMounted) return;
        const code = ((error as { code?: string })?.code || '').toLowerCase();
        const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (!isOfflineNow && (code.includes('unauthenticated') || code.includes('permission-denied'))) {
          console.warn('[Firestore Error en suscripción de meses]:', error);
        }
        if (initialFallbackTimer) {
          clearTimeout(initialFallbackTimer);
          initialFallbackTimer = null;
        }
        setIsCloudSyncReady(false);
        isCloudSyncReadyRef.current = false;
        setSyncStatus(isOfflineNow ? 'offline' : 'error');
        if (code.includes('unauthenticated') || code.includes('permission-denied')) {
          void verifySessionStatus();
        }
      }
    );

    // Respaldo de inicialización: si onSnapshot queda demorado en fromCache/hasPendingWrites,
    // consultar directamente al servidor después de 6s para evitar bloqueo indefinido.
    initialFallbackTimer = setTimeout(() => {
      initialFallbackTimer = null;
      if (!isMounted || isServerConfirmedInitDone) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus('offline');
        return;
      }
      fetchMonthsFromFirestore(user.uid)
        .then((remoteMonths) => {
          if (!isMounted || isServerConfirmedInitDone) return;
          applyAuthoritativeInitialMonths(remoteMonths);
        })
        .catch((err) => {
          if (!isMounted || isServerConfirmedInitDone) return;
          console.warn('[Sync] Error en respaldo inicial desde servidor:', err);
          setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
        });
    }, 6000);

    // 2. Suscripción en tiempo real a /users/{userId}/categories/global (única ruta autoritativa de categorías)
    const unsubCategories = subscribeToGlobalCategories(
      user.uid,
      (remoteCats, fromCache) => {
        if (!isMounted) return;
        // No procesar snapshots provenientes únicamente de caché durante la inicialización
        if (fromCache) return;
        // Si los meses aún no confirmaron su snapshot inicial, almacenar categorías para aplicarlas inmediatamente después.
        if (!isCloudSyncReadyRef.current) {
          bufferedGlobalCategories = remoteCats;
          return;
        }

        applyIncomingGlobalCategories(remoteCats);
      },
      (error) => {
        if (!isMounted) return;
        console.warn('[Firestore Error en categorías]:', error);
        const code = ((error as { code?: string })?.code || '').toLowerCase();
        if (code.includes('unauthenticated') || code.includes('permission-denied')) {
          void verifySessionStatus();
        }
      }
    );

    // 2b. Suscripción en tiempo real a /users/{userId}/categories/extraIncomes
    const unsubExtraIncomeCategories = subscribeToExtraIncomeCategories(
      user.uid,
      (remoteCats, fromCache) => {
        if (!isMounted) return;
        if (fromCache) return;
        if (!isCloudSyncReadyRef.current) {
          bufferedExtraIncomeCategories = remoteCats;
          return;
        }

        applyIncomingExtraIncomeCategories(remoteCats);
      },
      (error) => {
        if (!isMounted) return;
        console.warn('[Firestore Error en categorías de ingresos extras]:', error);
        const code = ((error as { code?: string })?.code || '').toLowerCase();
        if (code.includes('unauthenticated') || code.includes('permission-denied')) {
          void verifySessionStatus();
        }
      }
    );

    // 3. Suscripción en tiempo real al documento de perfil /users/{userId} (moneda, idioma)
    const unsubProfile = subscribeToUserProfile(
      user.uid,
      (profile) => {
        if (!isMounted) return;
        const pendingPrefItem = getPendingSyncQueue(user.uid).find(item => item.type === 'preferences');
        const pendingCurrency = pendingPrefItem?.preferences?.currency;
        const pendingLanguage = pendingPrefItem?.preferences?.language;

        let currencyChanged = false;
        let newCurrency = currencyRef.current;
        if (profile.currency && !pendingCurrency && profile.currency !== currencyRef.current) {
          setCurrency(profile.currency);
          currencyRef.current = profile.currency;
          newCurrency = profile.currency;
          currencyChanged = true;
        }
        if (profile.language && !pendingLanguage && profile.language !== languageRef.current) {
          setLanguage(profile.language);
          languageRef.current = profile.language;
          saveSelectedLanguage(profile.language, isGuestMode ? undefined : user?.uid, isGuestMode);
        }
        if (currencyChanged) {
          const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
          commitBudgetSnapshot(latestMonthsDataRef.current, targetVersion, { currency: newCurrency });
        }
      },
      (error) => {
        if (!isMounted) return;
        console.warn('[Firestore Error en perfil]:', error);
        const code = ((error as { code?: string })?.code || '').toLowerCase();
        if (code.includes('unauthenticated') || code.includes('permission-denied')) {
          void verifySessionStatus();
        }
      }
    );

    // Cancela y limpia todas las suscripciones de Firestore al desmontar para evitar fugas de memoria
    return () => {
      isMounted = false;
      if (initialFallbackTimer) {
        clearTimeout(initialFallbackTimer);
        initialFallbackTimer = null;
      }
      unsubMonths();
      unsubCategories();
      unsubExtraIncomeCategories();
      unsubProfile();
    };
  }, [user?.uid, isOnline, isOfflineSession, isFirebaseAuthActive]);

  // Auto-sincronización al desbloquear, regresar a la pestaña, reconectar o ocultar app
  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (!user || isGuestMode) return;
      flushPendingColorChangesToQueueRef.current(user.uid);

      if (
        typeof document !== 'undefined' &&
        shouldFlushOnBackgroundHide({
          visibilityState: document.visibilityState,
          hasUser: Boolean(user),
          isGuestMode,
          isOnline,
          isOfflineSession,
          isFirebaseAuthActive,
          hasPendingQueue: hasPendingSync(user.uid),
        }) &&
        auth.currentUser?.uid === user.uid &&
        !isFlushingRef.current
      ) {
        isFlushingRef.current = true;
        processPendingSyncQueue(user.uid)
          .catch(() => {})
          .finally(() => {
            isFlushingRef.current = false;
            setPendingQueueTick(t => t + 1);
          });
        return;
      }

      if (
        (typeof document === 'undefined' || document.visibilityState === 'visible') &&
        (typeof navigator === 'undefined' || navigator.onLine) &&
        isOnline &&
        auth.currentUser?.uid === user.uid
      ) {
        if (!isFirebaseAuthActive) {
          void verifySessionStatus();
          return;
        }
        if (
          shouldPullRemoteOnResume({
            hasUser: Boolean(user),
            isGuestMode,
            isOnline,
            isOfflineSession,
            isFirebaseAuthActive,
            isCloudSyncReady: isCloudSyncReadyRef.current,
            hasPendingQueue: hasPendingSync(user.uid),
            syncStatus: syncStatusRef.current,
            lastServerSyncAt: lastAuthoritativeServerSyncAtRef.current,
            now: Date.now(),
          })
        ) {
          void performPullFirstSyncRef.current({ showManualSpinner: false });
        }
      }
    };

    const handleOnlineReconnect = () => {
      if (!user || isGuestMode) return;
      consecutiveSyncFailuresRef.current = 0;
      nextSyncRetryAtRef.current = 0;
      flushPendingColorChangesToQueueRef.current(user.uid);
      if (auth.currentUser?.uid === user.uid) {
        if (!isFirebaseAuthActive) {
          void verifySessionStatus();
        } else if (!isOfflineSession) {
          void performPullFirstSyncRef.current({ showManualSpinner: false });
        }
      }
    };

    const handleOfflineFlush = () => {
      if (!user || isGuestMode) return;
      flushPendingColorChangesToQueueRef.current(user.uid);
      setSyncStatus('offline');
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('pageshow', handleVisibilityOrFocus);
    window.addEventListener('pagehide', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnlineReconnect);
    window.addEventListener('offline', handleOfflineFlush);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('pageshow', handleVisibilityOrFocus);
      window.removeEventListener('pagehide', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnlineReconnect);
      window.removeEventListener('offline', handleOfflineFlush);
    };
  }, [user?.uid, isFirebaseAuthActive, isOnline, isOfflineSession, isGuestMode, verifySessionStatus]);

  // Sincronizar estado local en memoria ante cambio de identidad (usuario autenticado o invitado)
  useEffect(() => {
    const effectiveUid = user?.uid;
    const stored = loadBudgetState(effectiveUid, isGuestMode);
    if (stored && stored.monthsData) {
      latestMonthsDataRef.current = stored.monthsData;
      setMonthsData(stored.monthsData);
      setMonth(stored.month);
      monthRef.current = stored.month;
      setYear(stored.year);
      yearRef.current = stored.year;
      setCurrency(stored.currency);
      currencyRef.current = stored.currency;
    }
    const loadedExtraCats = loadExtraIncomeCategories(isGuestMode ? undefined : effectiveUid, isGuestMode);
    extraIncomeCategoriesRef.current = loadedExtraCats;
    setExtraIncomeCategories(loadedExtraCats);
    const storedConflicts = effectiveUid ? getPendingConflicts(effectiveUid) : {};
    unresolvedConflictsRef.current = storedConflicts;
    setActiveConflicts(storedConflicts);
  }, [user?.uid, isGuestMode]);

  // Sincronización Pull-First compartida entre sincronización manual, regreso tras inactividad (1h+) y cola pendiente
  const performPullFirstSync = useCallback(async (options?: { showManualSpinner?: boolean }) => {
    const showManualSpinner = Boolean(options?.showManualSpinner);
    if (!user || isGuestMode) return;
    flushPendingColorChangesToQueueRef.current(user.uid);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncStatus('offline');
      return;
    }

    if (pullSyncInFlightRef.current) {
      if (showManualSpinner) {
        setIsSyncingManual(true);
        try {
          await pullSyncInFlightRef.current;
        } finally {
          setIsSyncingManual(false);
        }
      } else {
        await pullSyncInFlightRef.current;
      }
      return;
    }

    const executePullSync = (async () => {
      let effectiveOfflineSession = isOfflineSessionRef.current;
      let sessionReady =
        !effectiveOfflineSession &&
        isFirebaseAuthActiveRef.current &&
        auth.currentUser?.uid === user.uid;

      if (!sessionReady) {
        if (auth.currentUser?.uid === user.uid) {
          const verified = await verifySessionStatus();
          sessionReady = verified;
          if (verified) {
            effectiveOfflineSession = false;
          }
        }
        if (!sessionReady) {
          setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'unauthenticated');
          return;
        }
      }

      if (showManualSpinner) {
        setIsSyncingManual(true);
      }
      if (showManualSpinner || hasPendingSync(user.uid) || syncStatusRef.current === 'error' || !isCloudSyncReadyRef.current) {
        setSyncStatus('syncing');
      }

      try {
        // 1. Descargar primero el estado autoritativo desde Google Firestore (evitando caché obsoleta)
        const [remoteMonths, remoteCategories, remoteExtraCategories, remoteProfile] = await Promise.all([
          fetchMonthsFromFirestore(user.uid),
          fetchGlobalCategoriesFromFirestore(user.uid),
          fetchExtraIncomeCategoriesFromFirestore(user.uid),
          fetchUserProfileFromFirestore(user.uid),
        ]);

        // 2. Identificar operaciones locales pendientes en cola y cambios financieros de esta sesión
        const pendingItems = getPendingSyncQueue(user.uid);
        const queuedMonths: Record<string, MonthData> = {};
        const queuedBaseMonths: Record<string, MonthData> = {};
        const pendingMonthKeys = new Set<string>();
        let pendingPrefs: { currency?: CurrencyCode; language?: string } | undefined;
        for (const item of pendingItems) {
          if (item.type === 'month' && item.monthKey && item.data) {
            queuedMonths[item.monthKey] = item.data;
            if (item.baseData) {
              queuedBaseMonths[item.monthKey] = item.baseData;
            }
            pendingMonthKeys.add(item.monthKey);
          } else if (item.type === 'preferences' && item.preferences) {
            pendingPrefs = item.preferences;
          }
        }

        const reconciled = reconcileManualSyncMonths({
          remoteMonths,
          localMonths: latestMonthsDataRef.current,
          queuedMonths,
          queuedBaseMonths,
          activeConflicts: unresolvedConflictsRef.current,
          pendingMonthKeys,
          dirtyMonthKeys: dirtyFinancialMonthKeysRef.current,
          pendingExpenseIds: pendingExpenseIdsRef.current,
          pendingFixedIds: pendingFixedIdsRef.current,
          pendingExtraIncomeIds: pendingExtraIncomeIdsRef.current,
          deletedExpenseIds: deletedExpenseIdsRef.current,
          deletedFixedIds: deletedFixedIdsRef.current,
          deletedExtraIncomeIds: deletedExtraIncomeIdsRef.current,
          modifiedFixedIds: modifiedFixedIdsRef.current,
        });

        let activeCurrencyForSave = currencyRef.current;
        if (remoteProfile) {
          if (remoteProfile.currency && !pendingPrefs?.currency && remoteProfile.currency !== currencyRef.current) {
            setCurrency(remoteProfile.currency);
            currencyRef.current = remoteProfile.currency;
            activeCurrencyForSave = remoteProfile.currency;
          }
          if (remoteProfile.language && !pendingPrefs?.language && remoteProfile.language !== languageRef.current) {
            setLanguage(remoteProfile.language);
            languageRef.current = remoteProfile.language;
            saveSelectedLanguage(remoteProfile.language, user.uid, false);
          }
        }

        const postPullRes = applyPostInitMonthsPersistence<MonthConflictInfo>({
          controller: persistenceControllerRef.current,
          userId: user.uid,
          updatedMonths: reconciled.mergedMonths,
          updatedConflicts: reconciled.updatedConflicts,
          month: monthRef.current,
          year: yearRef.current,
          currency: activeCurrencyForSave,
          saveBudgetFn: saveBudgetState,
          saveConflictsFn: savePendingConflicts,
          onConflictsPersisted: (persistedConflicts) => {
            unresolvedConflictsRef.current = persistedConflicts;
            setActiveConflicts(persistedConflicts);
          },
        });

        if (!postPullRes.conflictsSaved || !postPullRes.ok) {
          setSyncStatus('error');
          return;
        }

        isRemoteSyncRef.current = true;
        latestMonthsDataRef.current = reconciled.mergedMonths;
        setMonthsData(reconciled.mergedMonths);
        persistTombstones(user.uid);

        // Limpiar elementos de cola cuyo resultado ya coincide con la nube
        for (const mKey of pendingMonthKeys) {
          if (!reconciled.monthsToUpload[mKey] && !unresolvedConflictsRef.current[mKey]) {
            removePendingSyncItemUnconditionally(`${user.uid}_month_${mKey}`);
          }
        }

        // 3. Re-encolar meses fusionados pendientes de subida y subir únicamente monthsToUpload
        const uploadOps: Record<string, string> = {};
        for (const [mKey, mergedMonth] of Object.entries(reconciled.monthsToUpload)) {
          if (unresolvedConflictsRef.current[mKey]) continue;
          const parsed = parseMonthKeyParts(mKey);
          const y = parsed ? parsed.year : yearRef.current;
          const m = parsed ? parsed.month : monthRef.current;
          const opId = generateOpId();
          const persistedOpId = enqueuePendingMonth(user.uid, mKey, y, m, mergedMonth, opId, {
            baseData: remoteMonths[mKey],
            replaceBaseData: true,
          });
          if (persistedOpId) {
            uploadOps[mKey] = persistedOpId;
          }
        }

        const uploadEntries = Object.entries(reconciled.monthsToUpload).filter(
          ([mKey]) => !unresolvedConflictsRef.current[mKey]
        );
        const uploadPromises = uploadEntries.map(([mKey, mData]) => {
          const parsed = parseMonthKeyParts(mKey);
          const y = parsed ? parsed.year : yearRef.current;
          const m = parsed ? parsed.month : monthRef.current;
          const opId = uploadOps[mKey];
          return saveMonthToFirestoreSerialized(user.uid, mKey, y, m, mData).then(() => {
            if (opId) {
              const removed = removePendingMonthFromQueue(user.uid, mKey, opId);
              if (removed) {
                dirtyFinancialMonthKeysRef.current.delete(mKey);
              }
            } else {
              removePendingSyncItemUnconditionally(`${user.uid}_month_${mKey}`);
              dirtyFinancialMonthKeysRef.current.delete(mKey);
            }
          });
        });

        const results = await Promise.allSettled(uploadPromises);
        const failedMonthKeys = new Set<string>();
        results.forEach((r, idx) => {
          if (r.status === 'rejected') {
            const failedKey = uploadEntries[idx]?.[0];
            if (failedKey) failedMonthKeys.add(failedKey);
          }
        });
        const hasErrors = failedMonthKeys.size > 0;
        if (hasErrors) {
          console.warn('[Sync] Advertencia: algunos meses no pudieron subirse inmediatamente');
        } else if (getPendingSyncQueue(user.uid).filter(i => i.type === 'month').length === 0) {
          dirtyFinancialMonthKeysRef.current.clear();
        }
        persistTombstones(user.uid);
        setPendingQueueTick(t => t + 1);

        // 4. Reconciliar categorías globales y de ingresos extras respetando operaciones pendientes en cola
        let catUploadError = false;
        let remotePullFailed = false;
        const postUploadQueue = getPendingSyncQueue(user.uid);
        const hasPendingGlobalCats = postUploadQueue.some(item => item.type === 'categories');
        const hasPendingExtraCats = postUploadQueue.some(item => item.type === 'extraIncomeCategories');

        const currentGlobal = loadGlobalCategories(user.uid, isGuestMode);
        if (!hasPendingGlobalCats && remoteCategories !== null) {
          if (!areCategoryListsEqual(remoteCategories, currentGlobal)) {
            const catRes = applyRemoteGlobalCategoriesPersistence({
              controller: persistenceControllerRef.current,
              userId: user.uid,
              remoteCats: remoteCategories,
              currentMonths: latestMonthsDataRef.current,
              month: monthRef.current,
              year: yearRef.current,
              currency: currencyRef.current,
            });
            if (!catRes.ok) {
              remotePullFailed = true;
            } else {
              isRemoteSyncRef.current = true;
              latestMonthsDataRef.current = catRes.nextMonths;
              setMonthsData(catRes.nextMonths);
            }
          }
        } else if (remoteCategories === null && currentGlobal && currentGlobal.length > 0) {
          try {
            await saveGlobalCategoriesToFirestore(user.uid, currentGlobal);
          } catch (catErr) {
            console.warn('[Sync] Advertencia al inicializar categorías remotas:', catErr);
            enqueuePendingCategories(user.uid, currentGlobal);
            catUploadError = true;
          }
        }

        const currentExtraLocal = loadExtraIncomeCategories(user.uid, isGuestMode);
        if (!hasPendingExtraCats && remoteExtraCategories !== null) {
          if (!areCategoryListsEqual(remoteExtraCategories, currentExtraLocal)) {
            const written = saveExtraIncomeCategories(remoteExtraCategories, user.uid, false);
            const verified = written && verifyExtraIncomeCategoriesPersisted(remoteExtraCategories, user.uid, false);
            if (!verified) {
              persistenceControllerRef.current.setCategoryPersistenceFailure(true);
              remotePullFailed = true;
            } else {
              persistenceControllerRef.current.setCategoryPersistenceFailure(false);
              extraIncomeCategoriesRef.current = remoteExtraCategories;
              setExtraIncomeCategories(remoteExtraCategories);
            }
          }
        } else if (remoteExtraCategories === null && currentExtraLocal && currentExtraLocal.length > 0) {
          try {
            await saveExtraIncomeCategoriesToFirestore(user.uid, currentExtraLocal);
          } catch (extraCatErr) {
            console.warn('[Sync] Advertencia al inicializar categorías de ingresos extras remotas:', extraCatErr);
            enqueuePendingExtraIncomeCategories(user.uid, currentExtraLocal);
            catUploadError = true;
          }
        }

        // 5. Procesar cualquier operación restante en cola (categorías pendientes, preferencias o reintentos),
        // omitiendo los meses que acaban de fallar en el paso 3 para no duplicar errores en el mismo ciclo.
        const queueRes = await processPendingSyncQueue(user.uid, {
          skipMonthKeys: failedMonthKeys,
        });

        // 6. Determinar estado de sincronización y desbloquear isCloudSyncReady si todas las operaciones tuvieron éxito
        const syncOutcome = finalizeManualSyncStatus({
          controller: persistenceControllerRef.current,
          userId: user.uid,
          currentSnapshot: {
            month: monthRef.current,
            year: yearRef.current,
            currency: currencyRef.current,
            monthsData: latestMonthsDataRef.current,
          },
          hasUploadErrors: hasErrors,
          catUploadError,
          remotePullFailed,
          remainingQueueCount: queueRes.remainingCount,
          isOnline: isOnlineRef.current,
          isOfflineSession: effectiveOfflineSession,
          hasPendingSyncFn: hasPendingSync,
          unresolvedConflictCount: Object.keys(unresolvedConflictsRef.current).length,
          currentCloudSyncReady: isCloudSyncReadyRef.current,
        });

        if (syncOutcome.nextIsCloudSyncReady !== isCloudSyncReadyRef.current) {
          isCloudSyncReadyRef.current = syncOutcome.nextIsCloudSyncReady;
          setIsCloudSyncReady(syncOutcome.nextIsCloudSyncReady);
        }

        if (!remotePullFailed) {
          lastAuthoritativeServerSyncAtRef.current = Date.now();
        }
        if (syncOutcome.nextSyncStatus === 'synced') {
          consecutiveSyncFailuresRef.current = 0;
          nextSyncRetryAtRef.current = 0;
        } else if (hasErrors || catUploadError || remotePullFailed || queueRes.remainingCount > 0) {
          consecutiveSyncFailuresRef.current += 1;
          const backoffMs = Math.min(120_000, 15_000 * Math.pow(2, consecutiveSyncFailuresRef.current - 1));
          nextSyncRetryAtRef.current = Date.now() + backoffMs;
        }
        setSyncStatus(syncOutcome.nextSyncStatus);
      } catch (err) {
        consecutiveSyncFailuresRef.current += 1;
        const backoffMs = Math.min(120_000, 15_000 * Math.pow(2, consecutiveSyncFailuresRef.current - 1));
        nextSyncRetryAtRef.current = Date.now() + backoffMs;
        console.error('Error durante sincronización con Google:', err);
        setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
      } finally {
        if (showManualSpinner) {
          setIsSyncingManual(false);
        }
      }
    })();

    pullSyncInFlightRef.current = executePullSync;
    try {
      await executePullSync;
    } finally {
      if (pullSyncInFlightRef.current === executePullSync) {
        pullSyncInFlightRef.current = null;
      }
    }
  }, [user, isGuestMode, verifySessionStatus]);

  const performPullFirstSyncRef = useRef(performPullFirstSync);
  performPullFirstSyncRef.current = performPullFirstSync;

  const handleManualSync = useCallback(async () => {
    consecutiveSyncFailuresRef.current = 0;
    nextSyncRetryAtRef.current = 0;
    await performPullFirstSync({ showManualSpinner: true });
  }, [performPullFirstSync]);

  // Sincronización con Google Firestore y cola de reintento:
  // Si la sincronización con Google falla o la conexión se interrumpe, se guarda
  // inmediatamente en cola local y se reintenta sincronizar automáticamente usando pull-first.
  useEffect(() => {
    if (!user || isGuestMode || auth.currentUser?.uid !== user.uid) return;

    if (!isFirebaseAuthActive || isOfflineSession || !isCloudSyncReady) {
      if (isOnline && !isFirebaseAuthActive) {
        void verifySessionStatus();
      }
      return;
    }

    const flushQueue = async () => {
      if (isFlushingRef.current) return;

      const isNavOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      if (isNavOffline) {
        setSyncStatus('offline');
        return;
      }

      isFlushingRef.current = true;
      try {
        if (
          persistenceControllerRef.current.hasLocalStorageFailure() ||
          persistenceControllerRef.current.getLastPersistedVersion() !== persistenceControllerRef.current.getMutationVersion()
        ) {
          const currentSnapshot: BudgetState = {
            month: monthRef.current,
            year: yearRef.current,
            currency: currencyRef.current,
            monthsData: latestMonthsDataRef.current,
          };
          const curVersion = persistenceControllerRef.current.getMutationVersion();
          const versionedUnit = persistenceControllerRef.current.createVersionedSnapshot(currentSnapshot, curVersion);
          persistenceControllerRef.current.retryPersistence(
            versionedUnit,
            saveBudgetState
          );
        }

        if (hasPendingSync(user.uid) || syncStatusRef.current === 'error' || syncStatusRef.current === 'offline') {
          await performPullFirstSyncRef.current({ showManualSpinner: false });
        } else if (!canDeclareSyncedHelperRef.current()) {
          setSyncStatus('error');
        }
      } catch (err) {
        consecutiveSyncFailuresRef.current += 1;
        const backoffMs = Math.min(120_000, 15_000 * Math.pow(2, consecutiveSyncFailuresRef.current - 1));
        nextSyncRetryAtRef.current = Date.now() + backoffMs;
        console.warn('Reintento de sincronización con Google falló, se aplicará espera exponencial:', err);
        setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
      } finally {
        isFlushingRef.current = false;
      }
    };

    if (isOnline && (hasPendingSync(user.uid) || syncStatusRef.current === 'error')) {
      void flushQueue();
    }

    const interval = setInterval(() => {
      const isFailedOrPending =
        hasPendingSync(user.uid) ||
        syncStatusRef.current === 'error' ||
        syncStatusRef.current === 'offline';
      if (isFailedOrPending) {
        if (
          isOnlineRef.current &&
          (typeof navigator === 'undefined' || navigator.onLine) &&
          Date.now() >= nextSyncRetryAtRef.current
        ) {
          void flushQueue();
        }
        return;
      }

      if (
        (typeof document === 'undefined' || document.visibilityState === 'visible') &&
        shouldPullRemoteOnResume({
          hasUser: Boolean(user),
          isGuestMode,
          isOnline: isOnlineRef.current,
          isOfflineSession: isOfflineSessionRef.current,
          isFirebaseAuthActive: isFirebaseAuthActiveRef.current,
          isCloudSyncReady: isCloudSyncReadyRef.current,
          hasPendingQueue: false,
          syncStatus: syncStatusRef.current,
          lastServerSyncAt: lastAuthoritativeServerSyncAtRef.current,
          now: Date.now(),
          minIntervalMs: 300_000,
        })
      ) {
        void performPullFirstSyncRef.current({ showManualSpinner: false });
      }
    }, 5000);

    return () => {
      clearInterval(interval);
    };
  }, [isOnline, user?.uid, isGuestMode, isOfflineSession, isCloudSyncReady, isFirebaseAuthActive, verifySessionStatus]);

  const t = useMemo(() => getTranslations(language), [language]);
  const monthNames = useMemo(() => t.months || MONTH_NAMES_ES, [t]);

  // Retrieve isolated data for the active month
  const activeMonthData = useMemo(() => {
    return monthsData[currentKey] || createFreshMonthData();
  }, [monthsData, currentKey]);

  // Ensure active month exists in state with current categories (only if not waiting initial online cloud sync)
  useEffect(() => {
    if (isWaitingInitialOnlineSync) return;

    if (!latestMonthsDataRef.current[currentKey]) {
      const cats = loadGlobalCategories(user?.uid, isGuestMode);
      const freshMonth = createFreshMonthData(cats);
      const nextMap = {
        ...latestMonthsDataRef.current,
        [currentKey]: freshMonth,
      };
      const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
      latestMonthsDataRef.current = nextMap;
      setMonthsData(nextMap);
      commitBudgetSnapshot(nextMap, targetVersion);
    }
  }, [currentKey, user, isGuestMode, isWaitingInitialOnlineSync, commitBudgetSnapshot]);

  // Synchronize state changes to localStorage immediately as a safeguard
  useEffect(() => {
    // If state change came from incoming remote sync, do NOT echo back to Firestore!
    if (isRemoteSyncRef.current) {
      isRemoteSyncRef.current = false;
      return;
    }

    // Do NOT overwrite user's persistent local cache with uninitialized state while initial online cloud sync is pending
    if (isWaitingInitialOnlineSync) {
      return;
    }

    const currentVersion = persistenceControllerRef.current.getMutationVersion();
    const lastSaved = persistenceControllerRef.current.getLastPersistedVersion();
    if (lastSaved < currentVersion) {
      commitBudgetSnapshot(monthsData, currentVersion, { month, year, currency });
    } else if (persistenceControllerRef.current.hasLocalStorageFailure()) {
      const snapshot: BudgetState = { month, year, currency, monthsData };
      const unit = persistenceControllerRef.current.createVersionedSnapshot(snapshot, currentVersion);
      const retryOk = persistenceControllerRef.current.retryPersistence(unit, saveBudgetState);
      if (!retryOk && user) {
        setSyncStatus('error');
      }
    }
  }, [month, year, currency, monthsData, user?.uid, isGuestMode, isWaitingInitialOnlineSync, commitBudgetSnapshot]);

  // Centralized atomic month data mutator using latest mutable ref to eliminate closure overwrites
  const mutateMonthData = useCallback((
    targetMonthKey: string,
    updater: (prev: MonthData) => MonthData,
    options?: {
      targetYear?: number;
      targetMonth?: number;
      alsoUpdateKey?: string;
      alsoUpdater?: (prev: MonthData) => MonthData;
      alsoYear?: number;
      alsoMonth?: number;
    }
  ) => {
    // 1. Read synchronously from latest mutable ref to avoid stale closure state
    const prevMap = latestMonthsDataRef.current;
    const currentTarget = prevMap[targetMonthKey] || createFreshMonthData();
    const updatedTarget = updater(currentTarget);

    const nextMap: Record<string, MonthData> = {
      ...prevMap,
      [targetMonthKey]: updatedTarget,
    };

    let updatedAlso: MonthData | undefined;
    if (options?.alsoUpdateKey && options.alsoUpdater) {
      const currentAlso = prevMap[options.alsoUpdateKey] || createFreshMonthData();
      updatedAlso = options.alsoUpdater(currentAlso);
      nextMap[options.alsoUpdateKey] = updatedAlso;
    }

    // Track months with genuine financial mutations in this session
    dirtyFinancialMonthKeysRef.current.add(targetMonthKey);
    if (options?.alsoUpdateKey && updatedAlso) {
      dirtyFinancialMonthKeysRef.current.add(options.alsoUpdateKey);
    }

    // Immediately update mutable ref and React state
    const targetVersion = persistenceControllerRef.current.incrementMutationVersion();

    // Immediately update mutable ref and React state
    latestMonthsDataRef.current = nextMap;
    setMonthsData(nextMap);

    // Immediate backup to localStorage isolated to current identity via controller
    const localSaveSuccess = commitBudgetSnapshot(nextMap, targetVersion);

    if (!localSaveSuccess) {
      console.warn('Local storage persistence failed (e.g. storage quota exceeded)');
      setSyncStatus('error');
    }

    // Enqueue and persist to Firestore with opId tracking
    if (user && !isGuestMode) {
      consecutiveSyncFailuresRef.current = 0;
      nextSyncRetryAtRef.current = 0;
      const [parsedTargetYStr, parsedTargetMStr] = targetMonthKey.split('-');
      const derivedTargetY = parseInt(parsedTargetYStr, 10);
      const derivedTargetM = parseInt(parsedTargetMStr, 10) - 1;
      const tYear = !isNaN(derivedTargetY) ? derivedTargetY : (options?.targetYear ?? yearRef.current);
      const tMonth = !isNaN(derivedTargetM) ? derivedTargetM : (options?.targetMonth ?? monthRef.current);
      const opId = generateOpId();

      const enqueuedOpId = enqueuePendingMonth(user.uid, targetMonthKey, tYear, tMonth, updatedTarget, opId, {
        baseData: currentTarget,
      });
      if (!enqueuedOpId) {
        console.warn(`Failed to persist pending sync queue for ${targetMonthKey}`);
        setSyncStatus('error');
      } else {
        setPendingQueueTick(t => t + 1);
      }

      if (options?.alsoUpdateKey && updatedAlso) {
        const [parsedAlsoYStr, parsedAlsoMStr] = options.alsoUpdateKey.split('-');
        const derivedAlsoY = parseInt(parsedAlsoYStr, 10);
        const derivedAlsoM = parseInt(parsedAlsoMStr, 10) - 1;
        const aYear = !isNaN(derivedAlsoY) ? derivedAlsoY : (options.alsoYear ?? yearRef.current);
        const aMonth = !isNaN(derivedAlsoM) ? derivedAlsoM : (options.alsoMonth ?? monthRef.current);
        const alsoOpId = generateOpId();
        const currentAlso = prevMap[options.alsoUpdateKey] || createFreshMonthData();
        const alsoEnqueued = enqueuePendingMonth(user.uid, options.alsoUpdateKey, aYear, aMonth, updatedAlso, alsoOpId, {
          baseData: currentAlso,
        });
        if (!alsoEnqueued) {
          console.warn(`Failed to persist pending sync queue for ${options.alsoUpdateKey}`);
          setSyncStatus('error');
        } else {
          setPendingQueueTick(t => t + 1);
        }

        if (isCloudSyncReady && isOnline && !isOfflineSession && isFirebaseAuthActive && auth.currentUser?.uid === user.uid) {
          saveMonthToFirestoreSerialized(user.uid, options.alsoUpdateKey, aYear, aMonth, updatedAlso)
            .then(() => {
              const removed = removePendingMonthFromQueue(user.uid, options.alsoUpdateKey!, alsoOpId);
              if (removed) {
                dirtyFinancialMonthKeysRef.current.delete(options.alsoUpdateKey!);
              }
              setPendingQueueTick(t => t + 1);
            })
            .catch(() => {});
        }
      }

      if (isCloudSyncReady && isOnline && !isOfflineSession && isFirebaseAuthActive && auth.currentUser?.uid === user.uid) {
        setSyncStatus('syncing');
        saveMonthToFirestoreSerialized(user.uid, targetMonthKey, tYear, tMonth, updatedTarget)
          .then(() => {
            const removed = removePendingMonthFromQueue(user.uid, targetMonthKey, opId);
            if (removed) {
              dirtyFinancialMonthKeysRef.current.delete(targetMonthKey);
            }
            setPendingQueueTick(t => t + 1);
            setSyncStatus(canDeclareSyncedHelperRef.current() ? 'synced' : 'error');
          })
          .catch(err => {
            console.warn(`Sync to Google interrupted for ${targetMonthKey}, queued:`, err);
            setSyncStatus(isOnlineRef.current ? 'error' : 'offline');
          });
      } else {
        setSyncStatus(!isOnline || isOfflineSession ? 'offline' : 'idle');
      }
    }

    return { updatedTarget, nextMap };
  }, [user, isGuestMode, isCloudSyncReady, isOnline, isOfflineSession, isFirebaseAuthActive, commitBudgetSnapshot]);

  // Helper to mutate only the active month's data cleanly and instantly in state
  const updateActiveMonth = (updater: (prev: MonthData) => MonthData) => {
    mutateMonthData(currentKey, updater);
  };

  const handleResolveConflictWithRemote = (monthKey: string) => {
    if (!user) return;
    const conflict = unresolvedConflictsRef.current[monthKey] || activeConflicts[monthKey];
    if (!conflict) return;

    setResolvingConflictMonthKey(monthKey);
    setConflictResolveError(null);

    try {
      const nextMap = {
        ...latestMonthsDataRef.current,
        [monthKey]: conflict.remote,
      };

      // A-1: Comprobar resultado de persistencia local antes de actualizar estado de React
      const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
      const budgetSaved = commitBudgetSnapshot(nextMap, targetVersion);

      if (!budgetSaved) {
        console.warn('Fallo al persistir estado de presupuesto en localStorage al resolver conflicto con versión remota');
        setConflictResolveError(t.conflictResolveError);
        setSyncStatus('error');
        return;
      }

      // Limpiar cualquier escritura encolada o tombstones obsoletos del mes para que no sobrescriban la nube
      removePendingSyncItemUnconditionally(`${user.uid}_month_${monthKey}`);

      const scopedPrefix = `${monthKey}::`;
      for (const k of Array.from(deletedFixedIdsRef.current.keys())) {
        if (k.startsWith(scopedPrefix)) deletedFixedIdsRef.current.delete(k);
      }
      for (const k of Array.from(deletedExpenseIdsRef.current.keys())) {
        if (k.startsWith(scopedPrefix)) deletedExpenseIdsRef.current.delete(k);
      }
      for (const k of Array.from(deletedExtraIncomeIdsRef.current.keys())) {
        if (k.startsWith(scopedPrefix)) deletedExtraIncomeIdsRef.current.delete(k);
      }
      (conflict.local?.fixedExpenses || []).forEach(f => {
        if (f?.id) {
          pendingFixedIdsRef.current.delete(f.id);
          modifiedFixedIdsRef.current.delete(f.id);
          deletedFixedIdsRef.current.delete(f.id);
        }
      });
      (conflict.local?.variableExpenses || []).forEach(v => {
        if (v?.id) {
          pendingExpenseIdsRef.current.delete(v.id);
          deletedExpenseIdsRef.current.delete(v.id);
        }
      });
      (conflict.local?.extraIncomes || []).forEach(ei => {
        if (ei?.id) {
          pendingExtraIncomeIdsRef.current.delete(ei.id);
          deletedExtraIncomeIdsRef.current.delete(ei.id);
        }
      });

      const cleared = clearPendingConflict(user.uid, monthKey);
      if (!cleared) {
        setConflictResolveError(t.conflictResolveError);
        setSyncStatus('error');
        return;
      }

      persistTombstones(user.uid);
      setPendingQueueTick(t => t + 1);

      // Actualizar estado de React y referencias solo tras confirmar persistencia local
      latestMonthsDataRef.current = nextMap;
      setMonthsData(nextMap);

      const remaining = { ...unresolvedConflictsRef.current };
      delete remaining[monthKey];
      unresolvedConflictsRef.current = remaining;
      setActiveConflicts(remaining);

      setSyncStatus(canDeclareSyncedHelperRef.current() ? 'synced' : 'error');
    } finally {
      setResolvingConflictMonthKey(null);
    }
  };

  const handleResolveConflictWithLocal = async (monthKey: string) => {
    if (!user) return;
    const conflict = unresolvedConflictsRef.current[monthKey] || activeConflicts[monthKey];
    const baseLocalMonth = latestMonthsDataRef.current[monthKey] || conflict?.local;
    if (!baseLocalMonth) return;
    const localMonth =
      conflict?.remote?.createdAt && !baseLocalMonth.createdAt
        ? { ...baseLocalMonth, createdAt: conflict.remote.createdAt }
        : baseLocalMonth;

    setResolvingConflictMonthKey(monthKey);
    setConflictResolveError(null);

    try {
      const [yStr, mStr] = monthKey.split('-');
      const parsedY = parseInt(yStr, 10);
      const parsedM = parseInt(mStr, 10) - 1;
      const y = !isNaN(parsedY) ? parsedY : yearRef.current;
      const m = !isNaN(parsedM) ? parsedM : monthRef.current;
      const canSyncNow =
        isOnline && !isOfflineSession && isFirebaseAuthActive && auth.currentUser?.uid === user.uid;

      const opId = generateOpId();
      const enqueuedOpId = enqueuePendingMonth(user.uid, monthKey, y, m, localMonth, opId, {
        baseData: conflict?.remote,
        replaceBaseData: true,
      });

      if (!enqueuedOpId) {
        if (!canSyncNow) {
          setConflictResolveError(t.conflictResolveError);
          setSyncStatus('error');
          return;
        }
        setSyncStatus('syncing');
        try {
          await saveMonthToFirestoreSerialized(user.uid, monthKey, y, m, localMonth);
        } catch {
          setConflictResolveError(t.conflictResolveError);
          setSyncStatus('error');
          return;
        }
        const cleared = clearPendingConflict(user.uid, monthKey);
        if (!cleared) {
          setConflictResolveError(t.conflictResolveError);
          setSyncStatus('error');
          return;
        }
        const remaining = { ...unresolvedConflictsRef.current };
        delete remaining[monthKey];
        unresolvedConflictsRef.current = remaining;
        setActiveConflicts(remaining);
        setPendingQueueTick(t => t + 1);
        setSyncStatus(canDeclareSyncedHelperRef.current() ? 'synced' : 'error');
        return;
      }

      // Persistencia durable en cola confirmada: despejar descriptor de conflicto y enviar a la nube
      const cleared = clearPendingConflict(user.uid, monthKey);
      if (!cleared) {
        setConflictResolveError(t.conflictResolveError);
        setSyncStatus('error');
        return;
      }

      const remaining = { ...unresolvedConflictsRef.current };
      delete remaining[monthKey];
      unresolvedConflictsRef.current = remaining;
      setActiveConflicts(remaining);
      setPendingQueueTick(t => t + 1);

      if (canSyncNow) {
        setSyncStatus('syncing');
        try {
          await saveMonthToFirestoreSerialized(user.uid, monthKey, y, m, localMonth);
          removePendingMonthFromQueue(user.uid, monthKey, enqueuedOpId);
          setPendingQueueTick(t => t + 1);
          setSyncStatus(canDeclareSyncedHelperRef.current() ? 'synced' : 'error');
        } catch {
          setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
        }
      } else {
        setSyncStatus('offline');
      }
    } finally {
      setResolvingConflictMonthKey(null);
    }
  };

  // Values extracted from active month
  const income = activeMonthData.income;
  const savingsRate = activeMonthData.savingsRate ?? 0;
  const extraDaysPosition = activeMonthData.extraDaysPosition;
  const categories = activeMonthData.categories;
  const fixedExpenses = activeMonthData.fixedExpenses;
  const variableExpenses = activeMonthData.variableExpenses;
  const extraIncomes = activeMonthData.extraIncomes || [];
  const totalMonthlyIncome = useMemo(
    () => computeTotalMonthlyIncome(income, extraIncomes),
    [income, extraIncomes]
  );
  const distributableSavings = useMemo(() => {
    return (income * savingsRate) / 100;
  }, [income, savingsRate]);

  // Exact calendar calculations
  const daysInMonth = useMemo(() => getDaysInMonth(year, month), [year, month]);
  const currentDay = useMemo(() => getCurrentDayIfActive(year, month), [year, month]);

  // Financial calculations for active month
  const totalFixedExpenses = useMemo(() => {
    return fixedExpenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  }, [fixedExpenses]);

  // Subsequent month details for cross-month upcoming due date alerts
  const nextMonth = useMemo(() => (month === 11 ? 0 : month + 1), [month]);
  const nextYear = useMemo(() => (month === 11 ? year + 1 : year), [month, year]);
  const nextMonthKey = useMemo(() => getMonthKey(nextYear, nextMonth), [nextYear, nextMonth]);
  const nextMonthExpenses = useMemo(() => {
    if (monthsData[nextMonthKey]?.fixedExpenses?.length) {
      return monthsData[nextMonthKey].fixedExpenses;
    }
    try {
      const stored = loadBudgetState(isGuestMode ? undefined : user?.uid, isGuestMode);
      if (stored?.monthsData?.[nextMonthKey]?.fixedExpenses?.length) {
        return stored.monthsData[nextMonthKey].fixedExpenses;
      }
    } catch {
      // ignore
    }
    return [];
  }, [monthsData, nextMonthKey, user?.uid, isGuestMode]);

  // Monthly remaining for shared jars: Distributable Income - Fixed Expenses - Distributable Savings
  const monthlyRemaining = useMemo(() => {
    const rem = income - totalFixedExpenses - distributableSavings;
    return rem > 0 ? rem : 0;
  }, [income, totalFixedExpenses, distributableSavings]);

  // Calculation details
  const calcDetails = useMemo(() => {
    return calculateMonthDistribution(daysInMonth, monthlyRemaining);
  }, [daysInMonth, monthlyRemaining]);

  // 5 Frascos calculations on Gastos Variables Mensuales with extraDaysPosition & jarAdjustments
  const remainingJars = useMemo(() => {
    return calculateFiveJars(
      year, 
      month, 
      monthlyRemaining, 
      'remaining', 
      variableExpenses, 
      extraDaysPosition,
      {
        extraDaysTitle: t.jarExtraDaysTitle,
        weekPrefix: t.jarWeekPrefix,
        noExtraDaysSubtitle: t.noExtraDays,
        daysCountSingular: t.daysUnitSingular,
        daysCountPlural: t.daysUnitPlural,
        daysRangeTemplate: t.daysRangeTemplate,
        extraDaysFormula: t.extraDaysFormula,
        weeklyJarFormula: t.weeklyJarFormula,
        noExtraDaysFormula: t.noExtraDaysFormula,
      },
      activeMonthData.jarAdjustments,
      extraIncomes,
      savingsRate
    );
  }, [year, month, monthlyRemaining, variableExpenses, extraDaysPosition, activeMonthData.jarAdjustments, extraIncomes, savingsRate, t]);

  // Handlers for month-isolated state
  const handleSavingsRateChange = (rate: number) => {
    const finiteRate = Number.isFinite(rate) ? rate : 0;
    const clamped = Math.max(0, Math.min(100, finiteRate));
    const normalized = Math.round(clamped * 1000000) / 1000000;
    updateActiveMonth(m => ({
      ...m,
      savingsRate: normalized,
    }));
  };

  const handleExtraDaysPositionChange = (pos: ExtraDaysPosition) => {
    updateActiveMonth(m => ({ ...m, extraDaysPosition: pos }));
  };

  // Handler for overbudget jar adjustment (dividing excess among following jars or next month)
  const handleAdjustExceededJar = (
    exceededJarNumber: number,
    diff: number,
    subsequentJarNumbers: number[],
    isLastJarOfMonth: boolean
  ) => {
    if (!Number.isFinite(diff) || diff <= 0) return;

    if (!isLastJarOfMonth && subsequentJarNumbers.length > 0) {
      // Caso 1: Dentro del mismo mes, dividir la diferencia entre los frascos restantes hasta fin de mes
      const deductionPerJar = diff / subsequentJarNumbers.length;
      updateActiveMonth(m => {
        const prevAdj = { ...(m.jarAdjustments || {}) };
        // Al frasco excedido se le suma el diff exacto para que su disponible quede en $0
        prevAdj[exceededJarNumber] = (prevAdj[exceededJarNumber] || 0) + diff;
        // A cada frasco restante se le resta su parte proporcional
        subsequentJarNumbers.forEach(num => {
          prevAdj[num] = (prevAdj[num] || 0) - deductionPerJar;
        });
        return {
          ...m,
          jarAdjustments: prevAdj,
          lastJarAdjustmentLog: resolveOverbudgetJarAdjustmentLog({
            prevLog: m.lastJarAdjustmentLog,
            date: new Date().toISOString(),
            exceededJarTitle:
              remainingJars.jars.find(j => j.number === exceededJarNumber)?.title ||
              (exceededJarNumber === 1 ? t.jarExtraDaysTitle : `${t.jarWeekPrefix} ${exceededJarNumber - 1}`),
            diff,
            transferredToNextMonth: false,
          }),
        };
      });
    } else {
      // Caso 2: Último frasco del mes -> dividir la diferencia quitándole dinero a los frascos del SIGUIENTE MES
      const nextMonth = month === 11 ? 0 : month + 1;
      const nextYear = month === 11 ? year + 1 : year;
      const nextKey = getMonthKey(nextYear, nextMonth);
      const nextDaysInMonth = getDaysInMonth(nextYear, nextMonth);
      const nextExtraDays = Math.max(0, nextDaysInMonth - 28);
      // Número de frascos activos en el siguiente mes
      const nextActiveJars = nextExtraDays > 0 ? [1, 2, 3, 4, 5] : [2, 3, 4, 5];
      const deductionPerNextJar = diff / nextActiveJars.length;

      mutateMonthData(
        currentKey,
        currentData => {
          const currentAdj = { ...(currentData.jarAdjustments || {}) };
          currentAdj[exceededJarNumber] = (currentAdj[exceededJarNumber] || 0) + diff;
          return {
            ...currentData,
            jarAdjustments: currentAdj,
            lastJarAdjustmentLog: resolveOverbudgetJarAdjustmentLog({
              prevLog: currentData.lastJarAdjustmentLog,
              date: new Date().toISOString(),
              exceededJarTitle:
                remainingJars.jars.find(j => j.number === exceededJarNumber)?.title ||
                (exceededJarNumber === 1 ? t.jarExtraDaysTitle : `${t.jarWeekPrefix} ${exceededJarNumber - 1}`),
              diff,
              transferredToNextMonth: true,
              nextMonthKey: nextKey,
            }),
          };
        },
        {
          alsoUpdateKey: nextKey,
          alsoYear: nextYear,
          alsoMonth: nextMonth,
          alsoUpdater: nextData => {
            const nextAdj = { ...(nextData.jarAdjustments || {}) };
            nextActiveJars.forEach(num => {
              nextAdj[num] = (nextAdj[num] || 0) - deductionPerNextJar;
            });
            return {
              ...nextData,
              jarAdjustments: nextAdj,
            };
          },
        }
      );
    }
  };

  const handleResetJarAdjustments = () => {
    const log = activeMonthData.lastJarAdjustmentLog;
    if (log?.transferredToNextMonth && log.nextMonthKey) {
      const nextKey = log.nextMonthKey;
      const [nYStr, nMStr] = nextKey.split('-');
      const nY = parseInt(nYStr, 10);
      const nM = parseInt(nMStr, 10) - 1;

      mutateMonthData(
        currentKey,
        currentData => ({
          ...currentData,
          jarAdjustments: clearOverbudgetJarAdjustments(currentData.jarAdjustments),
          lastJarAdjustmentLog: undefined,
        }),
        {
          alsoUpdateKey: nextKey,
          alsoYear: nY,
          alsoMonth: nM,
          alsoUpdater: nextData => ({
            ...nextData,
            jarAdjustments: revertCrossMonthOverbudgetTransfer(
              nY,
              nM,
              Number(log.diff) || 0,
              nextData.jarAdjustments
            ),
          }),
        }
      );
    } else {
      updateActiveMonth(m => ({
        ...m,
        jarAdjustments: clearOverbudgetJarAdjustments(m.jarAdjustments),
        lastJarAdjustmentLog: undefined,
      }));
    }
  };

  const colorSyncDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingColorSyncMonthKeysRef = useRef<Set<string>>(new Set());
  const pendingColorBaseMonthsRef = useRef<Record<string, MonthData>>({});
  const pendingColorGlobalCatsRef = useRef<CategoryInfo[] | null>(null);

  const flushPendingColorChangesToQueue = useCallback(
    (overrideUid?: string, options?: { skipStateUpdate?: boolean }) => {
      const targetUid = overrideUid ?? (isGuestMode ? undefined : user?.uid);
      if (colorSyncDebounceTimerRef.current) {
        clearTimeout(colorSyncDebounceTimerRef.current);
        colorSyncDebounceTimerRef.current = null;
      }
      if (!targetUid) {
        pendingColorGlobalCatsRef.current = null;
        pendingColorSyncMonthKeysRef.current.clear();
        pendingColorBaseMonthsRef.current = {};
        return;
      }

      let didEnqueue = false;
      if (pendingColorGlobalCatsRef.current) {
        enqueuePendingCategories(targetUid, pendingColorGlobalCatsRef.current);
        pendingColorGlobalCatsRef.current = null;
        didEnqueue = true;
      }
      if (pendingColorSyncMonthKeysRef.current.size > 0) {
        const snapshot = latestMonthsDataRef.current;
        pendingColorSyncMonthKeysRef.current.forEach(mKey => {
          const updatedMonth = snapshot[mKey];
          const parsed = parseMonthKeyParts(mKey);
          if (!updatedMonth || !parsed) return;
          enqueuePendingMonth(targetUid, mKey, parsed.year, parsed.month, updatedMonth, generateOpId(), {
            baseData: pendingColorBaseMonthsRef.current[mKey],
          });
          didEnqueue = true;
        });
        pendingColorSyncMonthKeysRef.current.clear();
        pendingColorBaseMonthsRef.current = {};
      }
      if (didEnqueue && !options?.skipStateUpdate) {
        setPendingQueueTick(t => t + 1);
      }
    },
    [user?.uid, isGuestMode]
  );
  flushPendingColorChangesToQueueRef.current = flushPendingColorChangesToQueue;

  const syncModifiedMonthsToFirestore = useCallback(
    (monthKeys: string[], monthsSnapshot: Record<string, MonthData>, baseMonths?: Record<string, MonthData>) => {
      if (!user || isGuestMode || monthKeys.length === 0) return;

      const canSyncOnline =
        isCloudSyncReadyRef.current &&
        isOnlineRef.current &&
        !isOfflineSessionRef.current &&
        isFirebaseAuthActiveRef.current &&
        auth.currentUser?.uid === user.uid;

      const uniqueKeys = Array.from(new Set(monthKeys));
      let didEnqueueAny = false;
      uniqueKeys.forEach(mKey => {
        const updatedMonth = monthsSnapshot[mKey];
        const parsed = parseMonthKeyParts(mKey);
        if (!updatedMonth || !parsed) return;

        dirtyFinancialMonthKeysRef.current.add(mKey);
        const opId = generateOpId();
        const enqueuedOpId = enqueuePendingMonth(user.uid, mKey, parsed.year, parsed.month, updatedMonth, opId, {
          baseData: baseMonths?.[mKey],
        });
        if (enqueuedOpId) {
          didEnqueueAny = true;
        }

        if (canSyncOnline) {
          saveMonthToFirestoreSerialized(user.uid, mKey, parsed.year, parsed.month, updatedMonth)
            .then(() => {
              removePendingMonthFromQueue(user.uid, mKey, opId);
              setPendingQueueTick(t => t + 1);
              if (canDeclareSyncedHelperRef.current()) {
                setSyncStatus('synced');
              }
            })
            .catch(() => {
              setSyncStatus(isOnlineRef.current ? 'error' : 'offline');
            });
        }
      });

      if (didEnqueueAny) {
        setPendingQueueTick(t => t + 1);
        if (!canSyncOnline && (!isOnlineRef.current || isOfflineSessionRef.current)) {
          setSyncStatus('offline');
        }
      }
    },
    [user?.uid, isGuestMode]
  );

  // Flush any debounced category color changes to pending queue on unmount or identity change
  useEffect(() => {
    const targetUid = isGuestMode ? undefined : user?.uid;
    return () => {
      flushPendingColorChangesToQueue(targetUid, { skipStateUpdate: true });
    };
  }, [user?.uid, isGuestMode, flushPendingColorChangesToQueue]);

  const handleAddCategory = (category: CategoryInfo) => {
    const currentGlobal = loadGlobalCategories(user?.uid, isGuestMode);
    if (currentGlobal.some(c => c.id === category.id) || currentGlobal.length >= MAX_SYNCED_CATEGORIES) {
      return;
    }

    // Add to all months (past, current, future in state)
    const prevMap = latestMonthsDataRef.current;
    const nextMap: Record<string, MonthData> = {};
    for (const [key, mData] of Object.entries(prevMap)) {
      if (!mData.categories.some(c => c.id === category.id) && mData.categories.length < MAX_SYNCED_CATEGORIES) {
        nextMap[key] = {
          ...mData,
          categories: [...mData.categories, { ...category }],
        };
      } else {
        nextMap[key] = mData;
      }
    }
    const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
    latestMonthsDataRef.current = nextMap;
    setMonthsData(nextMap);
    commitBudgetSnapshot(nextMap, targetVersion);

    const updatedList = [...currentGlobal, { ...category }];
    saveGlobalCategories(updatedList, user?.uid, isGuestMode);
    if (user && !isGuestMode) {
      if (isCloudSyncReady && isOnline && !isOfflineSession && isFirebaseAuthActive && auth.currentUser?.uid === user.uid) {
        saveGlobalCategoriesToFirestore(user.uid, updatedList).catch(() => {
          enqueuePendingCategories(user.uid, updatedList);
          setPendingQueueTick(t => t + 1);
          setSyncStatus(isOnline ? 'error' : 'offline');
        });
      } else {
        enqueuePendingCategories(user.uid, updatedList);
        setPendingQueueTick(t => t + 1);
        if (!isOnline || isOfflineSession) {
          setSyncStatus('offline');
        }
      }

      const changedMonthKeys = collectChangedMonthKeys(prevMap, nextMap);
      syncModifiedMonthsToFirestore(changedMonthKeys, nextMap, prevMap);
    }
  };

  const handleUpdateCategoryColor = (id: string, color: string) => {
    // Update category color across all months (past, current, future in state)
    const prevMap = latestMonthsDataRef.current;
    const activeCat = activeMonthData.categories.find(c => c.id === id);
    const nextMap: Record<string, MonthData> = {};

    for (const [key, mData] of Object.entries(prevMap)) {
      const exists = mData.categories.some(c => c.id === id);
      if (exists) {
        nextMap[key] = {
          ...mData,
          categories: mData.categories.map(c => c.id === id ? { ...c, color } : c),
        };
      } else if (activeCat) {
        nextMap[key] = {
          ...mData,
          categories: [...mData.categories, { ...activeCat, color }],
        };
      } else {
        nextMap[key] = mData;
      }
    }
    const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
    latestMonthsDataRef.current = nextMap;
    setMonthsData(nextMap);
    commitBudgetSnapshot(nextMap, targetVersion);

    // Save to persistent global categories
    const currentGlobal = loadGlobalCategories(user?.uid, isGuestMode);
    const updatedGlobal = currentGlobal.some(c => c.id === id)
      ? currentGlobal.map(c => c.id === id ? { ...c, color } : c)
      : [...currentGlobal, { ...(activeMonthData.categories.find(c => c.id === id) || { id, label: id, color, isCustom: true }), color }];
    saveGlobalCategories(updatedGlobal, user?.uid, isGuestMode);
    if (user && !isGuestMode) {
      const changedMonthKeys = collectChangedMonthKeys(prevMap, nextMap);
      changedMonthKeys.forEach(k => {
        dirtyFinancialMonthKeysRef.current.add(k);
        pendingColorSyncMonthKeysRef.current.add(k);
        if (!pendingColorBaseMonthsRef.current[k] && prevMap[k]) {
          pendingColorBaseMonthsRef.current[k] = prevMap[k];
        }
      });
      pendingColorGlobalCatsRef.current = updatedGlobal;
      if (!isOnlineRef.current || isOfflineSessionRef.current) {
        setSyncStatus('offline');
      }

      if (colorSyncDebounceTimerRef.current) {
        clearTimeout(colorSyncDebounceTimerRef.current);
      }

      colorSyncDebounceTimerRef.current = setTimeout(() => {
        colorSyncDebounceTimerRef.current = null;
        const globalToSync = pendingColorGlobalCatsRef.current;
        pendingColorGlobalCatsRef.current = null;
        const monthKeysToSync = Array.from(pendingColorSyncMonthKeysRef.current);
        pendingColorSyncMonthKeysRef.current.clear();
        const baseMonthsToSync = { ...pendingColorBaseMonthsRef.current };
        pendingColorBaseMonthsRef.current = {};

        if (globalToSync) {
          const canSyncGlobalOnline =
            isCloudSyncReadyRef.current &&
            isOnlineRef.current &&
            !isOfflineSessionRef.current &&
            isFirebaseAuthActiveRef.current &&
            auth.currentUser?.uid === user.uid;
          if (canSyncGlobalOnline) {
            saveGlobalCategoriesToFirestore(user.uid, globalToSync).catch(() => {
              enqueuePendingCategories(user.uid, globalToSync);
              setPendingQueueTick(t => t + 1);
              setSyncStatus(isOnlineRef.current ? 'error' : 'offline');
            });
          } else {
            enqueuePendingCategories(user.uid, globalToSync);
            setPendingQueueTick(t => t + 1);
            if (!isOnlineRef.current || isOfflineSessionRef.current) {
              setSyncStatus('offline');
            }
          }
        }

        if (monthKeysToSync.length > 0) {
          syncModifiedMonthsToFirestore(monthKeysToSync, latestMonthsDataRef.current, baseMonthsToSync);
        }
      }, 800);
    }
  };

  const handleUpdateCategoryLabel = (id: string, label: string) => {
    // Update category label across all months (past, current, future in state)
    const prevMap = latestMonthsDataRef.current;
    const activeCat = activeMonthData.categories.find(c => c.id === id);
    const nextMap: Record<string, MonthData> = {};

    for (const [key, mData] of Object.entries(prevMap)) {
      const exists = mData.categories.some(c => c.id === id);
      if (exists) {
        nextMap[key] = {
          ...mData,
          categories: mData.categories.map(c => c.id === id ? { ...c, label, isCustom: true } : c),
        };
      } else if (activeCat) {
        nextMap[key] = {
          ...mData,
          categories: [...mData.categories, { ...activeCat, label, isCustom: true }],
        };
      } else {
        nextMap[key] = mData;
      }
    }
    const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
    latestMonthsDataRef.current = nextMap;
    setMonthsData(nextMap);
    commitBudgetSnapshot(nextMap, targetVersion);

    // Save to persistent global categories
    const currentGlobal = loadGlobalCategories(user?.uid, isGuestMode);
    const updatedGlobal = currentGlobal.some(c => c.id === id)
      ? currentGlobal.map(c => c.id === id ? { ...c, label, isCustom: true } : c)
      : [...currentGlobal, { ...(activeMonthData.categories.find(c => c.id === id) || { id, label, color: '#6366f1' }), label, isCustom: true }];
    saveGlobalCategories(updatedGlobal, user?.uid, isGuestMode);
    if (user && !isGuestMode) {
      if (isCloudSyncReady && isOnline && !isOfflineSession && isFirebaseAuthActive && auth.currentUser?.uid === user.uid) {
        saveGlobalCategoriesToFirestore(user.uid, updatedGlobal).catch(() => {
          enqueuePendingCategories(user.uid, updatedGlobal);
          setPendingQueueTick(t => t + 1);
          setSyncStatus(isOnline ? 'error' : 'offline');
        });
      } else {
        enqueuePendingCategories(user.uid, updatedGlobal);
        setPendingQueueTick(t => t + 1);
        if (!isOnline || isOfflineSession) {
          setSyncStatus('offline');
        }
      }

      const changedMonthKeys = collectChangedMonthKeys(prevMap, nextMap);
      syncModifiedMonthsToFirestore(changedMonthKeys, nextMap, prevMap);
    }
  };

  const handleDeleteCategory = (id: string) => {
    const currentGlobal = loadGlobalCategories(user?.uid, isGuestMode);
    const remaining = currentGlobal.filter(c => c.id !== id);
    const fallbackCategory = remaining.some(c => c.id === 'other')
      ? 'other'
      : (remaining[0]?.id || 'other');

    // Delete category across all months and reassign any orphaned expenses to fallbackCategory
    const prevMap = latestMonthsDataRef.current;
    const nextMap: Record<string, MonthData> = {};

    for (const [key, mData] of Object.entries(prevMap)) {
      const hasCategory = mData.categories.some(c => c.id === id);
      const hasFixedOrphan = (mData.fixedExpenses || []).some(f => f && f.category === id);
      const hasVarOrphan = (mData.variableExpenses || []).some(v => v && v.category === id);
      if (!hasCategory && !hasFixedOrphan && !hasVarOrphan) {
        nextMap[key] = mData;
        continue;
      }
      nextMap[key] = {
        ...mData,
        categories: hasCategory ? mData.categories.filter(c => c.id !== id) : mData.categories,
        fixedExpenses: hasFixedOrphan
          ? mData.fixedExpenses.map(f => (f && f.category === id ? { ...f, category: fallbackCategory } : f))
          : mData.fixedExpenses,
        variableExpenses: hasVarOrphan
          ? mData.variableExpenses.map(v => (v && v.category === id ? { ...v, category: fallbackCategory } : v))
          : mData.variableExpenses,
      };
    }

    const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
    latestMonthsDataRef.current = nextMap;
    setMonthsData(nextMap);
    commitBudgetSnapshot(nextMap, targetVersion);

    saveGlobalCategories(remaining, user?.uid, isGuestMode);
    if (user && !isGuestMode) {
      const canSyncOnline = isOnline && !isOfflineSession && isFirebaseAuthActive && auth.currentUser?.uid === user.uid;
      if (isCloudSyncReady && canSyncOnline) {
        saveGlobalCategoriesToFirestore(user.uid, remaining).catch(() => {
          enqueuePendingCategories(user.uid, remaining);
          setPendingQueueTick(t => t + 1);
          setSyncStatus(isOnline ? 'error' : 'offline');
        });
      } else {
        enqueuePendingCategories(user.uid, remaining);
        setPendingQueueTick(t => t + 1);
        if (!isOnline || isOfflineSession) {
          setSyncStatus('offline');
        }
      }

      const changedMonthKeys = collectChangedMonthKeys(prevMap, nextMap);
      syncModifiedMonthsToFirestore(changedMonthKeys, nextMap, prevMap);
    }
  };

  const persistExtraIncomeCategoriesChange = (updatedList: CategoryInfo[]) => {
    const scopedUid = isGuestMode ? undefined : user?.uid;
    extraIncomeCategoriesRef.current = updatedList;
    setExtraIncomeCategories(updatedList);
    saveExtraIncomeCategories(updatedList, scopedUid, isGuestMode);
    if (user && !isGuestMode) {
      if (isCloudSyncReady && isOnline && !isOfflineSession && isFirebaseAuthActive && auth.currentUser?.uid === user.uid) {
        saveExtraIncomeCategoriesToFirestore(user.uid, updatedList).catch(() => {
          enqueuePendingExtraIncomeCategories(user.uid, updatedList);
          setPendingQueueTick(t => t + 1);
          setSyncStatus(isOnline ? 'error' : 'offline');
        });
      } else {
        enqueuePendingExtraIncomeCategories(user.uid, updatedList);
        setPendingQueueTick(t => t + 1);
        if (!isOnline || isOfflineSession) {
          setSyncStatus('offline');
        }
      }
    }
  };

  const handleAddExtraIncomeCategory = (category: CategoryInfo) => {
    const currentList = extraIncomeCategoriesRef.current;
    if (currentList.some(c => c.id === category.id) || currentList.length >= MAX_SYNCED_CATEGORIES) return;
    persistExtraIncomeCategoriesChange([...currentList, { ...category }]);
  };

  const handleUpdateExtraIncomeCategoryColor = (id: string, color: string) => {
    const currentList = extraIncomeCategoriesRef.current;
    const updatedList = currentList.some(c => c.id === id)
      ? currentList.map(c => (c.id === id ? { ...c, color } : c))
      : [...currentList, { id, label: id, color, isCustom: true }];
    persistExtraIncomeCategoriesChange(updatedList);
  };

  const handleUpdateExtraIncomeCategoryLabel = (id: string, label: string) => {
    const currentList = extraIncomeCategoriesRef.current;
    const updatedList = currentList.some(c => c.id === id)
      ? currentList.map(c => (c.id === id ? { ...c, label, isCustom: true } : c))
      : [...currentList, { id, label, color: '#0d9488', isCustom: true }];
    persistExtraIncomeCategoriesChange(updatedList);
  };

  const handleDeleteExtraIncomeCategory = (id: string) => {
    const currentList = extraIncomeCategoriesRef.current;
    const remaining = currentList.filter(c => c.id !== id);
    const fallbackCategory = remaining.some(c => c.id === 'extra_interest')
      ? 'extra_interest'
      : (remaining[0]?.id || 'extra_interest');

    const prevMap = latestMonthsDataRef.current;
    const nextMap: Record<string, MonthData> = {};
    const modifiedMonthKeys: string[] = [];

    for (const [key, mData] of Object.entries(prevMap)) {
      const hasExtraOrphan = (mData.extraIncomes || []).some(ei => ei && ei.category === id);
      if (hasExtraOrphan) {
        modifiedMonthKeys.push(key);
        nextMap[key] = {
          ...mData,
          extraIncomes: (mData.extraIncomes || []).map(ei =>
            ei && ei.category === id ? { ...ei, category: fallbackCategory } : ei
          ),
        };
      } else {
        nextMap[key] = mData;
      }
    }

    if (modifiedMonthKeys.length > 0) {
      const targetVersion = persistenceControllerRef.current.incrementMutationVersion();
      latestMonthsDataRef.current = nextMap;
      setMonthsData(nextMap);
      commitBudgetSnapshot(nextMap, targetVersion);

      if (user && !isGuestMode) {
        const canSyncOnline = isOnline && !isOfflineSession && isFirebaseAuthActive && auth.currentUser?.uid === user.uid;
        modifiedMonthKeys.forEach(mKey => {
          const updatedMonth = nextMap[mKey];
          if (!updatedMonth) return;
          const [yStr, mStr] = mKey.split('-');
          const mYear = parseInt(yStr, 10);
          const mIdx = parseInt(mStr, 10) - 1;
          if (isNaN(mYear) || isNaN(mIdx)) return;
          dirtyFinancialMonthKeysRef.current.add(mKey);
          const opId = generateOpId();
          enqueuePendingMonth(user.uid, mKey, mYear, mIdx, updatedMonth, opId, {
            baseData: prevMap[mKey],
          });
          if (isCloudSyncReady && canSyncOnline) {
            saveMonthToFirestoreSerialized(user.uid, mKey, mYear, mIdx, updatedMonth)
              .then(() => {
                removePendingMonthFromQueue(user.uid, mKey, opId);
                setPendingQueueTick(t => t + 1);
              })
              .catch(() => {
                setSyncStatus(isOnlineRef.current ? 'error' : 'offline');
              });
          }
        });
        setPendingQueueTick(t => t + 1);
        if (!canSyncOnline && (!isOnline || isOfflineSession)) {
          setSyncStatus('offline');
        }
      }
    }

    persistExtraIncomeCategoriesChange(remaining);
  };

  const handleAddFixedExpense = (expense: Omit<FixedExpense, 'id'>) => {
    const safeAmount = Number.isFinite(Number(expense.amount)) && Number(expense.amount) >= 0 ? Number(expense.amount) : 0;
    const newExpense: FixedExpense = {
      ...expense,
      amount: safeAmount,
      id: `f_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    pendingFixedIdsRef.current.add(newExpense.id);
    deletedFixedIdsRef.current.delete(`${currentKey}::${newExpense.id}`);
    deletedFixedIdsRef.current.delete(newExpense.id);
    modifiedFixedIdsRef.current.delete(newExpense.id);
    persistTombstones();

    mutateMonthData(currentKey, currentMonth => {
      const prevFixed = currentMonth.fixedExpenses || [];
      const nextFixed = [...prevFixed, newExpense];
      const [kYear, kMonth] = currentKey.split('-').map(Number);
      const targetYear = !isNaN(kYear) ? kYear : year;
      const targetMonth = !isNaN(kMonth) ? kMonth - 1 : month;

      const updatedJarAdjustments = recalculateMonthFixedExpensesWithJarProtection({
        year: targetYear,
        month: targetMonth,
        income: currentMonth.income,
        savingsRate: currentMonth.savingsRate ?? 0,
        previousFixedExpenses: prevFixed,
        nextFixedExpenses: nextFixed,
        extraDaysPosition: currentMonth.extraDaysPosition || 'end',
        currentJarAdjustments: currentMonth.jarAdjustments,
      });

      return {
        ...currentMonth,
        fixedExpenses: nextFixed,
        jarAdjustments: updatedJarAdjustments,
      };
    });
  };

  const handleDeleteFixedExpense = (id: string) => {
    deletedFixedIdsRef.current.set(`${currentKey}::${id}`, Date.now());
    pendingFixedIdsRef.current.delete(id);
    modifiedFixedIdsRef.current.delete(id);
    persistTombstones();

    mutateMonthData(currentKey, currentMonth => {
      const prevFixed = currentMonth.fixedExpenses || [];
      const nextFixed = prevFixed.filter(e => e.id !== id);
      const [kYear, kMonth] = currentKey.split('-').map(Number);
      const targetYear = !isNaN(kYear) ? kYear : year;
      const targetMonth = !isNaN(kMonth) ? kMonth - 1 : month;

      const updatedJarAdjustments = recalculateMonthFixedExpensesWithJarProtection({
        year: targetYear,
        month: targetMonth,
        income: currentMonth.income,
        savingsRate: currentMonth.savingsRate ?? 0,
        previousFixedExpenses: prevFixed,
        nextFixedExpenses: nextFixed,
        extraDaysPosition: currentMonth.extraDaysPosition || 'end',
        currentJarAdjustments: currentMonth.jarAdjustments,
      });

      return {
        ...currentMonth,
        fixedExpenses: nextFixed,
        jarAdjustments: updatedJarAdjustments,
      };
    });
  };

  const handleToggleFixedExpensePaid = (id: string, targetMonthKey?: string) => {
    let keyToUpdate = targetMonthKey || currentKey;
    if (!targetMonthKey) {
      const foundEntry = Object.entries(latestMonthsDataRef.current).find(([_, mData]) =>
        (mData.fixedExpenses || []).some(e => e.id === id)
      );
      if (foundEntry) {
        keyToUpdate = foundEntry[0];
      }
    }

    modifiedFixedIdsRef.current.set(id, Date.now());
    deletedFixedIdsRef.current.delete(`${keyToUpdate}::${id}`);
    deletedFixedIdsRef.current.delete(id);
    persistTombstones();

    const [tYearStr, tMonthStr] = keyToUpdate.split('-');
    const parsedTY = parseInt(tYearStr, 10);
    const parsedTM = parseInt(tMonthStr, 10) - 1;
    const tYear = !isNaN(parsedTY) ? parsedTY : year;
    const tMonth = !isNaN(parsedTM) ? parsedTM : month;

    mutateMonthData(
      keyToUpdate,
      monthData => ({
        ...monthData,
        fixedExpenses: (monthData.fixedExpenses || []).map(e => e.id === id ? { ...e, isPaid: !e.isPaid } : e),
      }),
      { targetYear: tYear, targetMonth: tMonth }
    );
  };

  const handleUpdateFixedExpense = (id: string, updatedFields: Partial<FixedExpense>) => {
    modifiedFixedIdsRef.current.set(id, Date.now());
    deletedFixedIdsRef.current.delete(`${currentKey}::${id}`);
    deletedFixedIdsRef.current.delete(id);
    persistTombstones();

    const sanitizedFields: Partial<FixedExpense> = { ...updatedFields };
    if (sanitizedFields.amount !== undefined) {
      const amt = Number(sanitizedFields.amount);
      sanitizedFields.amount = Number.isFinite(amt) && amt >= 0 ? amt : 0;
    }

    mutateMonthData(currentKey, currentMonth => {
      const prevFixed = currentMonth.fixedExpenses || [];
      const nextFixed = prevFixed.map(e => e.id === id ? { ...e, ...sanitizedFields } : e);
      const [kYear, kMonth] = currentKey.split('-').map(Number);
      const targetYear = !isNaN(kYear) ? kYear : year;
      const targetMonth = !isNaN(kMonth) ? kMonth - 1 : month;

      const updatedJarAdjustments = recalculateMonthFixedExpensesWithJarProtection({
        year: targetYear,
        month: targetMonth,
        income: currentMonth.income,
        savingsRate: currentMonth.savingsRate ?? 0,
        previousFixedExpenses: prevFixed,
        nextFixedExpenses: nextFixed,
        extraDaysPosition: currentMonth.extraDaysPosition || 'end',
        currentJarAdjustments: currentMonth.jarAdjustments,
      });

      return {
        ...currentMonth,
        fixedExpenses: nextFixed,
        jarAdjustments: updatedJarAdjustments,
      };
    });
  };

  const handleAddVariableExpense = (expense: Omit<VariableExpense, 'id'>) => {
    const normalizedDate = expense.date ? normalizeIsoDateToMonthBounds(expense.date) : null;
    const cleanDate = normalizedDate || `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const [expYear, expMonth] = cleanDate.split('-').map(Number);
    const targetKey = getMonthKey(expYear, expMonth - 1);
    const safeAmount = Number.isFinite(Number(expense.amount)) && Number(expense.amount) >= 0 ? Number(expense.amount) : 0;

    const newExpense: VariableExpense = {
      ...expense,
      amount: safeAmount,
      date: cleanDate,
      id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };

    pendingExpenseIdsRef.current.add(newExpense.id);
    deletedExpenseIdsRef.current.delete(`${targetKey}::${newExpense.id}`);
    deletedExpenseIdsRef.current.delete(newExpense.id);
    persistTombstones();

    mutateMonthData(
      targetKey,
      currentMonth => ({
        ...currentMonth,
        variableExpenses: [...(currentMonth.variableExpenses || []), newExpense],
      }),
      { targetYear: expYear, targetMonth: expMonth - 1 }
    );
  };

  const handleDeleteVariableExpense = (id: string) => {
    deletedExpenseIdsRef.current.set(`${currentKey}::${id}`, Date.now());
    pendingExpenseIdsRef.current.delete(id);
    persistTombstones();

    mutateMonthData(currentKey, currentMonth => ({
      ...currentMonth,
      variableExpenses: (currentMonth.variableExpenses || []).filter(e => e.id !== id),
    }));
  };

  const handleUpdateVariableExpense = (id: string, updatedFields: Partial<VariableExpense>) => {
    pendingExpenseIdsRef.current.add(id);

    const sanitizedFields: Partial<VariableExpense> = { ...updatedFields };
    if (sanitizedFields.amount !== undefined) {
      const amt = Number(sanitizedFields.amount);
      sanitizedFields.amount = Number.isFinite(amt) && amt >= 0 ? amt : 0;
    }

    const existing = (latestMonthsDataRef.current[currentKey]?.variableExpenses || []).find(e => e.id === id);
    const rawNextDate = sanitizedFields.date || existing?.date;
    const normalizedDate = rawNextDate ? normalizeIsoDateToMonthBounds(rawNextDate) : null;
    if (normalizedDate) {
      if (sanitizedFields.date !== undefined) {
        sanitizedFields.date = normalizedDate;
      }
      const [expYear, expMonth] = normalizedDate.split('-').map(Number);
      const targetKey = getMonthKey(expYear, expMonth - 1);
      if (targetKey !== currentKey && existing) {
        deletedExpenseIdsRef.current.set(`${currentKey}::${id}`, Date.now());
        deletedExpenseIdsRef.current.delete(`${targetKey}::${id}`);
        deletedExpenseIdsRef.current.delete(id);
        persistTombstones();
        const updatedItem: VariableExpense = { ...existing, ...sanitizedFields, date: normalizedDate };
        mutateMonthData(
          currentKey,
          currentMonth => ({
            ...currentMonth,
            variableExpenses: (currentMonth.variableExpenses || []).filter(e => e.id !== id),
          }),
          {
            alsoUpdateKey: targetKey,
            alsoYear: expYear,
            alsoMonth: expMonth - 1,
            alsoUpdater: targetMonthData => ({
              ...targetMonthData,
              variableExpenses: [...(targetMonthData.variableExpenses || []).filter(e => e.id !== id), updatedItem],
            }),
          }
        );
        return;
      }
    }

    deletedExpenseIdsRef.current.delete(`${currentKey}::${id}`);
    deletedExpenseIdsRef.current.delete(id);
    persistTombstones();

    mutateMonthData(currentKey, currentMonth => ({
      ...currentMonth,
      variableExpenses: (currentMonth.variableExpenses || []).map(e =>
        e.id === id ? { ...e, ...sanitizedFields } : e
      ),
    }));
  };

  const handleAddExtraIncome = (extraIncome: Omit<ExtraIncome, 'id'>) => {
    const normalizedDate = extraIncome.date ? normalizeIsoDateToMonthBounds(extraIncome.date) : null;
    const cleanDate = normalizedDate || `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const [incYear, incMonth] = cleanDate.split('-').map(Number);
    const targetKey = getMonthKey(incYear, incMonth - 1);
    const safeAmount = Number.isFinite(Number(extraIncome.amount)) && Number(extraIncome.amount) >= 0 ? Number(extraIncome.amount) : 0;
    const impactTarget: ExtraIncomeImpactTarget =
      extraIncome.impactTarget === 'income' ? 'income' : 'jar';
    const rawJarNum = Number(extraIncome.targetJarNumber);
    const sanitizedJarNum =
      impactTarget === 'jar' && Number.isInteger(rawJarNum) && rawJarNum >= 1 && rawJarNum <= 5
        ? rawJarNum
        : undefined;

    const newExtraIncome: ExtraIncome = {
      ...extraIncome,
      amount: safeAmount,
      date: cleanDate,
      impactTarget,
      id: `ei_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    if (sanitizedJarNum !== undefined) {
      newExtraIncome.targetJarNumber = sanitizedJarNum;
    } else {
      delete newExtraIncome.targetJarNumber;
    }

    pendingExtraIncomeIdsRef.current.add(newExtraIncome.id);
    deletedExtraIncomeIdsRef.current.delete(`${targetKey}::${newExtraIncome.id}`);
    deletedExtraIncomeIdsRef.current.delete(newExtraIncome.id);
    persistTombstones();

    mutateMonthData(
      targetKey,
      currentMonth => {
        const prevIncome = Math.max(0, Number(currentMonth.income) || 0);
        const nextIncome =
          impactTarget === 'income'
            ? Math.max(0, prevIncome + safeAmount)
            : prevIncome;
        const updatedJarAdjustments =
          impactTarget === 'income'
            ? recalculateMonthIncomeChangeWithJarProtection({
                year: incYear,
                month: incMonth - 1,
                previousIncome: prevIncome,
                nextIncome,
                savingsRate: currentMonth.savingsRate ?? 0,
                fixedExpenses: currentMonth.fixedExpenses || [],
                extraDaysPosition: currentMonth.extraDaysPosition || 'end',
                currentJarAdjustments: currentMonth.jarAdjustments,
              })
            : currentMonth.jarAdjustments;

        return {
          ...currentMonth,
          income: nextIncome,
          extraIncomes: [...(currentMonth.extraIncomes || []), newExtraIncome],
          jarAdjustments: updatedJarAdjustments,
        };
      },
      { targetYear: incYear, targetMonth: incMonth - 1 }
    );
  };

  const handleDeleteExtraIncome = (id: string) => {
    deletedExtraIncomeIdsRef.current.set(`${currentKey}::${id}`, Date.now());
    pendingExtraIncomeIdsRef.current.delete(id);
    persistTombstones();

    mutateMonthData(currentKey, currentMonth => {
      const existing = (currentMonth.extraIncomes || []).find(ei => ei.id === id);
      const removedIncomeDelta =
        existing && existing.impactTarget === 'income'
          ? -(Number(existing.amount) || 0)
          : 0;
      const prevIncome = Math.max(0, Number(currentMonth.income) || 0);
      const nextIncome = Math.max(0, prevIncome + removedIncomeDelta);
      const [kYear, kMonth] = currentKey.split('-').map(Number);
      const targetYear = !isNaN(kYear) ? kYear : year;
      const targetMonth = !isNaN(kMonth) ? kMonth - 1 : month;
      const updatedJarAdjustments =
        removedIncomeDelta !== 0
          ? recalculateMonthIncomeChangeWithJarProtection({
              year: targetYear,
              month: targetMonth,
              previousIncome: prevIncome,
              nextIncome,
              savingsRate: currentMonth.savingsRate ?? 0,
              fixedExpenses: currentMonth.fixedExpenses || [],
              extraDaysPosition: currentMonth.extraDaysPosition || 'end',
              currentJarAdjustments: currentMonth.jarAdjustments,
            })
          : currentMonth.jarAdjustments;

      return {
        ...currentMonth,
        income: nextIncome,
        extraIncomes: (currentMonth.extraIncomes || []).filter(ei => ei.id !== id),
        jarAdjustments: updatedJarAdjustments,
      };
    });
  };

  const handleUpdateExtraIncome = (id: string, updatedFields: Partial<ExtraIncome>) => {
    pendingExtraIncomeIdsRef.current.add(id);

    const sanitizedFields: Partial<ExtraIncome> = { ...updatedFields };
    if (sanitizedFields.amount !== undefined) {
      const amt = Number(sanitizedFields.amount);
      sanitizedFields.amount = Number.isFinite(amt) && amt >= 0 ? amt : 0;
    }
    if (sanitizedFields.impactTarget !== undefined) {
      sanitizedFields.impactTarget =
        sanitizedFields.impactTarget === 'income' ? 'income' : 'jar';
    }
    if (sanitizedFields.targetJarNumber !== undefined) {
      const rawJarNum = Number(sanitizedFields.targetJarNumber);
      if (Number.isInteger(rawJarNum) && rawJarNum >= 1 && rawJarNum <= 5) {
        sanitizedFields.targetJarNumber = rawJarNum;
      } else {
        delete sanitizedFields.targetJarNumber;
      }
    }

    const existing = (latestMonthsDataRef.current[currentKey]?.extraIncomes || []).find(ei => ei.id === id);
    const rawNextDate = sanitizedFields.date || existing?.date;
    const normalizedDate = rawNextDate ? normalizeIsoDateToMonthBounds(rawNextDate) : null;
    if (normalizedDate) {
      if (sanitizedFields.date !== undefined) {
        sanitizedFields.date = normalizedDate;
      }
      const [incYear, incMonth] = normalizedDate.split('-').map(Number);
      const targetKey = getMonthKey(incYear, incMonth - 1);
      if (targetKey !== currentKey && existing) {
        deletedExtraIncomeIdsRef.current.set(`${currentKey}::${id}`, Date.now());
        deletedExtraIncomeIdsRef.current.delete(`${targetKey}::${id}`);
        deletedExtraIncomeIdsRef.current.delete(id);
        persistTombstones();
        const updatedItem: ExtraIncome = { ...existing, ...sanitizedFields, date: normalizedDate };
        const nextImpactTarget: ExtraIncomeImpactTarget =
          updatedItem.impactTarget === 'income' ? 'income' : 'jar';
        if (nextImpactTarget === 'income') {
          delete updatedItem.targetJarNumber;
        }
        const nextIncomeAdd = nextImpactTarget === 'income' ? (Number(updatedItem.amount) || 0) : 0;
        const [kYear, kMonth] = currentKey.split('-').map(Number);
        const sourceYear = !isNaN(kYear) ? kYear : year;
        const sourceMonth = !isNaN(kMonth) ? kMonth - 1 : month;

        mutateMonthData(
          currentKey,
          currentMonth => {
            const currExisting = (currentMonth.extraIncomes || []).find(ei => ei.id === id) || existing;
            const prevIncomeSub =
              currExisting.impactTarget === 'income' ? (Number(currExisting.amount) || 0) : 0;
            const prevIncome = Math.max(0, Number(currentMonth.income) || 0);
            const nextIncome = Math.max(0, prevIncome - prevIncomeSub);
            const sourceJarAdjustments =
              prevIncomeSub !== 0
                ? recalculateMonthIncomeChangeWithJarProtection({
                    year: sourceYear,
                    month: sourceMonth,
                    previousIncome: prevIncome,
                    nextIncome,
                    savingsRate: currentMonth.savingsRate ?? 0,
                    fixedExpenses: currentMonth.fixedExpenses || [],
                    extraDaysPosition: currentMonth.extraDaysPosition || 'end',
                    currentJarAdjustments: currentMonth.jarAdjustments,
                  })
                : currentMonth.jarAdjustments;

            return {
              ...currentMonth,
              income: nextIncome,
              extraIncomes: (currentMonth.extraIncomes || []).filter(ei => ei.id !== id),
              jarAdjustments: sourceJarAdjustments,
            };
          },
          {
            alsoUpdateKey: targetKey,
            alsoYear: incYear,
            alsoMonth: incMonth - 1,
            alsoUpdater: targetMonthData => {
              const prevTargetIncome = Math.max(0, Number(targetMonthData.income) || 0);
              const nextTargetIncome = Math.max(0, prevTargetIncome + nextIncomeAdd);
              const targetJarAdjustments =
                nextIncomeAdd !== 0
                  ? recalculateMonthIncomeChangeWithJarProtection({
                      year: incYear,
                      month: incMonth - 1,
                      previousIncome: prevTargetIncome,
                      nextIncome: nextTargetIncome,
                      savingsRate: targetMonthData.savingsRate ?? 0,
                      fixedExpenses: targetMonthData.fixedExpenses || [],
                      extraDaysPosition: targetMonthData.extraDaysPosition || 'end',
                      currentJarAdjustments: targetMonthData.jarAdjustments,
                    })
                  : targetMonthData.jarAdjustments;

              return {
                ...targetMonthData,
                income: nextTargetIncome,
                extraIncomes: [
                  ...(targetMonthData.extraIncomes || []).filter(ei => ei.id !== id),
                  { ...updatedItem, impactTarget: nextImpactTarget },
                ],
                jarAdjustments: targetJarAdjustments,
              };
            },
          }
        );
        return;
      }
    }

    deletedExtraIncomeIdsRef.current.delete(`${currentKey}::${id}`);
    deletedExtraIncomeIdsRef.current.delete(id);
    persistTombstones();

    mutateMonthData(currentKey, currentMonth => {
      const currList = currentMonth.extraIncomes || [];
      const currExisting = currList.find(ei => ei.id === id);
      const oldContrib =
        currExisting && currExisting.impactTarget === 'income'
          ? (Number(currExisting.amount) || 0)
          : 0;
      const nextItem = currExisting
        ? { ...currExisting, ...sanitizedFields }
        : null;
      const newContrib =
        nextItem && nextItem.impactTarget === 'income'
          ? (Number(nextItem.amount) || 0)
          : 0;
      const incomeDelta = newContrib - oldContrib;
      const prevIncome = Math.max(0, Number(currentMonth.income) || 0);
      const nextIncome = Math.max(0, prevIncome + incomeDelta);
      const [kYear, kMonth] = currentKey.split('-').map(Number);
      const targetYear = !isNaN(kYear) ? kYear : year;
      const targetMonth = !isNaN(kMonth) ? kMonth - 1 : month;
      const updatedJarAdjustments =
        incomeDelta !== 0
          ? recalculateMonthIncomeChangeWithJarProtection({
              year: targetYear,
              month: targetMonth,
              previousIncome: prevIncome,
              nextIncome,
              savingsRate: currentMonth.savingsRate ?? 0,
              fixedExpenses: currentMonth.fixedExpenses || [],
              extraDaysPosition: currentMonth.extraDaysPosition || 'end',
              currentJarAdjustments: currentMonth.jarAdjustments,
            })
          : currentMonth.jarAdjustments;

      return {
        ...currentMonth,
        income: nextIncome,
        extraIncomes: currList.map(ei => {
          if (ei.id !== id) return ei;
          const merged: ExtraIncome = { ...ei, ...sanitizedFields };
          if (merged.impactTarget === 'income') {
            delete merged.targetJarNumber;
          }
          return merged;
        }),
        jarAdjustments: updatedJarAdjustments,
      };
    });
  };

  // Optional manual helper: copy fixed expenses and categories from previous month
  const previousMonthDate = new Date(year, month - 1, 1);
  const previousMonthKey = getMonthKey(previousMonthDate.getFullYear(), previousMonthDate.getMonth());
  const previousMonthData = monthsData[previousMonthKey];
  const handleCopyFromPreviousMonth = () => {
    const prevMonthData = latestMonthsDataRef.current[previousMonthKey];
    if (!prevMonthData) {
      setConfirmDialog({
        type: 'info',
        title: t.copyPreviousMonthTitle,
        message: t.noPreviousMonthData,
      });
      return;
    }

    setConfirmDialog({
      type: 'copy',
      title: t.copyPreviousMonthTitle,
      message: `${t.confirmCopy} (${monthNames[month]} ${year} ← ${monthNames[previousMonthDate.getMonth()]} ${previousMonthDate.getFullYear()})`,
      confirmLabel: t.copyPreviousMonthBtn.replace('{month}', monthNames[previousMonthDate.getMonth()]),
    });
  };

  const handleRequestResetCurrentMonth = () => {
    setConfirmDialog({
      type: 'resetMonth',
      title: t.resetMonthModalTitle,
      message: t.resetMonthConfirmDesc
        .replace('{month}', monthNames[month] || '')
        .replace('{year}', String(year)),
      confirmLabel: t.resetMonthConfirmBtn,
    });
  };

  const handleConfirmDialogAction = () => {
    if (!confirmDialog) return;

    if (confirmDialog.type === 'copy') {
      const prevMonthData = latestMonthsDataRef.current[previousMonthKey];
      if (!prevMonthData) {
        setConfirmDialog({
          type: 'info',
          title: t.copyPreviousMonthTitle,
          message: t.noPreviousMonthData,
        });
        return;
      }

      const currentSnapshot = latestMonthsDataRef.current[currentKey] || activeMonthData;
      const now = Date.now();
      for (const f of currentSnapshot.fixedExpenses || []) {
        const key = `${currentKey}::${f.id}`;
        deletedFixedIdsRef.current.set(key, now);
        pendingFixedIdsRef.current.delete(f.id);
        pendingFixedIdsRef.current.delete(key);
        modifiedFixedIdsRef.current.delete(f.id);
        modifiedFixedIdsRef.current.delete(key);
      }
      for (const ei of currentSnapshot.extraIncomes || []) {
        const key = `${currentKey}::${ei.id}`;
        deletedExtraIncomeIdsRef.current.set(key, now);
        pendingExtraIncomeIdsRef.current.delete(ei.id);
        pendingExtraIncomeIdsRef.current.delete(key);
      }

      const targetDaysInMonth = getDaysInMonth(year, month);
      const globalCategories = loadGlobalCategories(user?.uid, isGuestMode);
      const currentExtraIncomeCategories =
        extraIncomeCategoriesRef.current?.length > 0
          ? extraIncomeCategoriesRef.current
          : loadExtraIncomeCategories(user?.uid, isGuestMode);

      const applyCopyUpdater = (current: MonthData): MonthData => {
        const copied = buildCopiedMonthFromPrevious({
          currentMonth: current,
          previousMonth: prevMonthData,
          globalCategories,
          targetDaysInMonth,
          extraIncomeCategories: currentExtraIncomeCategories,
          targetYear: year,
          targetMonth: month,
        });

        for (const f of copied.fixedExpenses || []) {
          pendingFixedIdsRef.current.add(f.id);
          deletedFixedIdsRef.current.delete(`${currentKey}::${f.id}`);
          deletedFixedIdsRef.current.delete(f.id);
        }
        for (const ei of copied.extraIncomes || []) {
          pendingExtraIncomeIdsRef.current.add(ei.id);
          deletedExtraIncomeIdsRef.current.delete(`${currentKey}::${ei.id}`);
          deletedExtraIncomeIdsRef.current.delete(ei.id);
        }

        return copied;
      };

      const log = currentSnapshot.lastJarAdjustmentLog;
      if (log?.transferredToNextMonth && log.nextMonthKey) {
        const nextKey = log.nextMonthKey;
        const [nYStr, nMStr] = nextKey.split('-');
        const nY = parseInt(nYStr, 10);
        const nM = parseInt(nMStr, 10) - 1;

        mutateMonthData(
          currentKey,
          applyCopyUpdater,
          {
            alsoUpdateKey: nextKey,
            alsoYear: nY,
            alsoMonth: nM,
            alsoUpdater: nextData => ({
              ...nextData,
              jarAdjustments: revertCrossMonthOverbudgetTransfer(
                nY,
                nM,
                Number(log.diff) || 0,
                nextData.jarAdjustments
              ),
            }),
          }
        );
      } else {
        updateActiveMonth(applyCopyUpdater);
      }
      persistTombstones();
      setConfirmDialog(null);
      return;
    }

    if (confirmDialog.type === 'resetMonth') {
      const currentSnapshot = latestMonthsDataRef.current[currentKey] || activeMonthData;
      const now = Date.now();

      for (const f of currentSnapshot.fixedExpenses || []) {
        const key = `${currentKey}::${f.id}`;
        deletedFixedIdsRef.current.set(key, now);
        pendingFixedIdsRef.current.delete(f.id);
        pendingFixedIdsRef.current.delete(key);
        modifiedFixedIdsRef.current.delete(f.id);
        modifiedFixedIdsRef.current.delete(key);
      }
      for (const v of currentSnapshot.variableExpenses || []) {
        const key = `${currentKey}::${v.id}`;
        deletedExpenseIdsRef.current.set(key, now);
        pendingExpenseIdsRef.current.delete(v.id);
        pendingExpenseIdsRef.current.delete(key);
      }
      for (const ei of currentSnapshot.extraIncomes || []) {
        const key = `${currentKey}::${ei.id}`;
        deletedExtraIncomeIdsRef.current.set(key, now);
        pendingExtraIncomeIdsRef.current.delete(ei.id);
        pendingExtraIncomeIdsRef.current.delete(key);
      }
      persistTombstones();

      const log = currentSnapshot.lastJarAdjustmentLog;
      if (log?.transferredToNextMonth && log.nextMonthKey) {
        const nextKey = log.nextMonthKey;
        const [nYStr, nMStr] = nextKey.split('-');
        const nY = parseInt(nYStr, 10);
        const nM = parseInt(nMStr, 10) - 1;

        mutateMonthData(
          currentKey,
          current => buildResetMonthData(current),
          {
            alsoUpdateKey: nextKey,
            alsoYear: nY,
            alsoMonth: nM,
            alsoUpdater: nextData => ({
              ...nextData,
              jarAdjustments: revertCrossMonthOverbudgetTransfer(
                nY,
                nM,
                Number(log.diff) || 0,
                nextData.jarAdjustments
              ),
            }),
          }
        );
      } else {
        updateActiveMonth(current => buildResetMonthData(current));
      }

      setConfirmDialog(null);
      return;
    }

    setConfirmDialog(null);
  };

  const pendingSyncCount = useMemo(() => {
    if (!user || isGuestMode) return 0;
    return getPendingSyncQueue(user.uid).length;
  }, [user?.uid, isGuestMode, monthsData, extraIncomeCategories, currency, language, syncStatus, isOnline, pendingQueueTick]);

  if (isWaitingInitialOnlineSync) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-lg shadow-blue-500/20 mb-4 animate-pulse">
          <img src="/nita-logo.jpg" alt="NITA" className="w-full h-full object-cover" />
        </div>
        <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-wider font-serif">NITA</h2>
        <p className="text-xs text-blue-600 dark:text-blue-400 font-bold mt-1 tracking-widest uppercase">
          {t.authTagline}
        </p>
        <div className="mt-6 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
          <span>{t.authSyncingFinances}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex flex-col transition-colors">
      
      {/* Unified Sticky Header Container: Header + Ingreso Neto Mensual permanently sticky on mobile and desktop */}
      <div ref={stickyHeaderRef} className="sticky top-0 z-30 w-full shadow-xs bg-white dark:bg-slate-900 transition-colors">
        <Header
          month={month}
          year={year}
          currency={currency}
          daysInMonth={daysInMonth}
          extraDays={calcDetails.extraDays}
          expenses={fixedExpenses}
          categories={categories}
          currentDay={currentDay}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenOnboarding={() => setIsOnboardingOpen(true)}
          onResetMonth={handleRequestResetCurrentMonth}
          updateAvailable={updateAvailable}
          onApplyUpdate={applyUpdate}
          onCheckForUpdate={checkForUpdate}
          isCheckingUpdate={isCheckingUpdate}
          isUpdating={isUpdating}
          lastUpdateMessage={lastCheckMessage}
          onForceCleanReload={forceCleanReload}
          onMonthChange={handleMonthChange}
          onYearChange={handleYearChange}
          onMonthYearChange={handleMonthYearChange}
          onCurrencyChange={handleCurrencyChange}
          onTogglePaid={handleToggleFixedExpensePaid}
          alertSettings={alertSettings}
          onAlertSettingsChange={setAlertSettings}
          language={language}
          onLanguageChange={handleLanguageChange}
          syncStatus={syncStatus}
          pendingSyncCount={pendingSyncCount}
          unresolvedConflictCount={Object.keys(activeConflicts).length}
          nextMonthExpenses={nextMonthExpenses}
          nextMonthYear={nextYear}
          nextMonth={nextMonth}
          onManualSync={handleManualSync}
          isSyncingManual={isSyncingManual}
        />
      </div>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl pc:max-w-[1400px] w-full mx-auto px-4 sm:px-6 lg:px-5 pc:px-8 pt-6 sm:pt-0 pb-28 sm:pb-6 space-y-6 lg:space-y-4 pc:space-y-6">
        


        {/* Desktop & Notebook Navigation Tabs Bar (Visible únicamente en pantallas medianas y de escritorio: sm en adelante, fija al desplazarse) */}
        <div
          ref={desktopTabsRef}
          style={{ top: `${stickyHeaderHeight}px` }}
          className="hidden sm:grid sm:grid-cols-3 lg:grid-cols-5 sm:sticky z-20 gap-1.5 p-1.5 lg:p-1 pc:p-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-t-0 border-slate-200 dark:border-slate-800 rounded-b-2xl w-full text-xs font-bold text-slate-600 dark:text-slate-300 shadow-sm transition-colors"
        >
          <button
            type="button"
            onClick={() => handleSelectTab('all')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 xl:px-3 py-2 sm:py-2.5 lg:py-2 pc:py-2.5 rounded-xl transition-all cursor-pointer w-full text-center ${
              activeTab === 'all'
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-black'
                : 'hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="truncate">{t.tabAll}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('extraIncomes')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 xl:px-3 py-2 sm:py-2.5 lg:py-2 pc:py-2.5 rounded-xl transition-all cursor-pointer w-full text-center ${
              activeTab === 'extraIncomes'
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-black'
                : 'hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <span className="truncate">{t.tabExtraIncomes}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('jars')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 xl:px-3 py-2 sm:py-2.5 lg:py-2 pc:py-2.5 rounded-xl transition-all cursor-pointer w-full text-center ${
              activeTab === 'jars'
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-black'
                : 'hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <JarIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="truncate">{t.tabJars}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('fixed')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 xl:px-3 py-2 sm:py-2.5 lg:py-2 pc:py-2.5 rounded-xl transition-all cursor-pointer w-full text-center ${
              activeTab === 'fixed'
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-black'
                : 'hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <Receipt className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="truncate">{t.tabFixed}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('daily')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 xl:px-3 py-2 sm:py-2.5 lg:py-2 pc:py-2.5 rounded-xl transition-all cursor-pointer w-full text-center ${
              activeTab === 'daily'
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-black'
                : 'hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">{t.tabDaily}</span>
          </button>
        </div>

        {/* Sync Conflict Resolution Banner (visible across all tabs when unresolved conflicts exist) */}
        {user && Object.keys(activeConflicts).length > 0 && (
          <div
            data-testid="sync-conflict-banner"
            className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
          >
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-black text-amber-900 dark:text-amber-100">
                  {t.conflictBannerTitle.replace('{count}', String(Object.keys(activeConflicts).length))}
                </h3>
                <p className="text-xs text-amber-800 dark:text-amber-200/90 mt-0.5 leading-snug">
                  {t.conflictBannerDesc}
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="open-conflict-modal-btn"
              onClick={() => {
                setConflictResolveError(null);
                setIsConflictModalOpen(true);
              }}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black transition-colors cursor-pointer shrink-0 self-start sm:self-auto shadow-xs whitespace-nowrap"
            >
              {t.conflictResolveBtn}
            </button>
          </div>
        )}

        {/* View Layout Switcher */}
        <div ref={sectionStartRef}>
        {activeTab === 'all' && (
          <div className="space-y-6 lg:space-y-4 pc:space-y-6">
            {/* Urgent Due Dates Alert Banner (Visible exclusivamente en Vista Completa) */}
            <DueAlertBanner
              expenses={fixedExpenses}
              currency={currency}
              currentDay={currentDay}
              onTogglePaid={handleToggleFixedExpensePaid}
              alertSettings={alertSettings}
              language={language}
              year={year}
              month={month}
              nextMonthExpenses={nextMonthExpenses}
              nextMonthYear={nextYear}
              nextMonth={nextMonth}
              userId={isGuestMode ? undefined : user?.uid}
              isGuestMode={isGuestMode}
            />

            {/* Optional Manual Clone Banner if current month is empty and previous month has incomes or fixed expenses */}
            {fixedExpenses.length === 0 &&
              extraIncomes.length === 0 &&
              previousMonthData &&
              ((previousMonthData.fixedExpenses?.length || 0) > 0 ||
                (previousMonthData.extraIncomes?.length || 0) > 0) && (
              <div className="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 text-indigo-900 dark:text-indigo-200">
                  <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>
                    {monthNames[month]} {year} · {t.confirmCopy}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyFromPreviousMonth}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-colors cursor-pointer shrink-0 self-start sm:self-auto shadow-2xs"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t.copyPreviousMonthBtn.replace('{month}', monthNames[previousMonthDate.getMonth()])}</span>
                </button>
              </div>
            )}

            {/* Primary KPI Summary: Ingreso Neto, Gastos Variables y Barra de Ahorro (Sólo en Vista Completa) */}
            <MetricCards
              income={totalMonthlyIncome}
              savingsRate={savingsRate}
              onSavingsRateChange={handleSavingsRateChange}
              currency={currency}
              language={language}
              year={year}
              month={month}
            />

            {/* Control de Ingresos Extras (Ubicado antes de la distribución en frascos) */}
            <ExtraIncomesSection
              extraIncomes={extraIncomes}
              categories={extraIncomeCategories}
              currency={currency}
              month={month}
              year={year}
              daysInMonth={daysInMonth}
              extraDaysPosition={extraDaysPosition}
              language={language}
              onAddExtraIncome={handleAddExtraIncome}
              onDeleteExtraIncome={handleDeleteExtraIncome}
              onUpdateExtraIncome={handleUpdateExtraIncome}
              onAddCategory={handleAddExtraIncomeCategory}
              onUpdateCategoryColor={handleUpdateExtraIncomeCategoryColor}
              onUpdateCategoryLabel={handleUpdateExtraIncomeCategoryLabel}
              onDeleteCategory={handleDeleteExtraIncomeCategory}
            />

            {/* The 5 Frascos Section */}
            <FiveJarsSection
              remainingJars={remainingJars}
              currency={currency}
              currentDay={currentDay}
              monthlyRemaining={monthlyRemaining}
              extraDaysPosition={extraDaysPosition}
              onExtraDaysPositionChange={handleExtraDaysPositionChange}
              language={language}
              year={year}
              month={month}
              onAdjustExceededJar={handleAdjustExceededJar}
              onResetJarAdjustments={handleResetJarAdjustments}
              hasActiveAdjustments={hasOverbudgetJarAdjustments(activeMonthData.jarAdjustments)}
              lastAdjustmentLog={activeMonthData.lastJarAdjustmentLog}
            />

            {/* Gastos Fijos y Obligaciones (Ancho Completo) */}
            <FixedExpensesSection
              expenses={fixedExpenses}
              categories={categories}
              currency={currency}
              totalIncome={totalMonthlyIncome}
              onAddExpense={handleAddFixedExpense}
              onDeleteExpense={handleDeleteFixedExpense}
              onTogglePaid={handleToggleFixedExpensePaid}
              onUpdateExpense={handleUpdateFixedExpense}
              onAddCategory={handleAddCategory}
              onUpdateCategoryColor={handleUpdateCategoryColor}
              onUpdateCategoryLabel={handleUpdateCategoryLabel}
              onDeleteCategory={handleDeleteCategory}
              language={language}
              month={month}
              year={year}
              daysInMonth={daysInMonth}
            />

            {/* Control de Gastos Diarios y Variables (Por debajo de Gastos Fijos, Ancho Completo) */}
            <DailyExpensesSection
              expenses={variableExpenses}
              categories={categories}
              currency={currency}
              month={month}
              year={year}
              dailyBudget={calcDetails.dailyBaseBudget}
              daysInMonth={daysInMonth}
              language={language}
              onAddExpense={handleAddVariableExpense}
              onDeleteExpense={handleDeleteVariableExpense}
              onUpdateExpense={handleUpdateVariableExpense}
              onAddCategory={handleAddCategory}
              onUpdateCategoryColor={handleUpdateCategoryColor}
              onUpdateCategoryLabel={handleUpdateCategoryLabel}
              onDeleteCategory={handleDeleteCategory}
            />
          </div>
        )}

        {activeTab === 'jars' && (
          <div className="space-y-6">
            <FiveJarsSection
              remainingJars={remainingJars}
              currency={currency}
              currentDay={currentDay}
              monthlyRemaining={monthlyRemaining}
              extraDaysPosition={extraDaysPosition}
              onExtraDaysPositionChange={handleExtraDaysPositionChange}
              language={language}
              year={year}
              month={month}
              onAdjustExceededJar={handleAdjustExceededJar}
              onResetJarAdjustments={handleResetJarAdjustments}
              hasActiveAdjustments={hasOverbudgetJarAdjustments(activeMonthData.jarAdjustments)}
              lastAdjustmentLog={activeMonthData.lastJarAdjustmentLog}
            />
          </div>
        )}

        {activeTab === 'fixed' && (
          <div className="space-y-6">
            <FixedExpensesSection
              expenses={fixedExpenses}
              categories={categories}
              currency={currency}
              totalIncome={totalMonthlyIncome}
              onAddExpense={handleAddFixedExpense}
              onDeleteExpense={handleDeleteFixedExpense}
              onTogglePaid={handleToggleFixedExpensePaid}
              onUpdateExpense={handleUpdateFixedExpense}
              onAddCategory={handleAddCategory}
              onUpdateCategoryColor={handleUpdateCategoryColor}
              onUpdateCategoryLabel={handleUpdateCategoryLabel}
              onDeleteCategory={handleDeleteCategory}
              language={language}
              month={month}
              year={year}
              daysInMonth={daysInMonth}
            />
          </div>
        )}

        {activeTab === 'daily' && (
          <div className="space-y-6">
            <DailyExpensesSection
              expenses={variableExpenses}
              categories={categories}
              currency={currency}
              month={month}
              year={year}
              dailyBudget={calcDetails.dailyBaseBudget}
              daysInMonth={daysInMonth}
              language={language}
              onAddExpense={handleAddVariableExpense}
              onDeleteExpense={handleDeleteVariableExpense}
              onUpdateExpense={handleUpdateVariableExpense}
              onAddCategory={handleAddCategory}
              onUpdateCategoryColor={handleUpdateCategoryColor}
              onUpdateCategoryLabel={handleUpdateCategoryLabel}
              onDeleteCategory={handleDeleteCategory}
            />
          </div>
        )}

        {activeTab === 'extraIncomes' && (
          <div className="space-y-6">
            <ExtraIncomesSection
              extraIncomes={extraIncomes}
              categories={extraIncomeCategories}
              currency={currency}
              month={month}
              year={year}
              daysInMonth={daysInMonth}
              extraDaysPosition={extraDaysPosition}
              language={language}
              onAddExtraIncome={handleAddExtraIncome}
              onDeleteExtraIncome={handleDeleteExtraIncome}
              onUpdateExtraIncome={handleUpdateExtraIncome}
              onAddCategory={handleAddExtraIncomeCategory}
              onUpdateCategoryColor={handleUpdateExtraIncomeCategoryColor}
              onUpdateCategoryLabel={handleUpdateExtraIncomeCategoryLabel}
              onDeleteCategory={handleDeleteExtraIncomeCategory}
            />
          </div>
        )}
        </div>

      </main>


      {/* Mobile Bottom Fixed Navigation Bar (Visible únicamente en versión móvil, siempre fija en la parte inferior al desplazarse) */}
      <nav 
        aria-label={t.mobileNavAria}
        className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 px-4 py-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(0,0,0,0.08)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.3)] transition-colors"
      >
        <div className="max-w-md mx-auto flex items-center justify-between gap-1">
          {/* 1. A la izquierda: INGRESOS EXTRAS */}
          <button
            type="button"
            onClick={() => handleSelectTab('extraIncomes')}
            aria-label={t.tabExtraIncomes}
            title={t.tabExtraIncomes}
            className={`flex items-center justify-center w-11 h-11 rounded-2xl transition-all cursor-pointer active:scale-95 ${
              activeTab === 'extraIncomes'
                ? 'bg-teal-50 dark:bg-teal-950/70 border border-teal-200 dark:border-teal-800 shadow-xs scale-105'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <TrendingUp className="w-5 h-5 shrink-0 text-teal-600 dark:text-teal-400" />
          </button>

          {/* 2. Seguido a eso: LOS 5 FRASCOS */}
          <button
            type="button"
            onClick={() => handleSelectTab('jars')}
            aria-label={t.tabJars}
            title={t.tabJars}
            className={`flex items-center justify-center w-11 h-11 rounded-2xl transition-all cursor-pointer active:scale-95 ${
              activeTab === 'jars'
                ? 'bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 shadow-xs scale-105'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <JarIcon className="w-5 h-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
          </button>

          {/* 3. En el medio (y un poco más grande en tamaño): VISTA COMPLETA */}
          <button
            type="button"
            onClick={() => handleSelectTab('all')}
            aria-label={t.tabAll}
            title={t.tabAll}
            className={`flex items-center justify-center w-14 h-14 rounded-2xl transition-all cursor-pointer active:scale-95 shadow-md -my-1 ${
              activeTab === 'all'
                ? 'bg-blue-50 dark:bg-blue-950/80 border-2 border-blue-500 dark:border-blue-400 shadow-blue-500/25 scale-105'
                : 'bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <LayoutDashboard className="w-6 h-6 shrink-0 text-blue-600 dark:text-blue-400" />
          </button>

          {/* 4. Seguido a eso: GASTOS FIJOS */}
          <button
            type="button"
            onClick={() => handleSelectTab('fixed')}
            aria-label={t.tabFixed}
            title={t.tabFixed}
            className={`flex items-center justify-center w-11 h-11 rounded-2xl transition-all cursor-pointer active:scale-95 ${
              activeTab === 'fixed'
                ? 'bg-blue-50 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 shadow-xs scale-105'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <Receipt className="w-5 h-5 shrink-0 text-blue-600 dark:text-blue-400" />
          </button>

          {/* 5. Por último: CONSUMOS DIARIOS */}
          <button
            type="button"
            onClick={() => handleSelectTab('daily')}
            aria-label={t.tabDaily}
            title={t.tabDaily}
            className={`flex items-center justify-center w-11 h-11 rounded-2xl transition-all cursor-pointer active:scale-95 ${
              activeTab === 'daily'
                ? 'bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 shadow-xs scale-105'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <ShoppingBag className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          </button>
        </div>
      </nav>

      {/* Interactive Onboarding Tutorial Modal with Tabs */}
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onClose={handleCloseOnboarding}
        language={language}
      />

      {/* In-app Confirmation & Info Modal (replaces native browser alert/confirm) */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="nita-confirm-dialog-title"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`p-2 rounded-xl shrink-0 ${
                    confirmDialog.type === 'resetMonth'
                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                      : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                  }`}
                >
                  {confirmDialog.type === 'resetMonth' ? (
                    <RotateCcw className="w-5 h-5" />
                  ) : (
                    <Info className="w-5 h-5" />
                  )}
                </div>
                <h3
                  id="nita-confirm-dialog-title"
                  className="text-base font-black text-slate-900 dark:text-white"
                >
                  {confirmDialog.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label={t.closeModal}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {confirmDialog.message}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              {confirmDialog.type !== 'info' && (
                <button
                  type="button"
                  onClick={() => setConfirmDialog(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  {t.cancel}
                </button>
              )}
              <button
                type="button"
                data-testid={confirmDialog.type === 'resetMonth' ? 'confirm-reset-month-btn' : undefined}
                onClick={handleConfirmDialogAction}
                className={`px-4 py-2 rounded-xl text-xs font-black text-white transition-colors cursor-pointer shadow-xs ${
                  confirmDialog.type === 'resetMonth'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                {confirmDialog.type === 'info' ? t.understood : (confirmDialog.confirmLabel || t.understood)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sync Conflict Resolution Modal */}
      {user && isConflictModalOpen && Object.keys(activeConflicts).length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="nita-conflict-modal-title"
          data-testid="sync-conflict-modal"
          onClick={() => {
            if (!resolvingConflictMonthKey) {
              setIsConflictModalOpen(false);
            }
          }}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden transition-colors"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="nita-conflict-modal-title"
                    className="text-sm sm:text-base font-black text-slate-900 dark:text-white"
                  >
                    {t.conflictModalTitle}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {t.conflictModalSubtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(resolvingConflictMonthKey)}
                onClick={() => setIsConflictModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 disabled:opacity-50"
                aria-label={t.closeModal}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 no-scrollbar flex-1">
              {conflictResolveError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {conflictResolveError}
                </div>
              )}

              {Object.entries(activeConflicts).map(([cKey, conflict]) => {
                const [yStr, mStr] = cKey.split('-');
                const parsedY = parseInt(yStr, 10);
                const parsedM = parseInt(mStr, 10) - 1;
                const monthTitle =
                  !isNaN(parsedY) && !isNaN(parsedM) && monthNames[parsedM]
                    ? `${monthNames[parsedM]} ${parsedY}`
                    : cKey;

                const localData = latestMonthsDataRef.current[cKey] || conflict.local;
                const remoteData = conflict.remote;
                const localFixedTotal = (localData?.fixedExpenses || []).reduce((s, f) => s + (Number(f?.amount) || 0), 0);
                const localVarTotal = (localData?.variableExpenses || []).reduce((s, v) => s + (Number(v?.amount) || 0), 0);
                const localExtraTotal = (localData?.extraIncomes || []).reduce((s, ei) => s + (Number(ei?.amount) || 0), 0);
                const remoteFixedTotal = (remoteData?.fixedExpenses || []).reduce((s, f) => s + (Number(f?.amount) || 0), 0);
                const remoteVarTotal = (remoteData?.variableExpenses || []).reduce((s, v) => s + (Number(v?.amount) || 0), 0);
                const remoteExtraTotal = (remoteData?.extraIncomes || []).reduce((s, ei) => s + (Number(ei?.amount) || 0), 0);
                const isResolving = resolvingConflictMonthKey === cKey;

                return (
                  <div
                    key={cKey}
                    data-testid={`conflict-item-${cKey}`}
                    className="border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 space-y-3 bg-slate-50/60 dark:bg-slate-950/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-black text-slate-900 dark:text-white">
                        {monthTitle}
                      </span>
                      {conflict.detectedAt && (
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {t.conflictDetectedAtLabel}{' '}
                          {new Date(conflict.detectedAt).toLocaleString()}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Local Snapshot */}
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900/70 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-black text-blue-700 dark:text-blue-400">
                          <Smartphone className="w-4 h-4 shrink-0" />
                          <span>{t.conflictLocalVersion}</span>
                        </div>
                        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                          <div className="flex justify-between gap-2">
                            <span>{t.conflictIncomeLabel}:</span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {formatCurrency(
                                computeTotalMonthlyIncome(Number(localData?.income) || 0, localData?.extraIncomes || []),
                                currency
                              )}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>{t.conflictSavingsLabel}:</span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {Number(localData?.savingsRate) || 0}%
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>{t.conflictFixedLabel}:</span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {t.conflictItemsCount.replace('{count}', String(localData?.fixedExpenses?.length || 0))} · {formatCurrency(localFixedTotal, currency)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>{t.conflictVariableLabel}:</span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {t.conflictItemsCount.replace('{count}', String(localData?.variableExpenses?.length || 0))} · {formatCurrency(localVarTotal, currency)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>{t.conflictExtraIncomesLabel}:</span>
                            <span className="font-bold text-teal-700 dark:text-teal-400">
                              {t.conflictItemsCount.replace('{count}', String(localData?.extraIncomes?.length || 0))} · +{formatCurrency(localExtraTotal, currency)}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(resolvingConflictMonthKey)}
                          data-testid={`conflict-keep-local-${cKey}`}
                          onClick={() => handleResolveConflictWithLocal(cKey)}
                          className="w-full mt-2 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-black transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          {isResolving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>{isResolving ? t.conflictResolvingBtn : t.conflictKeepLocalBtn}</span>
                        </button>
                      </div>

                      {/* Cloud Snapshot */}
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/70 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-black text-indigo-700 dark:text-indigo-400">
                          <Cloud className="w-4 h-4 shrink-0" />
                          <span>{t.conflictRemoteVersion}</span>
                        </div>
                        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                          <div className="flex justify-between gap-2">
                            <span>{t.conflictIncomeLabel}:</span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {formatCurrency(
                                computeTotalMonthlyIncome(Number(remoteData?.income) || 0, remoteData?.extraIncomes || []),
                                currency
                              )}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>{t.conflictSavingsLabel}:</span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {Number(remoteData?.savingsRate) || 0}%
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>{t.conflictFixedLabel}:</span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {t.conflictItemsCount.replace('{count}', String(remoteData?.fixedExpenses?.length || 0))} · {formatCurrency(remoteFixedTotal, currency)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>{t.conflictVariableLabel}:</span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {t.conflictItemsCount.replace('{count}', String(remoteData?.variableExpenses?.length || 0))} · {formatCurrency(remoteVarTotal, currency)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>{t.conflictExtraIncomesLabel}:</span>
                            <span className="font-bold text-teal-700 dark:text-teal-400">
                              {t.conflictItemsCount.replace('{count}', String(remoteData?.extraIncomes?.length || 0))} · +{formatCurrency(remoteExtraTotal, currency)}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(resolvingConflictMonthKey)}
                          data-testid={`conflict-use-remote-${cKey}`}
                          onClick={() => handleResolveConflictWithRemote(cKey)}
                          className="w-full mt-2 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-black transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          {isResolving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>{isResolving ? t.conflictResolvingBtn : t.conflictUseRemoteBtn}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Non-destructive PWA update prompt */}
      {updateAvailable && !dismissedUpdatePrompt && !showUpdateNotice && (
        <div
          data-testid="pwa-update-prompt"
          className="fixed bottom-24 sm:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 bg-slate-900 dark:bg-slate-800 text-white border border-slate-700/80 px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom duration-300 sm:max-w-md"
        >
          <RefreshCw className={`w-5 h-5 text-blue-400 shrink-0 ${isUpdating ? 'animate-spin' : ''}`} />
          <div className="flex-1 min-w-0 text-xs sm:text-sm font-bold leading-snug">
            {isUpdating ? t.updatingNita : t.newVersionAvailable}
          </div>
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => void applyUpdate()}
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-black transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            {t.updateNowBtn}
          </button>
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => setDismissedUpdatePrompt(true)}
            className="p-1 hover:bg-slate-700 rounded-lg text-slate-300 cursor-pointer shrink-0 disabled:opacity-50"
            title={t.closeModal}
            aria-label={t.closeModal}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Auto-update toast notification */}
      {showUpdateNotice && (
        <div className="fixed bottom-24 sm:bottom-5 right-5 z-50 bg-emerald-600 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom duration-300 max-w-sm">
          <Sparkles className="w-5 h-5 text-emerald-200 shrink-0" />
          <div className="flex-1 text-xs sm:text-sm font-bold">
            {t.appAutoUpdatedToast}
          </div>
          <button 
            type="button" 
            onClick={() => setShowUpdateNotice(false)} 
            className="p-1 hover:bg-emerald-700 rounded-lg text-emerald-100 cursor-pointer"
            title={t.closeModal}
            aria-label={t.closeModal}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

    </div>
  );
}

function AppShell() {
  const { user, isGuestMode, loading: isAuthLoading } = useAuth();
  const shellT = getTranslations(loadSelectedLanguage(isGuestMode ? undefined : user?.uid, isGuestMode));
  const [hasPendingResetLink, setHasPendingResetLink] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(parsePasswordResetLinkParams(window.location.search));
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncResetLinkState = () => {
      setHasPendingResetLink(Boolean(parsePasswordResetLinkParams(window.location.search)));
    };
    syncResetLinkState();
    window.addEventListener('popstate', syncResetLinkState);
    return () => window.removeEventListener('popstate', syncResetLinkState);
  }, []);

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-lg shadow-blue-500/20 mb-4 animate-pulse">
          <img src="/nita-logo.jpg" alt="NITA" className="w-full h-full object-cover" />
        </div>
        <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-wider font-serif">NITA</h2>
        <p className="text-xs text-blue-600 dark:text-blue-400 font-bold mt-1 tracking-widest uppercase">
          {shellT.authTagline}
        </p>
        <div className="mt-6 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
          <span>{shellT.authSecureLoginLoading}</span>
        </div>
      </div>
    );
  }

  if (hasPendingResetLink) {
    return (
      <AuthScreen
        hasActiveSession={Boolean(user || isGuestMode)}
        onExitResetFlow={() => {
          clearPasswordResetParamsFromUrl();
          setHasPendingResetLink(false);
        }}
      />
    );
  }

  if (!user && !isGuestMode) {
    return <AuthScreen />;
  }

  // Key the MainApp by active identity:
  // - User A: key="user_A"
  // - User B: key="user_B"
  // - Guest mode: key="guest"
  // When logging out, user becomes null and MainApp is completely unmounted, clearing all memory state.
  const identityKey = user ? `user_${user.uid}` : 'guest';
  return <MainApp key={identityKey} />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
