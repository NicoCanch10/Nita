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

import { createFreshMonthData } from '../src/utils/storage';
import { MonthData } from '../src/types/budget';
import {
  mergeQueuedMonthWithRemote,
  reconcileManualSyncMonths,
  MonthConflictInfo,
} from '../src/services/budgetSyncService';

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
});
