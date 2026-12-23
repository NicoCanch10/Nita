import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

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
  normalizeIsoDateToMonthBounds,
  calculateFiveJars,
} from '../src/utils/calendar';
import {
  toSafeNonNegativeNumber,
  sanitizeJarAdjustments,
  cleanFixedExpense,
  cleanVariableExpense,
  cleanCategory,
  parseFixedExpenses,
  parseVariableExpenses,
  processRemoteMonthsSnapshot,
} from '../src/services/budgetSyncService';
import {
  createFreshMonthData,
  enqueuePendingMonth,
  getPendingSyncQueue,
  removePendingSyncItemUnconditionally,
} from '../src/utils/storage';
import { getTranslations } from '../src/utils/languages';
import { MonthData } from '../src/types/budget';

describe('NITA Critical Audit Regression Suite', () => {
  const userId = 'user_critical_audit_test';

  beforeEach(() => {
    localStorage.clear();
  });

  test('1. Calendar date clamping normalizes invalid days (Feb 30, leap years) and keeps 5-Jars sum equal to total variable spent', () => {
    assert.equal(normalizeIsoDateToMonthBounds('2026-02-30'), '2026-02-28');
    assert.equal(normalizeIsoDateToMonthBounds('2025-02-29'), '2025-02-28');
    assert.equal(normalizeIsoDateToMonthBounds('2024-02-31'), '2024-02-29');
    assert.equal(normalizeIsoDateToMonthBounds('2026-04-31T12:00:00Z'), '2026-04-30');
    assert.equal(normalizeIsoDateToMonthBounds('invalid-date'), null);

    const expenses = [
      { id: 'v1', date: '2026-02-10', description: 'Almuerzo', amount: 1500, category: 'food' },
      { id: 'v2', date: '2026-02-30', description: 'Fecha inválida en feb', amount: 2500, category: 'food' },
    ];
    const totalSpent = expenses.reduce((s, e) => s + e.amount, 0);
    const jarsCalc = calculateFiveJars(2026, 1, 20000, 'remaining', expenses, 'end');
    const jarsSpentSum = jarsCalc.jars.reduce((s, j) => s + j.spent, 0);

    assert.equal(totalSpent, 4000);
    assert.equal(jarsSpentSum, 4000, 'Out-of-range day 2026-02-30 must clamp into Jar 5 rather than vanish');
  });

  test('2. Finite number & payload length sanitization rejects NaN, Infinity, negatives, and oversized strings', () => {
    assert.equal(toSafeNonNegativeNumber(Infinity), 0);
    assert.equal(toSafeNonNegativeNumber(-Infinity), 0);
    assert.equal(toSafeNonNegativeNumber(NaN), 0);
    assert.equal(toSafeNonNegativeNumber(-500), 0);
    assert.equal(toSafeNonNegativeNumber(1234.5), 1234.5);

    const cleanAdj = sanitizeJarAdjustments({ 1: 100, 2: Infinity, 3: NaN, bad: 50 });
    assert.deepEqual(cleanAdj, { 1: 100 });

    const fixed = cleanFixedExpense({
      id: 'f1',
      name: 'x'.repeat(200),
      amount: Infinity,
      dueDate: 99,
      category: 'housing',
      isPaid: false,
    });
    assert.equal(fixed.name.length, 150);
    assert.equal(fixed.amount, 0);
    assert.equal(fixed.dueDate, undefined);

    const variable = cleanVariableExpense({
      id: 'v1',
      date: '2026-02-31',
      description: 'y'.repeat(250),
      amount: NaN,
      category: 'food',
    });
    assert.equal(variable.date, '2026-02-28');
    assert.equal(variable.description.length, 200);
    assert.equal(variable.amount, 0);

    const cat = cleanCategory({ id: 'c1', label: 'z'.repeat(130), color: '#000000' });
    assert.equal(cat.label.length, 100);

    const parsedFixed = parseFixedExpenses([{ id: 'f2', name: 'Gas', amount: Infinity }]);
    assert.equal(parsedFixed[0].amount, 0);
    const parsedVar = parseVariableExpenses([{ id: 'v2', date: '2026-02-30', description: 'Café', amount: -20 }]);
    assert.equal(parsedVar[0].date, '2026-02-28');
    assert.equal(parsedVar[0].amount, 0);
  });

  test('3. Month-scoped tombstones prevent cross-month move resurrection and reset resurrection', () => {
    const febKey = '2026-02';
    const marKey = '2026-03';
    const movedExpense = {
      id: 'v_moved_1',
      date: '2026-03-05',
      description: 'Compra movida',
      amount: 3200,
      category: 'food',
    };

    enqueuePendingMonth(userId, febKey, 2026, 1, createFreshMonthData(), 'op_feb');
    enqueuePendingMonth(
      userId,
      marKey,
      2026,
      2,
      { ...createFreshMonthData(), variableExpenses: [movedExpense] },
      'op_mar'
    );

    const deletedExpenseIds = new Map<string, number>();
    // Moving v_moved_1 from Feb -> Mar adds a tombstone ONLY for Feb
    deletedExpenseIds.set(`${febKey}::v_moved_1`, Date.now());

    const prevMonths: Record<string, MonthData> = {
      [febKey]: createFreshMonthData(),
      [marKey]: { ...createFreshMonthData(), variableExpenses: [movedExpense] },
    };

    // Stale remote snapshot still has v_moved_1 in Feb and does not yet have it in Mar
    const remoteMonths: Record<string, MonthData> = {
      [febKey]: {
        ...createFreshMonthData(),
        variableExpenses: [{ ...movedExpense, date: '2026-02-28' }],
      },
      [marKey]: createFreshMonthData(),
    };

    const { updatedMonths } = processRemoteMonthsSnapshot(
      remoteMonths,
      prevMonths,
      {},
      new Set(['v_moved_1']),
      new Set(),
      deletedExpenseIds,
      new Map(),
      new Map(),
      userId
    );

    assert.equal(updatedMonths[febKey].variableExpenses.length, 0, 'Feb must not resurrect moved expense');
    assert.equal(updatedMonths[marKey].variableExpenses.length, 1, 'Mar must keep moved expense');
    assert.equal(updatedMonths[marKey].variableExpenses[0].id, 'v_moved_1');
  });

  test('4. processRemoteMonthsSnapshot preserves queued local extraDaysPosition, jarAdjustments, lastJarAdjustmentLog, and categories', () => {
    const mKey = '2026-05';
    const localData: MonthData = {
      ...createFreshMonthData([{ id: 'custom_1', label: 'Mascotas', color: '#112233', isCustom: true }]),
      income: 120000,
      savingsRate: 25,
      extraDaysPosition: 'start',
      jarAdjustments: { 2: 500, 3: -500 },
      lastJarAdjustmentLog: {
        date: '2026-05-10T10:00:00.000Z',
        exceededJarTitle: 'Semana 1',
        diff: 500,
        transferredToNextMonth: false,
      },
    };
    enqueuePendingMonth(userId, mKey, 2026, 4, localData, 'op_meta');

    const remoteData: MonthData = {
      ...createFreshMonthData(),
      income: 90000,
      savingsRate: 10,
      extraDaysPosition: 'end',
      jarAdjustments: {},
      lastJarAdjustmentLog: undefined,
    };

    const { updatedMonths } = processRemoteMonthsSnapshot(
      { [mKey]: remoteData },
      { [mKey]: localData },
      {},
      new Set(),
      new Set(),
      new Map(),
      new Map(),
      new Map(),
      userId
    );

    assert.equal(updatedMonths[mKey].extraDaysPosition, 'start');
    assert.deepEqual(updatedMonths[mKey].jarAdjustments, { 2: 500, 3: -500 });
    assert.equal(updatedMonths[mKey].lastJarAdjustmentLog?.exceededJarTitle, 'Semana 1');
    assert.ok(updatedMonths[mKey].categories.some(c => c.id === 'custom_1'));
  });

  test('5. Conflict resolution queue cleanup & UI / handler audit invariants', () => {
    const mKey = '2026-06';
    enqueuePendingMonth(userId, mKey, 2026, 5, { ...createFreshMonthData(), income: 5000 }, 'op_conflict');
    assert.equal(getPendingSyncQueue(userId).length, 1);

    const removed = removePendingSyncItemUnconditionally(`${userId}_month_${mKey}`);
    assert.equal(removed, true);
    assert.equal(getPendingSyncQueue(userId).length, 0);

    // Ensure conflict UI, maxLength, and localized conflict strings exist across all 7 languages
    const appSource = [
      fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8'),
      fs.readFileSync(path.resolve('src/components/AppDialogs.tsx'), 'utf-8'),
    ].join('\n');
    assert.ok(appSource.includes('data-testid="sync-conflict-banner"'));
    assert.ok(appSource.includes('data-testid="sync-conflict-modal"'));
    assert.ok(appSource.includes('fetchMonthsFromFirestore(user.uid)'));
    assert.ok(appSource.includes('unresolvedConflictsRef.current[mKey]'));

    for (const lang of ['es', 'en', 'ca', 'pt', 'fr', 'it', 'de']) {
      const dict = getTranslations(lang);
      assert.ok(dict.conflictBannerTitle.length > 0, `Missing conflictBannerTitle for ${lang}`);
      assert.ok(dict.conflictKeepLocalBtn.length > 0, `Missing conflictKeepLocalBtn for ${lang}`);
      assert.ok(dict.conflictUseRemoteBtn.length > 0, `Missing conflictUseRemoteBtn for ${lang}`);
    }
  });
});
