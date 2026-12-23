import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MetricCards } from '../src/components/MetricCards';
import { FiveJarsSection } from '../src/components/FiveJarsSection';
import { FixedExpensesSection } from '../src/components/FixedExpensesSection';
import { DailyExpensesSection } from '../src/components/DailyExpensesSection';
import { ExtraIncomesSection } from '../src/components/ExtraIncomesSection';
import { calculateFiveJars } from '../src/utils/calendar';
import { CATEGORIES, EXTRA_INCOME_CATEGORIES } from '../src/utils/currency';

const noop = () => {};

describe('Versión responsiva dedicada para Notebook (1024px - 1399px) junto a Móvil, Tablet y PC', () => {
  test('1. index.css define el breakpoint pc (1400px) para separar Notebook (lg/xl) de PC (pc)', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    assert.ok(css.includes('--breakpoint-pc: 87.5rem;'), 'Debe definir --breakpoint-pc: 87.5rem (1400px) en @theme');
  });

  test('2. MetricCards usa grilla lateral 5/7 en Notebook y mantiene diseño apilado en Móvil, Tablet y PC', () => {
    const html = renderToStaticMarkup(
      React.createElement(MetricCards, {
        income: 1500000,
        savingsRate: 20,
        onSavingsRateChange: noop,
        currency: 'ARS',
        language: 'es',
        year: 2026,
        month: 9,
      })
    );

    assert.ok(html.includes('lg:grid lg:grid-cols-12 lg:gap-4 lg:space-y-0 lg:items-stretch pc:block pc:space-y-6'));
    assert.ok(html.includes('lg:col-span-5 lg:flex'));
    assert.ok(html.includes('lg:col-span-7'));
    assert.ok(html.includes('lg:min-h-[148px] pc:min-h-[180px]'));
  });

  test('3. FiveJarsSection adapta tarjetas, tipografía y fila MONTO ASIGNADO para evitar desbordes en Notebook', () => {
    const remainingJars = calculateFiveJars(2026, 9, 310000, 'remaining', [], 'end');
    const html = renderToStaticMarkup(
      React.createElement(FiveJarsSection, {
        remainingJars,
        currency: 'ARS',
        currentDay: 5,
        monthlyRemaining: 310000,
        extraDaysPosition: 'end',
        onExtraDaysPositionChange: noop,
        language: 'es',
        year: 2026,
        month: 9,
      })
    );

    assert.ok(html.includes('lg:grid-cols-5 gap-3.5 sm:gap-4 lg:gap-2.5 xl:gap-3.5 pc:gap-4'));
    assert.ok(html.includes('lg:min-h-[245px] xl:min-h-[265px] pc:min-h-[300px]'));
    assert.ok(html.includes('lg:text-base xl:text-xl pc:text-2xl'));
    assert.ok(html.includes('lg:flex-col lg:items-start lg:gap-0.5 lg:h-auto xl:flex-row xl:items-center xl:justify-between xl:h-8'));
  });

  test('4. Secciones de Gastos Fijos, Diarios e Ingresos Extras ajustan barra de filtros y densidad en Notebook', () => {
    const fixedHtml = renderToStaticMarkup(
      React.createElement(FixedExpensesSection, {
        expenses: [{ id: 'f1', name: 'Alquiler', amount: 150000, category: 'housing', isPaid: false, dueDate: 10 }],
        categories: Object.values(CATEGORIES),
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

    const dailyHtml = renderToStaticMarkup(
      React.createElement(DailyExpensesSection, {
        expenses: [{ id: 'd1', description: 'Supermercado', amount: 25000, category: 'food', date: '2026-10-05' }],
        categories: Object.values(CATEGORIES),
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

    const extraHtml = renderToStaticMarkup(
      React.createElement(ExtraIncomesSection, {
        extraIncomes: [{ id: 'e1', description: 'Reintegro', amount: 12000, category: 'extra_interest', date: '2026-10-05' }],
        categories: Object.values(EXTRA_INCOME_CATEGORIES),
        currency: 'ARS',
        month: 9,
        year: 2026,
        daysInMonth: 31,
        language: 'es',
        onAddExtraIncome: noop,
        onDeleteExtraIncome: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
      })
    );

    for (const html of [fixedHtml, dailyHtml, extraHtml]) {
      assert.ok(html.includes('lg:px-5 lg:py-4 pc:p-6'), 'El encabezado de sección debe compactarse en Notebook');
      assert.ok(html.includes('lg:w-56 lg:max-w-none xl:w-64 pc:w-72'), 'El buscador debe equilibrar su ancho en Notebook');
      assert.ok(html.includes('lg:max-w-[215px] xl:max-w-[260px] pc:max-w-[320px]'), 'El botón CARGAR + debe escalar entre Notebook y PC');
      assert.ok(html.includes('lg:py-3 pc:py-4.5'), 'Las filas deben tener densidad optimizada para Notebook');
    }

    assert.ok(fixedHtml.includes('lg:max-h-72 xl:max-h-80 pc:max-h-96'));
    assert.ok(dailyHtml.includes('lg:max-h-64 xl:max-h-72 pc:max-h-80'));
    assert.ok(extraHtml.includes('lg:max-h-64 xl:max-h-72 pc:max-h-80'));
  });

  test('5. App, Header, SettingsMenu y NotificationCenter ajustan altura de barra y menús desplegables para pantallas Notebook', () => {
    const appSrc = [
      fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8'),
      fs.readFileSync(path.resolve(process.cwd(), 'src/components/AppNavigation.tsx'), 'utf8'),
    ].join('\n');
    const headerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Header.tsx'), 'utf8');
    const settingsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/SettingsMenu.tsx'), 'utf8');
    const notifSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/NotificationCenter.tsx'), 'utf8');

    assert.ok(appSrc.includes('max-w-7xl pc:max-w-[1400px] w-full mx-auto px-4 sm:px-6 lg:px-5 pc:px-8'));
    assert.ok(appSrc.includes('lg:p-1 pc:p-1.5'));
    assert.ok(headerSrc.includes('lg:py-2 pc:py-3'));
    assert.ok(settingsSrc.includes('lg:max-h-[70vh] pc:max-h-[78vh]'));
    assert.ok(notifSrc.includes('lg:max-h-64 pc:max-h-80'));
  });
});
