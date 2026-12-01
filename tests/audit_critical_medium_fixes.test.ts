import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = globalThis;
}

import {
  CATEGORIES,
  DEFAULT_CATEGORIES,
  getCategoryInfo,
  normalizeDefaultCategoryLabel,
} from '../src/utils/currency';
import {
  cleanCategory,
  parseCategories,
} from '../src/services/budgetSyncService';
import { logFirestoreListenerError, handleFirestoreError, OperationType } from '../src/lib/firebase';
import {
  LocalPersistenceController,
  shouldWaitForInitialOnlineSync,
  finalizeManualSyncStatus,
} from '../src/utils/persistenceController';
import { createFreshMonthData, saveBudgetState, resolveStorageKeys } from '../src/utils/storage';
import { CategoryManagerModal } from '../src/components/CategoryManagerModal';
import { FixedExpensesSection } from '../src/components/FixedExpensesSection';
import { DailyExpensesSection } from '../src/components/DailyExpensesSection';
import { CategoryInfo } from '../src/types/budget';

const noop = () => {};

function computeIsWaitingInitialOnlineSync(params: {
  hasUser: boolean;
  userUid?: string;
  authCurrentUid?: string | null;
  isCloudSyncReady: boolean;
  isOnline: boolean;
  isOfflineSession: boolean;
  isFirebaseAuthActive: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error' | 'offline' | 'unauthenticated';
}): boolean {
  return Boolean(
    params.hasUser &&
      !params.isCloudSyncReady &&
      params.isOnline &&
      !params.isOfflineSession &&
      params.isFirebaseAuthActive &&
      params.authCurrentUid === params.userUid &&
      params.syncStatus !== 'error' &&
      params.syncStatus !== 'offline' &&
      params.syncStatus !== 'unauthenticated'
  );
}

describe('NITA — Auditoría Crítica y Media: Soluciones y Regresiones', () => {
  test('1. Crítica: Usuarios autenticados sin conexión, degradados offline o con error de suscripción NO quedan bloqueados en pantalla de carga', () => {
    const appSource = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.ok(appSource.includes('const isWaitingInitialOnlineSync = Boolean('), 'App.tsx debe definir isWaitingInitialOnlineSync');
    assert.ok(appSource.includes('if (isWaitingInitialOnlineSync) {'), 'App.tsx debe condicionar el bloqueo de carga a isWaitingInitialOnlineSync');
    assert.equal(appSource.includes('if (user && !isCloudSyncReady) {\n    return ('), false, 'No debe bloquear toda la app con if (user && !isCloudSyncReady)');

    // Offline al abrir la app
    assert.equal(
      computeIsWaitingInitialOnlineSync({
        hasUser: true,
        userUid: 'u1',
        authCurrentUid: 'u1',
        isCloudSyncReady: false,
        isOnline: false,
        isOfflineSession: true,
        isFirebaseAuthActive: false,
        syncStatus: 'offline',
      }),
      false
    );

    // Sesión degradada offline (auth.currentUser presente pero validación online falló)
    assert.equal(
      computeIsWaitingInitialOnlineSync({
        hasUser: true,
        userUid: 'u1',
        authCurrentUid: 'u1',
        isCloudSyncReady: false,
        isOnline: true,
        isOfflineSession: true,
        isFirebaseAuthActive: false,
        syncStatus: 'offline',
      }),
      false
    );

    // Error en suscripción onSnapshot (syncStatus === 'error')
    assert.equal(
      computeIsWaitingInitialOnlineSync({
        hasUser: true,
        userUid: 'u1',
        authCurrentUid: 'u1',
        isCloudSyncReady: false,
        isOnline: true,
        isOfflineSession: false,
        isFirebaseAuthActive: true,
        syncStatus: 'error',
      }),
      false
    );

    // Carga inicial online activa: sí espera brevemente hasta confirmar servidor
    assert.equal(
      computeIsWaitingInitialOnlineSync({
        hasUser: true,
        userUid: 'u1',
        authCurrentUid: 'u1',
        isCloudSyncReady: false,
        isOnline: true,
        isOfflineSession: false,
        isFirebaseAuthActive: true,
        syncStatus: 'syncing',
      }),
      true
    );

    // Tras confirmar servidor (isCloudSyncReady = true): no bloquea
    assert.equal(
      computeIsWaitingInitialOnlineSync({
        hasUser: true,
        userUid: 'u1',
        authCurrentUid: 'u1',
        isCloudSyncReady: true,
        isOnline: true,
        isOfflineSession: false,
        isFirebaseAuthActive: true,
        syncStatus: 'synced',
      }),
      false
    );
  });

  test('2. Media: Renombrar cualquiera de las 11 categorías predeterminadas se respeta en todos los idiomas', () => {
    const langs = ['es', 'ca', 'en', 'pt', 'fr', 'it', 'de'];

    for (const defCat of DEFAULT_CATEGORIES) {
      const customName = `Mi_${defCat.id}_Editada`;
      const renamedList: CategoryInfo[] = DEFAULT_CATEGORIES.map((c) =>
        c.id === defCat.id ? { ...c, label: customName, isCustom: true } : c
      );

      for (const lang of langs) {
        const resolved = getCategoryInfo(defCat.id, renamedList, lang);
        assert.equal(
          resolved.label,
          customName,
          `Categoría ${defCat.id} renombrada debe conservar "${customName}" en idioma ${lang}`
        );
      }

      // Incluso si existiera una edición previa sin isCustom: true
      const renamedLegacyStyle: CategoryInfo[] = DEFAULT_CATEGORIES.map((c) =>
        c.id === defCat.id ? { ...c, label: customName } : c
      );
      for (const lang of langs) {
        assert.equal(getCategoryInfo(defCat.id, renamedLegacyStyle, lang).label, customName);
      }
    }

    // Sin renombrar: se siguen traduciendo normalmente en idiomas distintos de 'es'
    assert.equal(getCategoryInfo('food', DEFAULT_CATEGORIES, 'en').label, 'Food & Supermarket');
    assert.equal(getCategoryInfo('services', DEFAULT_CATEGORIES, 'pt').label, 'Serviços (Luz, Gás, Água)');
  });

  test('3. Media: Renombrar services manualmente a "Servicios (Luz, Gas, Agua)" no se revierte, mientras que el legacy sin editar sí migra', () => {
    const manualRename: CategoryInfo = {
      id: 'services',
      label: 'Servicios (Luz, Gas, Agua)',
      color: '#0284c7',
      isCustom: true,
    };

    assert.equal(normalizeDefaultCategoryLabel(manualRename).label, 'Servicios (Luz, Gas, Agua)');
    assert.equal(cleanCategory(manualRename).label, 'Servicios (Luz, Gas, Agua)');
    assert.equal(parseCategories([manualRename])[0].label, 'Servicios (Luz, Gas, Agua)');
    assert.equal(getCategoryInfo('services', [manualRename], 'es').label, 'Servicios (Luz, Gas, Agua)');
    assert.equal(getCategoryInfo('services', [manualRename], 'en').label, 'Servicios (Luz, Gas, Agua)');

    // Legacy sin isCustom: sigue normalizando a 'Servicios'
    const legacyUnedited: CategoryInfo = {
      id: 'services',
      label: 'Servicios (Luz, Gas, Agua)',
      color: '#0284c7',
    };
    assert.equal(normalizeDefaultCategoryLabel(legacyUnedited).label, 'Servicios');
    assert.equal(cleanCategory(legacyUnedited).label, 'Servicios');
  });

  test('4. Media: Categorías predeterminadas renombradas siguen siendo no eliminables y sin etiqueta (Personalizada)', () => {
    const categoriesWithRenamedDefault: CategoryInfo[] = [
      { id: 'housing', label: 'Alquiler Dpto', color: '#4f46e5', isCustom: true },
      { id: 'cat_user_1', label: 'Mascotas', color: '#10b981', isCustom: true },
    ];

    const modalHtml = renderToStaticMarkup(
      React.createElement(CategoryManagerModal, {
        isOpen: true,
        onClose: noop,
        categories: categoriesWithRenamedDefault,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onUpdateCategoryLabel: noop,
        onDeleteCategory: noop,
        language: 'es',
      })
    );

    // Solo debe haber 1 botón de eliminar (para cat_user_1, NO para housing)
    const deleteMatches = modalHtml.match(/title="Eliminar gasto"/g) || [];
    assert.equal(deleteMatches.length, 1, 'Solo la categoría creada por el usuario debe tener botón eliminar');
    assert.ok(Boolean(CATEGORIES.housing));

    const fixedHtml = renderToStaticMarkup(
      React.createElement(FixedExpensesSection, {
        expenses: [],
        categories: categoriesWithRenamedDefault,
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
        daysInMonth: 30,
        initialAddModalOpen: true,
      })
    );
    assert.equal(fixedHtml.includes('Alquiler Dpto (Personalizada)'), false);
    assert.ok(fixedHtml.includes('Mascotas (Personalizada)'));

    const dailyHtml = renderToStaticMarkup(
      React.createElement(DailyExpensesSection, {
        expenses: [],
        categories: categoriesWithRenamedDefault,
        currency: 'ARS',
        onAddExpense: noop,
        onDeleteExpense: noop,
        onUpdateExpense: noop,
        onAddCategory: noop,
        onUpdateCategoryColor: noop,
        onDeleteCategory: noop,
        language: 'es',
        month: 10,
        year: 2026,
        dailyBudget: 5000,
        daysInMonth: 30,
        initialAddModalOpen: true,
      })
    );
    assert.equal(dailyHtml.includes('Alquiler Dpto (Personalizada)'), false);
    assert.ok(dailyHtml.includes('Mascotas (Personalizada)'));
  });

  test('5. Media: onSnapshot listeners registran errores sin lanzar excepciones no capturadas y subscribeToUserProfile admite onError', () => {
    // logFirestoreListenerError no lanza excepciones ni para permission-denied ni para errores de red
    assert.doesNotThrow(() => {
      const info = logFirestoreListenerError(
        { code: 'permission-denied', message: 'Missing or insufficient permissions' },
        OperationType.GET,
        'users/u_test'
      );
      assert.equal(info.operationType, OperationType.GET);
      assert.equal(info.path, 'users/u_test');
    });

    assert.doesNotThrow(() => {
      logFirestoreListenerError(new Error('unavailable'), OperationType.LIST, 'users/u_test/months');
    });

    // handleFirestoreError sigue lanzando para operaciones try/catch asíncronas
    assert.throws(() => {
      handleFirestoreError(new Error('write failed'), OperationType.WRITE, 'users/u_test/months/2026-10');
    });

    // Verificar en código fuente de budgetSyncService.ts que ningún onSnapshot error callback llama handleFirestoreError
    const syncSource = fs.readFileSync(path.join(process.cwd(), 'src/services/budgetSyncService.ts'), 'utf8');
    const subSection = syncSource.slice(syncSource.indexOf('export function subscribeToUserMonths'));
    assert.equal(subSection.includes('handleFirestoreError('), false, 'Los listeners onSnapshot no deben invocar handleFirestoreError (que hace throw)');
    assert.ok(subSection.includes('logFirestoreListenerError('), 'Los listeners onSnapshot deben usar logFirestoreListenerError');
    assert.ok(
      /export function subscribeToUserProfile\(\s*userId: string,\s*onProfileUpdate:[^,]+,\s*onError\?:/.test(subSection),
      'subscribeToUserProfile debe admitir callback opcional onError'
    );
  });

  test('6. Alta: index.css define --text-2xs y --text-3xs en @theme para Tailwind v4', () => {
    const cssSource = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8');
    assert.ok(cssSource.includes('@theme {'), 'src/index.css debe definir bloque @theme');
    assert.ok(/--text-2xs\s*:\s*0\.6875rem\s*;/.test(cssSource), 'Debe definir --text-2xs en @theme');
    assert.ok(/--text-3xs\s*:\s*0\.625rem\s*;/.test(cssSource), 'Debe definir --text-3xs en @theme');
    assert.ok(cssSource.includes('--text-2xs--line-height'), 'Debe definir line-height para text-2xs');
    assert.ok(cssSource.includes('--text-3xs--line-height'), 'Debe definir line-height para text-3xs');
  });

  test('7. Alta: sincronización manual tras onError del listener NO bloquea la pantalla y desbloquea estado synced al completarse', () => {
    const mockStore = new Map<string, string>();
    const prevLS = (globalThis as any).localStorage;
    (globalThis as any).localStorage = {
      getItem: (k: string) => (mockStore.has(k) ? mockStore.get(k)! : null),
      setItem: (k: string, v: string) => { mockStore.set(k, String(v)); },
      removeItem: (k: string) => { mockStore.delete(k); },
      clear: () => { mockStore.clear(); },
    };

    try {
      // 1) Durante sincronización manual activa tras un error de listener (isCloudSyncReady = false, syncStatus = 'syncing', isSyncingManual = true),
      // shouldWaitForInitialOnlineSync NO debe bloquear la app con authSyncingFinances
      assert.equal(
        shouldWaitForInitialOnlineSync({
          hasUser: true,
          userUid: 'u_manual',
          authCurrentUid: 'u_manual',
          isCloudSyncReady: false,
          isSyncingManual: true,
          isOnline: true,
          isOfflineSession: false,
          isFirebaseAuthActive: true,
          syncStatus: 'syncing',
        }),
        false,
        'La sincronización manual no debe activar isWaitingInitialOnlineSync ni desmontar la app'
      );

      // 2) Al finalizar con éxito las operaciones en la nube aunque isCloudSyncReady fuera false,
      // finalizeManualSyncStatus debe marcar nextIsCloudSyncReady = true y nextSyncStatus = 'synced'
      const uid = 'u_manual_ok';
      const controller = new LocalPersistenceController(uid, false, false);
      const snapshot = {
        month: 10,
        year: 2026,
        currency: 'ARS' as const,
        monthsData: { '2026-11': createFreshMonthData() },
      };
      const outcomeOk = finalizeManualSyncStatus({
        controller,
        userId: uid,
        currentSnapshot: snapshot,
        hasUploadErrors: false,
        catUploadError: false,
        remotePullFailed: false,
        remainingQueueCount: 0,
        isOnline: true,
        isOfflineSession: false,
        hasPendingSyncFn: () => false,
        unresolvedConflictCount: 0,
        currentCloudSyncReady: false,
      });

      assert.equal(outcomeOk.nextIsCloudSyncReady, true, 'Debe habilitar isCloudSyncReady tras sincronización manual exitosa');
      assert.equal(outcomeOk.nextSyncStatus, 'synced', 'Debe resolver en estado synced cuando no hay errores ni pendientes');
      assert.equal(outcomeOk.isPersistedLocally, true);
      const { dataKey } = resolveStorageKeys(uid, false);
      assert.ok(dataKey && mockStore.has(dataKey), 'Debe garantizar snapshot persistido en localStorage');

      // 3) Si falla alguna operación de red (ej. remotePullFailed = true), NO habilita isCloudSyncReady y devuelve 'error'
      const controllerFail = new LocalPersistenceController('u_manual_fail', false, true);
      saveBudgetState(snapshot, 'u_manual_fail', false);
      const outcomeFail = finalizeManualSyncStatus({
        controller: controllerFail,
        userId: 'u_manual_fail',
        currentSnapshot: snapshot,
        hasUploadErrors: false,
        catUploadError: false,
        remotePullFailed: true,
        remainingQueueCount: 0,
        isOnline: true,
        isOfflineSession: false,
        hasPendingSyncFn: () => false,
        unresolvedConflictCount: 0,
        currentCloudSyncReady: false,
      });
      assert.equal(outcomeFail.nextIsCloudSyncReady, false);
      assert.equal(outcomeFail.nextSyncStatus, 'error');
    } finally {
      (globalThis as any).localStorage = prevLS;
    }
  });

  test('8. Se eliminó el bloque resumen superior no solicitado de las pestañas secundarias', () => {
    const appSource = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.equal(appSource.includes("activeTab !== 'all'"), false, 'No debe renderizar la barra resumen de activeTab !== all');
    assert.equal(appSource.includes('summaryBarEditIncomeTitle'), false, 'No debe quedar código de summaryBarEditIncomeTitle');
  });
});
