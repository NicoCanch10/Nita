import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Auth } from 'firebase/auth';
import type { MonthData } from '../src/types/budget';
import {
  parsePasswordResetLinkParams,
  buildCleanUrlWithoutResetParams,
} from '../src/utils/authResetUrl';
import {
  collectChangedMonthKeys,
  parseMonthKeyParts,
} from '../src/utils/monthCategorySync';
import {
  AUTH_MESSAGES_MAP,
  normalizeAuthLanguage,
  getAuthMessages,
  type SupportedAuthLanguage,
} from '../src/utils/authMessages';
import {
  validateUsernameFormat,
  validateRecoveryEmailFormat,
  validatePasswordFormat,
  mapAuthBackendError,
  signInUserAccount,
  requestPasswordReset,
  confirmPasswordResetWithCode,
} from '../src/services/authAccountService';
import {
  formatGoogleAuthError,
  evaluateAuthUserSession,
} from '../src/context/AuthContext';
import {
  ES_TRANSLATIONS,
  CA_TRANSLATIONS,
  EN_TRANSLATIONS,
  PT_TRANSLATIONS,
  FR_TRANSLATIONS,
  IT_TRANSLATIONS,
  DE_TRANSLATIONS,
} from '../src/utils/translations';

const SUPPORTED_LANGUAGES: SupportedAuthLanguage[] = ['es', 'ca', 'en', 'pt', 'fr', 'it', 'de'];

test('Punto 2.1: Detecta parámetros ?mode=resetPassword&oobCode=... y limpia la URL sin perder otros parámetros', () => {
  const valid = parsePasswordResetLinkParams('?mode=resetPassword&oobCode=ABC123xyz&lang=en');
  assert.deepEqual(valid, { mode: 'resetPassword', oobCode: 'ABC123xyz' });

  assert.equal(parsePasswordResetLinkParams(''), null);
  assert.equal(parsePasswordResetLinkParams('?mode=verifyEmail&oobCode=ABC123'), null);
  assert.equal(parsePasswordResetLinkParams('?mode=resetPassword&oobCode=   '), null);

  const cleaned = buildCleanUrlWithoutResetParams(
    'https://nita.app/?tab=jars&mode=resetPassword&oobCode=XYZ&apiKey=secret&continueUrl=https://nita.app&lang=es&keep=1#bottom'
  );
  assert.equal(cleaned, '/?tab=jars&keep=1#bottom');

  const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const authScreenSource = fs.readFileSync(path.resolve('src/components/AuthScreen.tsx'), 'utf8');

  const resetGateIdx = appSource.indexOf('if (hasPendingResetLink)');
  const unauthGateIdx = appSource.indexOf('if (!user && !isGuestMode)');
  assert.ok(resetGateIdx !== -1 && unauthGateIdx !== -1 && resetGateIdx < unauthGateIdx,
    'AppShell debe priorizar hasPendingResetLink incluso con sesión activa o modo invitado'
  );
  assert.ok(appSource.includes('hasActiveSession={Boolean(user || isGuestMode)}'));
  assert.ok(appSource.includes('onExitResetFlow='));
  assert.ok(authScreenSource.includes('t.authBackToAppBtn'));
});

test('Punto 2.2: Detecta meses modificados en mutaciones globales y sincroniza meses afectados (con debounce en color)', () => {
  const baseMonth: MonthData = {
    income: 100000,
    savingsRate: 10,
    extraDaysPosition: 'end',
    categories: [{ id: 'food', label: 'Comida', color: '#22c55e' }],
    fixedExpenses: [],
    variableExpenses: [],
    extraIncomes: [],
  };

  const unchangedMonth: MonthData = {
    ...baseMonth,
    income: 50000,
  };

  const changedMonth: MonthData = {
    ...baseMonth,
    categories: [...baseMonth.categories, { id: 'pets', label: 'Mascotas', color: '#3b82f6' }],
  };

  const prevMap: Record<string, MonthData> = {
    '2026-01': baseMonth,
    '2026-02': unchangedMonth,
  };
  const nextMap: Record<string, MonthData> = {
    '2026-01': changedMonth,
    '2026-02': unchangedMonth,
    '2026-03': { ...baseMonth },
  };

  const changedKeys = collectChangedMonthKeys(prevMap, nextMap);
  assert.deepEqual(changedKeys, ['2026-01', '2026-03']);

  assert.deepEqual(parseMonthKeyParts('2026-01'), { year: 2026, month: 0 });
  assert.deepEqual(parseMonthKeyParts('2026-12'), { year: 2026, month: 11 });
  assert.equal(parseMonthKeyParts('2026-00'), null);
  assert.equal(parseMonthKeyParts('2026-13'), null);
  assert.equal(parseMonthKeyParts('invalid'), null);

  const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.ok(appSource.includes('syncModifiedMonthsToFirestore'));
  assert.ok(appSource.includes('colorSyncDebounceTimerRef'));
  assert.ok(appSource.includes('800'));
  assert.ok(appSource.includes('collectChangedMonthKeys(prevMap, nextMap)'));
});

test('Punto 2.3: firestore.rules valida 100% de listas cortas (<=7) y punto medio en los 4 validadores con cortocircuitos', () => {
  const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');

  for (const fnName of [
    'areValidCategorySamples',
    'areValidFixedSamples',
    'areValidDatedSamples',
    'areValidExtraIncomeSamples',
  ]) {
    const fnMatch = rules.match(new RegExp(`function ${fnName}\\(l\\)\\s*\\{([\\s\\S]*?)\\n\\s*\\}`));
    assert.ok(fnMatch && fnMatch[1], `Debe existir ${fnName}`);
    const body = fnMatch[1];
    assert.ok(body.includes('let mid = int(l.size() / 2);'), `${fnName} debe calcular mid`);
    assert.ok(body.includes('[2]') && body.includes('[3]') && body.includes('[4]') && body.includes('[5]'),
      `${fnName} debe cubrir índices 2, 3, 4 y 5 para 100% de validación en listas <= 7`
    );
    assert.ok(body.includes('[mid]'), `${fnName} debe validar índice mid`);
  }

  assert.ok(rules.includes('cats[6]') && rules.includes('cats[15]') && rules.includes('cats[75]'),
    'areValidCategories debe incluir puntos de muestreo adicionales hasta 100 elementos'
  );
  assert.ok(rules.includes('m.size() == 0'), 'isValidJarAdjustmentsMap debe cortocircuitar mapas vacíos');
});

test('Punto 2.4: Traducción completa de errores de autenticación y títulos de frascos en los 7 idiomas', async () => {
  const esKeys = Object.keys(AUTH_MESSAGES_MAP.es).sort();
  for (const lang of SUPPORTED_LANGUAGES) {
    const table = AUTH_MESSAGES_MAP[lang];
    assert.deepEqual(Object.keys(table).sort(), esKeys, `Faltan claves en AUTH_MESSAGES_MAP.${lang}`);
    for (const [key, val] of Object.entries(table)) {
      assert.ok(typeof val === 'string' && val.trim().length > 0, `Valor vacío en ${lang}.${key}`);
    }
  }

  assert.equal(normalizeAuthLanguage('en-US'), 'en');
  assert.equal(normalizeAuthLanguage('pt_BR'), 'pt');
  assert.equal(normalizeAuthLanguage('ca-ES'), 'ca');
  assert.equal(normalizeAuthLanguage('unknown'), 'es');
  assert.equal(normalizeAuthLanguage(undefined), 'es');

  assert.equal(validateUsernameFormat('', 'en').error, getAuthMessages('en').usernameEmpty);
  assert.equal(validateUsernameFormat('ab', 'fr').error, getAuthMessages('fr').usernameTooShort);
  assert.equal(validateRecoveryEmailFormat('bad-email', 'de').error, getAuthMessages('de').emailInvalid);
  assert.equal(validatePasswordFormat('short', undefined, 'pt').error, getAuthMessages('pt').passwordTooShortTemplate.replace('{min}', '10'));

  const credErr = mapAuthBackendError({ code: 'auth/wrong-password' }, 'signin', 'it');
  assert.equal(credErr.message, getAuthMessages('it').errInvalidCredentials);

  const googleErr = formatGoogleAuthError({ code: 'auth/popup-blocked' }, 'en');
  assert.equal(googleErr, getAuthMessages('en').googlePopupBlocked);

  const sessionEval = await evaluateAuthUserSession(
    {
      uid: 'usr_legacy_123',
      email: null,
      displayName: 'LegacyUser',
      photoURL: null,
      getIdTokenResult: async () => ({ claims: {} }),
    },
    true,
    null,
    'en'
  );
  assert.equal(sessionEval.status, 'revoked_or_invalid');
  assert.equal(sessionEval.errorMessage, getAuthMessages('en').sessionMissingPermissions);

  // Flujo offline en idioma distinto al español
  const mockAuth = { languageCode: null } as unknown as Auth;
  await assert.rejects(
    () => signInUserAccount('usuario1', 'PassSeguro!2026', { authInstance: mockAuth, isOnlineFn: () => false, languageCode: 'en' }),
    (err: unknown) => err instanceof Error && err.message === getAuthMessages('en').offlineSignIn
  );
  await assert.rejects(
    () => requestPasswordReset('only_username', { authInstance: mockAuth, isOnlineFn: () => true, languageCode: 'fr' }),
    (err: unknown) => err instanceof Error && err.message === getAuthMessages('fr').resetUsernameEnteredNotEmail
  );
  await assert.rejects(
    () => confirmPasswordResetWithCode('', 'StrongPass!2026', { authInstance: mockAuth, isOnlineFn: () => true, languageCode: 'ca' }),
    (err: unknown) => err instanceof Error && err.message === getAuthMessages('ca').resetLinkInvalidOrIncomplete
  );

  // Verificar fallback localizado en App.tsx y clave authBackToAppBtn en los 7 diccionarios
  const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.equal(appSource.includes('`Frasco ${exceededJarNumber}`'), false, 'No debe quedar texto hardcoded Frasco N');
  assert.ok(appSource.includes('t.jarExtraDaysTitle') && appSource.includes('t.jarWeekPrefix'));

  for (const dict of [
    ES_TRANSLATIONS,
    CA_TRANSLATIONS,
    EN_TRANSLATIONS,
    PT_TRANSLATIONS,
    FR_TRANSLATIONS,
    IT_TRANSLATIONS,
    DE_TRANSLATIONS,
  ]) {
    assert.ok(typeof dict.authBackToAppBtn === 'string' && dict.authBackToAppBtn.trim().length > 0);
  }
});

test('Punto 2.5: PWA update es no destructivo en segundo plano y recarga limpiamente solo ante acción del usuario', () => {
  const hookSource = fs.readFileSync(path.resolve('src/hooks/usePWAUpdate.ts'), 'utf8');
  const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');

  assert.ok(hookSource.includes('userInitiatedUpdateRef'), 'Debe controlar controllerchange con userInitiatedUpdateRef');
  assert.ok(hookSource.includes("url.searchParams.delete('t')"), 'Debe limpiar parámetros ?t= en vez de inyectarlos');
  assert.equal(hookSource.includes("url.searchParams.set('t'"), false, 'No debe agregar ?t= al historial/URL');
  assert.equal(hookSource.includes('triggerAutoReload'), false, 'No debe recargar automáticamente ante onNeedReload');

  // applyUpdate debe hacer window.location.reload() sin borrar CacheStorage
  const applyMatch = hookSource.match(/const applyUpdate = useCallback\(async \(\) => \{([\s\S]*?)\n\s*\}, \[\]\);/);
  assert.ok(applyMatch && applyMatch[1], 'Debe existir applyUpdate');
  assert.equal(applyMatch[1].includes('clearAppCaches'), false, 'applyUpdate debe preservar caches offline de Workbox');
  assert.ok(hookSource.includes('window.location.reload()'));

  // forceCleanReload sigue disponible para limpieza manual de emergencia
  const forceMatch = hookSource.match(/const forceCleanReload = useCallback\(async \(\) => \{([\s\S]*?)\n\s*\}, \[\]\);/);
  assert.ok(forceMatch && forceMatch[1] && forceMatch[1].includes('clearAppCaches'));

  assert.ok(appSource.includes('data-testid="pwa-update-prompt"'));
  assert.ok(appSource.includes('t.newVersionAvailable') && appSource.includes('t.updateNowBtn'));
});
