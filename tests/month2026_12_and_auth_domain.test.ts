import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Timestamp } from 'firebase/firestore';

import {
  buildMonthFirestorePayload,
  validateMonthPayloadForFirestoreRules,
  resolveMonthCreatedAtRetryPayload,
  cleanCategory,
  cleanExtraIncomeCategory,
  cleanFixedExpense,
  cleanVariableExpense,
  cleanExtraIncome,
  processPendingSyncQueue,
} from '../src/services/budgetSyncService';
import {
  createFreshMonthData,
  enqueuePendingMonth,
  getPendingSyncQueue,
} from '../src/utils/storage';
import { DEFAULT_CATEGORIES } from '../src/utils/currency';
import { MonthData } from '../src/types/budget';

const ROOT = process.cwd();

describe('Google Auth Domain & CSP Alignment + Firestore 2026-12 Payload Safety', () => {
  test('firebase-applet-config.json authDomain aligns with valid Firebase/custom domain and index.html CSP', () => {
    const configRaw = fs.readFileSync(path.join(ROOT, 'firebase-applet-config.json'), 'utf8');
    const config = JSON.parse(configRaw) as {
      projectId: string;
      authDomain: string;
      firestoreDatabaseId: string;
    };
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    const defaultAuthDomain = `${config.projectId}.firebaseapp.com`;
    const isValidHostname = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(
      config.authDomain
    );
    assert.ok(
      config.authDomain === defaultAuthDomain || isValidHostname,
      `authDomain debe ser ${defaultAuthDomain} o un dominio personalizado válido (recibido: ${config.authDomain})`
    );

    const cspMatch = indexHtml.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
    assert.ok(cspMatch, 'index.html debe incluir meta Content-Security-Policy');
    const csp = cspMatch[1];

    const connectSrc = csp.match(/connect-src\s+([^;]+)/i)?.[1]?.split(/\s+/) ?? [];
    const frameSrc = csp.match(/frame-src\s+([^;]+)/i)?.[1]?.split(/\s+/) ?? [];
    const expectedOrigin = `https://${config.authDomain}`;
    assert.ok(
      connectSrc.includes(expectedOrigin),
      `connect-src en CSP debe permitir explícitamente ${expectedOrigin}`
    );
    assert.ok(
      frameSrc.includes(expectedOrigin),
      `frame-src en CSP debe permitir explícitamente ${expectedOrigin}`
    );
  });

  test('buildMonthFirestorePayload produces a rules-compliant 2026-12 document with full lists, null entries, torn emojis, and mismatched year/month inputs', () => {
    const uid = 'DQypCMwlYMczsZizFdvZILAHGaJ2';
    const monthKey = '2026-12';

    const labelWithBoundaryEmoji = `${'A'.repeat(99)}😀`;
    const categories = Array.from({ length: 12 }, (_, idx) => ({
      id: idx === 11 ? `custom_cat_${idx}` : `cat_${idx}`,
      label: idx === 11 ? labelWithBoundaryEmoji : `Categoría ${idx + 1}`,
      color: '#10b981',
      ...(idx === 11 ? { isCustom: true, badgeBg: '#dcfce7', badgeText: '#166534' } : {}),
    }));

    const fixedExpenses = Array.from({ length: 12 }, (_, idx) => ({
      id: `f_${idx}`,
      name: idx === 0 ? `${'F'.repeat(149)}🚀` : `Gasto Fijo ${idx + 1}`,
      amount: idx === 3 ? -250 : 1000 * (idx + 1),
      category: 'cat_0',
      isPaid: idx % 2 === 0,
      ...(idx % 2 === 0 ? { dueDate: (idx % 28) + 1 } : {}),
      notes: `${'N'.repeat(499)}✨`,
    }));

    const variableExpenses = [
      null as unknown as any,
      ...Array.from({ length: 12 }, (_, idx) => ({
        id: `v_${idx}`,
        date: idx === 0 ? '2026-12-01T14:30:00Z' : `2026-12-${String((idx % 28) + 1).padStart(2, '0')}`,
        description: `${'V'.repeat(199)}🔥`,
        amount: 500 + idx,
        category: 'cat_1',
      })),
    ];

    const extraIncomes = Array.from({ length: 8 }, (_, idx) => ({
      id: `ei_${idx}`,
      date: `2026-12-${String(idx + 1).padStart(2, '0')}`,
      description: `Extra ${idx + 1}`,
      amount: 2000 * (idx + 1),
      category: 'extra_sale',
      impactTarget: (idx % 2 === 0 ? 'jar' : 'income') as 'jar' | 'income',
      ...(idx % 2 === 0 ? { targetJarNumber: (idx % 5) + 1 } : { targetJarNumber: 99 }),
    }));

    const monthData = {
      income: 850000,
      savingsRate: 125, // intentionally > 100 to test clamping
      extraDaysPosition: 'end',
      categories,
      fixedExpenses,
      variableExpenses,
      extraIncomes,
      jarAdjustments: { 1: 0, 2: 2500, 999: 100 } as Record<number, number>,
      lastJarAdjustmentLog: {
        date: '2026-12-02T12:00:00.000Z',
        exceededJarTitle: 'Semana 1',
        diff: 2500,
        transferredToNextMonth: false,
      },
      createdAt: '2026-12-01T00:00:00.000Z',
    } as unknown as MonthData;

    // Deliberately pass out-of-sync year/month (e.g. 2025, 0) to confirm monthKey authority wins
    const payload = buildMonthFirestorePayload({
      userId: uid,
      monthKey,
      year: 2025,
      month: 0,
      data: monthData,
    });

    assert.equal(payload.userId, uid);
    assert.equal(payload.monthKey, '2026-12');
    assert.equal(payload.year, 2026);
    assert.equal(payload.month, 11);
    assert.equal(payload.savingsRate, 100);
    assert.equal(payload.variableExpenses.length, 12);
    assert.equal(payload.jarAdjustments['999'], undefined);

    // Ensure no lone UTF-16 high surrogate at tail after truncation
    const customLabel = payload.categories[11].label as string;
    const lastCharCode = customLabel.charCodeAt(customLabel.length - 1);
    assert.equal(lastCharCode >= 0xd800 && lastCharCode <= 0xdbff, false);

    const validation = validateMonthPayloadForFirestoreRules(payload);
    assert.equal(
      validation.valid,
      true,
      `Preflight validation must pass, got errors: ${validation.reasons.join('; ')}`
    );
  });

  test('cleanCategory and cleanExtraIncomeCategory avoid torn UTF-16 surrogates', () => {
    const tornLabel = `${'X'.repeat(99)}💡`;
    const c1 = cleanCategory({ id: 'c_emoji', label: tornLabel, color: '#111111' });
    const c2 = cleanExtraIncomeCategory({ id: 'ei_emoji', label: tornLabel, color: '#0d9488' });

    for (const c of [c1, c2]) {
      assert.ok(c.label.length <= 100);
      const code = c.label.charCodeAt(c.label.length - 1);
      assert.equal(code >= 0xd800 && code <= 0xdbff, false);
    }
  });

  test('resolveMonthCreatedAtRetryPayload heals mismatched or missing server createdAt cleanly', () => {
    const basePayload = {
      userId: 'u1',
      monthKey: '2026-12',
      createdAt: '2026-12-05T00:00:00.000Z',
    };

    // Server doc lacks createdAt -> strip createdAt from retry payload
    const stripped = resolveMonthCreatedAtRetryPayload(basePayload, { userId: 'u1', monthKey: '2026-12' });
    assert.ok(stripped);
    assert.equal('createdAt' in stripped, false);

    // Server doc has different ISO string createdAt -> adopt server value
    const adoptedIso = resolveMonthCreatedAtRetryPayload(basePayload, {
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    assert.ok(adoptedIso);
    assert.equal(adoptedIso.createdAt, '2026-12-01T00:00:00.000Z');

    // Server doc has Timestamp createdAt -> adopt Timestamp
    const ts = Timestamp.fromDate(new Date('2026-12-01T00:00:00.000Z'));
    const adoptedTs = resolveMonthCreatedAtRetryPayload(basePayload, { createdAt: ts as any });
    assert.ok(adoptedTs);
    assert.ok(adoptedTs.createdAt instanceof Timestamp);
    assert.equal(adoptedTs.createdAt.seconds, ts.seconds);
  });

  test('cleaners strip interior and trailing lone UTF-16 surrogates from all string fields', () => {
    const highSurrogate = String.fromCharCode(0xd83d);
    const lowSurrogate = String.fromCharCode(0xde00);
    const corrupted = `Pago ${highSurrogate} servicio ${lowSurrogate} test ${highSurrogate}`;

    const cat = cleanCategory({ id: 'c_corrupt', label: corrupted, color: `#111${highSurrogate}` });
    const fixed = cleanFixedExpense({ id: 'f_corrupt', name: corrupted, amount: 500, category: 'housing', isPaid: true, notes: corrupted });
    const variable = cleanVariableExpense({ id: 'v_corrupt', date: '2026-12-05', description: corrupted, amount: 250, category: 'food' }, '2026-12');
    const extra = cleanExtraIncome({ id: 'ei_corrupt', date: '2026-12-05', description: corrupted, amount: 1000, category: 'extra_sale' }, '2026-12');

    const hasLoneSurrogate = (s: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);
    for (const field of [cat.label, cat.color, fixed.name, fixed.notes, variable.description, extra.description]) {
      assert.equal(hasLoneSurrogate(String(field)), false, `String still contains lone surrogate: ${field}`);
    }
  });

  test('validateMonthPayloadForFirestoreRules rejects root/item unexpected keys and invalid nested structures matching firestore.rules', () => {
    const valid = buildMonthFirestorePayload({
      userId: 'DQypCMwlYMczsZizFdvZILAHGaJ2',
      monthKey: '2026-12',
      year: 2026,
      month: 11,
      data: {
        income: 500000,
        savingsRate: 10,
        extraDaysPosition: 'end',
        categories: [{ id: 'food', label: 'Comida', color: '#16a34a' }],
        fixedExpenses: [{ id: 'f1', name: 'Luz', amount: 10000, category: 'food', isPaid: false, dueDate: 15, notes: 'ok' }],
        variableExpenses: [{ id: 'v1', date: '2026-12-03', description: 'Café', amount: 2000, category: 'food' }],
        extraIncomes: [{ id: 'ei1', date: '2026-12-04', description: 'Venta', amount: 5000, category: 'extra_sale', impactTarget: 'jar', targetJarNumber: 2 }],
        jarAdjustments: { 1: -100, 102: 300 },
        lastJarAdjustmentLog: {
          date: '2026-12-04T10:00:00.000Z',
          exceededJarTitle: 'Semana 1',
          diff: 100,
          transferredToNextMonth: false,
        },
      } as unknown as MonthData,
    });

    assert.equal(validateMonthPayloadForFirestoreRules(valid).valid, true);

    assert.equal(validateMonthPayloadForFirestoreRules({ ...valid, rogueRootKey: 123 }).valid, false);
    assert.equal(validateMonthPayloadForFirestoreRules({ ...valid, currency: 'GBP' }).valid, false);
    assert.equal(validateMonthPayloadForFirestoreRules({ ...valid, jarAdjustments: { 999: 50 } }).valid, false);
    assert.equal(
      validateMonthPayloadForFirestoreRules({
        ...valid,
        lastJarAdjustmentLog: { ...valid.lastJarAdjustmentLog, date: 'invalid-date' },
      }).valid,
      false
    );
    assert.equal(
      validateMonthPayloadForFirestoreRules({
        ...valid,
        fixedExpenses: [{ ...valid.fixedExpenses[0], dueDate: 35 }],
      }).valid,
      false
    );
    assert.equal(
      validateMonthPayloadForFirestoreRules({
        ...valid,
        categories: [{ ...valid.categories[0], sneaky: true }],
      }).valid,
      false
    );
  });

  test('firestore.rules enforces compact head/mid/tail sampling under CEL budget, avoids RE2 length regexes/deep list diffs, and tolerates legacy fields cleanly', () => {
    const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
    for (const token of [
      'areValidCategorySamples',
      'areValidFixedSamples',
      'areValidDatedSamples',
      'areValidExtraIncomeSamples',
      'areValidCheckedMonthLists',
      'isValidUserFieldValues',
      'inc.diff(cur).affectedKeys().hasOnly',
      'inc.diff(cur).addedKeys().hasOnly',
      'inc.diff(cur).changedKeys().hasOnly',
      "cur.get('userId', userId) == null",
      "cur.get('userId', userId) == ''",
      "cur.get('monthKey', monthKey) == null",
      "cur.get('monthKey', monthKey) == ''",
    ]) {
      assert.ok(rules.includes(token), `firestore.rules must include '${token}'`);
    }

    assert.equal(rules.includes("(?s)^.{"), false, 'firestore.rules must not use expensive RE2 length-only regexes');
    assert.equal(rules.includes("!= cur.get('categories'"), false, 'areValidUpdatedMonthLists must not perform deep list != diffs against resource.data');
    assert.equal(rules.includes("!= cur.get('fixedExpenses'"), false, 'areValidUpdatedMonthLists must not perform deep list != diffs against resource.data');
    assert.equal(rules.includes("!= cur.get('variableExpenses'"), false, 'areValidUpdatedMonthLists must not perform deep list != diffs against resource.data');

    const syncSrc = fs.readFileSync(path.join(ROOT, 'src/services/budgetSyncService.ts'), 'utf8');
    assert.ok(syncSrc.includes('diag=${JSON.stringify(diagInfo)}'), 'saveMonthToFirestore must attach non-PII diag JSON on permission errors');
    assert.ok(syncSrc.includes('scalarCheck:'), 'diagInfo must include scalarCheck');
    assert.ok(syncSrc.includes('samples:'), 'diagInfo must include non-PII samples summary');

    const appletCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase-applet-config.json'), 'utf8')) as {
      firestoreDatabaseId?: string;
    };
    const firebaseJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8')) as {
      firestore?: { database?: string; rules?: string } | Array<{ database?: string; rules?: string }>;
    };
    if (appletCfg.firestoreDatabaseId && appletCfg.firestoreDatabaseId !== '(default)') {
      const configuredDbs = Array.isArray(firebaseJson.firestore)
        ? firebaseJson.firestore.map((entry) => entry.database)
        : [firebaseJson.firestore?.database];
      assert.ok(
        configuredDbs.includes(appletCfg.firestoreDatabaseId),
        `firebase.json must explicitly target named Firestore database ${appletCfg.firestoreDatabaseId}`
      );
    }
  });

  test('processPendingSyncQueue skips monthKeys in skipMonthKeys without invoking saveMonthFn', async () => {
    const store = new Map<string, string>();
    const prevStorage = (globalThis as any).localStorage;
    const prevNavigator = (globalThis as any).navigator;
    (globalThis as any).localStorage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    };
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
    });

    try {
      const uid = 'uid_skip_test_1';
      const month2026_12 = createFreshMonthData(DEFAULT_CATEGORIES);
      month2026_12.income = 100000;
      const month2026_11 = createFreshMonthData(DEFAULT_CATEGORIES);
      month2026_11.income = 90000;

      enqueuePendingMonth(uid, '2026-12', 2026, 11, month2026_12);
      enqueuePendingMonth(uid, '2026-11', 2026, 10, month2026_11);

      const savedKeys: string[] = [];
      const res = await processPendingSyncQueue(uid, {
        authUser: { uid },
        isSessionValidated: true,
        skipMonthKeys: new Set(['2026-12']),
        saveMonthFn: async (_u, mKey) => {
          savedKeys.push(mKey);
        },
      });

      assert.deepEqual(savedKeys, ['2026-11']);
      assert.equal(res.syncedCount, 1);
      assert.equal(res.remainingCount, 1);
      assert.deepEqual(
        getPendingSyncQueue(uid).map((i) => i.monthKey),
        ['2026-12']
      );
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as any).localStorage;
      } else {
        (globalThis as any).localStorage = prevStorage;
      }
      if (prevNavigator === undefined) {
        delete (globalThis as any).navigator;
      } else {
        Object.defineProperty(globalThis, 'navigator', {
          value: prevNavigator,
          configurable: true,
        });
      }
    }
  });
});

