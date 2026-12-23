import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { User } from 'firebase/auth';
import {
  clearLocalUserData,
  deleteUserFirestoreData,
  getDeleteAccountCopy,
  reauthenticateAndDeleteAccount,
} from '../src/services/accountDeletionService';

const store = new Map<string, string>();
const mockLocalStorage = {
  get length() {
    return store.size;
  },
  key: (index: number) => Array.from(store.keys())[index] ?? null,
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => {
    store.set(key, String(value));
  },
  removeItem: (key: string) => {
    store.delete(key);
  },
  clear: () => {
    store.clear();
  },
};

(globalThis as unknown as { localStorage: typeof mockLocalStorage }).localStorage = mockLocalStorage;

function makeMockUser(overrides: Partial<User> = {}): User {
  return {
    uid: 'user_delete_me',
    email: 'delete@example.com',
    providerId: 'firebase',
    providerData: [
      {
        providerId: 'password',
        uid: 'delete@example.com',
        displayName: 'Test User',
        email: 'delete@example.com',
        phoneNumber: null,
        photoURL: null,
      },
    ],
    ...overrides,
  } as User;
}

describe('NITA — Delete Account and Data Flow', () => {
  beforeEach(() => {
    mockLocalStorage.clear();
  });

  test('1. clearLocalUserData deletes all keys scoped to target uid and preserves other users and guest data', () => {
    mockLocalStorage.setItem('nita_user_app_data_user_1', '{"m":1}');
    mockLocalStorage.setItem('nita_user_categories_user_1', '[]');
    mockLocalStorage.setItem('nita_user_tombstones_user_1', '{}');
    mockLocalStorage.setItem('nita_user_conflicts_user_1', '{}');
    mockLocalStorage.setItem('nita_alert_settings_v2_user_user_1', '{}');
    mockLocalStorage.setItem('nita_browser_notif_enabled_v1_user_user_1', 'true');
    mockLocalStorage.setItem('nita_theme_user_user_1', 'dark');

    // Other user & guest data that must survive
    mockLocalStorage.setItem('nita_user_app_data_user_2', '{"m":2}');
    mockLocalStorage.setItem('nita_guest_app_data_v1', '{"g":1}');
    mockLocalStorage.setItem('nita_alert_settings_v2_guest', '{}');

    // Shared pending sync queue containing both users
    mockLocalStorage.setItem(
      'nita_pending_sync_queue_v1',
      JSON.stringify([
        { id: 'q1', type: 'month', userId: 'user_1', payload: {} },
        { id: 'q2', type: 'month', userId: 'user_2', payload: {} },
      ])
    );

    clearLocalUserData('user_1');

    assert.equal(mockLocalStorage.getItem('nita_user_app_data_user_1'), null);
    assert.equal(mockLocalStorage.getItem('nita_user_categories_user_1'), null);
    assert.equal(mockLocalStorage.getItem('nita_user_tombstones_user_1'), null);
    assert.equal(mockLocalStorage.getItem('nita_user_conflicts_user_1'), null);
    assert.equal(mockLocalStorage.getItem('nita_alert_settings_v2_user_user_1'), null);
    assert.equal(mockLocalStorage.getItem('nita_browser_notif_enabled_v1_user_user_1'), null);
    assert.equal(mockLocalStorage.getItem('nita_theme_user_user_1'), null);

    // Intact keys
    assert.equal(mockLocalStorage.getItem('nita_user_app_data_user_2'), '{"m":2}');
    assert.equal(mockLocalStorage.getItem('nita_guest_app_data_v1'), '{"g":1}');
    assert.equal(mockLocalStorage.getItem('nita_alert_settings_v2_guest'), '{}');

    const remainingQueue = JSON.parse(mockLocalStorage.getItem('nita_pending_sync_queue_v1') || '[]');
    assert.equal(remainingQueue.length, 1);
    assert.equal(remainingQueue[0].userId, 'user_2');
  });

  test('2. deleteUserFirestoreData deletes months, categories, and finally root user profile', async () => {
    const ops: string[] = [];
    await deleteUserFirestoreData('u_abc', {
      listAndDeleteCollection: async (colPath) => {
        ops.push(`deleteCol:${colPath}`);
      },
      deleteProfileDoc: async (uid) => {
        ops.push(`deleteDoc:users/${uid}`);
      },
    });

    assert.deepEqual(ops, [
      'deleteCol:users/u_abc/months',
      'deleteCol:users/u_abc/categories',
      'deleteDoc:users/u_abc',
    ]);
  });

  test('3. reauthenticateAndDeleteAccount aborts before deleting data when offline or wrong password', async () => {
    const offlineCalls: string[] = [];
    const user = makeMockUser();

    // Offline
    await assert.rejects(
      () =>
        reauthenticateAndDeleteAccount({
          password: 'secret-password-123',
          language: 'es',
          deps: {
            isOnlineFn: () => false,
            getCurrentUser: () => user,
            deleteFirestoreDataFn: async () => {
              offlineCalls.push('firestore');
            },
            deleteAuthUserFn: async () => {
              offlineCalls.push('auth');
            },
            clearLocalDataFn: () => {
              offlineCalls.push('local');
            },
          },
        }),
      /conexión/i
    );
    assert.deepEqual(offlineCalls, []);

    // Wrong password
    const wrongPasswordCalls: string[] = [];
    await assert.rejects(
      () =>
        reauthenticateAndDeleteAccount({
          password: 'wrong-password',
          language: 'es',
          deps: {
            isOnlineFn: () => true,
            getCurrentUser: () => user,
            reauthWithPasswordFn: async () => {
              wrongPasswordCalls.push('reauth_attempt');
              throw { code: 'auth/wrong-password' };
            },
            deleteFirestoreDataFn: async () => {
              wrongPasswordCalls.push('firestore');
            },
            deleteAuthUserFn: async () => {
              wrongPasswordCalls.push('auth');
            },
            clearLocalDataFn: () => {
              wrongPasswordCalls.push('local');
            },
          },
        }),
      /incorrecta/i
    );
    assert.deepEqual(wrongPasswordCalls, ['reauth_attempt']);
  });

  test('4. reauthenticateAndDeleteAccount executes strict order for password and Google accounts', async () => {
    const passwordOrder: string[] = [];
    const pwdUser = makeMockUser({ uid: 'u_pwd' });

    await reauthenticateAndDeleteAccount({
      password: 'ValidPassword123!',
      language: 'es',
      deps: {
        isOnlineFn: () => true,
        getCurrentUser: () => pwdUser,
        reauthWithPasswordFn: async () => {
          passwordOrder.push('1:reauth_password');
        },
        deleteFirestoreDataFn: async (uid) => {
          passwordOrder.push(`2:firestore:${uid}`);
        },
        deleteAuthUserFn: async (u) => {
          passwordOrder.push(`3:auth:${u.uid}`);
        },
        clearLocalDataFn: (uid) => {
          passwordOrder.push(`4:local:${uid}`);
        },
      },
    });
    assert.deepEqual(passwordOrder, [
      '1:reauth_password',
      '2:firestore:u_pwd',
      '3:auth:u_pwd',
      '4:local:u_pwd',
    ]);

    const googleOrder: string[] = [];
    const googleUser = makeMockUser({
      uid: 'u_google',
      email: 'g@gmail.com',
      providerData: [
        {
          providerId: 'google.com',
          uid: 'g123',
          displayName: 'G User',
          email: 'g@gmail.com',
          phoneNumber: null,
          photoURL: null,
        },
      ],
    });

    await reauthenticateAndDeleteAccount({
      language: 'en',
      deps: {
        isOnlineFn: () => true,
        getCurrentUser: () => googleUser,
        reauthWithGoogleFn: async () => {
          googleOrder.push('1:reauth_google');
        },
        deleteFirestoreDataFn: async (uid) => {
          googleOrder.push(`2:firestore:${uid}`);
        },
        deleteAuthUserFn: async (u) => {
          googleOrder.push(`3:auth:${u.uid}`);
        },
        clearLocalDataFn: (uid) => {
          googleOrder.push(`4:local:${uid}`);
        },
      },
    });
    assert.deepEqual(googleOrder, [
      '1:reauth_google',
      '2:firestore:u_google',
      '3:auth:u_google',
      '4:local:u_google',
    ]);
  });

  test('5. Provides all 7 localized copy sets and firestore.rules enforces owner-only delete', () => {
    for (const lang of ['es', 'ca', 'en', 'pt', 'fr', 'it', 'de']) {
      const copy = getDeleteAccountCopy(lang);
      assert.ok(copy.openBtn.length > 0, `Missing openBtn for ${lang}`);
      assert.ok(copy.confirmKeyword.length > 0, `Missing confirmKeyword for ${lang}`);
      assert.ok(copy.itemsList.length === 3, `Expected 3 items in itemsList for ${lang}`);
    }

    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
    assert.ok(rules.includes('allow delete: if isAuthorizedOwner(userId);'));
    assert.ok(
      rules.includes("allow delete: if docId in ['global', 'extraIncomes'] && isAuthorizedOwner(userId);")
    );
    assert.ok(
      rules.includes('allow delete: if isValidMonthKey(monthKey) && isAuthorizedOwner(userId);')
    );
    assert.equal(rules.includes('allow delete: if true'), false);
  });
});
