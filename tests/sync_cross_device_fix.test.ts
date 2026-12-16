import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

class MockLocalStorage {
  private store: Map<string, string> = new Map();

  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  get length(): number {
    return this.store.size;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] || null;
  }
}

if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = new MockLocalStorage();
}

import {
  createFreshMonthData,
  enqueuePendingMonth,
  getPendingSyncQueue,
} from '../src/utils/storage';
import {
  AVAILABLE_LANGUAGES,
  getTranslations,
} from '../src/utils/languages';
import { MonthData } from '../src/types/budget';
import {
  mergeQueuedMonthWithRemote,
  reconcileManualSyncMonths,
  MonthConflictInfo,
} from '../src/services/budgetSyncService';
import {
  shouldForceTokenRefreshOnResume,
  shouldPullRemoteOnResume,
  shouldFlushOnBackgroundHide,
} from '../src/utils/syncLifecycle';

describe('Cross-device Google account sync reconciliation fixes', () => {
  const monthKey = '2026-12';

  beforeEach(() => {
    localStorage.clear();
  });

  test('1. Pull-first manual sync adopts Phone remote consumos and does NOT upload stale Desktop cache', () => {
    const staleDesktopMonth: MonthData = {
      ...createFreshMonthData(),
      income: 500000,
      variableExpenses: [
        { id: 'v_shared_1', date: '2026-12-02', description: 'Supermercado', amount: 12000, category: 'food' },
      ],
    };

    const phoneRemoteMonth: MonthData = {
      ...createFreshMonthData(),
      income: 500000,
      createdAt: '2026-12-01T10:00:00.000Z',
      variableExpenses: [
        { id: 'v_shared_1', date: '2026-12-02', description: 'Supermercado', amount: 12000, category: 'food' },
        { id: 'v_phone_2', date: '2026-12-05', description: 'Café móvil', amount: 3500, category: 'food' },
        { id: 'v_phone_3', date: '2026-12-06', description: 'Farmacia móvil', amount: 9800, category: 'health' },
      ],
    };

    const res = reconcileManualSyncMonths({
      remoteMonths: { [monthKey]: phoneRemoteMonth },
      localMonths: { [monthKey]: staleDesktopMonth },
      activeConflicts: {},
      pendingMonthKeys: new Set(),
      dirtyMonthKeys: new Set(),
    });

    assert.equal(Object.keys(res.monthsToUpload).length, 0, 'Desktop stale cache must NOT overwrite Firestore');
    assert.equal(res.mergedMonths[monthKey]?.variableExpenses.length, 3);
    assert.deepEqual(
      res.mergedMonths[monthKey]?.variableExpenses.map(v => v.id),
      ['v_shared_1', 'v_phone_2', 'v_phone_3']
    );
  });

  test('2. Empty Desktop active month adopts Phone remote consumos without overwriting cloud', () => {
    const emptyDesktopMonth: MonthData = createFreshMonthData();
    const phoneRemoteMonth: MonthData = {
      ...createFreshMonthData(),
      income: 350000,
      variableExpenses: [
        { id: 'v_phone_1', date: '2026-12-04', description: 'Carga combustible', amount: 25000, category: 'transport' },
      ],
    };

    const res = reconcileManualSyncMonths({
      remoteMonths: { [monthKey]: phoneRemoteMonth },
      localMonths: { [monthKey]: emptyDesktopMonth },
      activeConflicts: {},
      pendingMonthKeys: new Set(),
      dirtyMonthKeys: new Set(),
    });

    assert.equal(Object.keys(res.monthsToUpload).length, 0);
    assert.equal(res.mergedMonths[monthKey]?.income, 350000);
    assert.equal(res.mergedMonths[monthKey]?.variableExpenses[0]?.id, 'v_phone_1');
  });

  test('3. Queued offline Desktop consumos merge bidirectionally with Phone remote consumos while honoring tombstones', () => {
    const now = Date.now();
    const desktopQueued: MonthData = {
      ...createFreshMonthData(),
      income: 400000,
      variableExpenses: [
        { id: 'v_shared', date: '2026-12-01', description: 'Almacén', amount: 5000, category: 'food' },
        { id: 'v_desktop_offline', date: '2026-12-07', description: 'Panadería PC', amount: 2100, category: 'food' },
      ],
    };

    const phoneRemote: MonthData = {
      ...createFreshMonthData(),
      income: 400000,
      createdAt: '2026-12-01T08:00:00.000Z',
      variableExpenses: [
        { id: 'v_shared', date: '2026-12-01', description: 'Almacén', amount: 5000, category: 'food' },
        { id: 'v_deleted_on_desktop', date: '2026-12-03', description: 'Borrado en PC', amount: 1500, category: 'other' },
        { id: 'v_phone_added', date: '2026-12-06', description: 'Verdulería móvil', amount: 6400, category: 'food' },
      ],
    };

    const deletedExpenseIds = new Map<string, number>([[`${monthKey}::v_deleted_on_desktop`, now - 5000]]);

    const mergedDirect = mergeQueuedMonthWithRemote({
      monthKey,
      localData: desktopQueued,
      remoteData: phoneRemote,
      pendingExpenseIds: new Set(['v_desktop_offline']),
      deletedExpenseIds,
      isMonthInQueue: true,
      now,
    });

    assert.equal(mergedDirect.createdAt, '2026-12-01T08:00:00.000Z');
    assert.deepEqual(
      mergedDirect.variableExpenses.map(v => v.id),
      ['v_shared', 'v_phone_added', 'v_desktop_offline']
    );

    const res = reconcileManualSyncMonths({
      remoteMonths: { [monthKey]: phoneRemote },
      localMonths: { [monthKey]: desktopQueued },
      activeConflicts: {},
      pendingMonthKeys: new Set([monthKey]),
      pendingExpenseIds: new Set(['v_desktop_offline']),
      deletedExpenseIds: new Map([[`${monthKey}::v_deleted_on_desktop`, now - 5000]]),
      now,
    });

    assert.ok(res.monthsToUpload[monthKey], 'Merged payload should be queued to upload');
    assert.deepEqual(
      res.monthsToUpload[monthKey].variableExpenses.map(v => v.id),
      ['v_shared', 'v_phone_added', 'v_desktop_offline']
    );
  });

  test('4. Unresolved conflicts stay protected in mergedMonths and are never uploaded blindly', () => {
    const localConflict: MonthData = {
      ...createFreshMonthData(),
      income: 222000,
    };
    const remoteLatest: MonthData = {
      ...createFreshMonthData(),
      income: 999000,
    };

    const conflicts: Record<string, MonthConflictInfo> = {
      [monthKey]: {
        local: localConflict,
        remote: { ...createFreshMonthData(), income: 111000 },
        reason: 'orphan_local_divergence',
        detectedAt: '2026-12-01T00:00:00.000Z',
      },
    };

    const res = reconcileManualSyncMonths({
      remoteMonths: { [monthKey]: remoteLatest },
      localMonths: { [monthKey]: localConflict },
      activeConflicts: conflicts,
      pendingMonthKeys: new Set([monthKey]),
      dirtyMonthKeys: new Set([monthKey]),
    });

    assert.equal(res.monthsToUpload[monthKey], undefined);
    assert.equal(res.mergedMonths[monthKey]?.income, 222000);
    assert.equal(res.updatedConflicts[monthKey]?.remote.income, 999000);
  });

  test('5. AuthContext, budgetSyncService, App, and SettingsMenu enforce session recovery, server reads, dirty gating, and honest sync status', () => {
    const authSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AuthContext.tsx'), 'utf-8');
    const syncSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/budgetSyncService.ts'), 'utf-8');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    const settingsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/SettingsMenu.tsx'), 'utf-8');

    assert.ok(authSrc.includes('verifyInFlightRef'), 'AuthContext must deduplicate concurrent verifySessionStatus calls');
    assert.ok(authSrc.includes('lastDegradedRecoverableRef'), 'AuthContext must distinguish recoverable degraded sessions');
    assert.ok(syncSrc.includes('getDocsFromServer'), 'budgetSyncService must prefer getDocsFromServer for manual server fetches');
    assert.ok(appSrc.includes('dirtyFinancialMonthKeysRef'), 'App must gate orphan divergence on real financial mutations');
    assert.ok(appSrc.includes('applyAuthoritativeInitialMonths'), 'App must share server-confirmed initial sync across onSnapshot and fallback');
    assert.ok(appSrc.includes('reconcileManualSyncMonths'), 'App manual sync must use pull-first reconciliation');
    assert.ok(!appSrc.includes('persistenceControllerRef.current.getMutationVersion() > 1'), 'Navigation mutationVersion must not trigger false orphan conflicts');
    assert.ok(settingsSrc.includes('statusSyncErrorBadge') && settingsSrc.includes('pendingSyncCount'), 'SettingsMenu must reflect real sync errors and pending uploads');
  });

  test('6. 1-hour wake-up pull & token lifecycle helpers protect mobile wake-ups and pull phone consumos on desktop resume', () => {
    const baseTime = Date.UTC(2026, 11, 16, 10, 0, 0);
    const tokenExpiresAt = baseTime + 60 * 60_000; // 1 hour token lifetime

    // A. Mobile unlocks 20 seconds later while session is already active & token still valid -> skip aggressive refresh
    assert.equal(
      shouldForceTokenRefreshOnResume({
        isFirebaseAuthActive: true,
        lastCheckAt: baseTime,
        tokenExpiresAtMs: tokenExpiresAt,
        now: baseTime + 20_000,
      }),
      false
    );

    // B. Desktop wakes 1 hour later (past 55m window) -> proactively refresh expired 1h token
    assert.equal(
      shouldForceTokenRefreshOnResume({
        isFirebaseAuthActive: true,
        lastCheckAt: baseTime,
        tokenExpiresAtMs: tokenExpiresAt,
        now: baseTime + 60 * 60_000,
      }),
      true
    );

    // C. Degraded session always recovers promptly after 1.5s debounce
    assert.equal(
      shouldForceTokenRefreshOnResume({
        isFirebaseAuthActive: false,
        lastCheckAt: baseTime,
        tokenExpiresAtMs: tokenExpiresAt,
        now: baseTime + 2_000,
      }),
      true
    );

    // D. Desktop resumes 1 hour later with no outgoing queue -> must pull remote server consumos from Phone
    assert.equal(
      shouldPullRemoteOnResume({
        hasUser: true,
        isGuestMode: false,
        isOnline: true,
        isOfflineSession: false,
        isFirebaseAuthActive: true,
        isCloudSyncReady: true,
        hasPendingQueue: false,
        syncStatus: 'synced',
        lastServerSyncAt: baseTime,
        now: baseTime + 60 * 60_000,
      }),
      true
    );

    // E. Rapid tab switch within 5s when healthy & empty queue avoids unnecessary reads
    assert.equal(
      shouldPullRemoteOnResume({
        hasUser: true,
        isGuestMode: false,
        isOnline: true,
        isOfflineSession: false,
        isFirebaseAuthActive: true,
        isCloudSyncReady: true,
        hasPendingQueue: false,
        syncStatus: 'synced',
        lastServerSyncAt: baseTime,
        now: baseTime + 5_000,
      }),
      false
    );

    // F. Pending local queue always forces pull-first reconciliation even within 5s
    assert.equal(
      shouldPullRemoteOnResume({
        hasUser: true,
        isGuestMode: false,
        isOnline: true,
        isOfflineSession: false,
        isFirebaseAuthActive: true,
        isCloudSyncReady: true,
        hasPendingQueue: true,
        syncStatus: 'synced',
        lastServerSyncAt: baseTime,
        now: baseTime + 2_000,
      }),
      true
    );

    // G. Phone app backgrounded with pending consumption -> trigger immediate flush before freeze
    assert.equal(
      shouldFlushOnBackgroundHide({
        visibilityState: 'hidden',
        hasUser: true,
        isGuestMode: false,
        isOnline: true,
        isOfflineSession: false,
        isFirebaseAuthActive: true,
        hasPendingQueue: true,
      }),
      true
    );
  });

  test('7. App and AuthContext enforce unblocked receiver recovery, document visibilitychange/pageshow pull, and retry scheduling', () => {
    const authSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AuthContext.tsx'), 'utf-8');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');

    assert.ok(!appSrc.includes('if (hasPendingSync(user.uid)) {\n            void verifySessionStatus();'), 'Receiving device must not require pending outgoing queue to recover auth');
    assert.ok(!appSrc.includes('if (isOnline && !isFirebaseAuthActive && hasPendingSync(user.uid))'), 'Retry effect must recover degraded auth for receiving devices');
    assert.ok(appSrc.includes("document.addEventListener('visibilitychange', handleVisibilityOrFocus)"), 'Visibility listener must bind on document');
    assert.ok(appSrc.includes("window.addEventListener('pageshow', handleVisibilityOrFocus)"), 'Resume listener must include pageshow');
    assert.ok(appSrc.includes("window.addEventListener('pagehide', handleVisibilityOrFocus)"), 'Hide listener must include pagehide for mobile flush');
    assert.ok(appSrc.includes('performPullFirstSyncRef.current({ showManualSpinner: false })'), 'Resume and queue flush must use pull-first server reconciliation');
    assert.ok(authSrc.includes('scheduleNextRetry'), 'AuthContext degraded recovery must reschedule retries on persistent transient failures');
    assert.ok(authSrc.includes('shouldForceTokenRefreshOnResume'), 'AuthContext must gate resume token refresh safely');
  });

  test('8. 3-way offline/multi-device reconciliation preserves Phone offline expenses and Desktop concurrent savingsRate and income extraIncome', () => {
    localStorage.clear();
    const userId = 'multi_device_user_1';
    const mKey = '2026-12';
    const baseMonth = {
      income: 100000,
      savingsRate: 10,
      extraDaysPosition: 'end' as const,
      categories: [{ id: 'food', label: 'Comida', color: '#22c55e' }],
      fixedExpenses: [],
      variableExpenses: [],
      extraIncomes: [],
    };

    // Phone offline performs 2 sequential edits; original baseData must be preserved
    const phoneEdit1 = {
      ...baseMonth,
      variableExpenses: [
        { id: 'v_phone_1', date: '2026-12-02', description: 'Café', amount: 3000, category: 'food' },
      ],
    };
    const phoneEdit2 = {
      ...phoneEdit1,
      variableExpenses: [
        ...phoneEdit1.variableExpenses,
        { id: 'v_phone_2', date: '2026-12-03', description: 'Taxi', amount: 4500, category: 'food' },
      ],
    };

    enqueuePendingMonth(userId, mKey, 2026, 11, phoneEdit1, 'op1', { baseData: baseMonth });
    enqueuePendingMonth(userId, mKey, 2026, 11, phoneEdit2, 'op2', { baseData: phoneEdit1 });

    const queuedItem = getPendingSyncQueue(userId).find(i => i.monthKey === mKey);
    assert.ok(queuedItem?.baseData);
    assert.strictEqual(queuedItem?.baseData?.variableExpenses.length, 0, 'Original pre-offline baseData must remain intact across consecutive edits');

    // Meanwhile Desktop online changed savingsRate to 25% and added an income-targeted extraIncome (+15000)
    const remoteDesktop = {
      ...baseMonth,
      income: 115000,
      savingsRate: 25,
      extraIncomes: [
        {
          id: 'ei_desktop_1',
          date: '2026-12-04',
          description: 'Bono',
          amount: 15000,
          category: 'extra_bonus',
          impactTarget: 'income' as const,
        },
      ],
    };

    const reconciled = reconcileManualSyncMonths({
      remoteMonths: { [mKey]: remoteDesktop },
      localMonths: { [mKey]: phoneEdit2 },
      queuedMonths: { [mKey]: phoneEdit2 },
      queuedBaseMonths: { [mKey]: queuedItem!.baseData! },
      activeConflicts: {},
      pendingMonthKeys: new Set([mKey]),
      pendingExpenseIds: new Set(['v_phone_1', 'v_phone_2']),
    });

    const merged = reconciled.mergedMonths[mKey];
    assert.strictEqual(merged.variableExpenses.length, 2, 'Both offline phone consumptions are preserved');
    assert.strictEqual(merged.extraIncomes?.length, 1, 'Online desktop extra income is preserved');
    assert.strictEqual(merged.savingsRate, 25, 'Concurrent remote savingsRate change is preserved');
    assert.strictEqual(merged.income, 115000, 'Income reflects desktop addition cleanly');
    assert.ok(reconciled.monthsToUpload[mKey], 'Merged month is marked to replicate back to desktop');
  });

  test('9. Offline connectivity indicator is localized in all supported languages and wired in Header and App', () => {
    for (const lang of AVAILABLE_LANGUAGES) {
      const tr = getTranslations(lang.code);
      assert.ok(tr.offlineBannerTitle.trim().length > 0, `Missing offlineBannerTitle for ${lang.code}`);
      assert.ok(tr.offlineBannerDesc.trim().length > 0, `Missing offlineBannerDesc for ${lang.code}`);
      assert.ok(tr.offlineBannerPending.includes('{count}'), `Missing {count} placeholder in offlineBannerPending for ${lang.code}`);
    }

    const headerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Header.tsx'), 'utf-8');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    assert.ok(headerSrc.includes('data-testid="offline-status-banner"'), 'Header must expose offline-status-banner');
    assert.ok(appSrc.includes('pendingSyncCount={pendingSyncCount}'), 'App must pass pendingSyncCount to Header');
  });
});

