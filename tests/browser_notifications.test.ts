import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  dispatchDueExpenseBrowserNotifications,
  formatLocalDateKey,
  getBrowserNotificationCopy,
  loadBrowserNotificationsEnabled,
  saveBrowserNotificationsEnabled,
  LocalNotificationPayload,
} from '../src/utils/browserNotifications';
import { FixedExpense } from '../src/types/budget';

const store = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => {
    store.set(key, String(value));
  },
  removeItem: (key: string) => {
    store.delete(key);
  },
  clear: () => {
    store.clear();
  },
};

(globalThis as unknown as { localStorage: typeof mockLocalStorage }).localStorage = mockLocalStorage;

const makeExpense = (id: string, name: string, dueDate: number, isPaid = false): FixedExpense => ({
  id,
  name,
  amount: 50000,
  category: 'services',
  dueDate,
  isPaid,
});

describe('NITA — Optional Local Browser Notifications', () => {
  beforeEach(() => {
    mockLocalStorage.clear();
  });

  test('1. Opt-in preference defaults to false and stays isolated per user/guest', () => {
    assert.equal(loadBrowserNotificationsEnabled('user_a', false), false);
    assert.equal(loadBrowserNotificationsEnabled('user_b', false), false);
    assert.equal(loadBrowserNotificationsEnabled(undefined, true), false);

    saveBrowserNotificationsEnabled(true, 'user_a', false);
    assert.equal(loadBrowserNotificationsEnabled('user_a', false), true);
    assert.equal(loadBrowserNotificationsEnabled('user_b', false), false);
    assert.equal(loadBrowserNotificationsEnabled(undefined, true), false);

    saveBrowserNotificationsEnabled(true, undefined, true);
    assert.equal(loadBrowserNotificationsEnabled(undefined, true), true);
    assert.equal(loadBrowserNotificationsEnabled('user_b', false), false);
  });

  test('2. Does not send notifications when disabled, alerts are off, or permission is not granted', async () => {
    const sent: LocalNotificationPayload[] = [];
    const sender = async (payload: LocalNotificationPayload) => {
      sent.push(payload);
      return true;
    };

    const refDate = new Date(2026, 11, 20);
    const expenses = [makeExpense('f1', 'Luz', 20)];

    const rDisabled = await dispatchDueExpenseBrowserNotifications({
      expenses,
      alertSettings: { enabled: true, daysInAdvance: 3 },
      year: 2026,
      month: 11,
      referenceDate: refDate,
      referenceDay: 20,
      permissionOverride: 'granted',
      enabledOverride: false,
      sender,
    });
    assert.equal(rDisabled.sentCount, 0);

    const rAlertsOff = await dispatchDueExpenseBrowserNotifications({
      expenses,
      alertSettings: { enabled: false, daysInAdvance: 3 },
      year: 2026,
      month: 11,
      referenceDate: refDate,
      referenceDay: 20,
      permissionOverride: 'granted',
      enabledOverride: true,
      sender,
    });
    assert.equal(rAlertsOff.sentCount, 0);

    const rDenied = await dispatchDueExpenseBrowserNotifications({
      expenses,
      alertSettings: { enabled: true, daysInAdvance: 3 },
      year: 2026,
      month: 11,
      referenceDate: refDate,
      referenceDay: 20,
      permissionOverride: 'denied',
      enabledOverride: true,
      sender,
    });
    assert.equal(rDenied.sentCount, 0);
    assert.equal(sent.length, 0);
  });

  test('3. Sends individual notifications for 1-2 due items and deduplicates within the same day', async () => {
    const sent: LocalNotificationPayload[] = [];
    const sender = async (payload: LocalNotificationPayload) => {
      sent.push(payload);
      return true;
    };

    const refDate = new Date(2026, 11, 20);
    const expenses = [
      makeExpense('f1', 'Internet', 20),
      makeExpense('f2', 'Alquiler', 22),
      makeExpense('f3', 'Pagado', 20, true),
    ];

    const first = await dispatchDueExpenseBrowserNotifications({
      expenses,
      alertSettings: { enabled: true, daysInAdvance: 3 },
      language: 'es',
      year: 2026,
      month: 11,
      referenceDate: refDate,
      referenceDay: 20,
      userId: 'user_1',
      permissionOverride: 'granted',
      enabledOverride: true,
      sender,
    });

    assert.equal(first.sentCount, 2);
    assert.equal(first.usedSummary, false);
    assert.equal(sent.length, 2);
    assert.ok(sent[0].title.includes('Internet'));
    assert.ok(sent[1].title.includes('Alquiler'));

    // Same day retry -> deduplicated (no spam)
    const second = await dispatchDueExpenseBrowserNotifications({
      expenses,
      alertSettings: { enabled: true, daysInAdvance: 3 },
      language: 'es',
      year: 2026,
      month: 11,
      referenceDate: refDate,
      referenceDay: 20,
      userId: 'user_1',
      permissionOverride: 'granted',
      enabledOverride: true,
      sender,
    });
    assert.equal(second.sentCount, 0);
    assert.equal(second.skippedCount, 2);
    assert.equal(sent.length, 2);

    // Next day -> eligible again
    const nextDay = new Date(2026, 11, 21);
    const third = await dispatchDueExpenseBrowserNotifications({
      expenses,
      alertSettings: { enabled: true, daysInAdvance: 3 },
      language: 'es',
      year: 2026,
      month: 11,
      referenceDate: nextDay,
      referenceDay: 21,
      userId: 'user_1',
      permissionOverride: 'granted',
      enabledOverride: true,
      sender,
    });
    assert.equal(third.sentCount, 2);
    assert.equal(sent.length, 4);
  });

  test('4. Groups 3 or more due expenses into one clean summary notification', async () => {
    const sent: LocalNotificationPayload[] = [];
    const sender = async (payload: LocalNotificationPayload) => {
      sent.push(payload);
      return true;
    };

    const refDate = new Date(2026, 11, 20);
    const expenses = [
      makeExpense('f1', 'Luz', 20),
      makeExpense('f2', 'Gas', 21),
      makeExpense('f3', 'Agua', 22),
      makeExpense('f4', 'Internet', 23),
    ];

    const res = await dispatchDueExpenseBrowserNotifications({
      expenses,
      alertSettings: { enabled: true, daysInAdvance: 3 },
      language: 'es',
      year: 2026,
      month: 11,
      referenceDate: refDate,
      referenceDay: 20,
      userId: 'user_summary',
      permissionOverride: 'granted',
      enabledOverride: true,
      sender,
    });

    assert.equal(res.usedSummary, true);
    assert.equal(res.sentCount, 1);
    assert.equal(sent.length, 1);
    assert.ok(sent[0].title.includes('4'));
    assert.ok(sent[0].body.includes('(+1)'));
    assert.equal(sent[0].tag, `nita-due-summary-${formatLocalDateKey(refDate)}`);
  });

  test('5. Provides localized copy for all 7 supported languages and registers SW click handler', () => {
    for (const lang of ['es', 'ca', 'en', 'pt', 'fr', 'it', 'de']) {
      const copy = getBrowserNotificationCopy(lang);
      assert.ok(copy.title.length > 0, `Missing title for ${lang}`);
      assert.ok(copy.testBtn.length > 0, `Missing testBtn for ${lang}`);
      assert.ok(copy.summaryTitle.includes('{count}'), `Missing {count} in summaryTitle for ${lang}`);
      assert.ok(copy.dueDateNote.includes('{day}'), `Missing {day} in dueDateNote for ${lang}`);
    }

    const swScript = fs.readFileSync(path.resolve('public/sw-notifications.js'), 'utf8');
    assert.ok(swScript.includes("addEventListener('notificationclick'"));
    assert.ok(swScript.includes('clients.matchAll'));
    assert.ok(swScript.includes('clients.openWindow'));

    const viteConfig = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
    assert.ok(viteConfig.includes("importScripts: ['/sw-notifications.js']"));
  });
});
