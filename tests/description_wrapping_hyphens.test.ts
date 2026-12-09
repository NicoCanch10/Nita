import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DailyExpensesSection } from '../src/components/DailyExpensesSection';
import { ExtraIncomesSection } from '../src/components/ExtraIncomesSection';
import { FixedExpensesSection } from '../src/components/FixedExpensesSection';
import { CATEGORIES, EXTRA_INCOME_CATEGORIES } from '../src/utils/currency';
import { getSyllableHyphenationLocale } from '../src/utils/languages';

const noop = () => {};

describe('Descripciones completas y separación silábica según idioma en carteles de movimientos', () => {
  test('1. getSyllableHyphenationLocale mapea los 7 idiomas con separación silábica y retorna null para idiomas sin separación silábica', () => {
    assert.equal(getSyllableHyphenationLocale('es'), 'es');
    assert.equal(getSyllableHyphenationLocale('ca'), 'ca');
    assert.equal(getSyllableHyphenationLocale('en'), 'en-US');
    assert.equal(getSyllableHyphenationLocale('pt'), 'pt');
    assert.equal(getSyllableHyphenationLocale('fr'), 'fr');
    assert.equal(getSyllableHyphenationLocale('it'), 'it');
    assert.equal(getSyllableHyphenationLocale('de'), 'de');

    assert.equal(getSyllableHyphenationLocale('zh'), null);
    assert.equal(getSyllableHyphenationLocale('ja'), null);
    assert.equal(getSyllableHyphenationLocale('ko'), null);
  });

  test('2. DailyExpensesSection, ExtraIncomesSection y FixedExpensesSection muestran descripción completa sin truncate y aplican hyphens-auto + lang del usuario', () => {
    const longDesc = 'Supermercadismo electrodomésticos extraordinarios de la semana';

    const dailyHtml = renderToStaticMarkup(
      React.createElement(DailyExpensesSection, {
        expenses: [{ id: 'd1', description: longDesc, amount: 15000, category: 'food', date: '2026-10-05' }],
        categories: Object.values(CATEGORIES),
        currency: 'ARS',
        month: 9,
        year: 2026,
        dailyBudget: 10000,
        daysInMonth: 31,
        language: 'de',
        onAddExpense: noop,
        onDeleteExpense: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
      })
    );

    const extraHtml = renderToStaticMarkup(
      React.createElement(ExtraIncomesSection, {
        extraIncomes: [{ id: 'e1', description: longDesc, amount: 25000, category: 'extra_interest', date: '2026-10-05' }],
        categories: Object.values(EXTRA_INCOME_CATEGORIES),
        currency: 'ARS',
        month: 9,
        year: 2026,
        daysInMonth: 31,
        language: 'en',
        onAddExtraIncome: noop,
        onDeleteExtraIncome: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
      })
    );

    const fixedHtml = renderToStaticMarkup(
      React.createElement(FixedExpensesSection, {
        expenses: [{ id: 'f1', name: longDesc, amount: 120000, category: 'housing', isPaid: false, dueDate: 10 }],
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
        language: 'fr',
        month: 9,
        year: 2026,
        daysInMonth: 31,
      })
    );

    assert.ok(dailyHtml.includes(`<p lang="de" class="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white leading-snug whitespace-normal break-words hyphens-auto">${longDesc}</p>`));
    assert.ok(extraHtml.includes(`<p lang="en-US" class="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white leading-snug whitespace-normal break-words hyphens-auto">${longDesc}</p>`));
    assert.ok(fixedHtml.includes(`<p lang="fr" class="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white leading-snug whitespace-normal break-words hyphens-auto">${longDesc}</p>`));

    for (const html of [dailyHtml, extraHtml, fixedHtml]) {
      assert.equal(html.includes(`truncate">${longDesc}`), false, 'No debe truncar la descripción del movimiento');
    }
  });

  test('3. Si el idioma no separa por sílabas, no aplica hyphens-auto ni lang silábico', () => {
    const text = '日常支出项目测试描述';
    const dailyZhHtml = renderToStaticMarkup(
      React.createElement(DailyExpensesSection, {
        expenses: [{ id: 'd2', description: text, amount: 1000, category: 'food', date: '2026-10-05' }],
        categories: Object.values(CATEGORIES),
        currency: 'ARS',
        month: 9,
        year: 2026,
        dailyBudget: 10000,
        daysInMonth: 31,
        language: 'zh',
        onAddExpense: noop,
        onDeleteExpense: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
      })
    );

    assert.ok(dailyZhHtml.includes(`<p class="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white leading-snug whitespace-normal">${text}</p>`));
    assert.equal(dailyZhHtml.includes('hyphens-auto'), false);
  });
});
