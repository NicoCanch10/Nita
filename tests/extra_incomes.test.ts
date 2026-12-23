import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Timestamp } from 'firebase/firestore';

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

import { calculateFiveJars, computeTotalMonthlyIncome } from '../src/utils/calendar';
import {
  createFreshMonthData,
  enqueuePendingExtraIncomeCategories,
  enqueuePendingMonth,
  getPendingSyncQueue,
  hasRealUserContent,
  loadExtraIncomeCategories,
  loadGlobalCategories,
  mergeMonthData,
  resolveStorageKeys,
  saveExtraIncomeCategories,
  saveGlobalCategories,
  verifyExtraIncomeCategoriesPersisted,
} from '../src/utils/storage';
import {
  areMonthDataEqual,
  buildMonthFirestorePayload,
  cleanCategory,
  cleanExtraIncome,
  cleanExtraIncomeCategory,
  cleanFixedExpense,
  cleanForFirestore,
  cleanJarAdjustmentLog,
  handleUserMonthsSnapshot,
  parseExtraIncomes,
  processPendingSyncQueue,
  processRemoteMonthsSnapshot,
  reconcileMonthData,
  resolveMonthCreatedAtRetryPayload,
  sanitizeMonthCreatedAt,
} from '../src/services/budgetSyncService';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_EXTRA_INCOME_CATEGORIES,
  EXTRA_INCOME_CATEGORIES,
  formatCurrency,
  getExtraIncomeCategoryInfo,
} from '../src/utils/currency';
import { CategoryManagerModal } from '../src/components/CategoryManagerModal';
import { DailyExpensesSection } from '../src/components/DailyExpensesSection';
import { ExtraIncomesSection } from '../src/components/ExtraIncomesSection';
import { FixedExpensesSection } from '../src/components/FixedExpensesSection';
import { MetricCards } from '../src/components/MetricCards';
import { OnboardingModal } from '../src/components/OnboardingModal';
import { CategoryInfo, ExtraIncome } from '../src/types/budget';

const noop = () => {};

describe('NITA — Ingresos Extras y reemplazo completo de Diagnóstico de Salud Financiera', () => {
  beforeEach(() => {
    mockStorage.clear();
  });

  test('1. Diagnóstico de Salud Financiera fue eliminado por completo del código y sus claves no existen en src/', () => {
    assert.equal(fs.existsSync(path.resolve('src/components/FinancialHealthSection.tsx')), false);

    const filesToCheck = [
      'src/App.tsx',
      'src/components/OnboardingModal.tsx',
      'src/utils/translations/types.ts',
      'src/utils/translations/es.ts',
      'src/utils/translations/en.ts',
      'src/utils/translations/ca.ts',
      'src/utils/translations/pt.ts',
      'src/utils/translations/fr.ts',
      'src/utils/translations/it.ts',
      'src/utils/translations/de.ts',
    ];
    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.resolve(rel), 'utf8');
      assert.equal(content.includes('FinancialHealthSection'), false, `${rel} no debe referenciar FinancialHealthSection`);
      assert.equal(content.includes('tabHealth'), false, `${rel} no debe contener tabHealth`);
      assert.equal(content.includes('simulatorTitle'), false, `${rel} no debe contener simulatorTitle`);
      assert.equal(content.includes('rule503020Summary'), false, `${rel} no debe contener rule503020Summary`);
    }
  });

  test('2. ExtraIncomesSection conserva exactamente la misma estructura y cantidad de recuadros que Gastos Fijos y Gastos Variables', () => {
    const extraHtml = renderToStaticMarkup(
      React.createElement(ExtraIncomesSection, {
        extraIncomes: [{ id: 'ei1', description: 'Reintegro', amount: 5000, category: 'extra_interest', date: '2026-10-08' }],
        categories: DEFAULT_EXTRA_INCOME_CATEGORIES,
        currency: 'ARS',
        month: 9,
        year: 2026,
        daysInMonth: 31,
        language: 'es',
        onAddExtraIncome: noop,
        onDeleteExtraIncome: noop,
        onUpdateExtraIncome: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
      })
    );

    const dailyHtml = renderToStaticMarkup(
      React.createElement(DailyExpensesSection, {
        expenses: [{ id: 'v1', description: 'Café', amount: 5000, category: 'food', date: '2026-10-08' }],
        categories: DEFAULT_CATEGORIES,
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

    const fixedHtml = renderToStaticMarkup(
      React.createElement(FixedExpensesSection, {
        expenses: [{ id: 'f1', name: 'Luz', amount: 5000, category: 'services', isPaid: false }],
        categories: DEFAULT_CATEGORIES,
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

    // Los 3 sectores tienen 1 tarjeta principal rounded-3xl, 2 cajas resumen en el header y los mismos controles CARGAR + / filtro / buscador
    const countRootCard = (html: string) => (html.match(/rounded-3xl/g) || []).length;
    assert.equal(countRootCard(extraHtml), 1);
    assert.equal(countRootCard(dailyHtml), 1);
    assert.equal(countRootCard(fixedHtml), 1);

    const countMobileAndDesktopAddButtons = (html: string) => (html.match(/CARGAR \+/g) || []).length;
    assert.equal(countMobileAndDesktopAddButtons(extraHtml), countMobileAndDesktopAddButtons(dailyHtml));
    assert.equal(countMobileAndDesktopAddButtons(extraHtml), countMobileAndDesktopAddButtons(fixedHtml));

    // ExtraIncomesSection NO incluye campo Descripción en su modal de carga; Gastos Variables sí lo mantiene
    const extraAddModalHtml = renderToStaticMarkup(
      React.createElement(ExtraIncomesSection, {
        extraIncomes: [],
        categories: DEFAULT_EXTRA_INCOME_CATEGORIES,
        currency: 'ARS',
        month: 9,
        year: 2026,
        daysInMonth: 31,
        language: 'es',
        onAddExtraIncome: noop,
        onDeleteExtraIncome: noop,
        onUpdateExtraIncome: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
        initialAddModalOpen: true,
      })
    );
    assert.equal(extraAddModalHtml.includes('Descripción'), false);
    assert.equal(extraAddModalHtml.includes('Freelance'), false);

    const dailyAddModalHtml = renderToStaticMarkup(
      React.createElement(DailyExpensesSection, {
        expenses: [],
        categories: DEFAULT_CATEGORIES,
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
        initialAddModalOpen: true,
      })
    );
    assert.equal(dailyAddModalHtml.includes('Descripción'), true);
  });

  test('3. calculateFiveJars suma ingresos extras al frasco de la fecha (días extras inicio/fin y semanas 1-4) y puede rescatar déficit', () => {
    const extraIncomes: ExtraIncome[] = [
      { id: 'ei_start', description: 'Primeros días', amount: 12000, category: 'other', date: '2026-10-02' },
      { id: 'ei_week2', description: 'Comisión', amount: 25000, category: 'other', date: '2026-10-14' },
    ];

    // Octubre 2026 (31 días, extraDaysPosition = 'start'):
    // Frasco 1: Días Extras (1..3), Frasco 2: Sem 1 (4..10), Frasco 3: Sem 2 (11..17)
    const calcStart = calculateFiveJars(
      2026,
      9,
      310000,
      'remaining',
      [{ id: 'v1', description: 'Gasto grande sem 2', amount: 85000, category: 'food', date: '2026-10-15' }],
      'start',
      undefined,
      undefined,
      extraIncomes
    );

    const extraJar = calcStart.jars.find(j => j.number === 1)!;
    const week2Jar = calcStart.jars.find(j => j.number === 3)!;
    // El MONTO ASIGNADO (amount) no se modifica con ingresos extras; solo aumenta el saldo disponible (remaining).
    // Sin ingreso extra (70.000 - 85.000 = -15.000 déficit). Con +25.000 queda 70.000 + 25.000 - 85.000 = +10.000 disponible
    assert.equal(extraJar.extraIncome, 12000);
    assert.equal(extraJar.amount, 30000);
    assert.equal(extraJar.remaining, 30000 + 12000);
    assert.equal(week2Jar.extraIncome, 25000);
    assert.equal(week2Jar.amount, 70000);
    assert.equal(week2Jar.remaining, 10000);
    assert.equal(calcStart.totalExtraIncome, 37000);
    const totalAssignedStart = calcStart.jars.reduce((s, j) => s + j.amount, 0);
    assert.equal(totalAssignedStart, 310000);

    // Con extraDaysPosition = 'end', el día 30 va a Días Extras (número 1, días 29..31)
    const calcEnd = calculateFiveJars(
      2026,
      9,
      310000,
      'remaining',
      [],
      'end',
      undefined,
      undefined,
      [{ id: 'ei_end', description: 'Aguinaldo parcial', amount: 18000, category: 'other', date: '2026-10-30' }]
    );
    const endExtraJar = calcEnd.jars.find(j => j.isExtraDaysJar)!;
    assert.equal(endExtraJar.number, 1);
    assert.equal(endExtraJar.extraIncome, 18000);
    assert.equal(endExtraJar.amount, 30000);
    assert.equal(endExtraJar.remaining, 30000 + 18000);
  });

  test('4. Almacenamiento y sincronización en nube conservan extraIncomes en parse, comparación, merge y tombstones', () => {
    const fresh = createFreshMonthData(DEFAULT_CATEGORIES);
    assert.deepEqual(fresh.extraIncomes, []);
    assert.equal(hasRealUserContent(fresh), false);

    const onlyExtra = {
      ...fresh,
      extraIncomes: [{ id: 'ei_1', description: 'Venta', amount: 15000, category: 'other', date: '2026-10-05' }],
    };
    assert.equal(hasRealUserContent(onlyExtra), true);
    assert.equal(areMonthDataEqual(fresh, onlyExtra), false);

    const parsed = parseExtraIncomes([
      cleanExtraIncome({ id: '', description: '  Premio  ', amount: -50, category: '', date: '2026-10-09' }),
      { id: 'ei_ok', description: 'Reembolso', amount: 4200, category: 'other', date: '2026-10-10' },
    ]);
    assert.equal(parsed.length, 2);
    assert.ok(parsed[0].id.startsWith('ei_'));
    assert.equal(parsed[0].amount, 0);
    assert.equal(parsed[0].description, 'Premio');
    assert.equal(parsed[1].amount, 4200);

    const merged = mergeMonthData(onlyExtra, {
      ...fresh,
      extraIncomes: [{ id: 'ei_2', description: 'Intereses', amount: 3000, category: 'other', date: '2026-10-06' }],
    });
    assert.equal(merged.extraIncomes?.length, 2);

    const reconciled = reconcileMonthData(
      onlyExtra,
      onlyExtra,
      {
        ...fresh,
        extraIncomes: [
          { id: 'ei_1', description: 'Venta', amount: 15000, category: 'other', date: '2026-10-05' },
          { id: 'ei_remote', description: 'Remoto', amount: 9000, category: 'other', date: '2026-10-07' },
        ],
      },
      new Map([['ei_deleted', Date.now()]])
    );
    assert.equal(reconciled.extraIncomes?.some(e => e.id === 'ei_remote'), true);

    // El snapshot remoto no resucita un ingreso extra recientemente eliminado localmente y preserva los pendientes
    const localWithPending = {
      ...fresh,
      income: 100000,
      extraIncomes: [{ id: 'ei_pending', description: 'Pendiente', amount: 7500, category: 'other', date: '2026-10-12' }],
    };
    enqueuePendingMonth('user_test_1', '2026-10', 2026, 9, localWithPending, 'op_test_1');
    const remoteWithDeleted = {
      ...fresh,
      income: 100000,
      extraIncomes: [{ id: 'ei_deleted_now', description: 'Borrado', amount: 5000, category: 'other', date: '2026-10-03' }],
    };
    const { updatedMonths } = processRemoteMonthsSnapshot(
      { '2026-10': remoteWithDeleted },
      { '2026-10': localWithPending },
      {},
      new Set(),
      new Set(),
      new Map(),
      new Map(),
      new Map(),
      'user_test_1',
      new Set(['ei_pending']),
      new Map([['2026-10::ei_deleted_now', Date.now()]])
    );

    const idsAfterSnapshot = (updatedMonths['2026-10']?.extraIncomes || []).map(e => e.id);
    assert.ok(idsAfterSnapshot.includes('ei_pending'), 'Debe preservar ingreso extra pendiente de subida');
    assert.equal(idsAfterSnapshot.includes('ei_deleted_now'), false, 'No debe resucitar ingreso extra borrado recientemente');
    assert.ok(formatCurrency(7500, 'ARS').length > 0);
  });

  test('5. Ingresos Extras tiene sus propias categorías predefinidas (Intereses, Venta, Regalo, Sueldo), permite crear nuevas y se aísla de Gastos', async () => {
    // a. Nombres exactos y distintos de DEFAULT_CATEGORIES
    assert.deepEqual(
      DEFAULT_EXTRA_INCOME_CATEGORIES.map((c) => c.label),
      ['Intereses', 'Venta', 'Regalo', 'Sueldo']
    );
    const expenseCatIds = new Set(DEFAULT_CATEGORIES.map((c) => c.id));
    for (const extraCat of DEFAULT_EXTRA_INCOME_CATEGORIES) {
      assert.equal(expenseCatIds.has(extraCat.id), false, `${extraCat.id} no debe colisionar con DEFAULT_CATEGORIES`);
    }

    // b. Traducciones en todos los idiomas soportados y respeto por nombres personalizados
    assert.equal(getExtraIncomeCategoryInfo('extra_interest', DEFAULT_EXTRA_INCOME_CATEGORIES, 'es').label, 'Intereses');
    assert.equal(getExtraIncomeCategoryInfo('extra_sale', DEFAULT_EXTRA_INCOME_CATEGORIES, 'es').label, 'Venta');
    assert.equal(getExtraIncomeCategoryInfo('extra_gift', DEFAULT_EXTRA_INCOME_CATEGORIES, 'es').label, 'Regalo');
    assert.equal(getExtraIncomeCategoryInfo('extra_salary', DEFAULT_EXTRA_INCOME_CATEGORIES, 'es').label, 'Sueldo');
    assert.equal(getExtraIncomeCategoryInfo('extra_interest', DEFAULT_EXTRA_INCOME_CATEGORIES, 'en').label, 'Interest');
    assert.equal(getExtraIncomeCategoryInfo('extra_salary', DEFAULT_EXTRA_INCOME_CATEGORIES, 'en').label, 'Salary');
    assert.equal(getExtraIncomeCategoryInfo('extra_sale', DEFAULT_EXTRA_INCOME_CATEGORIES, 'pt').label, 'Venda');
    assert.equal(getExtraIncomeCategoryInfo('extra_salary', DEFAULT_EXTRA_INCOME_CATEGORIES, 'pt').label, 'Salário');
    assert.equal(getExtraIncomeCategoryInfo('extra_gift', DEFAULT_EXTRA_INCOME_CATEGORIES, 'fr').label, 'Cadeau');
    assert.equal(getExtraIncomeCategoryInfo('extra_salary', DEFAULT_EXTRA_INCOME_CATEGORIES, 'fr').label, 'Salaire');

    // Fallback ante categoría huérfana no muestra "Otros Gastos" ni ID crudo
    assert.equal(getExtraIncomeCategoryInfo('cat_borrada', DEFAULT_EXTRA_INCOME_CATEGORIES, 'es').label, 'Intereses');

    // c. CategoryManagerModal para Ingresos Extras protege las 4 predefinidas y permite borrar las personalizadas
    const customList: CategoryInfo[] = [
      ...DEFAULT_EXTRA_INCOME_CATEGORIES,
      { id: 'cat_bonus_1', label: 'Bono anual', color: '#16a34a', isCustom: true },
    ];
    const modalHtml = renderToStaticMarkup(
      React.createElement(CategoryManagerModal, {
        isOpen: true,
        onClose: noop,
        categories: customList,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onUpdateCategoryLabel: noop,
        onDeleteCategory: noop,
        defaultCategoriesMap: EXTRA_INCOME_CATEGORIES,
        categoryResolver: getExtraIncomeCategoryInfo,
        titleContext: 'Ingresos Extras',
        language: 'es',
      })
    );
    assert.ok(modalHtml.includes('Intereses'));
    assert.ok(modalHtml.includes('Venta'));
    assert.ok(modalHtml.includes('Regalo'));
    assert.ok(modalHtml.includes('Sueldo'));
    assert.ok(modalHtml.includes('Bono anual'));
    assert.equal(modalHtml.includes('Vivienda y Alquiler'), false);
    // Exactamente 1 botón de eliminar (solo la categoría personalizada 'Bono anual', no las 4 predefinidas)
    assert.equal((modalHtml.match(/lucide-trash-2/g) || []).length, 1);

    // ExtraIncomesSection renderiza las 4 predefinidas y la nueva personalizada en su filtro
    const sectionHtml = renderToStaticMarkup(
      React.createElement(ExtraIncomesSection, {
        extraIncomes: [
          { id: 'ei_custom', description: 'Bono', amount: 12000, category: 'cat_bonus_1', date: '2026-10-15' },
        ],
        categories: customList,
        currency: 'ARS',
        month: 9,
        year: 2026,
        daysInMonth: 31,
        language: 'es',
        onAddExtraIncome: noop,
        onDeleteExtraIncome: noop,
        onUpdateExtraIncome: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
      })
    );
    assert.ok(sectionHtml.includes('Intereses'));
    assert.ok(sectionHtml.includes('Venta'));
    assert.ok(sectionHtml.includes('Regalo'));
    assert.ok(sectionHtml.includes('Sueldo'));
    assert.ok(sectionHtml.includes('Bono anual'));
    assert.equal(sectionHtml.includes('Vivienda y Alquiler'), false);

    // d. Persistencia local aislada por usuario e invitado (sin mezclarse con categorías de gastos)
    const keysUser = resolveStorageKeys('user_extra_1', false);
    const keysGuest = resolveStorageKeys(undefined, true);
    assert.ok(keysUser.extraIncomeCategoriesKey);
    assert.notEqual(keysUser.extraIncomeCategoriesKey, keysUser.categoriesKey);
    assert.notEqual(keysGuest.extraIncomeCategoriesKey, keysGuest.categoriesKey);

    assert.deepEqual(
      loadExtraIncomeCategories('user_extra_1', false).map((c) => c.label),
      ['Intereses', 'Venta', 'Regalo', 'Sueldo']
    );

    // Usuarios existentes con lista previa de 3 categorías incorporan automáticamente Sueldo
    saveExtraIncomeCategories(
      [
        { id: 'extra_interest', label: 'Intereses', color: '#0d9488' },
        { id: 'extra_sale', label: 'Venta', color: '#0284c7' },
        { id: 'extra_gift', label: 'Regalo', color: '#7c3aed' },
      ],
      'user_extra_legacy',
      false
    );
    assert.deepEqual(
      loadExtraIncomeCategories('user_extra_legacy', false).map((c) => c.label),
      ['Intereses', 'Venta', 'Regalo', 'Sueldo']
    );

    assert.equal(saveExtraIncomeCategories(customList, 'user_extra_1', false), true);
    assert.equal(verifyExtraIncomeCategoriesPersisted(customList, 'user_extra_1', false), true);
    assert.equal(loadExtraIncomeCategories('user_extra_1', false).length, 5);

    // Categorías de gastos de este usuario permanecen intactas
    saveGlobalCategories(DEFAULT_CATEGORIES, 'user_extra_1', false);
    assert.equal(loadGlobalCategories('user_extra_1', false).length, DEFAULT_CATEGORIES.length);
    assert.equal(loadExtraIncomeCategories('user_extra_1', false).length, 5);

    // e. Cola offline y sanitización Firestore para extraIncomeCategories
    const cleanedCustom = cleanExtraIncomeCategory({ id: 'cat_bonus_1', label: 'Bono anual', color: '#16a34a', isCustom: true });
    assert.equal(cleanedCustom.label, 'Bono anual');
    assert.equal(cleanedCustom.isCustom, true);

    const opId = enqueuePendingExtraIncomeCategories('user_extra_1', customList);
    assert.ok(opId);
    assert.equal(getPendingSyncQueue('user_extra_1').some((i) => i.type === 'extraIncomeCategories'), true);

    const uploaded: CategoryInfo[][] = [];
    const flushRes = await processPendingSyncQueue('user_extra_1', {
      authUser: { uid: 'user_extra_1' },
      isSessionValidated: true,
      saveExtraIncomeCategoriesFn: async (_uid, cats) => {
        uploaded.push(cats);
      },
    });
    assert.equal(flushRes.syncedCount, 1);
    assert.equal(flushRes.remainingCount, 0);
    assert.equal(uploaded.length, 1);
    assert.equal(uploaded[0].length, 5);
  });

  test('6. buildMonthFirestorePayload, snapshots, merge y reconcile preservan createdAt y sanitizan campos críticos', () => {
    const createdAt = '2026-12-01T10:00:00.000Z';
    const monthBase = createFreshMonthData(DEFAULT_CATEGORIES);

    // a. cleanJarAdjustmentLog recorta longitudes y elimina campos desconocidos
    const cleanedLog = cleanJarAdjustmentLog({
      date: '2026-12-02T12:00:00.000Z',
      exceededJarTitle: 'X'.repeat(140),
      diff: 1500,
      transferredToNextMonth: true,
      nextMonthKey: '2027-01',
      injectedField: 'evil',
    } as any);
    assert.ok(cleanedLog);
    assert.equal(cleanedLog.exceededJarTitle.length, 100);
    assert.equal((cleanedLog as any).injectedField, undefined);

    // b. IDs con solo espacios se regeneran en lugar de enviarse vacíos
    const sanitizedFix = cleanFixedExpense({ id: '   ', name: 'Internet', amount: 10000, category: 'services', isPaid: false, dueDate: 15 });
    const sanitizedCat = cleanCategory({ id: '  ', label: 'Nueva', color: '#111111', isCustom: true });
    assert.ok(sanitizedFix.id.trim().length > 0 && sanitizedFix.id.startsWith('f_'));
    assert.ok(sanitizedCat.id.trim().length > 0 && sanitizedCat.id.startsWith('c_'));

    // c. handleUserMonthsSnapshot conserva createdAt y permite areMonthDataEqual sin falsos positivos
    let capturedSnapshot: Record<string, any> = {};
    handleUserMonthsSnapshot(
      {
        metadata: { hasPendingWrites: false, fromCache: false },
        forEach: (cb) =>
          cb({
            data: () => ({
              userId: 'google_u1',
              monthKey: '2026-12',
              year: 2026,
              month: 11,
              income: 500000,
              savingsRate: 15,
              extraDaysPosition: 'end',
              categories: DEFAULT_CATEGORIES,
              fixedExpenses: [{ id: 'f1', name: 'Alquiler', amount: 200000, category: 'housing', isPaid: false, dueDate: 10 }],
              variableExpenses: [{ id: 'v1', date: '2026-12-02', description: 'Super', amount: 25000, category: 'food' }],
              extraIncomes: [{ id: 'ei1', date: '2026-12-02', description: '', amount: 12000, category: 'extra_sale' }],
              jarAdjustments: { 2: 5000 },
              lastJarAdjustmentLog: null,
              createdAt,
              updatedAt: '2026-12-02T11:00:00.000Z',
            }),
          }),
      },
      (months) => {
        capturedSnapshot = months;
      }
    );
    assert.equal(capturedSnapshot['2026-12']?.createdAt, createdAt);

    // d. buildMonthFirestorePayload incluye createdAt cuando existe y lo omite cuando no existe
    const payloadWithCreatedAt = buildMonthFirestorePayload({
      userId: 'DQypCMwlYMczsZizFdvZILAHGaJ2',
      monthKey: '2026-12',
      year: 2026,
      month: 11,
      data: {
        ...capturedSnapshot['2026-12'],
        lastJarAdjustmentLog: cleanedLog ?? undefined,
      },
    });
    assert.equal(payloadWithCreatedAt.createdAt, createdAt);
    assert.equal(payloadWithCreatedAt.extraIncomes.length, 1);

    const payloadWithoutCreatedAt = buildMonthFirestorePayload({
      userId: 'DQypCMwlYMczsZizFdvZILAHGaJ2',
      monthKey: '2026-12',
      year: 2026,
      month: 11,
      data: monthBase,
    });
    assert.equal('createdAt' in payloadWithoutCreatedAt, false);

    // e. mergeMonthData, reconcileMonthData y processRemoteMonthsSnapshot preservan createdAt remoto
    const merged = mergeMonthData({ ...monthBase, income: 300000 }, { ...monthBase, createdAt });
    assert.equal(merged.createdAt, createdAt);

    const reconciled = reconcileMonthData(null, { ...monthBase, income: 300000 }, { ...monthBase, createdAt });
    assert.equal(reconciled.createdAt, createdAt);

    enqueuePendingMonth('user_created_at_test', '2026-12', 2026, 11, { ...monthBase, income: 400000 }, 'op_ca_1');
    const { updatedMonths } = processRemoteMonthsSnapshot(
      { '2026-12': { ...monthBase, income: 200000, createdAt } },
      { '2026-12': { ...monthBase, income: 400000 } },
      {},
      new Set(),
      new Set(),
      new Map(),
      new Map(),
      new Map(),
      'user_created_at_test'
    );
    assert.equal(updatedMonths['2026-12']?.createdAt, createdAt);

    // f. createdAt tipo Firestore Timestamp (vivo y deserializado tras localStorage) se conserva como Timestamp intacto
    const tsCreatedAt = new Timestamp(1796083200, 123000000);
    const cleanedTs = cleanForFirestore({ createdAt: tsCreatedAt, nested: undefined });
    assert.ok(cleanedTs.createdAt instanceof Timestamp);
    assert.equal((cleanedTs.createdAt as Timestamp).seconds, 1796083200);

    const deserializedTs = { seconds: 1796083200, nanoseconds: 123000000 };
    const reconstructed = sanitizeMonthCreatedAt(deserializedTs);
    assert.ok(reconstructed instanceof Timestamp);
    assert.equal((reconstructed as Timestamp).nanoseconds, 123000000);

    const mergedWithTs = mergeMonthData({ ...monthBase, income: 300000 }, { ...monthBase, createdAt: deserializedTs });
    const payloadFromDeserializedTs = buildMonthFirestorePayload({
      userId: 'DQypCMwlYMczsZizFdvZILAHGaJ2',
      monthKey: '2026-12',
      year: 2026,
      month: 11,
      data: mergedWithTs,
    });
    assert.ok(payloadFromDeserializedTs.createdAt instanceof Timestamp);
    assert.equal((payloadFromDeserializedTs.createdAt as Timestamp).seconds, 1796083200);
  });

  test('7. resolveMonthCreatedAtRetryPayload y reglas de firestore previenen bloqueos de createdAt y exceso de expresiones CEL', () => {
    const basePayload = buildMonthFirestorePayload({
      userId: 'DQypCMwlYMczsZizFdvZILAHGaJ2',
      monthKey: '2026-12',
      year: 2026,
      month: 11,
      data: createFreshMonthData(DEFAULT_CATEGORIES),
    });

    // a. Local sin createdAt vs servidor con Timestamp -> inyecta Timestamp remoto
    const remoteTs = new Timestamp(1796083200, 500000000);
    const healedFromTs = resolveMonthCreatedAtRetryPayload(basePayload, { createdAt: remoteTs });
    assert.ok(healedFromTs);
    assert.ok(healedFromTs.createdAt instanceof Timestamp);
    assert.equal((healedFromTs.createdAt as Timestamp).seconds, 1796083200);

    // b. Local con createdAt obsoleto vs servidor sin createdAt (o createdAt: null) -> elimina createdAt local para no violar addedKeys()
    const payloadWithStaleLocal = { ...basePayload, createdAt: '2026-12-01T00:00:00.000Z' };
    const strippedWhenNull = resolveMonthCreatedAtRetryPayload(payloadWithStaleLocal, { createdAt: null as any });
    assert.ok(strippedWhenNull);
    assert.equal('createdAt' in strippedWhenNull, false);

    const strippedWhenMissing = resolveMonthCreatedAtRetryPayload(payloadWithStaleLocal, {});
    assert.ok(strippedWhenMissing);
    assert.equal('createdAt' in strippedWhenMissing, false);

    // c. Cuando local y remoto coinciden exactamente, retorna null (sin reintento redundante)
    assert.equal(resolveMonthCreatedAtRetryPayload(payloadWithStaleLocal, { createdAt: '2026-12-01T00:00:00.000Z' }), null);

    // d. Verifica estáticamente getDocFromServer y límites CEL en firestore.rules
    const rulesContent = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
    assert.ok(rulesContent.includes('!isValidMonthTimestamp(cur.createdAt)'), 'isValidMonthUpdate debe permitir sanear createdAt corrupto/null');
    assert.ok(rulesContent.includes('areValidCheckedMonthLists'), 'firestore.rules debe modularizar muestreo CEL acotado');
    const syncContent = fs.readFileSync(path.resolve('src/services/budgetSyncService.ts'), 'utf8');
    assert.ok(syncContent.includes('getDocFromServer(monthDocRef)'), 'saveMonthToFirestore debe consultar servidor al reintentar permission-denied');
  });

  test('8. Control de Ingresos Extras se ubica antes de Los 5 Frascos tanto en Vista Completa como en los menús de atajo rápido', () => {
    const appContent = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');

    const fullViewStart = appContent.indexOf("{activeTab === 'all' && (");
    const jarsTabStart = appContent.indexOf("{activeTab === 'jars' && (");
    assert.ok(fullViewStart !== -1 && jarsTabStart !== -1 && fullViewStart < jarsTabStart);

    const fullViewBlock = appContent.slice(fullViewStart, jarsTabStart);
    const extraInFullViewIdx = fullViewBlock.indexOf('<ExtraIncomesSection');
    const jarsInFullViewIdx = fullViewBlock.indexOf('<FiveJarsSection');
    assert.ok(extraInFullViewIdx !== -1 && jarsInFullViewIdx !== -1);
    assert.ok(
      extraInFullViewIdx < jarsInFullViewIdx,
      'En Vista Completa, ExtraIncomesSection debe renderizarse antes de FiveJarsSection'
    );

    const navContent = fs.readFileSync(path.resolve('src/components/AppNavigation.tsx'), 'utf8');
    const topNavStart = navContent.indexOf('export const DesktopTabsBar');
    const topNavEnd = navContent.indexOf('export const MobileBottomNav', topNavStart);
    assert.ok(topNavStart !== -1 && topNavEnd !== -1);
    const topNavBlock = navContent.slice(topNavStart, topNavEnd);
    const topExtraIdx = topNavBlock.indexOf("onSelectTab('extraIncomes')");
    const topJarsIdx = topNavBlock.indexOf("onSelectTab('jars')");
    assert.ok(topExtraIdx !== -1 && topJarsIdx !== -1);
    assert.ok(
      topExtraIdx < topJarsIdx,
      'En el menú de atajo superior, Ingresos Extras debe aparecer antes que Los 5 Frascos'
    );

    const mobileNavStart = navContent.indexOf('aria-label={t.mobileNavAria}');
    assert.ok(mobileNavStart !== -1);
    const mobileNavBlock = navContent.slice(mobileNavStart, mobileNavStart + 2500);
    const mobileExtraIdx = mobileNavBlock.indexOf("onSelectTab('extraIncomes')");
    const mobileJarsIdx = mobileNavBlock.indexOf("onSelectTab('jars')");
    assert.ok(mobileExtraIdx !== -1 && mobileJarsIdx !== -1);
    assert.ok(
      mobileExtraIdx < mobileJarsIdx,
      'En el menú inferior móvil, Ingresos Extras debe aparecer antes que Los 5 Frascos'
    );
  });

  test('9. Selector de destino en ExtraIncomesSection (Todos los frascos vs Un frasco en particular), computeTotalMonthlyIncome, targetJarNumber y persistencia Firestore', () => {
    // a. Modal de carga incluye el selector con "Todos los frascos" (por defecto) y "Un frasco en particular"
    const addModalHtml = renderToStaticMarkup(
      React.createElement(ExtraIncomesSection, {
        extraIncomes: [
          { id: 'ei_jar', description: '', amount: 5000, category: 'extra_interest', date: '2026-10-12', impactTarget: 'jar', targetJarNumber: 4 },
          { id: 'ei_inc', description: '', amount: 25000, category: 'extra_sale', date: '2026-10-14', impactTarget: 'income' },
        ],
        categories: DEFAULT_EXTRA_INCOME_CATEGORIES,
        currency: 'ARS',
        month: 9,
        year: 2026,
        daysInMonth: 31,
        extraDaysPosition: 'end',
        language: 'es',
        onAddExtraIncome: noop,
        onDeleteExtraIncome: noop,
        onUpdateExtraIncome: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
        initialAddModalOpen: true,
      })
    );
    assert.ok(addModalHtml.includes('data-testid="extra-income-impact-selector"'));
    assert.ok(addModalHtml.includes('Impacta en'));
    assert.ok(addModalHtml.includes('Todos los frascos'));
    assert.ok(addModalHtml.includes('Un frasco en particular'));
    assert.ok(addModalHtml.includes('data-testid="extra-income-impact-badge"'));
    // El menú desplegable para elegir un frasco individual siempre está visible con su placeholder y los frascos del mes
    assert.ok(addModalHtml.includes('data-testid="extra-income-target-jar-select"'));
    assert.ok(addModalHtml.includes('Elegir un frasco individual...'));
    assert.ok(addModalHtml.includes('Semana 1'));
    assert.ok(addModalHtml.includes('Semana 4'));
    assert.ok(addModalHtml.includes('Días Extras'));
    assert.equal(addModalHtml.includes('Días 1 al 7'), false);
    // La lista muestra el frasco explícito (targetJarNumber: 4 -> Semana 3) en lugar del frasco de la fecha (2026-10-12 -> Semana 2)
    assert.ok(addModalHtml.includes('Semana 3'));

    // b. computeTotalMonthlyIncome siempre suma TODOS los ingresos del mes ('income' + 'jar')
    const totalMonthly = computeTotalMonthlyIncome(400000, [
      { id: 'ei_1', description: '', amount: 400000, category: 'extra_salary', date: '2026-10-01', impactTarget: 'income' },
      { id: 'ei_2', description: '', amount: 50000, category: 'extra_sale', date: '2026-10-10', impactTarget: 'jar', targetJarNumber: 5 },
      { id: 'ei_3', description: '', amount: 15000, category: 'extra_interest', date: '2026-10-12' },
    ]);
    assert.equal(totalMonthly, 465000);

    // c. calculateFiveJars enruta por targetJarNumber explícito o por fecha si se omite, y excluye los de 'income'
    const calc = calculateFiveJars(
      2026,
      9,
      310000,
      'remaining',
      [],
      'end',
      undefined,
      undefined,
      [
        { id: 'ei_legacy', description: '', amount: 5000, category: 'extra_interest', date: '2026-10-10' },
        { id: 'ei_jar_explicit', description: '', amount: 10000, category: 'extra_sale', date: '2026-10-10', impactTarget: 'jar', targetJarNumber: 5 },
        { id: 'ei_income', description: '', amount: 50000, category: 'extra_gift', date: '2026-10-10', impactTarget: 'income' },
      ]
    );
    const week2 = calc.jars.find(j => j.number === 3)!;
    const week4 = calc.jars.find(j => j.number === 5)!;
    assert.equal(week2.extraIncome, 5000);
    assert.equal(week4.extraIncome, 10000);
    assert.equal(calc.totalExtraIncome, 15000);
    assert.equal(week2.amount, 70000);
    assert.equal(week2.remaining, 75000);
    assert.equal(week4.remaining, 80000);

    // d. Conservación monetaria con savingsRate > 0 y fallback cuando targetJarNumber = 1 en febrero de 28 días
    const calcFebWithSavings = calculateFiveJars(
      2026,
      1, // Febrero 2026 (28 días, Frasco 1 tiene 0 días)
      280000, // 280000 distributivo después de 10% ahorro
      'remaining',
      [],
      'end',
      undefined,
      undefined,
      [
        { id: 'ei_feb_jar1', description: '', amount: 20000, category: 'extra_sale', date: '2026-02-10', impactTarget: 'jar', targetJarNumber: 1 },
      ],
      10
    );
    const febWeek2 = calcFebWithSavings.jars.find(j => j.number === 3)!;
    // 20000 * (1 - 0.10) = 18000 en el frasco de la fecha (Frasco 3) sin alterar los demás frascos
    assert.equal(febWeek2.extraIncome, 18000);
    assert.equal(calcFebWithSavings.totalExtraIncome, 18000);

    // e. Sanitización, parseo y comparación conservan targetJarNumber sólo para impactTarget === 'jar'
    const cleanedIncomeWithTarget = cleanExtraIncome({ id: 'ei_inc', description: '', amount: 25000, category: 'extra_sale', date: '2026-10-14', impactTarget: 'income', targetJarNumber: 3 });
    const cleanedJarWithTarget = cleanExtraIncome({ id: 'ei_jar', description: '', amount: 12000, category: 'extra_sale', date: '2026-10-14', impactTarget: 'jar', targetJarNumber: 5 });
    const cleanedLegacy = cleanExtraIncome({ id: 'ei_leg', description: '', amount: 5000, category: 'extra_interest', date: '2026-10-10' });
    assert.equal(cleanedIncomeWithTarget.impactTarget, 'income');
    assert.equal(cleanedIncomeWithTarget.targetJarNumber, undefined);
    assert.equal(cleanedJarWithTarget.impactTarget, 'jar');
    assert.equal(cleanedJarWithTarget.targetJarNumber, 5);
    assert.equal(cleanedLegacy.impactTarget, 'jar');
    assert.equal(cleanedLegacy.targetJarNumber, undefined);

    const parsed = parseExtraIncomes([
      { id: 'ei_inc', date: '2026-10-14', description: '', amount: 25000, category: 'extra_sale', impactTarget: 'income', targetJarNumber: 2 },
      { id: 'ei_bad', date: '2026-10-14', description: '', amount: 1000, category: 'extra_sale', impactTarget: 'invalid', targetJarNumber: 9 },
      { id: 'ei_ok', date: '2026-10-14', description: '', amount: 5000, category: 'extra_sale', impactTarget: 'jar', targetJarNumber: 4 },
    ]);
    assert.equal(parsed[0].impactTarget, 'income');
    assert.equal(parsed[0].targetJarNumber, undefined);
    assert.equal(parsed[1].impactTarget, 'jar');
    assert.equal(parsed[1].targetJarNumber, undefined);
    assert.equal(parsed[2].impactTarget, 'jar');
    assert.equal(parsed[2].targetJarNumber, 4);

    const freshA = createFreshMonthData(DEFAULT_CATEGORIES);
    const legacyLocal = {
      ...freshA,
      extraIncomes: [{ id: 'ei_1', date: '2026-10-05', description: '', amount: 3000, category: 'extra_interest' }],
    };
    const sanitizedRemote = {
      ...freshA,
      extraIncomes: [{ id: 'ei_1', date: '2026-10-05', description: '', amount: 3000, category: 'extra_interest', impactTarget: 'jar' as const }],
    };
    assert.equal(areMonthDataEqual(legacyLocal, sanitizedRemote), true);

    const changedTarget = {
      ...freshA,
      extraIncomes: [{ id: 'ei_1', date: '2026-10-05', description: '', amount: 3000, category: 'extra_interest', impactTarget: 'income' as const }],
    };
    assert.equal(areMonthDataEqual(sanitizedRemote, changedTarget), false);

    const jarNumberFour = {
      ...freshA,
      extraIncomes: [{ id: 'ei_1', date: '2026-10-05', description: '', amount: 3000, category: 'extra_interest', impactTarget: 'jar' as const, targetJarNumber: 4 }],
    };
    const jarNumberFive = {
      ...freshA,
      extraIncomes: [{ id: 'ei_1', date: '2026-10-05', description: '', amount: 3000, category: 'extra_interest', impactTarget: 'jar' as const, targetJarNumber: 5 }],
    };
    assert.equal(areMonthDataEqual(jarNumberFour, jarNumberFive), false);

    // f. firestore.rules valida impactTarget y targetJarNumber en extraIncomes, y App usa computeTotalMonthlyIncome
    const rulesContent = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
    assert.ok(rulesContent.includes('isValidExtraIncomeItem'));
    assert.ok(rulesContent.includes("'impactTarget'"));
    assert.ok(rulesContent.includes("'targetJarNumber'"));

    const appContent = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    assert.ok(appContent.includes("impactTarget === 'income'"));
    assert.ok(appContent.includes('computeTotalMonthlyIncome('));
  });

  test('10. Ingreso Neto Mensual es de sólo lectura en MetricCards y se carga únicamente desde Ingresos', () => {
    const metricHtml = renderToStaticMarkup(
      React.createElement(MetricCards, {
        income: 450000,
        savingsRate: 10,
        onSavingsRateChange: noop,
        currency: 'ARS',
        language: 'es',
        year: 2026,
        month: 9,
      })
    );
    assert.ok(metricHtml.includes('data-testid="net-income-readonly-display"'));
    assert.equal(metricHtml.includes('Se carga desde Ingresos'), false);
    assert.equal(metricHtml.includes('Se carga desde Control de Ingresos Extras'), false);
    assert.equal(metricHtml.includes('<p '), false);
    assert.equal(metricHtml.includes('Haz clic en el número para modificar el ingreso neto mensual'), false);

    const appContent = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    assert.equal(appContent.includes('onIncomeChange='), false);
    assert.equal(appContent.includes('handleIncomeChange'), false);
  });

  test('11. Títulos renombrados en Ingresos, Gastos Fijos y Obligaciones y Gastos Diarios y Variables', () => {
    const extraHtml = renderToStaticMarkup(
      React.createElement(ExtraIncomesSection, {
        extraIncomes: [],
        categories: DEFAULT_EXTRA_INCOME_CATEGORIES,
        currency: 'ARS',
        month: 9,
        year: 2026,
        daysInMonth: 31,
        extraDaysPosition: 'end',
        language: 'es',
        onAddExtraIncome: noop,
        onDeleteExtraIncome: noop,
        onUpdateExtraIncome: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
      })
    );
    assert.ok(extraHtml.includes('>Ingresos</h2>'));
    assert.equal(extraHtml.includes('Control de Ingresos Extras'), false);

    const fixedHtml = renderToStaticMarkup(
      React.createElement(FixedExpensesSection, {
        expenses: [],
        categories: DEFAULT_CATEGORIES,
        currency: 'ARS',
        totalIncome: 500000,
        onAddExpense: noop,
        onDeleteExpense: noop,
        onTogglePaid: noop,
        onUpdateExpense: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
        language: 'es',
        month: 9,
        year: 2026,
        daysInMonth: 31,
      })
    );
    assert.ok(fixedHtml.includes('Gastos Fijos'));
    assert.ok(fixedHtml.includes('y Obligaciones'));
    assert.equal(fixedHtml.includes('Control de Gastos Fijos'), false);
    assert.equal(fixedHtml.includes('Obligaciones Mensuales'), false);

    const dailyHtml = renderToStaticMarkup(
      React.createElement(DailyExpensesSection, {
        expenses: [],
        categories: DEFAULT_CATEGORIES,
        currency: 'ARS',
        month: 9,
        year: 2026,
        dailyBudget: 10000,
        daysInMonth: 31,
        language: 'es',
        onAddExpense: noop,
        onDeleteExpense: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
      })
    );
    assert.ok(dailyHtml.includes('>Gastos Diarios y Variables</h2>'));
    assert.equal(dailyHtml.includes('Control de Gastos Diarios y Variables'), false);
  });

  test('12. OnboardingModal refleja secciones renombradas, Ingreso Neto de solo lectura desde Ingresos, Impacta en, Sueldo y punto decimal en 7 idiomas', () => {
    const onboardingSrc = [
      fs.readFileSync(path.resolve('src/components/OnboardingModal.tsx'), 'utf8'),
      fs.readFileSync(path.resolve('src/components/onboarding/onboardingData.ts'), 'utf8'),
      fs.readFileSync(path.resolve('src/components/onboarding/OnboardingStepPreview.tsx'), 'utf8'),
    ].join('\n');

    // No deben quedar textos obsoletos sobre edición inline con lápiz ni nombres anteriores de secciones
    assert.equal(onboardingSrc.includes('junto al lápiz'), false);
    assert.equal(onboardingSrc.includes('next to the pencil'), false);
    assert.equal(onboardingSrc.includes('Ingresos Extras'), false);
    assert.equal(onboardingSrc.includes('Control de Gastos Fijos'), false);
    assert.equal(onboardingSrc.includes('Control de Gastos Diarios y Variables'), false);
    assert.equal(onboardingSrc.includes('sin modificar tu ingreso neto inicial'), false);

    // Debe incluir los nuevos títulos de sección y reglas actuales en los 7 idiomas
    assert.ok(onboardingSrc.includes('Gastos Fijos y Obligaciones'));
    assert.ok(onboardingSrc.includes('Gastos Diarios y Variables'));
    assert.ok(onboardingSrc.includes('Impacta en'));
    assert.ok(onboardingSrc.includes('Todos los frascos'));
    assert.ok(onboardingSrc.includes('Un frasco en particular'));
    assert.ok(onboardingSrc.includes('Sueldo'));

    for (const lang of ['es', 'en', 'ca', 'pt', 'fr', 'it', 'de']) {
      const html = renderToStaticMarkup(
        React.createElement(OnboardingModal, {
          isOpen: true,
          onClose: noop,
          language: lang,
        })
      );
      assert.ok(html.includes('nita-guide-modal-title'), `Debe renderizar modal para idioma ${lang}`);
      assert.equal(html.includes('<input'), false, `Paso 1 en ${lang} no debe mostrar input de edición inline`);
    }
  });
});



