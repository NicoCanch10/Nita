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
import { ExtraIncomesSection } from '../src/components/ExtraIncomesSection';
import { FiveJarsSection } from '../src/components/FiveJarsSection';
import { SettingsMenu } from '../src/components/SettingsMenu';
import { AuthProvider } from '../src/context/AuthContext';
import { buildResetMonthData } from '../src/utils/storage';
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

    const metricHtml = renderToStaticMarkup(
      React.createElement(MetricCards, {
        income: 30000,
        savingsRate: tinyRate,
        onSavingsRateChange: noop,
        currency: 'ARS',
        language: 'es',
        year: 2026,
        month: 9,
      })
    ).replace(/<!-- -->/g, '');
    assert.ok(metricHtml.includes('&lt;0.01%') || metricHtml.includes('<0.01%'));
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

  test('8. Ingresos Extras suma dinero al frasco de su fecha en vez de restar y eleva el disponible', () => {
    // Octubre 2026 (31 días, 3 extras al final => Semana 1 días 1..7, base 70.000/sem)
    const calc = calculateFiveJars(
      2026,
      9,
      310000,
      'remaining',
      [{ id: 'v1', description: 'Super', amount: 20000, category: 'food', date: '2026-10-03' }],
      'end',
      undefined,
      undefined,
      [{ id: 'ei1', description: 'Venta usada', amount: 15000, category: 'other', date: '2026-10-04' }]
    );

    const week1Jar = calc.jars.find(j => j.number === 2)!;
    assert.equal(week1Jar.extraIncome, 15000);
    assert.equal(week1Jar.amount, 70000); // MONTO ASIGNADO permanece invariable en 70.000
    assert.equal(week1Jar.spent, 20000);
    assert.equal(week1Jar.remaining, 65000); // 70.000 + 15.000 extra - 20.000 gastado
    assert.equal(calc.totalExtraIncome, 15000);
    const totalAssigned = calc.jars.reduce((sum, j) => sum + j.amount, 0);
    assert.equal(totalAssigned, 310000);
  });

  test('9. Diagnóstico de Salud Financiera fue eliminado y App monta ExtraIncomesSection con year/month en ambas vistas', () => {
    const appSource = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.equal(appSource.includes('FinancialHealthSection'), false);
    const extraMounts = appSource.match(/<ExtraIncomesSection[\s\S]*?\/>/g) || [];
    assert.equal(extraMounts.length, 2);
    for (const mount of extraMounts) {
      assert.ok(mount.includes('year={year}'), 'Mount de ExtraIncomesSection debe recibir year={year}');
      assert.ok(mount.includes('month={month}'), 'Mount de ExtraIncomesSection debe recibir month={month}');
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

    const extraAddHtml = renderToStaticMarkup(
      React.createElement(ExtraIncomesSection, {
        extraIncomes: [],
        categories: customCategories,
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
    assert.ok(extraAddHtml.includes('Mascotas (Personalizada)'));

    // Verifica que tanto modal de agregar como de editar en los 3 componentes incluyan (${t.customCategoryTag})
    const fixedSource = readFileSync(join(process.cwd(), 'src/components/FixedExpensesSection.tsx'), 'utf8');
    const dailySource = readFileSync(join(process.cwd(), 'src/components/DailyExpensesSection.tsx'), 'utf8');
    const extraSource = readFileSync(join(process.cwd(), 'src/components/ExtraIncomesSection.tsx'), 'utf8');
    const customTagPattern = /\$\{t\.customCategoryTag\}/g;
    assert.equal((fixedSource.match(customTagPattern) || []).length, 2);
    assert.equal((dailySource.match(customTagPattern) || []).length, 2);
    assert.equal((extraSource.match(customTagPattern) || []).length, 2);

    // Paridad exacta de claves en los 7 idiomas
    const esKeys = Object.keys(TRANSLATION_MAP.es).sort();
    for (const [lang, dict] of Object.entries(TRANSLATION_MAP)) {
      assert.deepEqual(Object.keys(dict).sort(), esKeys, `Paridad de claves rota para idioma ${lang}`);
      assert.ok(dict.extraIncomesTitle.length > 0);
      assert.ok(dict.tabExtraIncomes.length > 0);
      assert.ok(dict.resetMonthSectionTitle.length > 0);
      assert.ok(dict.resetMonthBtn.includes('{month}') && dict.resetMonthBtn.includes('{year}'));
      assert.ok(dict.resetMonthConfirmDesc.includes('{month}') && dict.resetMonthConfirmDesc.includes('{year}'));
    }
  });

  test('11. Reestablecer mes a 0 limpia valores del mes preservando categorías y aparece en SettingsMenu', () => {
    const customCategories = [
      ...DEFAULT_CATEGORIES,
      { id: 'cat_custom_pets', label: 'Mascotas', color: '#8b5cf6', isCustom: true },
    ];
    const populatedMonth = {
      income: 250000,
      savingsRate: 15,
      extraDaysPosition: 'start' as const,
      categories: customCategories,
      fixedExpenses: [{ id: 'f1', name: 'Alquiler', amount: 100000, category: 'housing', isPaid: true }],
      variableExpenses: [{ id: 'v1', description: 'Almuerzo', amount: 8500, category: 'food', date: '2026-10-05' }],
      extraIncomes: [{ id: 'ei1', description: 'Bono', amount: 45000, category: 'other', date: '2026-10-08' }],
      jarAdjustments: { 1: 1200, 2: -300 },
      lastJarAdjustmentLog: {
        date: '2026-10-31',
        exceededJarTitle: 'Semana 4',
        diff: 1200,
        transferredToNextMonth: true,
        nextMonthKey: '2026-11',
      },
      createdAt: '2026-10-01T00:00:00.000Z',
    };

    const resetMonth = buildResetMonthData(populatedMonth);
    assert.equal(resetMonth.income, 0);
    assert.equal(resetMonth.savingsRate, 0);
    assert.deepEqual(resetMonth.fixedExpenses, []);
    assert.deepEqual(resetMonth.variableExpenses, []);
    assert.deepEqual(resetMonth.extraIncomes, []);
    assert.deepEqual(resetMonth.jarAdjustments, {});
    assert.equal(resetMonth.lastJarAdjustmentLog, undefined);
    assert.equal(resetMonth.extraDaysPosition, 'start');
    assert.equal(resetMonth.createdAt, '2026-10-01T00:00:00.000Z');
    assert.ok(resetMonth.categories.some(c => c.id === 'cat_custom_pets'));

    // Render de SettingsMenu en español e inglés con botón visible cuando se provee onResetMonth
    for (const [lang, expectedLabel] of [
      ['es', 'Reestablecer Octubre 2026 a 0'],
      ['en', 'Reset October 2026 to 0'],
    ] as const) {
      const monthName = lang === 'es' ? 'Octubre' : 'October';
      const menuHtml = renderToStaticMarkup(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(SettingsMenu, {
            currency: 'ARS',
            onCurrencyChange: noop,
            theme: 'light',
            onToggleTheme: noop,
            onOpenOnboarding: noop,
            onResetMonth: noop,
            activeMonthName: monthName,
            activeYear: 2026,
            language: lang,
            initialOpen: true,
          })
        )
      );
      assert.ok(menuHtml.includes('data-testid="settings-reset-month-btn"'));
      assert.ok(menuHtml.includes(expectedLabel), `Debe renderizar "${expectedLabel}" en SettingsMenu (${lang})`);
    }

    // Verifica que App.tsx registra tombstones y revierte transferencias entre meses al reestablecer
    const appSource = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.ok(appSource.includes("confirmDialog.type === 'resetMonth'"));
    assert.ok(appSource.includes('buildResetMonthData'));
    assert.ok(appSource.includes('revertCrossMonthOverbudgetTransfer'));
  });

  test('12. Mes exacto de 4 semanas (Febrero 28 días, ej. 2026 y 2027) elimina el frasco Días Extras y el selector de posición; Febrero bisiesto (29 días) los conserva', () => {
    // Febrero 2026 y Febrero 2027: 28 días exactos (4 semanas), tanto en posición 'end' como 'start'
    for (const targetYear of [2026, 2027]) {
      for (const pos of ['end', 'start'] as const) {
        const feb28Calc = calculateFiveJars(targetYear, 1, 280000, 'remaining', [], pos);
        assert.equal(feb28Calc.daysInMonth, 28, `Febrero ${targetYear} debe tener 28 días`);
        assert.equal(feb28Calc.extraDays, 0, `Febrero ${targetYear} no tiene días extras`);
        assert.equal(feb28Calc.jars.length, 4, `Febrero ${targetYear} (${pos}) debe generar exactamente 4 frascos`);
        assert.equal(feb28Calc.jars.some(j => j.isExtraDaysJar), false, `Febrero ${targetYear} no debe incluir frasco de Días Extras`);
        assert.deepEqual(
          feb28Calc.jars.map(j => j.title),
          ['Semana 1', 'Semana 2', 'Semana 3', 'Semana 4']
        );
        assert.deepEqual(
          feb28Calc.jars.map(j => [j.startDay, j.endDay]),
          [
            [1, 7],
            [8, 14],
            [15, 21],
            [22, 28],
          ]
        );

        const feb28Html = renderToStaticMarkup(
          React.createElement(FiveJarsSection, {
            remainingJars: feb28Calc,
            currency: 'ARS',
            currentDay: 10,
            monthlyRemaining: 280000,
            extraDaysPosition: pos,
            onExtraDaysPositionChange: noop,
            language: 'es',
            year: targetYear,
            month: 1,
          })
        );
        assert.ok(feb28Html.includes('Distribución en 4 Frascos'));
        assert.ok(feb28Html.includes('lg:grid-cols-4'));
        assert.equal(feb28Html.includes('lg:grid-cols-5'), false);
        assert.equal(feb28Html.includes('data-testid="extra-days-position-toggle"'), false);
        assert.equal(feb28Html.includes('Primeros días'), false);
        assert.equal(feb28Html.includes('Últimos días'), false);
        assert.equal(feb28Html.includes('Días Extras'), false);
        assert.equal(feb28Html.includes('Sin días extras'), false);
      }
    }

    // Febrero bisiesto 2024 y 2028: 29 días (1 día extra -> conserva 5 frascos y selector)
    for (const leapYear of [2024, 2028]) {
      const feb29Calc = calculateFiveJars(leapYear, 1, 290000, 'remaining', [], 'end');
      assert.equal(feb29Calc.daysInMonth, 29);
      assert.equal(feb29Calc.extraDays, 1);
      assert.equal(feb29Calc.jars.length, 5);
      assert.equal(feb29Calc.jars.some(j => j.isExtraDaysJar), true);

      const feb29Html = renderToStaticMarkup(
        React.createElement(FiveJarsSection, {
          remainingJars: feb29Calc,
          currency: 'ARS',
          currentDay: 10,
          monthlyRemaining: 290000,
          extraDaysPosition: 'end',
          onExtraDaysPositionChange: noop,
          language: 'es',
          year: leapYear,
          month: 1,
        })
      );
      assert.ok(feb29Html.includes('Distribución en 5 Frascos'));
      assert.ok(feb29Html.includes('lg:grid-cols-5'));
      assert.ok(feb29Html.includes('data-testid="extra-days-position-toggle"'));
      assert.ok(feb29Html.includes('Días Extras'));
      assert.ok(feb29Html.includes('Primeros días'));
      assert.ok(feb29Html.includes('Últimos días'));
    }
  });
});
