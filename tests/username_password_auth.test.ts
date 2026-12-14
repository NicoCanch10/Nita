import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateUsernameFormat,
  validatePasswordFormat,
  validateRecoveryEmailFormat,
  usernameToSyntheticEmail,
  isSyntheticNitaEmail,
  stripSyntheticEmailUsername,
  registerUserAccount,
  signInUserAccount,
  changeUserPassword,
  requestPasswordReset,
  verifyPasswordResetActionCode,
  confirmPasswordResetWithCode,
  linkRecoveryEmail,
  resendRecoveryVerificationEmail,
  saveActiveSession,
  getActiveSession,
  mapAuthBackendError,
  AuthFlowError,
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  type AuthAccountDeps,
} from '../src/services/authAccountService.ts';
import {
  buildMonthFirestorePayload,
  fetchAndSyncUserData,
  processPendingSyncQueue,
  processRemoteMonthsSnapshot,
  areMonthDataEqual,
} from '../src/services/budgetSyncService.ts';
import {
  saveBudgetState,
  loadBudgetState,
  enqueuePendingMonth,
  getPendingSyncQueue,
  generateOpId,
} from '../src/utils/storage.ts';
import { calculateFiveJars } from '../src/utils/calendar.ts';
import { DEFAULT_CATEGORIES } from '../src/utils/currency.ts';
import type { MonthData, CategoryInfo } from '../src/types/budget.ts';

const mockStorage: Record<string, string> = {};
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => (k in mockStorage ? mockStorage[k] : null),
  setItem: (k: string, v: string) => {
    mockStorage[k] = String(v);
  },
  removeItem: (k: string) => {
    delete mockStorage[k];
  },
  clear: () => {
    Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
  },
};

function createMockAuthDeps(options?: {
  online?: boolean;
  uid?: string | null;
  providerId?: string;
  email?: string | null;
  displayName?: string | null;
}): {
  deps: AuthAccountDeps;
  calls: string[];
} {
  let currentUid: string | null = options?.uid || null;
  const providerId = options?.providerId ?? 'password';
  const calls: string[] = [];

  const mockUserFor = (uid: string, email: string | null, displayName: string | null) => ({
    uid,
    email,
    displayName,
    isAnonymous: false,
    providerData: [{ providerId, email, displayName }],
    getIdToken: async () => 'mock-id-token',
    getIdTokenResult: async () => ({
      claims: { firebase: { sign_in_provider: providerId } },
    }),
  });

  const fakeAuth = {
    get currentUser() {
      return currentUid
        ? mockUserFor(currentUid, options?.email ?? 'demo@users.nita.app', options?.displayName ?? 'Demo')
        : null;
    },
  };

  return {
    deps: {
      authInstance: fakeAuth as any,
      isOnlineFn: () => options?.online ?? true,
      ensurePersistence: async () => {},
      createUserFn: async (_auth, email) => {
        calls.push(`create:${email}`);
        currentUid = 'uid_created_1';
        return { user: mockUserFor(currentUid, email, null) as any };
      },
      signInFn: async (_auth, email) => {
        calls.push(`signin:${email}`);
        currentUid = 'uid_signed_1';
        return { user: mockUserFor(currentUid, email, 'MartinGomez') as any };
      },
      updateProfileFn: async (_user, profile) => {
        calls.push(`profile:${profile.displayName}`);
      },
      reauthenticateFn: async (_user, email) => {
        calls.push(`reauth:${email}`);
      },
      updatePasswordFn: async () => {
        calls.push('updatePassword');
      },
    },
    calls,
  };
}

describe('NITA — Validación, Higiene Local y Auth Email/Password Nativo', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test('Validación de formato de nombre de usuario y correo sintético interno', () => {
    assert.equal(validateUsernameFormat('nicolas').valid, true);
    assert.equal(validateUsernameFormat('user_123').valid, true);
    assert.equal(validateUsernameFormat('juan.perez').valid, true);
    assert.equal(validateUsernameFormat('ana-maria').valid, true);

    assert.equal(validateUsernameFormat('').valid, false);
    assert.equal(validateUsernameFormat('ab').valid, false);
    assert.equal(validateUsernameFormat('a'.repeat(26)).valid, false);
    assert.equal(validateUsernameFormat('usuario con espacios').valid, false);
    assert.equal(validateUsernameFormat('user@email').valid, false);
    assert.equal(validateUsernameFormat('user#special!').valid, false);

    assert.equal(usernameToSyntheticEmail('  MartinGomez '), 'martingomez@users.nita.app');
    assert.equal(isSyntheticNitaEmail('martingomez@users.nita.app'), true);
    assert.equal(isSyntheticNitaEmail('real@gmail.com'), false);
    assert.equal(stripSyntheticEmailUsername('martingomez@users.nita.app'), 'martingomez');
    assert.equal(stripSyntheticEmailUsername('real@gmail.com'), null);
  });

  test('Validación de política de contraseñas seguras (mínimo 10, variedad y rechazo de claves triviales)', () => {
    assert.equal(MIN_PASSWORD_LENGTH, 10);

    // Contraseñas fuertes válidas
    assert.equal(validatePasswordFormat('MiClaveSegura2026!').valid, true);
    assert.equal(validatePasswordFormat('Nita@2026#Fuerte').valid, true);
    assert.equal(validatePasswordFormat('Ab9!xyzqwe').valid, true);
    const maxBoundaryPass = `Ab9!${'xYz8'.repeat(Math.ceil((MAX_PASSWORD_LENGTH - 4) / 4))}`.slice(
      0,
      MAX_PASSWORD_LENGTH
    );
    assert.equal(maxBoundaryPass.length, MAX_PASSWORD_LENGTH);
    assert.equal(validatePasswordFormat(maxBoundaryPass).valid, true);

    // Rechazos por vacío, longitud o falta de variedad
    assert.equal(validatePasswordFormat('').valid, false);
    assert.equal(validatePasswordFormat('12345').valid, false);
    assert.equal(validatePasswordFormat('123456').valid, false);
    assert.equal(validatePasswordFormat('Ab1!xy').valid, false);
    assert.equal(validatePasswordFormat('Ab9!abcdef').valid, false); // contiene secuencia 'abcd'
    assert.equal(validatePasswordFormat('miclavesegura2026!').valid, false); // sin mayúscula
    assert.equal(validatePasswordFormat('MICLAVESEGURA2026!').valid, false); // sin minúscula
    assert.equal(validatePasswordFormat('MiClaveSegura!!!!').valid, false); // sin número y repetición
    assert.equal(validatePasswordFormat('MiClaveSegura2026').valid, false); // sin símbolo
    assert.equal(validatePasswordFormat(`${maxBoundaryPass}Q`).valid, false);

    // Rechazos por claves comunes/triviales, leet, secuencias o repeticiones
    for (const trivial of [
      '1234567890',
      'Password123!',
      'P@ssw0rd123!',
      'Admin2026!!',
      'Qwerty1234!',
      'Clave1234!',
      'Nita2026!!',
      'Aaaa9999!!',
      'Abcd5678!!',
    ]) {
      assert.equal(validatePasswordFormat(trivial).valid, false, `Debe rechazar clave débil/común: ${trivial}`);
    }

    // Rechazo si incluye el nombre de usuario o el correo de recuperación
    assert.equal(
      validatePasswordFormat('MartinGomez2026!', { username: 'MartinGomez' }).valid,
      false
    );
    assert.equal(
      validatePasswordFormat('MiFinanza2026!', { username: 'MartinGomez', email: 'mifinanza@gmail.com' }).valid,
      false
    );
    // No debe dar falso positivo con palabras legítimas como "BonitaCasa"
    assert.equal(
      validatePasswordFormat('BonitaCasa2026!', { username: 'Usuario1' }).valid,
      true
    );
  });

  test('saveActiveSession guarda solo metadatos no sensibles y oculta correo sintético @users.nita.app', () => {
    localStorage.setItem(
      'nita_registered_accounts',
      JSON.stringify({ demo: { passwordHash: 'secret_sha256', salt: 'salt_123' } })
    );

    saveActiveSession({
      uid: 'uid_native_123',
      displayName: 'Demo',
      email: 'demo@users.nita.app',
      photoURL: null,
      providerId: 'password',
    });

    assert.equal(localStorage.getItem('nita_registered_accounts'), null, 'Debe limpiar caché heredado con hashes/salts');
    assert.equal(localStorage.getItem('nita_auth_choice'), 'password');

    const stored = getActiveSession();
    assert.equal(stored?.uid, 'uid_native_123');
    assert.equal(stored?.displayName, 'Demo');
    assert.equal(stored?.email, null, 'No debe exponer el correo sintético en sesión');

    const serialized = JSON.stringify(stored);
    assert.equal(serialized.includes('passwordHash'), false);
    assert.equal(serialized.includes('salt'), false);
    assert.equal(serialized.includes('users.nita.app'), false);
  });

  test('Bloquea registro e inicio de sesión cuando el dispositivo está offline sin invocar Firebase Auth', async () => {
    const { deps, calls } = createMockAuthDeps({ online: false });

    await assert.rejects(
      async () => registerUserAccount('MartinGomez', 'ClaveSegura2026!', deps),
      (err: unknown) => {
        assert.ok(err instanceof AuthFlowError);
        assert.equal(err.isOfflineOrNetwork, true);
        assert.match(err.message, /conexión a internet/i);
        return true;
      }
    );

    await assert.rejects(
      async () => signInUserAccount('MartinGomez', 'ClaveSegura2026!', deps),
      (err: unknown) => {
        assert.ok(err instanceof AuthFlowError);
        assert.equal(err.isOfflineOrNetwork, true);
        assert.match(err.message, /conexión a internet/i);
        return true;
      }
    );

    assert.equal(calls.length, 0, 'No debe invocar Firebase Auth si el dispositivo está offline');
    assert.equal(localStorage.getItem('nita_active_user_session'), null, 'Nunca debe crear sesión falsa offline');
  });

  test('registerUserAccount, signInUserAccount y changeUserPassword usan Email/Password nativo y bloquean cuentas Google', async () => {
    const { deps, calls } = createMockAuthDeps({ online: true });

    const reg = await registerUserAccount('MartinGomez', 'ClaveSegura2026!', deps);
    assert.equal(reg.uid, 'uid_created_1');
    assert.equal(reg.displayName, 'MartinGomez');
    assert.equal(reg.email, null);
    assert.equal(reg.providerId, 'password');

    const changed = await changeUserPassword('ClaveSegura2026!', 'ClaveNueva2026!', deps);
    assert.equal(changed.uid, 'uid_created_1');

    assert.deepEqual(calls, [
      'create:martingomez@users.nita.app',
      'profile:MartinGomez',
      'reauth:demo@users.nita.app',
      'updatePassword',
    ]);

    const noSession = createMockAuthDeps({ online: true, uid: null });
    await assert.rejects(
      async () => changeUserPassword('claveActual123', 'claveNueva456', noSession.deps),
      (err: unknown) => {
        assert.ok(err instanceof AuthFlowError);
        assert.equal(err.isSessionRevoked, true);
        return true;
      }
    );

    const googleOnly = createMockAuthDeps({
      online: true,
      uid: 'google_uid_1',
      providerId: 'google.com',
      email: 'user@gmail.com',
    });
    await assert.rejects(
      async () => changeUserPassword('claveActual123', 'claveNueva456', googleOnly.deps),
      (err: unknown) => {
        assert.ok(err instanceof AuthFlowError);
        assert.match(err.message, /solo está disponible/i);
        return true;
      }
    );
  });

  test('Mapeo completo de errores de Firebase Auth en español sin filtrar hashes, salts, tokens ni stack traces', () => {
    const cases: Array<{
      raw: { code?: string; message: string };
      op: 'register' | 'signin' | 'change_password';
      expectedMatch: RegExp;
      expectRevoked?: boolean;
      expectOffline?: boolean;
    }> = [
      {
        raw: { code: 'auth/email-already-in-use', message: 'Email already in use' },
        op: 'register',
        expectedMatch: /ya está en uso/i,
      },
      {
        raw: { code: 'auth/operation-not-allowed', message: 'Operation not allowed' },
        op: 'register',
        expectedMatch: /no está habilitado/i,
      },
      {
        raw: { code: 'auth/invalid-credential', message: 'Invalid login credentials' },
        op: 'signin',
        expectedMatch: /incorrectos/i,
        expectRevoked: false,
      },
      {
        raw: { code: 'auth/user-not-found', message: 'User not found' },
        op: 'signin',
        expectedMatch: /incorrectos/i,
        expectRevoked: false,
      },
      {
        raw: { code: 'auth/wrong-password', message: 'Wrong password' },
        op: 'change_password',
        expectedMatch: /contraseña actual ingresada es incorrecta/i,
        expectRevoked: false,
      },
      {
        raw: { code: 'auth/invalid-credential', message: 'Bad current credential' },
        op: 'change_password',
        expectedMatch: /contraseña actual ingresada es incorrecta/i,
        expectRevoked: false,
      },
      {
        raw: { code: 'auth/too-many-requests', message: 'Too many requests' },
        op: 'signin',
        expectedMatch: /Demasiados intentos/i,
      },
      {
        raw: { code: 'auth/weak-password', message: 'Weak password' },
        op: 'register',
        expectedMatch: /al menos 10 caracteres/i,
      },
      {
        raw: {
          code: 'auth/password-does-not-meet-requirements',
          message: 'Password does not meet requirements',
        },
        op: 'register',
        expectedMatch: /política de seguridad/i,
      },
      {
        raw: { code: 'auth/user-token-expired', message: 'Token expired' },
        op: 'change_password',
        expectedMatch: /expiró o fue revocada/i,
        expectRevoked: true,
      },
      {
        raw: { code: 'auth/id-token-revoked', message: 'Revoked' },
        op: 'change_password',
        expectedMatch: /expiró o fue revocada/i,
        expectRevoked: true,
      },
      {
        raw: { code: 'auth/network-request-failed', message: 'Network failed' },
        op: 'signin',
        expectedMatch: /conectarnos con el servidor/i,
        expectOffline: true,
      },
      {
        raw: { code: 'auth/internal-error', message: 'Internal stack trace: scrypt pepper hash leaked' },
        op: 'signin',
        expectedMatch: /No se pudo completar la operación/i,
      },
    ];

    for (const c of cases) {
      const mapped = mapAuthBackendError(Object.assign(new Error(c.raw.message), { code: c.raw.code }), c.op);
      assert.match(mapped.message, c.expectedMatch);
      assert.equal(mapped.isSessionRevoked, Boolean(c.expectRevoked));
      assert.equal(mapped.isOfflineOrNetwork, Boolean(c.expectOffline));
      assert.equal(/hash|salt|pepper|scrypt|customtoken|stack/i.test(mapped.message), false);
    }
  });

  test('Simulación completa: alta con usuario/contraseña, carga de Diciembre 2026 y sincronización en múltiples dispositivos', async () => {
    // Cloud Firestore y Auth compartidos simulados entre Dispositivo A, Dispositivo B y Dispositivo C
    const cloudUsers = new Map<string, { uid: string; email: string; password: string; displayName: string }>();
    const cloudMonths = new Map<string, Record<string, MonthData>>();
    const cloudCategories = new Map<string, CategoryInfo[]>();
    const cloudUserProfiles = new Map<string, { uid: string; currency: 'ARS'; language: 'es'; updatedAt: string }>();

    const createDeviceAuthDeps = (): AuthAccountDeps => {
      let activeUser: { uid: string; email: string; displayName: string } | null = null;
      const toMockUser = (u: { uid: string; email: string; displayName: string }) => ({
        uid: u.uid,
        email: u.email,
        displayName: u.displayName,
        isAnonymous: false,
        providerData: [{ providerId: 'password', email: u.email, displayName: u.displayName }],
        getIdToken: async () => 'token_' + u.uid,
        getIdTokenResult: async () => ({
          claims: { firebase: { sign_in_provider: 'password' } },
        }),
      });

      return {
        authInstance: {
          get currentUser() {
            return activeUser ? toMockUser(activeUser) : null;
          },
        } as any,
        isOnlineFn: () => true,
        ensurePersistence: async () => {},
        createUserFn: async (_auth, email, password) => {
          if (cloudUsers.has(email)) {
            throw Object.assign(new Error('Already exists'), { code: 'auth/email-already-in-use' });
          }
          const created = {
            uid: `uid_${cloudUsers.size + 1}_${email.split('@')[0]}`,
            email,
            password,
            displayName: email.split('@')[0],
          };
          cloudUsers.set(email, created);
          activeUser = created;
          return { user: toMockUser(created) as any };
        },
        signInFn: async (_auth, email, password) => {
          const found = cloudUsers.get(email);
          if (!found || found.password !== password) {
            throw Object.assign(new Error('Invalid credentials'), { code: 'auth/invalid-credential' });
          }
          activeUser = found;
          return { user: toMockUser(found) as any };
        },
        updateProfileFn: async (user, profile) => {
          const found = Array.from(cloudUsers.values()).find((u) => u.uid === user.uid);
          if (found && profile.displayName) {
            found.displayName = profile.displayName;
            activeUser = found;
          }
        },
      };
    };

    const device1Storage: Record<string, string> = {};
    const device2Storage: Record<string, string> = {};
    const device3Storage: Record<string, string> = {};
    const mountStorage = (bag: Record<string, string>) => {
      (globalThis as any).localStorage = {
        getItem: (k: string) => (k in bag ? bag[k] : null),
        setItem: (k: string, v: string) => {
          bag[k] = String(v);
        },
        removeItem: (k: string) => {
          delete bag[k];
        },
        clear: () => {
          Object.keys(bag).forEach((k) => delete bag[k]);
        },
      };
    };

    // 1. Dispositivo 1: Registro con usuario y contraseña
    mountStorage(device1Storage);
    const dev1Auth = createDeviceAuthDeps();
    const registered = await registerUserAccount('UsuarioPrueba', 'ClaveDiciembre2026!', dev1Auth);
    assert.equal(registered.displayName, 'UsuarioPrueba');
    assert.equal(registered.email, null);
    assert.equal(registered.providerId, 'password');

    // 2. Dispositivo 1: Carga de datos completos para Diciembre 2026 (2026-12)
    const customCat: CategoryInfo = {
      id: 'cat_regalos_navidad',
      label: 'Regalos Navidad',
      color: '#ec4899',
      isCustom: true,
    };
    const decCategories: CategoryInfo[] = [...DEFAULT_CATEGORIES, customCat];
    const december2026Data: MonthData = {
      income: 2500000,
      savingsRate: 15,
      extraDaysPosition: 'end',
      categories: decCategories,
      fixedExpenses: [
        { id: 'fix_alquiler_dic', name: 'Alquiler Diciembre', amount: 650000, category: 'housing', isPaid: true, dueDate: 10 },
        { id: 'fix_luz_dic', name: 'Electricidad', amount: 85000, category: 'utilities', isPaid: false, dueDate: 18 },
      ],
      variableExpenses: [
        { id: 'var_super_dic', date: '2026-12-05', description: 'Supermercado mensual', amount: 180000, category: 'food' },
        { id: 'var_regalo_dic', date: '2026-12-20', description: 'Regalos familiares', amount: 120000, category: 'cat_regalos_navidad' },
      ],
      extraIncomes: [
        { id: 'ei_aguinaldo', date: '2026-12-18', description: 'Aguinaldo Diciembre', amount: 900000, category: 'extra_salary', impactTarget: 'income' },
        { id: 'ei_bono_semana', date: '2026-12-12', description: 'Reintegro tarjeta', amount: 40000, category: 'extra_refund', impactTarget: 'jar' },
      ],
    };

    // Validar payload exacto que se enviaría a Firestore según las reglas de firestore.rules
    const firestorePayload = buildMonthFirestorePayload({
      userId: registered.uid,
      monthKey: '2026-12',
      year: 2026,
      month: 11,
      data: december2026Data,
      fallbackCategories: decCategories,
    });
    assert.equal(firestorePayload.monthKey, '2026-12');
    assert.equal(firestorePayload.year, 2026);
    assert.equal(firestorePayload.month, 11);
    assert.equal(firestorePayload.income, 2500000);
    assert.equal(firestorePayload.savingsRate, 15);
    assert.equal(firestorePayload.extraIncomes.length, 2);
    assert.equal(JSON.stringify(firestorePayload).includes('undefined'), false);

    // Encolar y subir Diciembre 2026 desde Dispositivo 1 a Firestore simulado
    saveBudgetState(
      { month: 11, year: 2026, currency: 'ARS', monthsData: { '2026-12': december2026Data } },
      registered.uid,
      false
    );
    const opId = generateOpId();
    enqueuePendingMonth(registered.uid, '2026-12', 2026, 11, december2026Data, opId);

    const flush1 = await processPendingSyncQueue(registered.uid, {
      authUser: { uid: registered.uid },
      isSessionValidated: true,
      saveMonthFn: async (uid, mKey, _y, _m, data) => {
        const userMonths = cloudMonths.get(uid) || {};
        userMonths[mKey] = structuredClone(data);
        cloudMonths.set(uid, userMonths);
      },
    });
    assert.equal(flush1.syncedCount, 1);
    assert.equal(flush1.remainingCount, 0);
    assert.equal(getPendingSyncQueue(registered.uid).length, 0);
    cloudCategories.set(registered.uid, structuredClone(decCategories));
    cloudUserProfiles.set(registered.uid, {
      uid: registered.uid,
      currency: 'ARS',
      language: 'es',
      updatedAt: new Date().toISOString(),
    });

    // 3. Dispositivo 2 (almacenamiento limpio): Iniciar sesión con el mismo usuario y contraseña y verificar sincronización
    mountStorage(device2Storage);
    const dev2Auth = createDeviceAuthDeps();
    const dev2Session = await signInUserAccount('usuarioprueba', 'ClaveDiciembre2026!', dev2Auth);
    assert.equal(dev2Session.uid, registered.uid, 'Debe autenticar exactamente el mismo UID sin importar mayúsculas/minúsculas');

    const dev2Sync = await fetchAndSyncUserData(dev2Session.uid, undefined, {
      fetchUserDoc: async (uid) => cloudUserProfiles.get(uid) || null,
      fetchMonths: async (uid) => structuredClone(cloudMonths.get(uid) || {}),
      fetchCategories: async (uid) => structuredClone(cloudCategories.get(uid) || null),
    });

    assert.ok(dev2Sync.months['2026-12'], 'Dispositivo 2 debe recibir el mes Diciembre 2026 desde Firestore');
    assert.equal(areMonthDataEqual(dev2Sync.months['2026-12'], december2026Data), true);
    assert.equal(dev2Sync.categories.some((c) => c.id === 'cat_regalos_navidad'), true);

    const dev2Local = loadBudgetState(dev2Session.uid, false);
    assert.equal(areMonthDataEqual(dev2Local.monthsData['2026-12'], december2026Data), true);

    // Verificar cálculo de 5 frascos de Diciembre (31 días: 3 días extras + 4 semanas) coincidente en ambos dispositivos
    const decRemaining = 2500000 - (650000 + 85000) - (2500000 * 0.15);
    const dev2Jars = calculateFiveJars(
      2026,
      11,
      decRemaining,
      'remaining',
      dev2Local.monthsData['2026-12'].variableExpenses,
      'end',
      undefined,
      undefined,
      dev2Local.monthsData['2026-12'].extraIncomes
    );
    assert.equal(dev2Jars.daysInMonth, 31);
    assert.equal(dev2Jars.extraDays, 3);
    assert.equal(dev2Jars.jars.length, 5);
    assert.equal(dev2Jars.totalExtraIncome, 40000);

    // 4. Dispositivo 2 agrega un gasto variable en Diciembre y sincroniza; Dispositivo 3 (nuevo) y Dispositivo 1 lo reciben
    const updatedDecData: MonthData = {
      ...dev2Local.monthsData['2026-12'],
      variableExpenses: [
        ...dev2Local.monthsData['2026-12'].variableExpenses,
        { id: 'var_cena_fin_anio', date: '2026-12-30', description: 'Cena de Fin de Año', amount: 95000, category: 'food' },
      ],
    };
    cloudMonths.get(registered.uid)!['2026-12'] = structuredClone(updatedDecData);

    // Dispositivo 3 inicia sesión desde cero
    mountStorage(device3Storage);
    const dev3Auth = createDeviceAuthDeps();
    const dev3Session = await signInUserAccount('UsuarioPrueba', 'ClaveDiciembre2026!', dev3Auth);
    const dev3Sync = await fetchAndSyncUserData(dev3Session.uid, undefined, {
      fetchUserDoc: async (uid) => cloudUserProfiles.get(uid) || null,
      fetchMonths: async (uid) => structuredClone(cloudMonths.get(uid) || {}),
      fetchCategories: async (uid) => structuredClone(cloudCategories.get(uid) || null),
    });
    assert.equal(dev3Sync.months['2026-12'].variableExpenses.length, 3);
    assert.equal(areMonthDataEqual(dev3Sync.months['2026-12'], updatedDecData), true);

    // Dispositivo 1 recibe snapshot en tiempo real con la actualización del Dispositivo 2
    mountStorage(device1Storage);
    const dev1Snapshot = processRemoteMonthsSnapshot(
      structuredClone(cloudMonths.get(registered.uid)!),
      loadBudgetState(registered.uid, false).monthsData,
      {},
      new Set(),
      new Set(),
      new Map(),
      new Map(),
      new Map(),
      registered.uid
    );
    assert.equal(dev1Snapshot.conflictCount, 0);
    assert.equal(areMonthDataEqual(dev1Snapshot.updatedMonths['2026-12'], updatedDecData), true);
  });

  test('Validación de correo de recuperación, alta con correo real y login con correo o usuario', async () => {
    assert.equal(validateRecoveryEmailFormat('  Persona@Gmail.COM ').valid, true);
    assert.equal(validateRecoveryEmailFormat('  Persona@Gmail.COM ').normalized, 'persona@gmail.com');
    assert.equal(validateRecoveryEmailFormat('').valid, false);
    assert.equal(validateRecoveryEmailFormat('sin-arroba').valid, false);
    assert.equal(validateRecoveryEmailFormat('usuario@users.nita.app').valid, false);

    const calls: string[] = [];
    const { deps } = createMockAuthDeps({ online: true });
    const customDeps: AuthAccountDeps = {
      ...deps,
      recoveryEmail: 'Recuperacion@Gmail.com',
      languageCode: 'es',
      createUserFn: async (_auth, email) => {
        calls.push(`create:${email}`);
        return {
          user: {
            uid: 'uid_real_email_1',
            email,
            emailVerified: false,
            displayName: null,
            isAnonymous: false,
            providerData: [{ providerId: 'password', email, displayName: null }],
            getIdToken: async () => 'tok',
            getIdTokenResult: async () => ({ claims: { firebase: { sign_in_provider: 'password' } } }),
          } as any,
        };
      },
      sendEmailVerificationFn: async (user) => {
        calls.push(`verify:${user.email}`);
      },
      signInFn: async (_auth, email) => {
        calls.push(`signin:${email}`);
        return {
          user: {
            uid: 'uid_real_email_1',
            email,
            emailVerified: true,
            displayName: 'MartinGomez',
            isAnonymous: false,
            providerData: [{ providerId: 'password', email, displayName: 'MartinGomez' }],
            getIdToken: async () => 'tok',
            getIdTokenResult: async () => ({ claims: { firebase: { sign_in_provider: 'password' } } }),
          } as any,
        };
      },
    };

    const reg = await registerUserAccount('MartinGomez', 'ClaveSegura2026!', customDeps);
    assert.equal(reg.email, 'recuperacion@gmail.com');
    assert.equal(reg.displayName, 'MartinGomez');
    assert.equal(reg.emailVerified, false);

    const signed = await signInUserAccount('  RECUPERACION@gmail.com ', 'ClaveSegura2026!', customDeps);
    assert.equal(signed.email, 'recuperacion@gmail.com');
    assert.equal(signed.emailVerified, true);
    assert.equal(signed.displayName, 'MartinGomez');

    assert.deepEqual(calls, [
      'create:recuperacion@gmail.com',
      'verify:recuperacion@gmail.com',
      'signin:recuperacion@gmail.com',
    ]);
  });

  test('requestPasswordReset valida formato, bloquea enumeración y exige correo real', async () => {
    const resetCalls: string[] = [];

    await assert.rejects(
      async () => requestPasswordReset('MartinGomez', { isOnlineFn: () => true }),
      (err: unknown) => {
        assert.ok(err instanceof AuthFlowError);
        assert.equal(err.code, 'auth/missing-recovery-email');
        assert.match(err.message, /correo de recuperación/i);
        return true;
      }
    );

    await assert.rejects(
      async () => requestPasswordReset('martin@users.nita.app', { isOnlineFn: () => true }),
      (err: unknown) => {
        assert.ok(err instanceof AuthFlowError);
        assert.match(err.message, /correo electrónico personal real/i);
        return true;
      }
    );

    await assert.rejects(
      async () => requestPasswordReset('persona@gmail.com', { isOnlineFn: () => false }),
      (err: unknown) => {
        assert.ok(err instanceof AuthFlowError);
        assert.equal(err.isOfflineOrNetwork, true);
        return true;
      }
    );

    const okResult = await requestPasswordReset('  Persona@Gmail.COM ', {
      isOnlineFn: () => true,
      authInstance: {} as any,
      languageCode: 'es',
      sendPasswordResetFn: async (_auth, email) => {
        resetCalls.push(email);
      },
    });
    assert.equal(okResult.email, 'persona@gmail.com');
    assert.match(okResult.neutralMessage, /Si existe una cuenta asociada/i);
    assert.deepEqual(resetCalls, ['persona@gmail.com']);

    // auth/user-not-found must return the exact same neutral message without leaking registration state
    const notFoundResult = await requestPasswordReset('noexiste@gmail.com', {
      isOnlineFn: () => true,
      authInstance: {} as any,
      sendPasswordResetFn: async () => {
        throw Object.assign(new Error('User not found'), { code: 'auth/user-not-found' });
      },
    });
    assert.equal(notFoundResult.neutralMessage, okResult.neutralMessage);
  });

  test('linkRecoveryEmail, resendRecoveryVerificationEmail y confirmPasswordResetWithCode', async () => {
    const calls: string[] = [];
    const { deps } = createMockAuthDeps({
      online: true,
      uid: 'uid_link_1',
      email: 'demo@users.nita.app',
      displayName: 'Demo',
    });

    const res = await linkRecoveryEmail('ClaveActual123!', '  Nuevo@Gmail.COM ', {
      ...deps,
      reauthenticateFn: async (_user, email, pass) => {
        calls.push(`reauth:${email}:${pass}`);
      },
      verifyBeforeUpdateEmailFn: async (_user, newEmail) => {
        calls.push(`verifyBeforeUpdate:${newEmail}`);
      },
    });
    assert.equal(res.pendingEmail, 'nuevo@gmail.com');
    assert.deepEqual(calls, [
      'reauth:demo@users.nita.app:ClaveActual123!',
      'verifyBeforeUpdate:nuevo@gmail.com',
    ]);

    await assert.rejects(
      async () =>
        linkRecoveryEmail('ClaveActual123!', 'usado@gmail.com', {
          ...deps,
          reauthenticateFn: async () => {},
          verifyBeforeUpdateEmailFn: async () => {
            throw Object.assign(new Error('In use'), { code: 'auth/email-already-in-use' });
          },
        }),
      (err: unknown) => {
        assert.ok(err instanceof AuthFlowError);
        assert.match(err.message, /asociado a otra cuenta/i);
        return true;
      }
    );

    const unverifiedRealDeps = createMockAuthDeps({
      online: true,
      uid: 'uid_unverified_1',
      email: 'pendiente@gmail.com',
      displayName: 'Demo',
    });
    await resendRecoveryVerificationEmail({
      ...unverifiedRealDeps.deps,
      sendEmailVerificationFn: async (u) => {
        calls.push(`resend:${u.email}`);
      },
    });
    assert.equal(calls.includes('resend:pendiente@gmail.com'), true);

    const verifiedEmail = await verifyPasswordResetActionCode('oob_123', {
      isOnlineFn: () => true,
      authInstance: {} as any,
      verifyPasswordResetCodeFn: async (_auth, code) => {
        calls.push(`verifyCode:${code}`);
        return 'persona@gmail.com';
      },
    });
    assert.equal(verifiedEmail, 'persona@gmail.com');

    await confirmPasswordResetWithCode('oob_123', 'NuevaClaveSegura2026!', {
      isOnlineFn: () => true,
      authInstance: {} as any,
      confirmPasswordResetFn: async (_auth, code, newPass) => {
        calls.push(`confirmReset:${code}:${newPass.length}`);
      },
    });
    assert.equal(calls.includes('confirmReset:oob_123:21'), true);

    await assert.rejects(
      async () =>
        verifyPasswordResetActionCode('expired_code', {
          isOnlineFn: () => true,
          authInstance: {} as any,
          verifyPasswordResetCodeFn: async () => {
            throw Object.assign(new Error('Expired'), { code: 'auth/expired-action-code' });
          },
        }),
      (err: unknown) => {
        assert.ok(err instanceof AuthFlowError);
        assert.match(err.message, /venció/i);
        return true;
      }
    );
  });

  test('Registro, cambio y restablecimiento rechazan claves débiles y respetan política remota de Firebase Auth, manteniendo login para cuentas previas', async () => {
    const { deps, calls } = createMockAuthDeps({ online: true });

    // Registro rechaza clave débil antes de llamar a createUserWithEmailAndPassword
    await assert.rejects(
      async () => registerUserAccount('MartinGomez', '123456', deps),
      (err: unknown) => err instanceof AuthFlowError && err.code === 'auth/weak-password'
    );
    await assert.rejects(
      async () => registerUserAccount('MartinGomez', 'Password123!', deps),
      (err: unknown) => err instanceof AuthFlowError && err.code === 'auth/weak-password'
    );
    assert.equal(calls.length, 0);

    // Restablecimiento rechaza clave trivial
    await assert.rejects(
      async () => confirmPasswordResetWithCode('oob_1', 'Qwerty1234!', deps),
      (err: unknown) => err instanceof AuthFlowError && err.code === 'auth/weak-password'
    );

    // Respeta rechazo de política remota de Firebase Auth (validatePasswordFn) si exige por ej. 12 caracteres
    await assert.rejects(
      async () =>
        registerUserAccount('MartinGomez', 'MiClave2026!', {
          ...deps,
          validatePasswordFn: async () =>
            ({
              isValid: false,
              meetsMinPasswordLength: false,
              passwordPolicy: { customStrengthOptions: { minPasswordLength: 12 } },
            }) as any,
        }),
      (err: unknown) => {
        assert.ok(err instanceof AuthFlowError);
        assert.equal(err.code, 'auth/password-does-not-meet-requirements');
        assert.match(err.message, /al menos 12 caracteres/i);
        return true;
      }
    );

    // Usuarios existentes creados con la política previa de 6 caracteres pueden seguir iniciando sesión y actualizar su clave
    const legacyUserSigned = await signInUserAccount('MartinGomez', '123456', deps);
    assert.equal(legacyUserSigned.providerId, 'password');
    const upgraded = await changeUserPassword('123456', 'MiClaveFuerte2026!', deps);
    assert.equal(upgraded.uid, 'uid_signed_1');
  });
});


describe('NITA — Mensajes claros para fallos de App Check y reCAPTCHA', () => {
  test('traduce errores de Firebase App Check a un mensaje seguro en español', () => {
    for (const code of ['appCheck/recaptcha-error', 'appCheck/throttled', 'appCheck/initialization-error']) {
      const mapped = mapAuthBackendError({ code }, 'signin');
      assert.match(mapped.message, /verificación de seguridad del navegador/i);
      assert.doesNotMatch(mapped.message, /token|stack|firestore|secret/i);
    }
  });

  test('traduce errores de reCAPTCHA de Authentication a un mensaje seguro en español', () => {
    for (const code of ['auth/captcha-check-failed', 'auth/missing-recaptcha-token', 'auth/invalid-recaptcha-token']) {
      const mapped = mapAuthBackendError({ code }, 'register');
      assert.match(mapped.message, /verificación de seguridad del navegador/i);
    }
  });

  test('no confunde errores de credenciales con fallos anti-bots', () => {
    const mapped = mapAuthBackendError({ code: 'auth/invalid-credential' }, 'signin');
    assert.equal(mapped.message, 'Usuario o contraseña incorrectos.');
  });
});
