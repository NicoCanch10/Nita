import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  CURRENCIES,
  DEFAULT_CATEGORIES,
  formatCurrency,
  formatCompactCurrency,
  formatSavingsPercent,
  parseAmountInput,
  formatAmountForInput,
  formatAmountInputValue,
  getCategoryInfo,
} from '../src/utils/currency';
import {
  calculateFiveJars,
  clearOverbudgetJarAdjustments,
  hasOverbudgetJarAdjustments,
  revertCrossMonthOverbudgetTransfer,
  FIXED_EXPENSE_JAR_OFFSET_KEY_BASE,
} from '../src/utils/calendar';
import { MetricCards } from '../src/components/MetricCards';
import { FixedExpensesSection } from '../src/components/FixedExpensesSection';
import { DailyExpensesSection } from '../src/components/DailyExpensesSection';
import { FinancialHealthSection, computeBudgetHealthMetrics } from '../src/components/FinancialHealthSection';
import { TRANSLATION_MAP } from '../src/utils/translations';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const noop = () => {};

describe('NITA — Auditoría Severidad Menor: Soluciones y Verificación', () => {
  test('1. formatCurrency y formatCompactCurrency protegen contra NaN, Infinity y -Infinity', () => {
    for (const bad of [NaN, Infinity, -Infinity, undefined as unknown as number, null as unknown as number]) {
      const formatted = formatCurrency(bad, 'ARS');
      const compact = formatCompactCurrency(bad, 'USD');
      assert.equal(/nan|infinity|∞/i.test(formatted), false, `formatCurrency no debe emitir ${formatted}`);
      assert.equal(/nan|infinity|∞/i.test(compact), false, `formatCompactCurrency no debe emitir ${compact}`);
      assert.equal(formatted, formatCurrency(0, 'ARS'));
      assert.equal(compact, formatCompactCurrency(0, 'USD'));
    }
    assert.equal(formatCurrency(15000, 'PYG'), formatCurrency(15000, 'PYG'));
  });

  test('2. parseAmountInput bloquea negativos y valores no finitos devolviendo 0', () => {
    assert.equal(parseAmountInput('-500'), 0);
    assert.equal(parseAmountInput('-$1.500,25'), 0);
    assert.equal(parseAmountInput(-500), 0);
    assert.equal(parseAmountInput(NaN), 0);
    assert.equal(parseAmountInput(Infinity), 0);
    assert.equal(parseAmountInput(-Infinity), 0);
    assert.equal(parseAmountInput('10.325,24'), 10325.24);
    assert.equal(parseAmountInput('$1.500'), 1500);
  });

  test('3. Moneda sin decimales (PYG) impide ingresar o formatear decimales en inputs numéricos', () => {
    const pygDecimals = CURRENCIES.PYG.decimals;
    assert.equal(pygDecimals, 0);

    // No permite coma inicial ni decimal en PYG
    assert.equal(formatAmountInputValue(',', '', pygDecimals), '');
    assert.equal(formatAmountInputValue('15.000,', '15.000', pygDecimals), '15.000');
    assert.equal(formatAmountInputValue('15.000,75', '15.000', pygDecimals), '15.000');
    // Pegado US decimal en PYG descarta los centavos sin multiplicarlos x100
    assert.equal(formatAmountInputValue('10325.24', '', pygDecimals), '10.325');
    assert.equal(formatAmountForInput(15000.6, false, pygDecimals), '15.001');
    assert.equal(formatAmountForInput(0, true, pygDecimals), '0');

    // En UI de gastos fijos y diarios para PYG usa inputMode="numeric" y placeholder="0"
    const fixedPygHtml = renderToStaticMarkup(
      React.createElement(FixedExpensesSection, {
        expenses: [],
        categories: DEFAULT_CATEGORIES,
        currency: 'PYG',
        totalIncome: 5000000,
        onAddExpense: noop,
        onDeleteExpense: noop,
        onTogglePaid: noop,
        onUpdateExpense: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
        language: 'es',
        daysInMonth: 30,
        initialAddModalOpen: true,
      })
    );
    assert.ok(fixedPygHtml.includes('inputMode="numeric"'));
    assert.ok(fixedPygHtml.includes('placeholder="0"'));
    assert.equal(fixedPygHtml.includes('placeholder="0,00"'), false);

    const dailyPygHtml = renderToStaticMarkup(
      React.createElement(DailyExpensesSection, {
        expenses: [],
        categories: DEFAULT_CATEGORIES,
        currency: 'PYG',
        month: 9,
        year: 2026,
        dailyBudget: 100000,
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
    assert.ok(dailyPygHtml.includes('inputMode="numeric"'));
    assert.ok(dailyPygHtml.includes('placeholder="0"'));
  });

  test('4. Categorías huérfanas o eliminadas no muestran ID crudo (Cat_17...) sino etiqueta localizada segura', () => {
    const resolvedEs = getCategoryInfo('cat_17123456789', DEFAULT_CATEGORIES, 'es');
    assert.equal(resolvedEs.label, 'Otros Gastos');
    assert.equal(resolvedEs.label.includes('Cat_'), false);

    const resolvedEn = getCategoryInfo('cat_17123456789', DEFAULT_CATEGORIES, 'en');
    assert.equal(resolvedEn.label, 'Other Expenses');

    const fixedHtml = renderToStaticMarkup(
      React.createElement(FixedExpensesSection, {
        expenses: [{ id: 'f1', name: 'Club', amount: 12000, category: 'cat_1760000000000', isPaid: false }],
        categories: DEFAULT_CATEGORIES,
        currency: 'ARS',
        totalIncome: 200000,
        onAddExpense: noop,
        onDeleteExpense: noop,
        onTogglePaid: noop,
        onUpdateExpense: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
        language: 'es',
        daysInMonth: 30,
      })
    );
    assert.equal(fixedHtml.includes('Cat_1760000000000'), false);
    assert.ok(fixedHtml.includes('Otros Gastos'));
  });

  test('5. Porcentajes de ahorro positivos muy pequeños (> 0 y < 0.01%) muestran <0.01% en lugar de 0%', () => {
    const tinyRate = (1 / 30000) * 100; // 0.003333...%
    assert.equal(formatSavingsPercent(tinyRate), '<0.01');
    assert.equal(formatSavingsPercent(0), '0');
    assert.equal(formatSavingsPercent(15), '15');
    assert.equal(formatSavingsPercent(33.3333), '33.33');
    assert.equal(formatSavingsPercent(99.9966), '99.99');
    assert.equal(formatSavingsPercent(100), '100');

    const emptyCalc = calculateFiveJars(2026, 9, 29999, 'remaining', [], 'end');
    const metricHtml = renderToStaticMarkup(
      React.createElement(MetricCards, {
        income: 30000,
        savingsRate: tinyRate,
        totalSavings: 1,
        onIncomeChange: noop,
        onSavingsRateChange: noop,
        totalFixedExpenses: 0,
        paidFixedExpenses: 0,
        pendingFixedExpenses: 0,
        totalVariableSpent: 0,
        monthlyRemaining: 29999,
        calcDetails: {
          daysInMonth: 31,
          coreDays: 28,
          extraDays: 3,
          dailyBaseBudget: 29999 / 31,
          extraDaysAmount: (29999 / 31) * 3,
          extraPerWeek: ((29999 / 31) * 3) / 4,
          baseWeekBudget: (29999 / 31) * 7,
          totalWeeklyBudget: 29999 / 4,
        },
        remainingJars: emptyCalc,
        currency: 'ARS',
        currentDay: 1,
        language: 'es',
        year: 2026,
        month: 9,
      })
    ).replace(/<!-- -->/g, '');
    assert.ok(metricHtml.includes('&lt;0.01%') || metricHtml.includes('<0.01%'));

    const healthHtml = renderToStaticMarkup(
      React.createElement(FinancialHealthSection, {
        income: 30000,
        savingsRate: tinyRate,
        fixedExpenses: [],
        variableExpenses: [],
        categories: DEFAULT_CATEGORIES,
        currency: 'ARS',
        daysInMonth: 31,
        exactWeeks: 31 / 7,
        language: 'es',
        collapsible: false,
      })
    ).replace(/<!-- -->/g, '');
    assert.ok(healthHtml.includes('&lt;0.01%') || healthHtml.includes('<0.01%'));
  });

  test('6. Revertir transferencia entre meses de Frasco 5 preserva los ajustes independientes del mes siguiente', () => {
    // Mes origen (Octubre 2026) transfiere 500 de exceso hacia Noviembre 2026 (30 días => 5 frascos activos => -100 c/u)
    // Además, Noviembre 2026 tiene su propio ajuste por exceso de Semana 1 (+200 en frasco 2, -50 en 1,3,4,5)
    // y protección de gasto fijo a mitad de mes (claves 102, 103).
    const novAdjWithBoth: Record<number, number> = {
      1: -50 - 100,
      2: 200 - 100,
      3: -50 - 100,
      4: -50 - 100,
      5: -50 - 100,
      [FIXED_EXPENSE_JAR_OFFSET_KEY_BASE + 2]: 3000,
      [FIXED_EXPENSE_JAR_OFFSET_KEY_BASE + 3]: -3000,
    };

    const reverted = revertCrossMonthOverbudgetTransfer(2026, 10, 500, novAdjWithBoth);
    assert.ok(reverted);
    assert.equal(reverted[1], -50);
    assert.equal(reverted[2], 200);
    assert.equal(reverted[3], -50);
    assert.equal(reverted[4], -50);
    assert.equal(reverted[5], -50);
    assert.equal(reverted[FIXED_EXPENSE_JAR_OFFSET_KEY_BASE + 2], 3000);
    assert.equal(reverted[FIXED_EXPENSE_JAR_OFFSET_KEY_BASE + 3], -3000);

    // Si el mes siguiente (Febrero 2026, 28 días => frascos activos [2,3,4,5]) solo tenía la transferencia (-125 c/u), limpia todo a undefined
    const febOnlyTransfer: Record<number, number> = {
      2: -125,
      3: -125,
      4: -125,
      5: -125,
    };
    assert.equal(revertCrossMonthOverbudgetTransfer(2026, 1, 500, febOnlyTransfer), undefined);
    assert.equal(hasOverbudgetJarAdjustments(clearOverbudgetJarAdjustments(febOnlyTransfer)), false);
  });

  test('7. Exportación CSV y sus helpers huérfanos fueron eliminados del código', () => {
    const storageSource = readFileSync(join(process.cwd(), 'src/utils/storage.ts'), 'utf8');
    assert.equal(storageSource.includes('exportToCSV'), false, 'exportToCSV debe estar eliminado');
    assert.equal(storageSource.includes('buildCSVContent'), false, 'buildCSVContent debe estar eliminado');
    assert.equal(storageSource.includes('escapeCsvCell'), false, 'escapeCsvCell debe estar eliminado');
  });

  test('8. Diagnóstico 50/30/20 muestra alerta explícita de déficit cuando fijos + ahorro superan al ingreso', () => {
    const deficitMetrics = computeBudgetHealthMetrics(1000, 20, [
      { id: 'f1', name: 'Alquiler', amount: 900, category: 'housing', isPaid: false },
    ]);
    assert.equal(deficitMetrics.totalFixed, 900);
    assert.equal(deficitMetrics.totalSavings, 200);
    assert.equal(deficitMetrics.variableAmount, 0);
    assert.equal(deficitMetrics.variablePct, 0);
    assert.equal(deficitMetrics.hasBudgetDeficit, true);
    assert.equal(deficitMetrics.budgetDeficit, 100);

    const zeroIncomeDeficit = computeBudgetHealthMetrics(0, 10, [
      { id: 'f1', name: 'Internet', amount: 500, category: 'subscriptions', isPaid: false },
    ]);
    assert.equal(zeroIncomeDeficit.hasBudgetDeficit, true);
    assert.equal(zeroIncomeDeficit.budgetDeficit, 500);

    const balancedMetrics = computeBudgetHealthMetrics(1000, 20, [
      { id: 'f1', name: 'Alquiler', amount: 500, category: 'housing', isPaid: false },
    ]);
    assert.equal(balancedMetrics.hasBudgetDeficit, false);
    assert.equal(balancedMetrics.budgetDeficit, 0);
    assert.equal(balancedMetrics.variableAmount, 300);

    // En UI SSR muestra data-testid="budget-deficit-alert" solo cuando hay déficit
    const deficitHtml = renderToStaticMarkup(
      React.createElement(FinancialHealthSection, {
        income: 1000,
        savingsRate: 20,
        fixedExpenses: [{ id: 'f1', name: 'Alquiler', amount: 900, category: 'housing', isPaid: false }],
        variableExpenses: [],
        categories: DEFAULT_CATEGORIES,
        currency: 'USD',
        daysInMonth: 30,
        exactWeeks: 30 / 7,
        language: 'es',
        collapsible: false,
        year: 2026,
        month: 9,
      })
    );
    assert.ok(deficitHtml.includes('data-testid="budget-deficit-alert"'));
    assert.ok(deficitHtml.includes('Déficit presupuestario'));

    const balancedHtml = renderToStaticMarkup(
      React.createElement(FinancialHealthSection, {
        income: 1000,
        savingsRate: 20,
        fixedExpenses: [{ id: 'f1', name: 'Alquiler', amount: 500, category: 'housing', isPaid: false }],
        variableExpenses: [],
        categories: DEFAULT_CATEGORIES,
        currency: 'USD',
        daysInMonth: 30,
        exactWeeks: 30 / 7,
        language: 'es',
        collapsible: false,
        year: 2026,
        month: 9,
      })
    );
    assert.equal(balancedHtml.includes('data-testid="budget-deficit-alert"'), false);
  });

  test('9. Simulador reinicia sliders al cambiar mes/año y App pasa year/month en ambas vistas', () => {
    const healthSource = readFileSync(join(process.cwd(), 'src/components/FinancialHealthSection.tsx'), 'utf8');
    const appSource = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');

    assert.match(healthSource, /\[\s*currency\s*,\s*year\s*,\s*month\s*\]/);
    const healthMounts = appSource.match(/<FinancialHealthSection[\s\S]*?\/>/g) || [];
    assert.equal(healthMounts.length, 2);
    for (const mount of healthMounts) {
      assert.ok(mount.includes('year={year}'), 'Mount de FinancialHealthSection debe recibir year={year}');
      assert.ok(mount.includes('month={month}'), 'Mount de FinancialHealthSection debe recibir month={month}');
    }
  });

  test('10. Modales de edición de gastos fijos y diarios conservan etiqueta (Personalizada) y paridad de traducciones', () => {
    const customCategories = [
      ...DEFAULT_CATEGORIES,
      { id: 'cat_custom_pets', label: 'Mascotas', color: '#8b5cf6', isCustom: true },
    ];

    const fixedAddHtml = renderToStaticMarkup(
      React.createElement(FixedExpensesSection, {
        expenses: [],
        categories: customCategories,
        currency: 'ARS',
        totalIncome: 200000,
        onAddExpense: noop,
        onDeleteExpense: noop,
        onTogglePaid: noop,
        onUpdateExpense: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
        language: 'es',
        daysInMonth: 30,
        initialAddModalOpen: true,
      })
    );
    assert.ok(fixedAddHtml.includes('Mascotas (Personalizada)'));

    const dailyAddHtml = renderToStaticMarkup(
      React.createElement(DailyExpensesSection, {
        expenses: [],
        categories: customCategories,
        currency: 'ARS',
        month: 9,
        year: 2026,
        dailyBudget: 5000,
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
    assert.ok(dailyAddHtml.includes('Mascotas (Personalizada)'));

    // Verifica que tanto modal de agregar como de editar en ambos componentes incluyan (${t.customCategoryTag})
    const fixedSource = readFileSync(join(process.cwd(), 'src/components/FixedExpensesSection.tsx'), 'utf8');
    const dailySource = readFileSync(join(process.cwd(), 'src/components/DailyExpensesSection.tsx'), 'utf8');
    const customTagPattern = /\$\{t\.customCategoryTag\}/g;
    assert.equal((fixedSource.match(customTagPattern) || []).length, 2);
    assert.equal((dailySource.match(customTagPattern) || []).length, 2);

    // Paridad exacta de claves en los 7 idiomas
    const esKeys = Object.keys(TRANSLATION_MAP.es).sort();
    for (const [lang, dict] of Object.entries(TRANSLATION_MAP)) {
      assert.deepEqual(Object.keys(dict).sort(), esKeys, `Paridad de claves rota para idioma ${lang}`);
      assert.ok(dict.budgetDeficitTitle.includes('{amount}'));
      assert.ok(dict.budgetDeficitDesc.includes('{amount}'));
      assert.ok(dict.budgetDeficitShort.includes('{amount}'));
    }
  });
});
