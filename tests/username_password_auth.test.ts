import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateUsernameFormat,
  validatePasswordFormat,
  usernameToSyntheticEmail,
  isSyntheticNitaEmail,
  stripSyntheticEmailUsername,
  registerUserAccount,
  signInUserAccount,
  changeUserPassword,
  saveActiveSession,
  getActiveSession,
  mapAuthBackendError,
  AuthFlowError,
  MAX_PASSWORD_LENGTH,
  type AuthAccountDeps,
} from '../src/services/authAccountService.ts';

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

  test('Validación de formato de contraseña (mínimo 6 y máximo 1024)', () => {
    assert.equal(validatePasswordFormat('123456').valid, true);
    assert.equal(validatePasswordFormat('miClaveSegura2026').valid, true);
    assert.equal(validatePasswordFormat('x'.repeat(MAX_PASSWORD_LENGTH)).valid, true);

    assert.equal(validatePasswordFormat('').valid, false);
    assert.equal(validatePasswordFormat('12345').valid, false);
    assert.equal(validatePasswordFormat('x'.repeat(MAX_PASSWORD_LENGTH + 1)).valid, false);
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
      async () => registerUserAccount('MartinGomez', 'claveSegura123', deps),
      (err: unknown) => {
        assert.ok(err instanceof AuthFlowError);
        assert.equal(err.isOfflineOrNetwork, true);
        assert.match(err.message, /conexión a internet/i);
        return true;
      }
    );

    await assert.rejects(
      async () => signInUserAccount('MartinGomez', 'claveSegura123', deps),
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
        expectedMatch: /al menos 6 caracteres/i,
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
});
