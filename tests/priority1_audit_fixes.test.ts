import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  calculateFiveJars,
  recalculateMonthIncomeChangeWithJarProtection,
} from '../src/utils/calendar.ts';
import {
  buildCopiedMonthFromPrevious,
  createFreshMonthData,
  mergeMonthData,
} from '../src/utils/storage.ts';
import {
  MAX_SYNCED_CATEGORIES,
  buildMonthFirestorePayload,
  cleanJarAdjustmentLog,
  sanitizeJarAdjustments,
  sanitizeMonthCreatedAt,
  sanitizeMonthTimestamp,
} from '../src/services/budgetSyncService.ts';
import { DEFAULT_CATEGORIES } from '../src/utils/currency.ts';
import { CategoryManagerModal } from '../src/components/CategoryManagerModal.tsx';
import type { CategoryInfo, MonthData } from '../src/types/budget.ts';

function approxEqual(actual: number, expected: number, msg?: string) {
  assert.ok(
    Math.abs(actual - expected) < 0.01,
    `${msg ? `${msg}: ` : ''}expected ${expected}, got ${actual}`
  );
}

describe('NITA — Correcciones Prioridad 1 de Auditoría Integral', () => {
  test('1.1 resetMonth y copy limpian IDs simples y compuestos en pending/modified refs en App.tsx', () => {
    const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');

    const resetStart = appSource.indexOf("if (confirmDialog.type === 'resetMonth')");
    assert.ok(resetStart !== -1, 'Debe existir bloque resetMonth');
    const resetBlock = appSource.slice(resetStart, resetStart + 1200);

    assert.ok(resetBlock.includes('pendingFixedIdsRef.current.delete(f.id)'), 'resetMonth debe eliminar f.id simple de pendingFixedIdsRef');
    assert.ok(resetBlock.includes('modifiedFixedIdsRef.current.delete(f.id)'), 'resetMonth debe eliminar f.id simple de modifiedFixedIdsRef');
    assert.ok(resetBlock.includes('pendingExpenseIdsRef.current.delete(v.id)'), 'resetMonth debe eliminar v.id simple de pendingExpenseIdsRef');
    assert.ok(resetBlock.includes('pendingExtraIncomeIdsRef.current.delete(ei.id)'), 'resetMonth debe eliminar ei.id simple de pendingExtraIncomeIdsRef');

    const copyStart = appSource.indexOf("if (confirmDialog.type === 'copy')");
    assert.ok(copyStart !== -1, 'Debe existir bloque copy');
    const copyBlock = appSource.slice(copyStart, resetStart);
    assert.ok(copyBlock.includes('deletedFixedIdsRef.current.set(key, now)'), 'copy debe registrar tombstone para fijos reemplazados');
    assert.ok(copyBlock.includes('deletedExtraIncomeIdsRef.current.set(key, now)'), 'copy debe registrar tombstone para ingresos reemplazados');
    assert.ok(copyBlock.includes('revertCrossMonthOverbudgetTransfer'), 'copy debe revertir traspasos cross-month si existían en el mes destino');
  });

  test('1.2 Sanitizadores Firestore alineados con firestore.rules (jarAdjustments, ISO timestamps, log, tope 100 categorías)', () => {
    // a. jarAdjustments solo acepta claves 1..5 y 101..105
    const sanitizedAdj = sanitizeJarAdjustments({
      '1': 100,
      '5': -250.5,
      '102': -1500,
      '105': 750,
      '0': 999,
      '6': 888,
      '-1': 777,
      '1.5': 666,
      '100': 555,
      '106': 444,
      foo: 333,
      '2': Infinity,
      '3': NaN,
    });
    assert.deepEqual(sanitizedAdj, { 1: 100, 5: -250.5, 102: -1500, 105: 750 });
    assert.ok(Object.keys(sanitizedAdj).length <= 10);

    // b. sanitizeMonthTimestamp exige formato ISO-8601 estricto
    assert.equal(sanitizeMonthTimestamp('2026-12-14'), '2026-12-14');
    assert.equal(sanitizeMonthTimestamp('2026-12-14T10:20:30Z'), '2026-12-14T10:20:30Z');
    assert.equal(sanitizeMonthTimestamp('2026-12-14T10:20:30.123-03:00'), '2026-12-14T10:20:30.123-03:00');
    assert.equal(sanitizeMonthTimestamp('14/12/2026'), undefined);
    assert.equal(sanitizeMonthTimestamp('2026-13-01T00:00:00Z'), undefined);
    assert.equal(sanitizeMonthTimestamp('invalid-timestamp-string'), undefined);

    const payloadInvalidCreatedAt = buildMonthFirestorePayload({
      userId: 'uid_test_1',
      monthKey: '2026-12',
      year: 2026,
      month: 11,
      data: {
        ...createFreshMonthData(DEFAULT_CATEGORIES),
        createdAt: 'fecha-legada-invalida',
      },
      updatedAt: 'fecha-invalida',
    });
    assert.equal('createdAt' in payloadInvalidCreatedAt, false, 'createdAt inválido debe omitirse del payload');
    assert.notEqual(
      sanitizeMonthTimestamp(payloadInvalidCreatedAt.updatedAt),
      undefined,
      'updatedAt inválido debe reemplazarse por ISO-8601 válido'
    );

    // mergeMonthData también descarta strings legacy inválidos en createdAt
    const mergedWithBadDate = mergeMonthData(
      { ...createFreshMonthData(DEFAULT_CATEGORIES), createdAt: '14/12/2026' },
      { ...createFreshMonthData(DEFAULT_CATEGORIES), createdAt: 'not-iso-date' }
    );
    assert.equal(mergedWithBadDate.createdAt, undefined);
    assert.equal(sanitizeMonthCreatedAt('14/12/2026'), undefined);

    // c. cleanJarAdjustmentLog valida ISO date y nextMonthKey YYYY-MM
    const cleanedLog = cleanJarAdjustmentLog({
      date: 'fecha-corrupta-no-parseable',
      exceededJarTitle: 'Semana 4',
      diff: 1500,
      transferredToNextMonth: true,
      nextMonthKey: '2027-13-invalido',
    });
    assert.ok(cleanedLog);
    assert.notEqual(sanitizeMonthTimestamp(cleanedLog.date), undefined, 'date corrupta debe regenerarse como ISO-8601 válido');
    assert.equal(cleanedLog.nextMonthKey, undefined, 'nextMonthKey inválido debe omitirse para cumplir isValidMonthKey');

    const cleanedLogParseableDate = cleanJarAdjustmentLog({
      date: 'Mon Dec 14 2026 10:00:00 GMT+0000',
      exceededJarTitle: 'Semana 4',
      diff: 500,
      transferredToNextMonth: true,
      nextMonthKey: '2027-01',
    });
    assert.ok(cleanedLogParseableDate);
    assert.ok(cleanedLogParseableDate.date.startsWith('2026-12-14T'));
    assert.equal(cleanedLogParseableDate.nextMonthKey, '2027-01');

    // d. Tope de 100 categorías en sync y modal
    assert.equal(MAX_SYNCED_CATEGORIES, 100);
    const syncSource = fs.readFileSync(path.resolve('src/services/budgetSyncService.ts'), 'utf8');
    assert.ok(syncSource.includes('(categories || []).slice(0, MAX_SYNCED_CATEGORIES).map(cleanCategory)'));
    assert.ok(syncSource.includes('(categories || []).slice(0, MAX_SYNCED_CATEGORIES).map(cleanExtraIncomeCategory)'));

    const hundredCategories: CategoryInfo[] = Array.from({ length: 100 }, (_, i) => ({
      id: `cat_${i}`,
      label: `Cat ${i}`,
      color: '#4f46e5',
      isCustom: true,
    }));
    const fullModalHtml = renderToStaticMarkup(
      React.createElement(CategoryManagerModal, {
        isOpen: true,
        onClose: () => {},
        categories: hundredCategories,
        onAddCategory: () => {},
        onUpdateCategoryColor: () => {},
        onDeleteCategory: () => {},
        language: 'es',
      })
    );
    assert.ok(fullModalHtml.includes('100/100'), 'El modal debe indicar cuando se alcanza el tope de 100 categorías');
    assert.ok(fullModalHtml.includes('disabled=""'), 'El formulario del modal debe deshabilitarse al llegar a 100 categorías');
  });

  test('1.3 buildCopiedMonthFromPrevious limpia jarAdjustments y lastJarAdjustmentLog obsoletos del mes destino', () => {
    const currentMonthWithStaleAdj: MonthData = {
      ...createFreshMonthData(DEFAULT_CATEGORIES),
      extraDaysPosition: 'start',
      variableExpenses: [
        { id: 'v_existing', date: '2026-12-05', description: 'Café', amount: 1500, category: 'food' },
      ],
      jarAdjustments: { 2: 5000, 3: -5000, 102: 2000 },
      lastJarAdjustmentLog: {
        date: '2026-12-04T12:00:00.000Z',
        exceededJarTitle: 'Semana 1',
        diff: 5000,
        transferredToNextMonth: false,
      },
    };
    const previousMonth: MonthData = {
      ...createFreshMonthData(DEFAULT_CATEGORIES),
      extraDaysPosition: 'end',
      savingsRate: 10,
      fixedExpenses: [
        { id: 'f_prev', name: 'Alquiler', amount: 100000, category: 'housing', isPaid: true },
      ],
      extraIncomes: [
        { id: 'ei_prev', date: '2026-11-01', description: 'Sueldo', amount: 400000, category: 'extra_salary', impactTarget: 'income' },
      ],
    };

    const copied = buildCopiedMonthFromPrevious({
      currentMonth: currentMonthWithStaleAdj,
      previousMonth,
      globalCategories: DEFAULT_CATEGORIES,
      targetDaysInMonth: 31,
      targetYear: 2026,
      targetMonth: 11,
    });

    assert.equal(copied.extraDaysPosition, 'end');
    assert.equal(copied.jarAdjustments, undefined, 'jarAdjustments previos deben limpiarse al copiar');
    assert.equal(copied.lastJarAdjustmentLog, undefined, 'lastJarAdjustmentLog previo debe limpiarse al copiar');
    assert.equal(copied.variableExpenses.length, 1, 'Los gastos diarios ya cargados en el mes destino se conservan');
    assert.equal(copied.income, 400000);
  });

  test('1.4 Ingresos con impactTarget="income" a mitad de mes protegen frascos ya finalizados', () => {
    // Noviembre 2026 (30 días, extraDaysPosition='end'): día 12 -> Semana 1 (días 1-7) ya terminó
    const year = 2026;
    const month = 10;
    const fixedExpenses = [{ id: 'f1', name: 'Alquiler', amount: 100000, category: 'housing', isPaid: true }];
    // Ingreso inicial = 400.000 => Remanente = 300.000 => Semana 1 = 70.000, Semanas 2-4 = 70.000, Días Extras = 20.000

    // El día 12 entra un bono adicional de +23.000 al Ingreso Mensual => Ingreso = 423.000, Remanente = 323.000
    const adjOnIncomeAdd = recalculateMonthIncomeChangeWithJarProtection({
      year,
      month,
      previousIncome: 400000,
      nextIncome: 423000,
      savingsRate: 0,
      fixedExpenses,
      extraDaysPosition: 'end',
      currentJarAdjustments: undefined,
      referenceDay: 12,
    });

    const jarsAfterAdd = calculateFiveJars(year, month, 323000, 'remaining', [], 'end', undefined, adjOnIncomeAdd);
    // Semana 1 (pasada) queda congelada en 70.000
    approxEqual(jarsAfterAdd.jars.find(j => j.number === 2)!.amount, 70000, 'Semana 1 pasada no debe recibir dinero retroactivo');
    // Presente y futuros (23 días) reciben +23.000 proporcionalmente (+7.000 por semana, +2.000 días extras)
    approxEqual(jarsAfterAdd.jars.find(j => j.number === 3)!.amount, 77000, 'Semana 2 presente recibe +7.000');
    approxEqual(jarsAfterAdd.jars.find(j => j.number === 4)!.amount, 77000, 'Semana 3 futura recibe +7.000');
    approxEqual(jarsAfterAdd.jars.find(j => j.number === 5)!.amount, 77000, 'Semana 4 futura recibe +7.000');
    approxEqual(jarsAfterAdd.jars.find(j => j.number === 1)!.amount, 22000, 'Días Extras futuro recibe +2.000');
    approxEqual(jarsAfterAdd.jars.reduce((s, j) => s + j.amount, 0), 323000, 'La suma de los 5 frascos conserva exactamente 323.000');

    // Si el mismo día se elimina ese ingreso, los offsets vuelven a undefined y todo vuelve a 70.000/20.000
    const adjAfterDelete = recalculateMonthIncomeChangeWithJarProtection({
      year,
      month,
      previousIncome: 423000,
      nextIncome: 400000,
      savingsRate: 0,
      fixedExpenses,
      extraDaysPosition: 'end',
      currentJarAdjustments: adjOnIncomeAdd,
      referenceDay: 12,
    });
    assert.equal(adjAfterDelete, undefined, 'Revertir el ingreso extra debe limpiar los offsets');

    const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    assert.ok(appSource.includes('recalculateMonthIncomeChangeWithJarProtection'), 'App.tsx debe proteger frascos al variar ingresos por extraIncomes');
  });

  test('1.5 calculateFiveJars redistribuye en cascada déficit no absorbido y expone unabsorbedDeficit si todo llega a 0', () => {
    // Caso A: Noviembre (30 días, extraDaysPosition='end'), remanente = 300.000
    // Base: Sem 1..4 = 70.000 c/u, Días Extras (1) = 20.000
    // Sem 1 excedió +50.000 -> -12.500 en [3, 4, 5, 1]
    // Sem 2 excedió +32.500 -> -10.833,33 en [4, 5, 1]
    // Resultado acumulado en Días Extras (1): 20.000 - 23.333,33 = -3.333,33 (< 0!)
    const adj: Record<number, number> = {
      2: 50000,
      3: 32500 - 12500, // +20000
      4: -12500 - (32500 / 3),
      5: -12500 - (32500 / 3),
      1: -12500 - (32500 / 3),
    };

    const calc = calculateFiveJars(2026, 10, 300000, 'remaining', [], 'end', undefined, adj);
    const jar1 = calc.jars.find(j => j.number === 1)!;
    const jar4 = calc.jars.find(j => j.number === 4)!;
    const jar5 = calc.jars.find(j => j.number === 5)!;

    assert.equal(jar1.amount, 0, 'Días Extras se topa en 0');
    approxEqual(jar4.amount, 45000, 'Semana 3 absorbe la mitad del déficit no cubierto por Días Extras');
    approxEqual(jar5.amount, 45000, 'Semana 4 absorbe la mitad del déficit no cubierto por Días Extras');
    approxEqual(
      calc.jars.reduce((s, j) => s + j.amount, 0),
      300000,
      'Conservación exacta del presupuesto mensual: no crea dinero fantasma al topar en 0'
    );
    assert.equal(calc.unabsorbedDeficit, undefined, 'No debe haber déficit sin absorber mientras haya capacidad en otros frascos');

    // Caso B: Si TODOS los frascos receptores se quedan en 0 y sigue faltando presupuesto, reporta unabsorbedDeficit
    const extremeAdj: Record<number, number> = {
      2: 260000, // Exceso enorme superior al total disponible de los demás frascos (230.000)
      3: -65000,
      4: -65000,
      5: -65000,
      1: -65000,
    };
    const extremeCalc = calculateFiveJars(2026, 10, 300000, 'remaining', [], 'end', undefined, extremeAdj);
    assert.equal(extremeCalc.jars.find(j => j.number === 3)!.amount, 0);
    assert.equal(extremeCalc.jars.find(j => j.number === 4)!.amount, 0);
    assert.equal(extremeCalc.jars.find(j => j.number === 5)!.amount, 0);
    assert.equal(extremeCalc.jars.find(j => j.number === 1)!.amount, 0);
    approxEqual(extremeCalc.unabsorbedDeficit || 0, 30000, 'Debe informar los 30.000 que no pudieron absorberse');
  });
});
