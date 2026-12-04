import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { initializeApp as initializeClientApp, deleteApp as deleteClientApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth as getClientAuth,
  connectAuthEmulator,
  signOut as clientSignOut,
  type Auth as ClientAuth,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getFirestore as getClientFirestore,
  connectFirestoreEmulator,
  type Firestore as ClientFirestore,
} from 'firebase/firestore';

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'demo-nita-etapa2a1';
if (!PROJECT_ID.startsWith('demo-')) {
  throw new Error(
    `[Security Guard Error] PROJECT_ID ('${PROJECT_ID}') debe comenzar con 'demo-' para aislar el emulador.`
  );
}
const DATABASE_ID =
  process.env.NITA_FIRESTORE_DATABASE_ID || 'ai-studio-distribuidordedi-aff91045-91e1-4730-8049-ab5f53276b3f';
const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';

process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_HOST;
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.NITA_USE_FIREBASE_EMULATORS = 'true';
process.env.NITA_EMULATOR_PROJECT_ID = PROJECT_ID;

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

function setMockOnline(online: boolean): void {
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: online },
    writable: true,
    configurable: true,
  });
}
setMockOnline(true);

const requireFromFunctions = createRequire(path.resolve(process.cwd(), 'functions/package.json'));
const { initializeApp: initializeAdminApp, deleteApp: deleteAdminApp } = requireFromFunctions(
  'firebase-admin/app'
) as {
  initializeApp(options?: { projectId?: string }, name?: string): { name: string };
  deleteApp(app: { name: string }): Promise<void>;
};
const { getAuth: getAdminAuth } = requireFromFunctions('firebase-admin/auth') as {
  getAuth(app: { name: string }): {
    createCustomToken(uid: string, claims?: Record<string, unknown>): Promise<string>;
    getUser(uid: string): Promise<{ uid: string; email?: string; displayName?: string }>;
  };
};
const { getFirestore: getAdminFirestore } = requireFromFunctions('firebase-admin/firestore') as {
  getFirestore(app: { name: string }, databaseId?: string): {
    collection(name: string): {
      doc(id: string): {
        get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
        collection(sub: string): {
          doc(subId: string): {
            get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
          };
        };
      };
    };
  };
};

function parseHostPort(raw: string): { host: string; port: number } {
  const [host, portStr] = raw.split(':');
  return { host: host || '127.0.0.1', port: Number(portStr) };
}

async function clearEmulators(): Promise<void> {
  const fsRes = await fetch(
    `http://${FIRESTORE_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents`,
    { method: 'DELETE' }
  );
  if (!fsRes.ok && fsRes.status !== 404) {
    throw new Error(`No se pudo limpiar Firestore Emulator (${fsRes.status})`);
  }

  const authRes = await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT_ID}/accounts`, {
    method: 'DELETE',
  });
  if (!authRes.ok && authRes.status !== 404) {
    throw new Error(`No se pudo limpiar Auth Emulator (${authRes.status})`);
  }
}

describe('NITA — Integración Frontend + Firebase Auth Email/Password + Firestore Emulator', () => {
  let adminApp: { name: string };
  let adminDb: ReturnType<typeof getAdminFirestore>;
  let adminAuth: ReturnType<typeof getAdminAuth>;

  let secondaryApp: FirebaseApp;
  let secondaryAuth: ClientAuth;
  let secondaryDb: ClientFirestore;

  let fbLib: typeof import('../src/lib/firebase.ts');
  let authAccountSvc: typeof import('../src/services/authAccountService.ts');
  let budgetSyncSvc: typeof import('../src/services/budgetSyncService.ts');
  let storageUtils: typeof import('../src/utils/storage.ts');

  before(async () => {
    await clearEmulators();

    fbLib = await import('../src/lib/firebase.ts');
    authAccountSvc = await import('../src/services/authAccountService.ts');
    budgetSyncSvc = await import('../src/services/budgetSyncService.ts');
    storageUtils = await import('../src/utils/storage.ts');

    adminApp = initializeAdminApp({ projectId: PROJECT_ID }, `nita-native-admin-${Date.now()}`);
    adminDb = getAdminFirestore(adminApp, DATABASE_ID);
    adminAuth = getAdminAuth(adminApp);

    const fsTarget = parseHostPort(FIRESTORE_HOST);
    secondaryApp = initializeClientApp(
      {
        projectId: PROJECT_ID,
        apiKey: 'demo-api-key',
        authDomain: `${PROJECT_ID}.firebaseapp.com`,
      },
      `nita-native-secondary-${Date.now()}`
    );
    secondaryAuth = getClientAuth(secondaryApp);
    connectAuthEmulator(secondaryAuth, `http://${AUTH_HOST}`, { disableWarnings: true });
    secondaryDb = getClientFirestore(secondaryApp, DATABASE_ID);
    connectFirestoreEmulator(secondaryDb, fsTarget.host, fsTarget.port);
  });

  after(async () => {
    await fbLib?.logOut().catch(() => {});
    await clientSignOut(secondaryAuth).catch(() => {});
    await deleteClientApp(secondaryApp).catch(() => {});
    await deleteAdminApp(adminApp).catch(() => {});
  });

  beforeEach(async () => {
    setMockOnline(true);
    localStorage.clear();
    await fbLib.logOut().catch(() => {});
    await clientSignOut(secondaryAuth).catch(() => {});
  });

  test('A & B & C. Registro nativo Email/Password, rechazo duplicado y login consistente desde otro dispositivo', async () => {
    const registered = await authAccountSvc.registerUserAccount('MartinGomez', 'ClaveSegura2026!');
    assert.ok(registered.uid && !registered.uid.startsWith('usr_'));
    assert.equal(registered.displayName, 'MartinGomez');
    assert.equal(registered.email, null);
    assert.equal(registered.providerId, 'password');
    assert.equal(fbLib.auth.currentUser?.uid, registered.uid);

    const rawSession = localStorage.getItem('nita_active_user_session') || '';
    assert.equal(rawSession.includes('ClaveSegura'), false);
    assert.equal(rawSession.includes('users.nita.app'), false);

    // Sincronización en Firestore bajo /users/{uid}/months/*
    await budgetSyncSvc.saveMonthToFirestore(registered.uid, '2026-05', 2026, 4, {
      ...storageUtils.createFreshMonthData(),
      income: 450000,
    });
    const monthSnap = await adminDb.collection('users').doc(registered.uid).collection('months').doc('2026-05').get();
    assert.equal(monthSnap.exists, true);
    assert.equal(monthSnap.data()?.income, 450000);

    // Registro duplicado case-insensitive rechazado por Firebase Auth
    await assert.rejects(
      async () => authAccountSvc.registerUserAccount('martingomez', 'OtraClave999!'),
      (err: unknown) => {
        assert.ok(err instanceof authAccountSvc.AuthFlowError);
        assert.match(err.message, /ya está en uso/i);
        return true;
      }
    );

    // Iniciar sesión desde segundo dispositivo (secondaryAuth) recupera exactamente el mismo UID y datos
    const secondaryUser = await authAccountSvc.signInUserAccount('MARTINGOMEZ', 'ClaveSegura2026!', {
      authInstance: secondaryAuth,
    });
    assert.equal(secondaryUser.uid, registered.uid);
    assert.equal(secondaryUser.displayName, 'MartinGomez');
    assert.equal(secondaryAuth.currentUser?.uid, registered.uid);

    const readFromSecondary = await getDoc(doc(secondaryDb, 'users', registered.uid, 'months', '2026-05'));
    assert.equal(readFromSecondary.exists(), true);
    assert.equal(readFromSecondary.data()?.income, 450000);
  });

  test('D. Credenciales incorrectas: rechazo consistente sin sesión ni autorización Firestore', async () => {
    await authAccountSvc.registerUserAccount('CarlosTest', 'ClaveValida123!');
    await fbLib.logOut();
    authAccountSvc.saveActiveSession(null);

    await assert.rejects(
      async () => authAccountSvc.signInUserAccount('CarlosTest', 'ClaveEquivocada!'),
      /incorrectos/i
    );
    await assert.rejects(
      async () => authAccountSvc.signInUserAccount('NoExiste999', 'CualquierClave!'),
      /incorrectos/i
    );

    assert.equal(fbLib.auth.currentUser, null);
    assert.equal(authAccountSvc.getActiveSession(), null);
    assert.throws(() => budgetSyncSvc.verifyUserAuthorization('cualquier_uid'), /no hay sesión activa/i);
  });

  test('E. Persistencia y operaciones completas en Firestore (preferencias, categorías, meses)', async () => {
    const user = await authAccountSvc.registerUserAccount('PersistenciaUser', 'ClavePersist2026!');
    const uid = user.uid;

    await fbLib.ensureAuthPersistence();
    assert.equal(fbLib.auth.currentUser?.uid, uid);

    await budgetSyncSvc.saveUserPreferencesToFirestore(uid, { currency: 'USD', language: 'es' });
    await budgetSyncSvc.saveGlobalCategoriesToFirestore(uid, [
      { id: 'cat_custom', label: 'Ahorro', color: '#10b981', isCustom: true },
    ]);
    await budgetSyncSvc.saveMonthToFirestore(uid, '2026-06', 2026, 5, {
      ...storageUtils.createFreshMonthData(),
      income: 780000,
    });

    const profileSnap = await adminDb.collection('users').doc(uid).get();
    assert.equal(profileSnap.data()?.currency, 'USD');
    const catSnap = await adminDb.collection('users').doc(uid).collection('categories').doc('global').get();
    assert.equal((catSnap.data()?.categories as Array<{ id: string }>)?.[0]?.id, 'cat_custom');
    const monthSnap = await adminDb.collection('users').doc(uid).collection('months').doc('2026-06').get();
    assert.equal(monthSnap.data()?.income, 780000);
  });

  test('F. Usuario Google: continúa operando sin regresión y rechaza cambio de contraseña de NITA', async () => {
    const googleUid = 'google_user_uid_001';
    const googleCustomToken = await adminAuth.createCustomToken(googleUid);
    await fbLib.signInWithFirebaseCustomToken(googleCustomToken);

    assert.equal(fbLib.auth.currentUser?.uid, googleUid);
    assert.doesNotThrow(() => budgetSyncSvc.verifyUserAuthorization(googleUid));

    await budgetSyncSvc.saveMonthToFirestore(googleUid, '2026-07', 2026, 6, {
      ...storageUtils.createFreshMonthData(),
      income: 990000,
    });

    const monthSnap = await adminDb.collection('users').doc(googleUid).collection('months').doc('2026-07').get();
    assert.equal(monthSnap.data()?.income, 990000);

    await assert.rejects(
      async () => authAccountSvc.changeUserPassword('pass123', 'pass456'),
      (err: unknown) => err instanceof authAccountSvc.AuthFlowError
    );
  });

  test('G. Aislamiento estricto entre Cuenta A, Cuenta B, Invitado, cierre de sesión y colas', async () => {
    storageUtils.saveBudgetState(
      {
        month: 4,
        year: 2026,
        currency: 'ARS',
        monthsData: {
          '2026-05': {
            ...storageUtils.createFreshMonthData(),
            income: 111111,
          },
        },
      },
      null,
      true
    );

    const userA = await authAccountSvc.registerUserAccount('CuentaA', 'ClaveCuentaA!');
    storageUtils.saveBudgetState(
      {
        month: 4,
        year: 2026,
        currency: 'USD',
        monthsData: {
          '2026-05': {
            ...storageUtils.createFreshMonthData(),
            income: 222222,
          },
        },
      },
      userA.uid,
      false
    );
    storageUtils.enqueuePendingMonth(
      userA.uid,
      '2026-05',
      2026,
      4,
      { ...storageUtils.createFreshMonthData(), income: 222222 },
      storageUtils.generateOpId()
    );

    assert.throws(() => budgetSyncSvc.verifyUserAuthorization('otro_uid_distinto'), /no coincide/i);
    const recoveredA = storageUtils.recoverLocalDataSources(userA.uid);
    assert.equal(recoveredA['2026-05']?.income, 222222);

    await fbLib.logOut();
    authAccountSvc.saveActiveSession(null);
    assert.equal(fbLib.auth.currentUser, null);
    assert.throws(() => budgetSyncSvc.verifyUserAuthorization(userA.uid), /no hay sesión activa/i);
    assert.equal(storageUtils.loadBudgetState(userA.uid, false).monthsData['2026-05']?.income, 222222);

    const userB = await authAccountSvc.registerUserAccount('CuentaB', 'ClaveCuentaB!');
    assert.notEqual(userB.uid, userA.uid);
    const loadedB = storageUtils.loadBudgetState(userB.uid, false);
    assert.notEqual(loadedB.monthsData['2026-05']?.income, 222222);
    assert.notEqual(loadedB.monthsData['2026-05']?.income, 111111);
    assert.equal(storageUtils.getPendingSyncQueue(userB.uid).length, 0);

    const crossQueueRes = await budgetSyncSvc.processPendingSyncQueue(userB.uid);
    assert.equal(crossQueueRes.syncedCount, 0);
    assert.equal(storageUtils.getPendingSyncQueue(userA.uid).length, 1);

    await budgetSyncSvc.saveMonthToFirestore(userB.uid, '2026-08', 2026, 7, {
      ...storageUtils.createFreshMonthData(),
      income: 333333,
    });
    const bDoc = await adminDb.collection('users').doc(userB.uid).collection('months').doc('2026-08').get();
    assert.equal(bDoc.data()?.income, 333333);
    const aLeakDoc = await adminDb.collection('users').doc(userA.uid).collection('months').doc('2026-08').get();
    assert.equal(aLeakDoc.exists, false);
  });

  test('H. Cambio de contraseña con reautenticación actualiza clave y rechaza contraseña anterior', async () => {
    const reg = await authAccountSvc.registerUserAccount('MultideviceUser', 'ClaveInicial2026!');
    const uid = reg.uid;

    // Contraseña actual errónea debe rechazarse sin cerrar sesión ni perder datos
    await assert.rejects(
      async () => authAccountSvc.changeUserPassword('ClaveIncorrecta!', 'ClaveNueva2026!'),
      (err: unknown) => {
        assert.ok(err instanceof authAccountSvc.AuthFlowError);
        assert.equal(err.isSessionRevoked, false);
        assert.match(err.message, /contraseña actual ingresada es incorrecta/i);
        return true;
      }
    );

    const changed = await authAccountSvc.changeUserPassword('ClaveInicial2026!', 'ClaveNueva2026!');
    assert.equal(changed.uid, uid);

    // Contraseña vieja rechazada; nueva contraseña aceptada en segundo dispositivo
    await assert.rejects(
      async () =>
        authAccountSvc.signInUserAccount('MultideviceUser', 'ClaveInicial2026!', {
          authInstance: secondaryAuth,
        }),
      /incorrectos/i
    );

    const signedWithNew = await authAccountSvc.signInUserAccount('MultideviceUser', 'ClaveNueva2026!', {
      authInstance: secondaryAuth,
    });
    assert.equal(signedWithNew.uid, uid);
  });

  test('I. Reapertura offline con sesión Firebase persistida y sincronización automática al reconectar', async () => {
    const user = await authAccountSvc.registerUserAccount('OfflineSyncUser', 'ClaveOffline2026!');
    const uid = user.uid;

    setMockOnline(false);
    storageUtils.enqueuePendingMonth(
      uid,
      '2026-10',
      2026,
      9,
      { ...storageUtils.createFreshMonthData(), income: 410000 },
      storageUtils.generateOpId()
    );

    const offlineQueueRes = await budgetSyncSvc.processPendingSyncQueue(uid);
    assert.equal(offlineQueueRes.syncedCount, 0);
    assert.equal(offlineQueueRes.remainingCount, 1);

    setMockOnline(true);
    const onlineQueueRes = await budgetSyncSvc.processPendingSyncQueue(uid);
    assert.equal(onlineQueueRes.syncedCount, 1);
    assert.equal(onlineQueueRes.remainingCount, 0);

    const syncedDoc = await adminDb.collection('users').doc(uid).collection('months').doc('2026-10').get();
    assert.equal(syncedDoc.data()?.income, 410000);
  });
});
