import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  normalizeLanguageCode,
  getTranslations,
  formatDateByLanguage,
  formatNumericDateByLanguage,
} from '../src/utils/languages.ts';
import {
  DEFAULT_CATEGORIES,
  getCategoryInfo,
  getExtraIncomeCategoryInfo,
} from '../src/utils/currency.ts';
import {
  getExpenseNotifications,
  getAlertSettingsDescription,
  pruneStaleBrowserNotificationKeys,
  checkAndNotifyBrowser,
  loadAlertSettings,
  saveAlertSettings,
  requestNotificationPermission,
  sendBrowserNotification,
  isPreventiveAlertDismissed,
  dismissPreventiveAlert,
  isPushPromptDismissed,
  dismissPushPrompt,
} from '../src/utils/notifications.ts';
import {
  getPendingSyncQueue,
  savePendingSyncQueue,
  loadGlobalCategories,
  saveGlobalCategories,
  loadExtraIncomeCategories,
  saveExtraIncomeCategories,
  loadBudgetState,
  saveBudgetState,
  checkHasLegacyUnassignedData,
  exportLegacyDataBackup,
} from '../src/utils/storage.ts';
import { CategoryManagerModal } from '../src/components/CategoryManagerModal.tsx';
import { MonthCalendarInput } from '../src/components/MonthCalendarInput.tsx';
import { PWAInstallButton } from '../src/components/PWAInstallButton.tsx';
import { FixedExpensesSection } from '../src/components/FixedExpensesSection.tsx';
import { DailyExpensesSection } from '../src/components/DailyExpensesSection.tsx';
import { NotificationCenter } from '../src/components/NotificationCenter.tsx';

function collectSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe('NITA — Correcciones Prioridad 3 de Auditoría Integral', () => {
  test('3.1 No quedan llamadas obsoletas a .substr() en src/', () => {
    const files = collectSourceFiles(path.resolve('src'));
    const matches: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes('.substr(')) {
        matches.push(path.relative(process.cwd(), file));
      }
    }
    assert.deepEqual(matches, [], `Archivos con .substr(: ${matches.join(', ')}`);
  });

  test('3.2 Normalización de subtags de idioma (es-AR, en-US, pt_BR, de-DE) en traducciones, fechas, categorías y notificaciones', () => {
    assert.equal(normalizeLanguageCode('es-AR'), 'es');
    assert.equal(normalizeLanguageCode('en-US'), 'en');
    assert.equal(normalizeLanguageCode('pt_BR'), 'pt');
    assert.equal(normalizeLanguageCode('de-DE'), 'de');
    assert.equal(normalizeLanguageCode('fr-CA'), 'fr');
    assert.equal(normalizeLanguageCode('xx-XX'), 'es');

    assert.equal(getTranslations('en-US').tabAll, getTranslations('en').tabAll);
    assert.equal(getTranslations('es-AR').tabAll, getTranslations('es').tabAll);

    assert.equal(
      formatDateByLanguage('2026-10-15', 'en-US'),
      formatDateByLanguage('2026-10-15', 'en')
    );
    assert.equal(formatNumericDateByLanguage('2026-10-15', 'en-US'), '10/15/2026');
    assert.equal(formatNumericDateByLanguage('2026-10-15', 'de-DE'), '15.10.2026');
    assert.equal(formatNumericDateByLanguage('2026-10-15', 'es-AR'), '15/10/2026');

    assert.equal(getCategoryInfo('housing', undefined, 'es-AR').label, 'Vivienda y Alquiler');
    assert.equal(getCategoryInfo('housing', undefined, 'en-US').label, 'Housing & Rent');
    assert.equal(getExtraIncomeCategoryInfo('extra_salary', undefined, 'es-AR').label, 'Sueldo');
    assert.equal(getExtraIncomeCategoryInfo('extra_salary', undefined, 'en-US').label, 'Salary');

    assert.equal(
      getAlertSettingsDescription({ enabled: true, daysInAdvance: 3 }, 'en-US'),
      '3 days before and on due date'
    );
    const notifs = getExpenseNotifications(
      [
        {
          id: 'exp_1',
          name: 'Rent',
          amount: 1000,
          category: 'housing',
          dueDate: 15,
          isPaid: false,
        },
      ],
      15,
      { enabled: true, daysInAdvance: 3 },
      'en-US',
      2026,
      9,
      new Date(2026, 9, 15)
    );
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].message, 'Due today!');

    const calHtml = renderToStaticMarkup(
      React.createElement(MonthCalendarInput, {
        value: '',
        onChange: () => {},
        month: 9,
        year: 2026,
        daysInMonth: 31,
        language: 'en-US',
      })
    );
    assert.ok(calHtml.includes('placeholder="Optional"'));

    const pwaHtml = renderToStaticMarkup(
      React.createElement(PWAInstallButton, { language: 'en-US' })
    );
    assert.ok(pwaHtml.includes('Download as App'));
  });

  test('3.3 Guardas de localStorage/window sin errores de consola en Node y limpieza de claves viejas nita_notif_*', async () => {
    const origError = console.error;
    const errors: unknown[] = [];
    console.error = (...args: unknown[]) => {
      errors.push(args);
    };
    try {
      assert.deepEqual(getPendingSyncQueue('u1'), []);
      assert.equal(savePendingSyncQueue([]), false);
      assert.ok(loadGlobalCategories('u1', false).length > 0);
      assert.equal(saveGlobalCategories(DEFAULT_CATEGORIES, 'u1', false), false);
      assert.ok(loadExtraIncomeCategories('u1', false).length > 0);
      assert.equal(saveExtraIncomeCategories([], 'u1', false), false);
      const state = loadBudgetState('u1', false);
      assert.equal(typeof state.year, 'number');
      assert.equal(saveBudgetState(state, 'u1', false), false);
      assert.equal(checkHasLegacyUnassignedData(), false);
      assert.deepEqual(exportLegacyDataBackup(), { appData: null, categories: null });

      assert.equal(loadAlertSettings('u1', false).daysInAdvance, 3);
      saveAlertSettings({ enabled: true, daysInAdvance: 5 }, 'u1', false);
      assert.equal(await requestNotificationPermission(), 'denied');
      sendBrowserNotification('Test', 'Body');
      assert.equal(isPreventiveAlertDismissed('e1', 5, 2026, 9, 'u1', false), false);
      dismissPreventiveAlert('e1', 5, 2026, 9, 'u1', false);
      assert.equal(isPushPromptDismissed('u1', false), false);
      dismissPushPrompt('u1', false);
      assert.deepEqual(errors, [], 'No deben emitirse console.error cuando localStorage/window no existen');
    } finally {
      console.error = origError;
    }

    // Simular localStorage y Notification en memoria para verificar poda de claves antiguas
    const store = new Map<string, string>([
      ['nita_notif_exp1_3_2026-10-14', 'true'],
      ['nita_notif_exp1_0_2026-10-14_user_abc', 'true'],
      ['nita_notif_exp1_0_2026-10-15_user_abc', 'true'],
      ['nita_user_budget_abc', '{"keep":true}'],
    ]);

    const prevLocalStorage = (globalThis as any).localStorage;
    const prevWindow = (globalThis as any).window;
    const prevNotification = (globalThis as any).Notification;

    (globalThis as any).localStorage = {
      get length() {
        return store.size;
      },
      key(index: number) {
        return Array.from(store.keys())[index] ?? null;
      },
      getItem(key: string) {
        return store.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        store.set(key, String(value));
      },
      removeItem(key: string) {
        store.delete(key);
      },
    };
    (globalThis as any).Notification = class MockNotification {
      static permission: NotificationPermission = 'granted';
      constructor(_title: string, _opts?: NotificationOptions) {}
    };
    (globalThis as any).window = { Notification: (globalThis as any).Notification };

    try {
      const removed = pruneStaleBrowserNotificationKeys('2026-10-15');
      assert.equal(removed, 2);
      assert.equal(store.has('nita_notif_exp1_3_2026-10-14'), false);
      assert.equal(store.has('nita_notif_exp1_0_2026-10-14_user_abc'), false);
      assert.equal(store.has('nita_notif_exp1_0_2026-10-15_user_abc'), true);
      assert.equal(store.has('nita_user_budget_abc'), true);

      store.set('nita_notif_exp2_1_2026-10-13_guest', 'true');
      checkAndNotifyBrowser(
        [
          {
            expenseId: 'exp2',
            name: 'Luz',
            amount: 500,
            category: 'services',
            dueDate: 15,
            type: 'today',
            daysLeft: 0,
            message: '¡Vence hoy!',
          },
        ],
        { enabled: true, daysInAdvance: 3 },
        'es-AR',
        undefined,
        true,
        new Date(2026, 9, 15)
      );
      assert.equal(store.has('nita_notif_exp2_1_2026-10-13_guest'), false);
      assert.equal(store.get('nita_notif_exp2_0_2026-10-15_guest'), 'true');
    } finally {
      if (prevLocalStorage === undefined) delete (globalThis as any).localStorage;
      else (globalThis as any).localStorage = prevLocalStorage;
      if (prevWindow === undefined) delete (globalThis as any).window;
      else (globalThis as any).window = prevWindow;
      if (prevNotification === undefined) delete (globalThis as any).Notification;
      else (globalThis as any).Notification = prevNotification;
    }
  });

  test('3.4 Guardas defensivas de arrays en secciones y limpieza de temporizador en MonthCalendarInput', () => {
    const fixedHtml = renderToStaticMarkup(
      React.createElement(FixedExpensesSection, {
        expenses: undefined as any,
        categories: DEFAULT_CATEGORIES,
        currency: 'ARS',
        totalIncome: 100000,
        onAddExpense: () => {},
        onDeleteExpense: () => {},
        onTogglePaid: () => {},
        onUpdateExpense: () => {},
        onAddCategory: () => {},
        onUpdateCategoryColor: () => {},
        onDeleteCategory: () => {},
        language: 'es-AR',
        month: 9,
        year: 2026,
        daysInMonth: 31,
      })
    );
    assert.ok(fixedHtml.includes('0 / 0'));

    const dailyHtml = renderToStaticMarkup(
      React.createElement(DailyExpensesSection, {
        expenses: undefined as any,
        categories: DEFAULT_CATEGORIES,
        currency: 'ARS',
        month: 9,
        year: 2026,
        dailyBudget: 1000,
        daysInMonth: 31,
        onAddExpense: () => {},
        onDeleteExpense: () => {},
        onAddCategory: () => {},
        onUpdateCategoryColor: () => {},
        onDeleteCategory: () => {},
        language: 'es-AR',
      })
    );
    assert.ok(dailyHtml.length > 0);

    const dailySource = fs.readFileSync(path.resolve('src/components/DailyExpensesSection.tsx'), 'utf8');
    assert.ok(dailySource.includes('safeExpenses.find('));
    assert.equal(dailySource.includes('? expenses.find('), false);

    const calSource = fs.readFileSync(path.resolve('src/components/MonthCalendarInput.tsx'), 'utf8');
    assert.ok(calSource.includes('pointerResetTimerRef'));
    assert.ok(calSource.includes('window.clearTimeout(pointerResetTimerRef.current)'));
  });

  test('3.5 Accesibilidad y teclado (role="dialog", Escape y aria-label) en modales y menús', () => {
    const catModalHtml = renderToStaticMarkup(
      React.createElement(CategoryManagerModal, {
        isOpen: true,
        onClose: () => {},
        categories: DEFAULT_CATEGORIES,
        onAddCategory: () => {},
        onUpdateCategoryColor: () => {},
        onDeleteCategory: () => {},
        language: 'en-US',
      })
    );
    assert.ok(catModalHtml.includes('role="dialog"'));
    assert.ok(catModalHtml.includes('aria-modal="true"'));
    assert.ok(catModalHtml.includes('aria-labelledby="nita-category-manager-title"'));
    assert.ok(catModalHtml.includes('aria-label="Color tag: Housing &amp; Rent"'));

    const catModalSource = fs.readFileSync(path.resolve('src/components/CategoryManagerModal.tsx'), 'utf8');
    assert.ok(catModalSource.includes("if (e.key === 'Escape')"));
    assert.ok(catModalSource.includes('onClick={onClose}'));

    const notifHtml = renderToStaticMarkup(
      React.createElement(NotificationCenter, {
        expenses: [],
        categories: DEFAULT_CATEGORIES,
        currency: 'ARS',
        currentDay: 15,
        onTogglePaid: () => {},
        language: 'en-US',
        year: 2026,
        month: 9,
        initialOpen: true,
      })
    );
    assert.ok(notifHtml.includes('role="dialog"'));
    assert.ok(notifHtml.includes('aria-label="Close"'));

    const notifSource = fs.readFileSync(path.resolve('src/components/NotificationCenter.tsx'), 'utf8');
    assert.ok(notifSource.includes("if (event.key === 'Escape')"));

    const settingsSource = fs.readFileSync(path.resolve('src/components/SettingsMenu.tsx'), 'utf8');
    assert.ok(settingsSource.includes("if (event.key === 'Escape')"));
    assert.ok(settingsSource.includes('role="dialog"'));
    assert.ok(settingsSource.includes('aria-label={t.closeModal}'));

    const authSource = fs.readFileSync(path.resolve('src/components/AuthScreen.tsx'), 'utf8');
    assert.ok(authSource.includes('aria-label={t.dismissAlert}'));
    assert.ok(authSource.includes('aria-label={t.authPasswordLabel}'));
  });
});
