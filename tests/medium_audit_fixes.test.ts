import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const mockStorage = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (key: string) => (mockStorage.has(key) ? mockStorage.get(key)! : null),
  setItem: (key: string, value: string) => {
    mockStorage.set(key, String(value));
  },
  removeItem: (key: string) => {
    mockStorage.delete(key);
  },
  clear: () => {
    mockStorage.clear();
  },
};

import {
  calculateFiveJars,
  recalculateMonthFixedExpensesWithJarProtection,
  resolveOverbudgetJarAdjustmentLog,
  revertCrossMonthOverbudgetTransfer,
} from '../src/utils/calendar';
import {
  createFreshMonthData,
  loadBudgetState,
  buildCopiedMonthFromPrevious,
  resolveStorageKeys,
} from '../src/utils/storage';
import { DEFAULT_CATEGORIES, formatCurrency } from '../src/utils/currency';
import { getTranslations } from '../src/utils/languages';
import { checkAndNotifyBrowser } from '../src/utils/notifications';
import { AuthProvider } from '../src/context/AuthContext';
import { Header } from '../src/components/Header';
import { SettingsMenu } from '../src/components/SettingsMenu';
import { FiveJarsSection } from '../src/components/FiveJarsSection';
import { ExtraIncomesSection } from '../src/components/ExtraIncomesSection';
import { DailyExpensesSection } from '../src/components/DailyExpensesSection';
import { FixedExpensesSection } from '../src/components/FixedExpensesSection';
import { CategoryInfo, ExtraIncome, FixedExpense, VariableExpense } from '../src/types/budget';
import { fetchMonthsFromFirestore } from '../src/services/budgetSyncService';
import {
  initFirebaseAppCheck,
  getAppCheckStatus,
  resetAppCheckForTests,
  resolveRecaptchaSiteKey,
} from '../src/lib/appCheck';

const noop = () => {};

function approxEqual(actual: number, expected: number, msg?: string) {
  assert.ok(
    Math.abs(actual - expected) < 0.01,
    `${msg ? `${msg}: ` : ''}expected ${expected}, got ${actual}`
  );
}

describe('NITA — Auditoría Severidad Media: Regresiones y Soluciones', () => {
  beforeEach(() => {
    mockStorage.clear();
  });

  test('1. Agregar o eliminar un gasto fijo a mitad de mes congela frascos pasados igual que editar', () => {
    const year = 2026;
    const month = 10; // Noviembre (30 días, 2 extras)
    const income = 400000;
    const savingsRate = 0;
    const initialFixed: FixedExpense[] = [
      { id: 'f1', name: 'Alquiler', amount: 100000, category: 'housing', isPaid: true },
    ];
    // Remaining inicial = 300.000 => Semana 1 = 70.000

    // Agregar un gasto fijo de 23.000 el día 12
    const afterAddFixed: FixedExpense[] = [
      ...initialFixed,
      { id: 'f2', name: 'Internet', amount: 23000, category: 'services', isPaid: false },
    ];
    const adjAfterAdd = recalculateMonthFixedExpensesWithJarProtection({
      year,
      month,
      income,
      savingsRate,
      previousFixedExpenses: initialFixed,
      nextFixedExpenses: afterAddFixed,
      extraDaysPosition: 'end',
      currentJarAdjustments: undefined,
      referenceDay: 12,
    });

    const jarsAfterAdd = calculateFiveJars(year, month, 277000, 'remaining', [], 'end', undefined, adjAfterAdd);
    approxEqual(jarsAfterAdd.jars.find(j => j.number === 2)!.amount, 70000, 'Semana 1 pasada congelada al agregar gasto fijo');
    approxEqual(jarsAfterAdd.jars.find(j => j.number === 3)!.amount, 63000, 'Semana 2 presente absorbe descuento');

    // Eliminar ese gasto fijo el mismo día revierte los frascos exactamente a 70.000 sin offsets residuales
    const adjAfterDelete = recalculateMonthFixedExpensesWithJarProtection({
      year,
      month,
      income,
      savingsRate,
      previousFixedExpenses: afterAddFixed,
      nextFixedExpenses: initialFixed,
      extraDaysPosition: 'end',
      currentJarAdjustments: adjAfterAdd,
      referenceDay: 12,
    });
    assert.equal(adjAfterDelete, undefined, 'Eliminar el gasto fijo agregado debe limpiar los offsets');
    const jarsRestored = calculateFiveJars(year, month, 300000, 'remaining', [], 'end', undefined, adjAfterDelete);
    approxEqual(jarsRestored.jars.find(j => j.number === 2)!.amount, 70000);
    approxEqual(jarsRestored.jars.find(j => j.number === 1)!.amount, 20000);
  });

  test('2. Código huérfano de Exportar CSV sigue eliminado y Restablecer mes a 0 está conectado de punta a punta', () => {
    const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    const headerSource = fs.readFileSync(path.resolve('src/components/Header.tsx'), 'utf8');
    const settingsSource = fs.readFileSync(path.resolve('src/components/SettingsMenu.tsx'), 'utf8');
    const storageSource = fs.readFileSync(path.resolve('src/utils/storage.ts'), 'utf8');

    assert.equal(appSource.includes('handleExportCSV'), false, 'App.tsx no debe contener handleExportCSV');
    assert.equal(/\bhandleReset\b/.test(appSource), false, 'App.tsx no debe contener handleReset');
    assert.equal(appSource.includes('exportToCSV'), false, 'App.tsx no debe importar exportToCSV');
    assert.equal(appSource.includes(`type: 'reset'`), false, 'App.tsx no debe contener confirmDialog de tipo reset');

    assert.equal(headerSource.includes('onExport'), false, 'Header.tsx no debe contener onExport');
    assert.equal(/\bonReset\b/.test(headerSource), false, 'Header.tsx no debe contener el prop huérfano onReset');

    assert.equal(settingsSource.includes('onExport'), false, 'SettingsMenu.tsx no debe contener onExport');
    assert.equal(/\bonReset\b/.test(settingsSource), false, 'SettingsMenu.tsx no debe contener el prop huérfano onReset');

    assert.equal(appSource.includes('handleRequestResetCurrentMonth'), true, 'App.tsx debe conectar handleRequestResetCurrentMonth');
    assert.equal(headerSource.includes('onResetMonth'), true, 'Header.tsx debe transmitir onResetMonth');
    assert.equal(settingsSource.includes('onResetMonth'), true, 'SettingsMenu.tsx debe renderizar onResetMonth');

    assert.equal(storageSource.includes('exportToCSV'), false, 'storage.ts no debe contener exportToCSV');
    assert.equal(storageSource.includes('buildCSVContent'), false, 'storage.ts no debe contener buildCSVContent');
  });

  test('3. FiveJarsSection reemplaza todos los placeholders en carteles de redistribución de exceso (sin tokens crudos)', () => {
    const year = 2026;
    const month = 9; // Octubre (31 días, 3 extras)
    const variableExpenses: VariableExpense[] = [
      { id: 'v_over', description: 'Compra grande', amount: 80000, category: 'food', date: '2026-10-05' },
    ];
    const calc = calculateFiveJars(year, month, 310000, 'remaining', variableExpenses, 'end');
    // Semana 1 tiene 70.000 asignados y 80.000 gastados => exceso de 10.000

    for (const lang of ['es', 'en', 'pt', 'fr', 'it', 'de', 'ca']) {
      const html = renderToStaticMarkup(
        React.createElement(FiveJarsSection, {
          remainingJars: calc,
          currency: 'ARS',
          currentDay: 10,
          monthlyRemaining: 310000,
          extraDaysPosition: 'end',
          onExtraDaysPositionChange: noop,
          language: lang,
          year,
          month,
          onAdjustExceededJar: noop,
          onResetJarAdjustments: noop,
          hasActiveAdjustments: false,
        })
      );

      for (const rawToken of ['{jarTitle}', '{zero}', '{excess}', '{count}', '{list}', '{perJar}', '{monthYear}', '{jar}', '{diff}', '{jars}', '{deduction}', '{nextMonth}']) {
        assert.equal(html.includes(rawToken), false, `Placeholder sin reemplazar ${rawToken} encontrado en idioma ${lang}`);
      }
    }
  });

  test('4. SettingsMenu ya no renderiza los botones eliminados de Exportar CSV y Restablecer mes', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(SettingsMenu, {
          currency: 'ARS',
          onCurrencyChange: noop,
          theme: 'light',
          onToggleTheme: noop,
          onOpenOnboarding: noop,
          language: 'es',
          initialOpen: true,
        })
      )
    );

    assert.equal(html.includes('data-testid="settings-export-csv-btn"'), false, 'No debe renderizar botón Exportar CSV eliminado');
    assert.equal(html.includes('data-testid="settings-reset-month-btn"'), false, 'No debe renderizar botón Restablecer mes eliminado');
  });

  test('5. ExtraIncomesSection muestra totales positivos y FiveJarsSection suma los ingresos extras al frasco de la fecha', () => {
    const tEs = getTranslations('es');
    const year = 2026;
    const month = 9; // Octubre (31 días, 3 extras)
    const extraIncomes: ExtraIncome[] = [
      { id: 'ei1', description: 'Bono freelance', amount: 25000, category: 'other', date: '2026-10-05' },
    ];
    const calc = calculateFiveJars(year, month, 310000, 'remaining', [], 'end', undefined, undefined, extraIncomes);

    const extraHtml = renderToStaticMarkup(
      React.createElement(ExtraIncomesSection, {
        extraIncomes,
        categories: DEFAULT_CATEGORIES,
        currency: 'ARS',
        month,
        year,
        daysInMonth: 31,
        language: 'es',
        onAddExtraIncome: noop,
        onDeleteExtraIncome: noop,
        onUpdateExtraIncome: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
      })
    ).replace(/<!-- -->/g, '');

    assert.ok(extraHtml.includes('Bono freelance'));
    assert.ok(extraHtml.includes(tEs.extraIncomesTitle));
    assert.ok(extraHtml.includes(`+${formatCurrency(25000, 'ARS')}`));

    const jarsHtml = renderToStaticMarkup(
      React.createElement(FiveJarsSection, {
        remainingJars: calc,
        currency: 'ARS',
        currentDay: 5,
        monthlyRemaining: 310000,
        extraDaysPosition: 'end',
        onExtraDaysPositionChange: noop,
        language: 'es',
        year,
        month,
      })
    ).replace(/<!-- -->/g, '');

    assert.ok(jarsHtml.includes(`+${formatCurrency(25000, 'ARS')} (${tEs.extraIncomeShortLabel})`));
    assert.ok(jarsHtml.includes(formatCurrency(335000, 'ARS')));
    assert.ok(jarsHtml.includes(formatCurrency(70000, 'ARS')), 'MONTO ASIGNADO debe mantenerse en 70.000,00 sin alterarse por el ingreso extra');
    assert.ok(jarsHtml.includes(formatCurrency(95000, 'ARS')), 'DISPONIBLE del frasco debe reflejar 95.000,00 (70.000 + 25.000)');
    assert.equal(calc.jars[0].amount, 70000);
    assert.equal(calc.jars[0].remaining, 95000);
  });

  test('6. DailyExpensesSection y FixedExpensesSection manejan categorías eliminadas y fechas/montos corruptos sin romperse', () => {
    const customCatOnlyInList: CategoryInfo[] = [
      { id: 'housing', label: 'Vivienda y Alquiler', color: '#4f46e5' },
    ];
    const malformedVariables = [
      { id: 'v_bad', description: 'Sin fecha', amount: NaN as unknown as number, category: 'deleted_cat_id', date: '' },
      { id: 'v_ok', description: 'Café', amount: 2500, category: 'deleted_cat_id', date: '2026-10-12' },
    ] as VariableExpense[];

    const dailyHtml = renderToStaticMarkup(
      React.createElement(DailyExpensesSection, {
        expenses: malformedVariables,
        categories: customCatOnlyInList,
        currency: 'ARS',
        month: 9,
        year: 2026,
        dailyBudget: 10000,
        daysInMonth: 31,
        language: 'es',
        onAddExpense: noop,
        onDeleteExpense: noop,
        onUpdateExpense: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
      })
    );
    assert.ok(dailyHtml.includes('Café'), 'Debe renderizar gastos diarios válidos aunque haya entradas sin fecha');

    const fixedHtml = renderToStaticMarkup(
      React.createElement(FixedExpensesSection, {
        expenses: [{ id: 'f_del', name: 'Seguro Viejo', amount: 15000, category: 'deleted_cat_id', isPaid: false }],
        categories: customCatOnlyInList,
        currency: 'ARS',
        totalIncome: 100000,
        onAddExpense: noop,
        onDeleteExpense: noop,
        onTogglePaid: noop,
        onUpdateExpense: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
        language: 'es',
        daysInMonth: 31,
      })
    );
    assert.ok(fixedHtml.includes('Seguro Viejo'), 'Debe renderizar gasto fijo con categoría eliminada usando respaldo');
  });

  test('7. App.tsx no usa diálogos bloqueantes nativos window.confirm ni alert()', () => {
    const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    assert.equal(/\bwindow\.confirm\s*\(/.test(appSource), false, 'App.tsx no debe usar window.confirm()');
    assert.equal(/(?<![\w.])alert\s*\(/.test(appSource), false, 'App.tsx no debe usar alert() nativo');
    assert.ok(appSource.includes('recalculateMonthFixedExpensesWithJarProtection'), 'App.tsx debe usar helper unificado de protección de frascos');
  });

  test('8. fetchMonthsFromFirestore relanza errores en lugar de devolver {} silenciosamente', () => {
    const syncSource = fs.readFileSync(path.resolve('src/services/budgetSyncService.ts'), 'utf8');
    const fnStart = syncSource.indexOf('export async function fetchMonthsFromFirestore');
    assert.ok(fnStart >= 0, 'Debe existir fetchMonthsFromFirestore');
    const fnEnd = syncSource.indexOf('export async function fetchAndSyncUserData', fnStart);
    const fnBody = syncSource.slice(fnStart, fnEnd);
    assert.ok(
      /catch\s*\(error\)\s*\{[\s\S]*throw\s+error;/.test(fnBody),
      'fetchMonthsFromFirestore debe relanzar el error para que fetchAndSyncUserData y handleManualSync detecten fallos de red/permisos'
    );
  });

  test('9. Un ajuste posterior en el mismo mes preserva el log de traspaso al mes siguiente y cumple la lista blanca de firestore.rules', () => {
    // 1) Traspaso inicial de Frasco 5 al mes siguiente (ej: Enero 2027, 31 días => 5 frascos)
    const afterCrossMonthTransfer = resolveOverbudgetJarAdjustmentLog({
      prevLog: undefined,
      date: '2026-12-29T12:00:00.000Z',
      exceededJarTitle: 'Semana 4',
      diff: 15000,
      transferredToNextMonth: true,
      nextMonthKey: '2027-01',
    });
    assert.equal(afterCrossMonthTransfer.transferredToNextMonth, true);
    assert.equal(afterCrossMonthTransfer.nextMonthKey, '2027-01');
    assert.equal(afterCrossMonthTransfer.diff, 15000);

    // 2) Ajuste posterior dentro del mismo mes (Caso 1, e.g. Semana 2 excedida por 4000)
    const afterSameMonthAdjustment = resolveOverbudgetJarAdjustmentLog({
      prevLog: afterCrossMonthTransfer,
      date: '2026-12-30T15:00:00.000Z',
      exceededJarTitle: 'Semana 2',
      diff: 4000,
      transferredToNextMonth: false,
    });

    // Debe conservar transferredToNextMonth, nextMonthKey y el diff acumulado en el mes siguiente
    assert.equal(afterSameMonthAdjustment.transferredToNextMonth, true);
    assert.equal(afterSameMonthAdjustment.nextMonthKey, '2027-01');
    assert.equal(afterSameMonthAdjustment.diff, 15000);

    // Cumple estrictamente las 5 claves permitidas por isValidJarLogMap en firestore.rules
    const allowedKeys = new Set(['date', 'exceededJarTitle', 'diff', 'transferredToNextMonth', 'nextMonthKey']);
    for (const k of Object.keys(afterSameMonthAdjustment)) {
      assert.ok(allowedKeys.has(k), `Clave no permitida por firestore.rules: ${k}`);
    }

    // 3) Al restablecer usando ese log preservado, Enero 2027 recupera exactamente los $15.000 ($3.000 x 5 frascos)
    const nextMonthAfterDeduction = { 1: -3000, 2: -3000, 3: -3000, 4: -3000, 5: -3000 };
    const restoredNextMonth = revertCrossMonthOverbudgetTransfer(
      2027,
      0,
      afterSameMonthAdjustment.diff,
      nextMonthAfterDeduction
    );
    assert.equal(restoredNextMonth, undefined, 'Enero 2027 no debe quedar con deducciones huérfanas tras restablecer');
  });

  test('10. checkAndNotifyBrowser deduplica usando la fecha local calendario y no la fecha UTC', () => {
    const prevNotification = (globalThis as any).Notification;
    const sentTitles: string[] = [];
    class MockNotification {
      static permission = 'granted';
      constructor(title: string) {
        sentTitles.push(title);
      }
    }
    (globalThis as any).Notification = MockNotification;

    try {
      // Construir fecha local artificial cuyo getFullYear/getMonth/getDate sea 2026-11-30
      // pero cuyo toISOString() en UTC sea 2026-12-01 (caso nocturno típico en UTC-3)
      const fakeEveningUtcNextDay = new Date('2026-12-01T01:30:00.000Z');
      Object.defineProperty(fakeEveningUtcNextDay, 'getFullYear', { value: () => 2026 });
      Object.defineProperty(fakeEveningUtcNextDay, 'getMonth', { value: () => 10 }); // Noviembre
      Object.defineProperty(fakeEveningUtcNextDay, 'getDate', { value: () => 30 });

      const notifItem = {
        expenseId: 'fx_internet',
        name: 'Internet Fibra',
        amount: 25000,
        category: 'services',
        dueDate: 30,
        type: 'today' as const,
        daysLeft: 0,
        message: 'Vence hoy',
      };

      checkAndNotifyBrowser(
        [notifItem],
        { enabled: true, daysInAdvance: 3 },
        'es',
        'uid_notif_local',
        false,
        fakeEveningUtcNextDay
      );

      assert.equal(sentTitles.length, 1);
      assert.ok(
        mockStorage.has('nita_notif_fx_internet_0_2026-11-30_user_uid_notif_local'),
        'Debe guardar clave de deduplicación con fecha local 2026-11-30'
      );
      assert.equal(
        mockStorage.has('nita_notif_fx_internet_0_2026-12-01_user_uid_notif_local'),
        false,
        'No debe usar la fecha UTC adelantada 2026-12-01'
      );

      // Segunda llamada el mismo día local no debe duplicar la notificación
      checkAndNotifyBrowser(
        [notifItem],
        { enabled: true, daysInAdvance: 3 },
        'es',
        'uid_notif_local',
        false,
        fakeEveningUtcNextDay
      );
      assert.equal(sentTitles.length, 1, 'No debe volver a notificar el mismo día local');
    } finally {
      if (prevNotification === undefined) {
        delete (globalThis as any).Notification;
      } else {
        (globalThis as any).Notification = prevNotification;
      }
    }
  });

  test('11. Header permite transición atómica Diciembre <-> Enero mediante onMonthYearChange y conserva respaldo', () => {
    const headerSource = fs.readFileSync(path.resolve('src/components/Header.tsx'), 'utf8');
    const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');

    assert.ok(headerSource.includes('onMonthYearChange?:'), 'HeaderProps debe exponer onMonthYearChange');
    assert.ok(appSource.includes('handleMonthYearChange'), 'App.tsx debe definir handleMonthYearChange');
    assert.ok(appSource.includes('onMonthYearChange={handleMonthYearChange}'), 'App.tsx debe pasar onMonthYearChange a Header');

    // Verificar renderizado limpio de Header con onMonthYearChange en borde Diciembre / Enero
    const html = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(Header, {
          month: 11,
          year: 2026,
          currency: 'ARS',
          daysInMonth: 31,
          extraDays: 3,
          expenses: [],
          categories: DEFAULT_CATEGORIES,
          currentDay: null,
          theme: 'light',
          onToggleTheme: noop,
          onOpenOnboarding: noop,
          onMonthChange: noop,
          onYearChange: noop,
          onMonthYearChange: noop,
          onCurrencyChange: noop,
          onTogglePaid: noop,
          language: 'es',
        })
      )
    );
    assert.ok(html.includes('Diciembre'), 'Header debe renderizar correctamente en diciembre con onMonthYearChange');
  });

  test('12. loadBudgetState preserva isCustom de categorías al recargar y copiar mes previo no resucita eliminadas ni copia huérfanas', () => {
    const uid = 'uid_cats_copy_test';
    const { dataKey, categoriesKey } = resolveStorageKeys(uid, false);
    assert.ok(dataKey && categoriesKey);

    // Usuario renombró manualmente "services" a "Servicios (Luz, Gas, Agua)" (isCustom: true)
    // y eliminó la categoría personalizada "cat_deleted"
    const survivingGlobalCats: CategoryInfo[] = [
      { id: 'housing', label: 'Vivienda', color: '#4f46e5', isCustom: false },
      { id: 'services', label: 'Servicios (Luz, Gas, Agua)', color: '#0284c7', isCustom: true, badgeBg: '#e0f2fe', badgeText: '#0369a1' },
      { id: 'other', label: 'Otros', color: '#64748b', isCustom: false },
    ];
    localStorage.setItem(categoriesKey!, JSON.stringify(survivingGlobalCats));
    localStorage.setItem(
      dataKey!,
      JSON.stringify({
        month: 10,
        year: 2026,
        currency: 'ARS',
        monthsData: {
          '2026-11': {
            income: 600000,
            savingsRate: 10,
            extraDaysPosition: 'end',
            categories: [
              { id: 'services', label: 'Servicios', color: '#0284c7' }, // sin isCustom en snapshot viejo de mes
            ],
            fixedExpenses: [],
            variableExpenses: [],
          },
        },
      })
    );

    const reloaded = loadBudgetState(uid, false);
    const reloadedServices = reloaded.monthsData['2026-11'].categories.find(c => c.id === 'services');
    assert.equal(reloadedServices?.isCustom, true, 'loadBudgetState debe preservar isCustom de globalCats');
    assert.equal(reloadedServices?.label, 'Servicios (Luz, Gas, Agua)', 'No debe revertir nombre renombrado con isCustom: true');
    assert.equal(reloadedServices?.badgeBg, '#e0f2fe', 'Debe preservar badgeBg');
    assert.equal(reloadedServices?.badgeText, '#0369a1', 'Debe preservar badgeText');

    const previousMonth = {
      ...createFreshMonthData(),
      income: 999999, // Valor desfasado para verificar recálculo estrictamente en base a INGRESOS
      savingsRate: 15,
      categories: [
        ...survivingGlobalCats,
        { id: 'cat_deleted', label: 'Gimnasio Eliminado', color: '#ef4444', isCustom: true },
      ],
      fixedExpenses: [
        { id: 'f_alive', name: 'Internet', amount: 25000, category: 'services', dueDate: 31, isPaid: true },
        { id: 'f_orphan', name: 'Cuota Gimnasio', amount: 18000, category: 'cat_deleted', dueDate: 10, isPaid: true },
      ],
      extraIncomes: [
        { id: 'ei_salary', description: 'Sueldo', amount: 500000, category: 'extra_salary', date: '2027-01-31', impactTarget: 'income' as const },
        { id: 'ei_bonus', description: 'Bono', amount: 120000, category: 'cat_extra_deleted', date: '2027-01-15', impactTarget: 'income' as const },
        { id: 'ei_jar', description: 'Venta', amount: 45000, category: 'extra_sale', date: '2027-01-29', impactTarget: 'jar' as const },
      ],
    };

    const copied = buildCopiedMonthFromPrevious({
      currentMonth: createFreshMonthData(survivingGlobalCats),
      previousMonth,
      globalCategories: survivingGlobalCats,
      targetDaysInMonth: 28, // e.g. Febrero 2027 (28 días)
      targetYear: 2027,
      targetMonth: 1,
    });

    assert.equal(
      copied.categories.some(c => c.id === 'cat_deleted'),
      false,
      'Copiar mes previo no debe resucitar categorías eliminadas'
    );
    const copiedOrphanExpense = copied.fixedExpenses.find(f => f.name === 'Cuota Gimnasio');
    assert.equal(copiedOrphanExpense?.category, 'other', 'El gasto fijo con categoría eliminada debe reasignarse a "other"');
    const copiedAliveExpense = copied.fixedExpenses.find(f => f.name === 'Internet');
    assert.equal(copiedAliveExpense?.dueDate, 28, 'El vencimiento día 31 debe ajustarse al máximo de 28 días');
    assert.equal(copiedAliveExpense?.isPaid, false, 'El estado pagado debe reiniciarse a false');

    // Verificación de copiado de INGRESOS e impacto en INGRESO NETO MENSUAL
    assert.equal(copied.extraIncomes?.length, 3, 'Debe copiar todos los ingresos del mes anterior');
    assert.equal(
      copied.income,
      620000,
      'INGRESO NETO MENSUAL debe impactarse exactamente por la suma de INGRESOS con impactTarget === "income"'
    );
    const copiedSalary = copied.extraIncomes?.find(ei => ei.description === 'Sueldo');
    const copiedBonus = copied.extraIncomes?.find(ei => ei.description === 'Bono');
    const copiedJarIncome = copied.extraIncomes?.find(ei => ei.description === 'Venta');
    assert.notEqual(copiedSalary?.id, 'ei_salary', 'Debe generar nuevo ID para ingreso copiado');
    assert.equal(copiedSalary?.date, '2027-02-28', 'La fecha del ingreso copiado debe ajustarse al mes y días válidos destino');
    assert.equal(copiedBonus?.category, 'extra_interest', 'Categoría eliminada en ingreso debe hacer fallback a extra_interest');
    assert.equal(copiedJarIncome?.impactTarget, 'jar', 'Debe preservar impactTarget "jar" sin sumarlo al ingreso neto');
    assert.equal(copiedJarIncome?.date, '2027-02-28');
  });

  test('13. index.html define cabecera Content-Security-Policy estricta sin unsafe-inline/unsafe-eval en scripts y fetchMonthsFromFirestore verifica sesión activa', async () => {
    const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
    const cspMatch = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
    assert.ok(cspMatch && cspMatch[1], 'index.html debe incluir meta http-equiv="Content-Security-Policy"');
    const csp = cspMatch[1];

    assert.ok(csp.includes("default-src 'self'"), 'CSP debe definir default-src self');
    assert.ok(csp.includes("object-src 'none'"), 'CSP debe bloquear object-src');
    assert.ok(csp.includes("base-uri 'self'"), 'CSP debe restringir base-uri a self');
    assert.ok(csp.includes("form-action 'self'"), 'CSP debe restringir form-action a self');
    assert.ok(csp.includes('https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/'), 'CSP debe permitir banderas Twemoji en img-src');
    assert.ok(csp.includes('https://fonts.googleapis.com') && csp.includes('https://fonts.gstatic.com'), 'CSP debe permitir Google Fonts');

    const scriptSrcMatch = csp.match(/script-src\s+([^;]+)/i);
    assert.ok(scriptSrcMatch && scriptSrcMatch[1], 'CSP debe declarar directiva script-src');
    assert.equal(scriptSrcMatch[1].includes("'unsafe-inline'"), false, 'script-src no debe permitir unsafe-inline');
    assert.equal(scriptSrcMatch[1].includes("'unsafe-eval'"), false, 'script-src no debe permitir unsafe-eval');
    assert.equal(/\s\*\s/.test(` ${scriptSrcMatch[1]} `), false, 'script-src no debe usar comodín *');

    assert.ok(
      html.includes('<meta name="referrer" content="strict-origin-when-cross-origin" />'),
      'index.html debe configurar política de referrer segura'
    );

    await assert.rejects(
      () => fetchMonthsFromFirestore('uid_sin_sesion_activa'),
      /no hay sesión activa de Firebase Authentication/,
      'fetchMonthsFromFirestore debe exigir sesión activa antes de consultar Firestore'
    );
    await assert.rejects(
      () => fetchMonthsFromFirestore(''),
      /identificador de usuario inválido/,
      'fetchMonthsFromFirestore debe rechazar identificadores vacíos'
    );
  });

  test('14. firestore.rules valida listas sin desactivarlas por categorías cargadas, tipifica jarAdjustments y exige formato ISO-8601 en timestamps', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');

    // 1. areValidCheckedMonthLists no debe condicionar deep checks a c.size() == 0
    assert.equal(
      rules.includes('areValidFixedSamples(f, c.size() == 0'),
      false,
      'areValidFixedSamples no debe desactivarse cuando el mes tiene categorías cargadas'
    );
    assert.equal(
      rules.includes('areValidDatedSamples(v, c.size() == 0'),
      false,
      'areValidDatedSamples no debe desactivarse cuando el mes tiene categorías cargadas'
    );
    assert.equal(
      rules.includes('areValidExtraIncomeSamples(e, c.size() == 0'),
      false,
      'areValidExtraIncomeSamples no debe desactivarse cuando el mes tiene categorías cargadas'
    );
    assert.ok(rules.includes('areValidUpdatedMonthLists(d, cur)'), 'Debe validar individualmente las listas modificadas en update');
    assert.ok(rules.includes('areValidExtraIncomeSamples(l)'), 'extraIncomes debe validar múltiples muestras (head/mid/tail)');

    // 2. jarAdjustments valida claves permitidas y valores numéricos
    assert.ok(rules.includes('isValidJarAdjustmentsMap'), 'Debe existir validador estricto isValidJarAdjustmentsMap');
    for (const jarKey of ["'1'", "'2'", "'3'", "'4'", "'5'", "'101'", "'102'", "'103'", "'104'", "'105'"]) {
      assert.ok(
        rules.includes(`m.get(${jarKey}, 0) is number`),
        `isValidJarAdjustmentsMap debe validar tipo numérico para la clave ${jarKey}`
      );
    }

    // 3. Timestamps validados con patrón ISO-8601 estricto (no cualquier string de 10..50 chars)
    assert.ok(rules.includes('isValidIsoTimestampString'), 'Debe existir isValidIsoTimestampString');
    assert.equal(
      rules.includes("ts.matches('(?s)^.{10,50}$')"),
      false,
      'No debe aceptar texto arbitrario de 10 a 50 caracteres como timestamp'
    );
    const isoMatch = rules.match(/function isValidIsoTimestampString\(ts\)[\s\S]*?ts\.matches\('([^']+)'\)/);
    assert.ok(isoMatch && isoMatch[1], 'Debe extraer regex de isValidIsoTimestampString');
    const jsRegexStr = isoMatch[1].replace(/\\\\/g, '\\');
    const isoRegex = new RegExp(jsRegexStr);
    assert.equal(isoRegex.test('2026-12-02T12:05:00.000Z'), true);
    assert.equal(isoRegex.test('2026-01-01T00:00:00Z'), true);
    assert.equal(isoRegex.test('2026-12-02T12:05:00-03:00'), true);
    assert.equal(isoRegex.test('2026-12-02'), true);
    assert.equal(isoRegex.test('not-a-valid-iso-timestamp'), false);
    assert.equal(isoRegex.test('2026-13-45T99:99:99Z'), false);
  });

  test('15. Firebase App Check se inicializa antes de Auth/Firestore cuando hay Site Key, respeta emuladores/SSR y CSP habilita reCAPTCHA', () => {
    resetAppCheckForTests();
    const fakeApp = { name: '[DEFAULT]', options: {}, automaticDataCollectionEnabled: false } as any;

    assert.equal(resolveRecaptchaSiteKey('  env-site-key ', 'config-key'), 'env-site-key');
    assert.equal(resolveRecaptchaSiteKey('   ', ' config-key '), 'config-key');
    assert.equal(resolveRecaptchaSiteKey('', ''), null);

    // 1. Sin Site Key no inicializa ni falla
    assert.equal(
      initFirebaseAppCheck({ app: fakeApp, siteKey: '', isBrowser: true }),
      null
    );
    assert.deepEqual(getAppCheckStatus(), {
      initialized: false,
      configured: false,
      providerType: null,
    });

    // 2. En Node/SSR o emuladores no inicializa proveedor reCAPTCHA de navegador
    assert.equal(
      initFirebaseAppCheck({ app: fakeApp, siteKey: '6LeTestSiteKey', isBrowser: false }),
      null
    );
    assert.equal(
      initFirebaseAppCheck({ app: fakeApp, siteKey: '6LeTestSiteKey', isBrowser: true, isEmulator: true }),
      null
    );

    // 3. En navegador con Site Key inicializa con tokenAutoRefresh y proveedor configurable (v3 / enterprise)
    const providerCalls: Array<{ type: string; key: string }> = [];
    const initCalls: Array<{ isTokenAutoRefreshEnabled?: boolean }> = [];
    (globalThis as any).self = globalThis;
    delete (globalThis as any).FIREBASE_APPCHECK_DEBUG_TOKEN;

    const ac = initFirebaseAppCheck({
      app: fakeApp,
      siteKey: '6LeTestSiteKey',
      providerType: 'enterprise',
      debugToken: 'debug-should-ignore-on-prod',
      hostname: 'ais-pre-az25agm7uboyqlfb4h5dm7-466887221565.us-east5.run.app',
      isBrowser: true,
      isEmulator: false,
      createProviderFn: (type, key) => {
        providerCalls.push({ type, key });
        return { getToken: async () => ({ token: 'ok', expireTimeMillis: Date.now() + 60000 }) } as any;
      },
      initFn: (_app, opts) => {
        initCalls.push({ isTokenAutoRefreshEnabled: opts.isTokenAutoRefreshEnabled });
        return { app: _app } as any;
      },
    });

    assert.ok(ac, 'Debe devolver instancia AppCheck al haber Site Key válida');
    assert.deepEqual(providerCalls, [{ type: 'enterprise', key: '6LeTestSiteKey' }]);
    assert.deepEqual(initCalls, [{ isTokenAutoRefreshEnabled: true }]);
    assert.equal((globalThis as any).FIREBASE_APPCHECK_DEBUG_TOKEN, undefined, 'No debe activar debug token en dominio productivo');
    assert.deepEqual(getAppCheckStatus(), {
      initialized: true,
      configured: true,
      providerType: 'enterprise',
    });

    // Idempotente en llamadas posteriores
    initFirebaseAppCheck({ app: fakeApp, siteKey: 'other', isBrowser: true });
    assert.equal(initCalls.length, 1);

    // 4. Verifica orden de arranque en firebase.ts y directivas reCAPTCHA en CSP + .env.example
    const firebaseSrc = fs.readFileSync(path.resolve('src/lib/firebase.ts'), 'utf8');
    const appCheckPos = firebaseSrc.indexOf('initFirebaseAppCheck(');
    const getAuthPos = firebaseSrc.indexOf('getAuth(app)');
    assert.ok(appCheckPos > 0 && appCheckPos < getAuthPos, 'initFirebaseAppCheck debe ejecutarse antes de getAuth(app)');

    const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
    const csp = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1] || '';
    const connectSrc = csp.match(/connect-src\s+([^;]+)/i)?.[1] || '';
    assert.ok(connectSrc.includes('https://www.google.com'), 'CSP connect-src debe permitir reCAPTCHA en www.google.com');
    assert.ok(connectSrc.includes('https://www.gstatic.com'), 'CSP connect-src debe permitir recursos reCAPTCHA en www.gstatic.com');
    assert.ok(connectSrc.includes('https://*.googleapis.com'), 'CSP connect-src debe permitir App Check en *.googleapis.com');

    const envExample = fs.readFileSync(path.resolve('.env.example'), 'utf8');
    assert.ok(envExample.includes('VITE_RECAPTCHA_SITE_KEY='), '.env.example debe documentar VITE_RECAPTCHA_SITE_KEY');

    resetAppCheckForTests();
  });
});


