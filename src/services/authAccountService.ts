import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updatePassword,
  updateProfile,
  validatePassword,
  verifyBeforeUpdateEmail,
  verifyPasswordResetCode,
  type Auth,
  type PasswordValidationStatus,
  type User,
} from 'firebase/auth';
import {
  auth,
  ensureAuthPersistence,
} from '../lib/firebase';
import {
  setSyncSessionValidationState,
} from '../lib/syncSessionGate';
import type { CachedUserData } from '../context/AuthContext';

export const ACTIVE_SESSION_KEY = 'nita_active_user_session';
const LEGACY_LOCAL_ACCOUNTS_KEY = 'nita_registered_accounts';
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 1024;
export const MAX_EMAIL_LENGTH = 254;
export const NITA_SYNTHETIC_EMAIL_DOMAIN = 'users.nita.app';

export interface AuthAccountDeps {
  authInstance?: Auth;
  recoveryEmail?: string;
  languageCode?: string;
  ensurePersistence?: () => Promise<void>;
  isOnlineFn?: () => boolean;
  createUserFn?: (authInst: Auth, email: string, password: string) => Promise<{ user: User }>;
  signInFn?: (authInst: Auth, email: string, password: string) => Promise<{ user: User }>;
  updateProfileFn?: (user: User, profile: { displayName?: string | null }) => Promise<void>;
  reauthenticateFn?: (user: User, email: string, currentPassword: string) => Promise<void>;
  updatePasswordFn?: (user: User, newPassword: string) => Promise<void>;
  sendPasswordResetFn?: (authInst: Auth, email: string) => Promise<void>;
  sendEmailVerificationFn?: (user: User) => Promise<void>;
  verifyBeforeUpdateEmailFn?: (user: User, newEmail: string) => Promise<void>;
  verifyPasswordResetCodeFn?: (authInst: Auth, oobCode: string) => Promise<string>;
  confirmPasswordResetFn?: (authInst: Auth, oobCode: string, newPassword: string) => Promise<void>;
  validatePasswordFn?: (authInst: Auth, password: string) => Promise<PasswordValidationStatus>;
}

export type AuthOperation =
  | 'register'
  | 'signin'
  | 'change_password'
  | 'reset_password'
  | 'link_recovery_email'
  | 'verify_email';

export class AuthFlowError extends Error {
  readonly code: string;
  readonly isSessionRevoked: boolean;
  readonly isOfflineOrNetwork: boolean;
  readonly requiresReauth: boolean;

  constructor(
    message: string,
    options?: {
      code?: string;
      isSessionRevoked?: boolean;
      isOfflineOrNetwork?: boolean;
      requiresReauth?: boolean;
    }
  ) {
    super(message);
    this.name = 'AuthFlowError';
    this.code = options?.code || 'auth/unknown';
    this.isSessionRevoked = Boolean(options?.isSessionRevoked);
    this.isOfflineOrNetwork = Boolean(options?.isOfflineOrNetwork);
    this.requiresReauth = Boolean(options?.requiresReauth);
  }
}

export function usernameToSyntheticEmail(username: string): string {
  const cleanLower = typeof username === 'string' ? username.trim().toLowerCase() : '';
  return `${cleanLower}@${NITA_SYNTHETIC_EMAIL_DOMAIN}`;
}

export function isSyntheticNitaEmail(email: string | null | undefined): boolean {
  if (typeof email !== 'string') return false;
  return email.trim().toLowerCase().endsWith(`@${NITA_SYNTHETIC_EMAIL_DOMAIN}`);
}

export function stripSyntheticEmailUsername(email: string | null | undefined): string | null {
  if (!isSyntheticNitaEmail(email)) return null;
  const trimmed = email!.trim();
  const atIndex = trimmed.lastIndexOf('@');
  if (atIndex <= 0) return null;
  return trimmed.slice(0, atIndex);
}

export function isRequiresRecentLoginError(err: unknown): boolean {
  if (err instanceof AuthFlowError && err.requiresReauth) {
    return true;
  }
  const code = normalizeErrorCode((err as { code?: unknown })?.code);
  return code === 'auth/requires-recent-login';
}

export function isSessionRevokedError(err: unknown): boolean {
  if (err instanceof AuthFlowError) {
    return err.isSessionRevoked;
  }
  const code = normalizeErrorCode((err as { code?: unknown })?.code);
  return (
    code === 'auth/user-token-expired' ||
    code === 'auth/id-token-revoked' ||
    code === 'auth/user-disabled' ||
    code === 'auth/invalid-user-token' ||
    code === 'auth/user-not-found'
  );
}

function normalizeErrorCode(rawCode: unknown): string {
  if (typeof rawCode !== 'string') return '';
  return rawCode.trim().toLowerCase();
}

function isDeviceOffline(deps?: AuthAccountDeps): boolean {
  if (deps?.isOnlineFn) {
    return !deps.isOnlineFn();
  }
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function isValidPositiveEpoch(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 1;
}

function sanitizeSafeValidationMessage(rawMessage: string, fallback: string): string {
  const lowered = rawMessage.toLowerCase();
  const forbiddenFragments = ['hash', 'salt', 'pepper', 'scrypt', 'customtoken', 'token', 'stack', 'firestore'];
  if (forbiddenFragments.some((f) => lowered.includes(f))) {
    return fallback;
  }
  return rawMessage.trim() || fallback;
}

function applyAuthLanguageCode(targetAuth: Auth, languageCode?: string): void {
  if (!languageCode || typeof languageCode !== 'string') return;
  try {
    (targetAuth as { languageCode?: string | null }).languageCode = languageCode.trim().slice(0, 10);
  } catch {
    // Ignore read-only auth mocks
  }
}

/**
 * Mapea errores de Firebase Auth (y códigos heredados de backend) a mensajes claros en español
 * sin exponer hashes, salts, tokens ni detalles internos.
 */
export function mapAuthBackendError(err: unknown, operation: AuthOperation): AuthFlowError {
  if (err instanceof AuthFlowError) {
    return err;
  }

  const rawCode = normalizeErrorCode((err as { code?: unknown })?.code);
  const shortCode = rawCode.replace(/^functions\//, '');
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const loweredMessage = rawMessage.toLowerCase();

  // 1. Errores de red / sin conexión
  if (
    rawCode === 'auth/network-request-failed' ||
    shortCode === 'unavailable' ||
    shortCode === 'deadline-exceeded' ||
    loweredMessage.includes('network-request-failed') ||
    loweredMessage.includes('failed to fetch') ||
    loweredMessage.includes('networkerror') ||
    loweredMessage.includes('offline')
  ) {
    return new AuthFlowError(
      'No pudimos conectarnos con el servidor de NITA. Verifica tu conexión a internet e intenta nuevamente.',
      { code: rawCode || 'auth/network-request-failed', isOfflineOrNetwork: true }
    );
  }

  // 2. Verificación anti-bots / Firebase App Check / reCAPTCHA
  if (
    rawCode.startsWith('appcheck/') ||
    rawCode.includes('captcha') ||
    rawCode.includes('recaptcha') ||
    loweredMessage.includes('app check') ||
    loweredMessage.includes('recaptcha')
  ) {
    return new AuthFlowError(
      'No pudimos completar la verificación de seguridad del navegador. Actualiza la página, comprueba que la conexión no esté bloqueando reCAPTCHA e intenta nuevamente. Si el problema continúa, contacta al soporte de NITA.',
      { code: rawCode || 'auth/captcha-check-failed' }
    );
  }

  // 2. Proveedor Email/Password no habilitado en Firebase Console
  if (rawCode === 'auth/operation-not-allowed') {
    return new AuthFlowError(
      'El inicio de sesión con usuario y contraseña no está habilitado todavía en Firebase Authentication. Activa "Correo electrónico / contraseña" en la consola de Firebase.',
      { code: rawCode }
    );
  }

  // 3. Solicitud de reautenticación reciente
  if (rawCode === 'auth/requires-recent-login') {
    return new AuthFlowError(
      'Por tu seguridad, esta acción requiere que confirmes tu identidad recientemente. Vuelve a autenticarte e intenta nuevamente; tus datos locales permanecen intactos.',
      { code: rawCode, isSessionRevoked: false, requiresReauth: true }
    );
  }

  // 4. Código de recuperación expirado o inválido
  if (rawCode === 'auth/expired-action-code' || rawCode === 'auth/invalid-action-code') {
    return new AuthFlowError(
      'El enlace de recuperación venció o ya fue utilizado. Solicita un nuevo correo de recuperación.',
      { code: rawCode, isSessionRevoked: false }
    );
  }

  // 5. Credenciales incorrectas en login, cambio de contraseña o vinculación de correo
  if (
    rawCode === 'auth/invalid-credential' ||
    rawCode === 'auth/wrong-password' ||
    rawCode === 'auth/invalid-login-credentials' ||
    (operation === 'signin' && rawCode === 'auth/user-not-found')
  ) {
    if (operation === 'change_password' || operation === 'link_recovery_email') {
      return new AuthFlowError('La contraseña actual ingresada es incorrecta.', {
        code: rawCode,
        isSessionRevoked: false,
      });
    }
    return new AuthFlowError('Usuario o contraseña incorrectos.', {
      code: rawCode,
      isSessionRevoked: false,
    });
  }

  // 6. Sesión revocada / token expirado / usuario eliminado durante sesión activa
  if (
    rawCode === 'auth/user-token-expired' ||
    rawCode === 'auth/id-token-revoked' ||
    rawCode === 'auth/user-disabled' ||
    rawCode === 'auth/invalid-user-token' ||
    rawCode === 'auth/user-not-found'
  ) {
    return new AuthFlowError(
      'Tu sesión expiró o fue revocada (ya no es válida). Por favor, vuelve a iniciar sesión.',
      { code: rawCode, isSessionRevoked: true }
    );
  }

  // 7. Error de Custom Token inválido o expirado
  if (rawCode === 'auth/invalid-custom-token' || rawCode === 'auth/custom-token-mismatch') {
    return new AuthFlowError(
      'No se pudo validar la sesión segura con Firebase Authentication. Intenta iniciar sesión nuevamente.',
      { code: rawCode }
    );
  }

  // 8. Rate limit / protección contra abuso
  if (shortCode === 'resource-exhausted' || rawCode === 'auth/too-many-requests') {
    return new AuthFlowError(
      'Demasiados intentos en poco tiempo. Espera unos minutos antes de volver a intentarlo.',
      { code: rawCode || 'auth/too-many-requests' }
    );
  }

  // 9. Nombre de usuario o correo ya existente
  if (shortCode === 'already-exists' || rawCode === 'auth/email-already-in-use') {
    if (operation === 'link_recovery_email') {
      return new AuthFlowError(
        'Ese correo ya está asociado a otra cuenta en NITA o Google. Utiliza otro correo personal.',
        { code: rawCode || 'auth/email-already-in-use' }
      );
    }
    return new AuthFlowError(
      'Ese nombre de usuario o correo ya está en uso. Por favor, elige otro o inicia sesión.',
      { code: rawCode || 'auth/email-already-in-use' }
    );
  }

  // 10. Contraseña débil / incumplimiento de política de seguridad / identificador inválido
  if (rawCode === 'auth/weak-password' || rawCode === 'auth/password-does-not-meet-requirements') {
    return new AuthFlowError(
      'La contraseña no cumple con la política de seguridad: usa al menos 10 caracteres combinando mayúsculas, minúsculas, números y un símbolo, sin claves comunes ni secuencias.',
      { code: rawCode }
    );
  }
  if (rawCode === 'auth/invalid-email') {
    if (operation === 'reset_password' || operation === 'link_recovery_email') {
      return new AuthFlowError('El correo electrónico ingresado no es válido.', { code: rawCode });
    }
    return new AuthFlowError('El nombre de usuario ingresado no es válido.', { code: rawCode });
  }

  // 11. Unauthenticated heredado
  if (shortCode === 'unauthenticated') {
    if (operation === 'change_password' || operation === 'link_recovery_email') {
      const looksRevoked =
        loweredMessage.includes('revocad') ||
        loweredMessage.includes('obsolet') ||
        loweredMessage.includes('época') ||
        loweredMessage.includes('epoca') ||
        loweredMessage.includes('vuelve a iniciar sesión') ||
        loweredMessage.includes('debes iniciar sesión');

      if (looksRevoked) {
        return new AuthFlowError(
          'Tu sesión actual fue revocada o expiró. Vuelve a iniciar sesión para continuar.',
          { code: rawCode || 'functions/unauthenticated', isSessionRevoked: true }
        );
      }

      return new AuthFlowError('La contraseña actual ingresada es incorrecta.', {
        code: rawCode || 'functions/unauthenticated',
      });
    }

    return new AuthFlowError('Usuario o contraseña incorrectos.', {
      code: rawCode || 'functions/unauthenticated',
    });
  }

  // 12. Precondición fallida
  if (shortCode === 'failed-precondition') {
    return new AuthFlowError(
      'No fue posible completar la autenticación por una inconsistencia de seguridad en la cuenta. Intenta nuevamente o contacta soporte.',
      { code: rawCode || 'functions/failed-precondition' }
    );
  }

  // 13. Permiso denegado
  if (shortCode === 'permission-denied') {
    return new AuthFlowError(
      'Esta operación solo está disponible para cuentas autenticadas con usuario y contraseña de NITA.',
      { code: rawCode || 'functions/permission-denied' }
    );
  }

  // 14. Argumentos inválidos
  if (shortCode === 'invalid-argument') {
    return new AuthFlowError(
      sanitizeSafeValidationMessage(rawMessage, 'Los datos ingresados no son válidos.'),
      { code: rawCode || 'functions/invalid-argument' }
    );
  }

  // 15. Conflicto transaccional / abortado
  if (shortCode === 'aborted') {
    return new AuthFlowError(
      'La operación fue interrumpida por un cambio simultáneo en la cuenta. Intenta nuevamente.',
      { code: rawCode || 'functions/aborted' }
    );
  }

  // 16. Genérico seguro (nunca exponer detalles internos)
  return new AuthFlowError('No se pudo completar la operación de autenticación. Intenta nuevamente.', {
    code: rawCode || 'auth/internal-error',
  });
}

/**
 * Validates username format:
 * - 3 to 25 characters
 * - Letters, numbers, underscores, dots, hyphens
 */
export function validateUsernameFormat(username: string): { valid: boolean; error?: string } {
  const trimmed = typeof username === 'string' ? username.trim() : '';
  if (!trimmed) {
    return { valid: false, error: 'Por favor, ingresa un nombre de usuario.' };
  }
  if (trimmed.length < 3) {
    return { valid: false, error: 'El nombre de usuario debe tener al menos 3 caracteres.' };
  }
  if (trimmed.length > 25) {
    return { valid: false, error: 'El nombre de usuario no puede tener más de 25 caracteres.' };
  }
  const validRegex = /^[a-zA-Z0-9_.-]+$/;
  if (!validRegex.test(trimmed)) {
    return {
      valid: false,
      error: 'El nombre de usuario solo puede contener letras, números, guiones y puntos.',
    };
  }
  return { valid: true };
}

/**
 * Validates a real recovery email address (rejects synthetic @users.nita.app emails).
 */
export function validateRecoveryEmailFormat(email: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!trimmed) {
    return { valid: false, error: 'Por favor, ingresa un correo electrónico.' };
  }
  if (trimmed.length > MAX_EMAIL_LENGTH) {
    return { valid: false, error: 'El correo electrónico excede la longitud máxima permitida.' };
  }
  if (isSyntheticNitaEmail(trimmed)) {
    return {
      valid: false,
      error: 'Ingresa un correo electrónico personal real para poder recibir enlaces de recuperación.',
    };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!emailRegex.test(trimmed)) {
    return { valid: false, error: 'El correo electrónico ingresado no es válido.' };
  }
  return { valid: true, normalized: trimmed };
}

export interface PasswordRequirementCheck {
  minLength: boolean;
  maxLength: boolean;
  hasLowercase: boolean;
  hasUppercase: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
  notTrivial: boolean;
  notContainsIdentifier: boolean;
}

const COMMON_WEAK_PASSWORD_BASES = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  '0123456789',
  '9876543210',
  'password',
  'passw0rd',
  'contrasena',
  'contraseña',
  'clave',
  'admin',
  'administrator',
  'administrador',
  'welcome',
  'bienvenido',
  'letmein',
  'qwerty',
  'qwertyuiop',
  'asdfgh',
  'asdfghjkl',
  'zxcvbn',
  'iloveyou',
  'changeme',
  'cambiar',
  'nita',
  'nitaapp',
  'abcdef',
  'abc123',
  'abc12345',
  '1q2w3e4r',
  '1qaz2wsx',
  'usuario',
  'default',
  'secreto',
  'secret',
  'test',
  'demo',
  'finanzas',
  'money',
  'dinero',
  'futbol',
  'football',
  'dragon',
  'master',
  'sunshine',
  'princess',
  'shadow',
]);

const KEYBOARD_WALK_SEGMENTS = [
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
  'poiuytrewq',
  'lkjhgfdsa',
  'mnbvcxz',
  '09876543210',
  '01234567890',
];

function normalizeLeetToLetters(input: string): string {
  return input
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/!/g, 'i')
    .replace(/[^a-z]/g, '');
}

function hasSequentialOrRepeatedPattern(password: string): boolean {
  if (/(.)\1{3,}/.test(password)) {
    return true;
  }

  const lower = password.toLowerCase();
  for (const walk of KEYBOARD_WALK_SEGMENTS) {
    for (let i = 0; i <= walk.length - 4; i++) {
      if (lower.includes(walk.slice(i, i + 4))) {
        return true;
      }
    }
  }

  for (let i = 0; i <= lower.length - 4; i++) {
    const slice = lower.slice(i, i + 4);
    if (!/^[a-z0-9]{4}$/.test(slice)) continue;
    const d1 = slice.charCodeAt(1) - slice.charCodeAt(0);
    const d2 = slice.charCodeAt(2) - slice.charCodeAt(1);
    const d3 = slice.charCodeAt(3) - slice.charCodeAt(2);
    if ((d1 === 1 && d2 === 1 && d3 === 1) || (d1 === -1 && d2 === -1 && d3 === -1)) {
      return true;
    }
  }

  return false;
}

function isTrivialOrCommonPassword(password: string): boolean {
  const lower = password.trim().toLowerCase();
  if (!lower) return true;

  if (COMMON_WEAK_PASSWORD_BASES.has(lower)) {
    return true;
  }

  const alphaOnly = lower.replace(/[^a-zñ]/g, '');
  if (alphaOnly.length > 0 && COMMON_WEAK_PASSWORD_BASES.has(alphaOnly)) {
    return true;
  }

  const withoutTrailingSuffix = lower.replace(/[0-9!@#$%^&*._+\-=?]+$/g, '');
  const leetAlpha = normalizeLeetToLetters(withoutTrailingSuffix || lower);
  if (leetAlpha.length > 0 && COMMON_WEAK_PASSWORD_BASES.has(leetAlpha)) {
    return true;
  }

  return hasSequentialOrRepeatedPattern(password);
}

export function evaluatePasswordStrength(
  password: string,
  context?: { username?: string; email?: string }
): PasswordRequirementCheck {
  const value = typeof password === 'string' ? password : '';
  const lower = value.toLowerCase();
  const cleanUser = typeof context?.username === 'string' ? context.username.trim().toLowerCase() : '';
  const cleanEmailLocal =
    typeof context?.email === 'string' && context.email.includes('@')
      ? context.email.trim().toLowerCase().split('@')[0]
      : '';

  const containsUsername = cleanUser.length >= 3 && lower.includes(cleanUser);
  const containsEmailLocal = cleanEmailLocal.length >= 3 && lower.includes(cleanEmailLocal);

  return {
    minLength: value.length >= MIN_PASSWORD_LENGTH,
    maxLength: value.length > 0 && value.length <= MAX_PASSWORD_LENGTH,
    hasLowercase: /[a-z]/.test(value),
    hasUppercase: /[A-Z]/.test(value),
    hasNumber: /[0-9]/.test(value),
    hasSymbol: /[^a-zA-Z0-9\s]/.test(value),
    notTrivial: value.length > 0 && !isTrivialOrCommonPassword(value),
    notContainsIdentifier: !containsUsername && !containsEmailLocal,
  };
}

/**
 * Validates new/updated password strength:
 * - 10 to 1024 characters
 * - At least 1 uppercase, 1 lowercase, 1 digit, and 1 symbol
 * - Rejects common/trivial passwords, sequences, repeats, and user identifier substrings
 */
export function validatePasswordFormat(
  password: string,
  context?: { username?: string; email?: string }
): { valid: boolean; error?: string; checks?: PasswordRequirementCheck } {
  if (typeof password !== 'string' || !password) {
    return { valid: false, error: 'Por favor, ingresa una contraseña.' };
  }
  const checks = evaluatePasswordStrength(password, context);

  if (!checks.maxLength) {
    return { valid: false, error: 'La contraseña excede la longitud máxima permitida.', checks };
  }
  if (!checks.minLength) {
    return {
      valid: false,
      error: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      checks,
    };
  }
  if (!checks.hasUppercase) {
    return { valid: false, error: 'La contraseña debe incluir al menos una letra mayúscula.', checks };
  }
  if (!checks.hasLowercase) {
    return { valid: false, error: 'La contraseña debe incluir al menos una letra minúscula.', checks };
  }
  if (!checks.hasNumber) {
    return { valid: false, error: 'La contraseña debe incluir al menos un número.', checks };
  }
  if (!checks.hasSymbol) {
    return {
      valid: false,
      error: 'La contraseña debe incluir al menos un símbolo (por ejemplo: ! @ # $ % & *).',
      checks,
    };
  }
  if (!checks.notContainsIdentifier) {
    return {
      valid: false,
      error: 'La contraseña no puede contener tu nombre de usuario ni tu correo electrónico.',
      checks,
    };
  }
  if (!checks.notTrivial) {
    return {
      valid: false,
      error: 'La contraseña es demasiado común o fácil de adivinar (evita claves frecuentes, secuencias como 1234 o caracteres repetidos).',
      checks,
    };
  }
  return { valid: true, checks };
}

async function enforceFirebasePasswordPolicy(
  targetAuth: Auth,
  password: string,
  deps?: AuthAccountDeps
): Promise<void> {
  const policyValidator =
    deps?.validatePasswordFn || (deps?.authInstance ? null : validatePassword);
  if (!policyValidator) return;

  let status: PasswordValidationStatus;
  try {
    status = await policyValidator(targetAuth, password);
  } catch {
    // Si falla la consulta de metadatos de política o se usa un Auth simulado,
    // Firebase Auth seguirá validando en el servidor al confirmar la operación.
    return;
  }

  if (!status || status.isValid) return;

  const missing: string[] = [];
  if (status.meetsMinPasswordLength === false) {
    const minLen = status.passwordPolicy?.customStrengthOptions?.minPasswordLength;
    missing.push(minLen ? `al menos ${minLen} caracteres` : 'el largo mínimo exigido');
  }
  if (status.meetsMaxPasswordLength === false) {
    missing.push('no superar el largo máximo');
  }
  if (status.containsUppercaseLetter === false) {
    missing.push('una letra mayúscula');
  }
  if (status.containsLowercaseLetter === false) {
    missing.push('una letra minúscula');
  }
  if (status.containsNumericCharacter === false) {
    missing.push('un número');
  }
  if (status.containsNonAlphanumericCharacter === false) {
    missing.push('un símbolo permitido');
  }

  const detail = missing.length > 0 ? `: requiere ${missing.join(', ')}` : '';
  throw new AuthFlowError(`La contraseña no cumple con la política de seguridad de la cuenta${detail}.`, {
    code: 'auth/password-does-not-meet-requirements',
  });
}

async function ensureTargetPersistence(deps?: AuthAccountDeps): Promise<void> {
  if (deps?.ensurePersistence) {
    await deps.ensurePersistence().catch(() => {});
  } else if (!deps?.authInstance) {
    await ensureAuthPersistence().catch(() => {});
  }
}

/**
 * Registers a new user with username and password using native Firebase Authentication (Email/Password).
 * If a real `recoveryEmail` is provided in `deps`, uses that real deliverable email so Firebase password
 * recovery and email verification work natively; otherwise falls back to `<usernameLower>@users.nita.app`.
 */
export async function registerUserAccount(
  username: string,
  password: string,
  deps?: AuthAccountDeps
): Promise<CachedUserData> {
  const usernameCheck = validateUsernameFormat(username);
  if (!usernameCheck.valid) {
    throw new AuthFlowError(usernameCheck.error || 'Nombre de usuario inválido.', {
      code: 'auth/invalid-email',
    });
  }

  const rawRecoveryEmail = typeof deps?.recoveryEmail === 'string' ? deps.recoveryEmail.trim() : '';
  let verifiedRecoveryFormatEmail: string | null = null;
  if (rawRecoveryEmail.length > 0) {
    const emailCheck = validateRecoveryEmailFormat(rawRecoveryEmail);
    if (!emailCheck.valid || !emailCheck.normalized) {
      throw new AuthFlowError(emailCheck.error || 'El correo de recuperación no es válido.', {
        code: 'auth/invalid-email',
      });
    }
    verifiedRecoveryFormatEmail = emailCheck.normalized;
  }

  const passwordCheck = validatePasswordFormat(password, {
    username,
    email: verifiedRecoveryFormatEmail || undefined,
  });
  if (!passwordCheck.valid) {
    throw new AuthFlowError(passwordCheck.error || 'Contraseña inválida.', {
      code: 'auth/weak-password',
    });
  }

  if (isDeviceOffline(deps)) {
    throw new AuthFlowError(
      'No hay conexión a internet. Conéctate para crear una cuenta o usa "Ingresar sin cuenta".',
      { code: 'auth/network-request-failed', isOfflineOrNetwork: true }
    );
  }

  const cleanUsername = username.trim();
  const authEmail = verifiedRecoveryFormatEmail || usernameToSyntheticEmail(cleanUsername);
  const targetAuth = deps?.authInstance || auth;
  applyAuthLanguageCode(targetAuth, deps?.languageCode);
  await enforceFirebasePasswordPolicy(targetAuth, password, deps);
  await ensureTargetPersistence(deps);

  let fbUser: User;
  try {
    const createFn = deps?.createUserFn || createUserWithEmailAndPassword;
    const credential = await createFn(targetAuth, authEmail, password);
    fbUser = credential.user;
  } catch (err) {
    throw mapAuthBackendError(err, 'register');
  }

  if (!fbUser || !fbUser.uid || fbUser.isAnonymous) {
    throw new AuthFlowError('No se pudo crear la cuenta en Firebase Authentication.', {
      code: 'auth/internal-error',
    });
  }

  try {
    const profileUpdater = deps?.updateProfileFn || updateProfile;
    await profileUpdater(fbUser, { displayName: cleanUsername });
  } catch {
    // No abortar registro si la actualización opcional de displayName falla por red transitoria
  }

  if (verifiedRecoveryFormatEmail) {
    try {
      const verifyFn = deps?.sendEmailVerificationFn || sendEmailVerification;
      await verifyFn(fbUser);
    } catch {
      // No abortar registro si el envío inicial de verificación falla; puede reenviarse en Ajustes
    }
  }

  setSyncSessionValidationState(fbUser.uid, true);

  const visibleEmail = verifiedRecoveryFormatEmail
    ? verifiedRecoveryFormatEmail
    : isSyntheticNitaEmail(fbUser.email)
      ? null
      : fbUser.email ?? null;

  const userData: CachedUserData = {
    uid: fbUser.uid,
    displayName: cleanUsername,
    email: visibleEmail,
    emailVerified: Boolean(fbUser.emailVerified),
    photoURL: null,
    providerId: 'password',
    providerData: [
      { providerId: 'password', displayName: cleanUsername, email: visibleEmail, photoURL: null },
    ],
    isOfflineSession: false,
  };

  saveActiveSession(userData);
  return userData;
}

/**
 * Signs in an existing user with either a username (`<username>@users.nita.app`)
 * or a linked recovery email address using native Firebase Authentication (Email/Password).
 */
export async function signInUserAccount(
  identifier: string,
  password: string,
  deps?: AuthAccountDeps
): Promise<CachedUserData> {
  const cleanIdentifier = typeof identifier === 'string' ? identifier.trim() : '';
  const isEmailLogin = cleanIdentifier.includes('@');

  let authEmail: string;
  let fallbackDisplayName: string;

  if (isEmailLogin) {
    const emailCheck = validateRecoveryEmailFormat(cleanIdentifier);
    if (!emailCheck.valid || !emailCheck.normalized) {
      throw new AuthFlowError(emailCheck.error || 'El correo electrónico ingresado no es válido.', {
        code: 'auth/invalid-email',
      });
    }
    authEmail = emailCheck.normalized;
    fallbackDisplayName = authEmail.split('@')[0] || 'Usuario';
  } else {
    const usernameCheck = validateUsernameFormat(cleanIdentifier);
    if (!usernameCheck.valid) {
      throw new AuthFlowError(usernameCheck.error || 'Nombre de usuario inválido.', {
        code: 'auth/invalid-email',
      });
    }
    authEmail = usernameToSyntheticEmail(cleanIdentifier);
    fallbackDisplayName = cleanIdentifier;
  }

  if (typeof password !== 'string' || !password) {
    throw new AuthFlowError('Por favor, ingresa tu contraseña.', {
      code: 'auth/invalid-credential',
    });
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new AuthFlowError('La contraseña excede la longitud máxima permitida.', {
      code: 'auth/invalid-credential',
    });
  }

  if (isDeviceOffline(deps)) {
    throw new AuthFlowError(
      'No hay conexión a internet. Conéctate para iniciar sesión o usa "Ingresar sin cuenta".',
      { code: 'auth/network-request-failed', isOfflineOrNetwork: true }
    );
  }

  const targetAuth = deps?.authInstance || auth;
  await ensureTargetPersistence(deps);

  let fbUser: User;
  try {
    const signInFn = deps?.signInFn || signInWithEmailAndPassword;
    const credential = await signInFn(targetAuth, authEmail, password);
    fbUser = credential.user;
  } catch (err) {
    throw mapAuthBackendError(err, 'signin');
  }

  if (!fbUser || !fbUser.uid || fbUser.isAnonymous) {
    throw new AuthFlowError('No se pudo validar la sesión en Firebase Authentication.', {
      code: 'auth/internal-error',
    });
  }

  const finalDisplayName =
    (typeof fbUser.displayName === 'string' && fbUser.displayName.trim()) || fallbackDisplayName;

  setSyncSessionValidationState(fbUser.uid, true);

  const visibleEmail = isSyntheticNitaEmail(fbUser.email) ? null : fbUser.email ?? null;

  const userData: CachedUserData = {
    uid: fbUser.uid,
    displayName: finalDisplayName,
    email: visibleEmail,
    emailVerified: Boolean(fbUser.emailVerified),
    photoURL: null,
    providerId: 'password',
    providerData: [
      {
        providerId: 'password',
        displayName: finalDisplayName,
        email: visibleEmail,
        photoURL: null,
      },
    ],
    isOfflineSession: false,
  };

  saveActiveSession(userData);
  return userData;
}

/**
 * Sends a Firebase password reset email to a real recovery email address.
 * Never exposes whether an email is registered (`auth/user-not-found` returns the same neutral message).
 */
export async function requestPasswordReset(
  identifier: string,
  deps?: AuthAccountDeps
): Promise<{ email: string; neutralMessage: string }> {
  const cleanIdentifier = typeof identifier === 'string' ? identifier.trim() : '';
  if (!cleanIdentifier) {
    throw new AuthFlowError('Ingresa el correo electrónico vinculado a tu cuenta.', {
      code: 'auth/invalid-email',
    });
  }

  if (!cleanIdentifier.includes('@')) {
    throw new AuthFlowError(
      'Ingresaste un nombre de usuario. Para recuperar tu contraseña debes ingresar el correo de recuperación vinculado a tu cuenta. Si tu cuenta solo tiene usuario y nunca vinculaste un correo en Ajustes, no es posible enviar un enlace por correo.',
      { code: 'auth/missing-recovery-email' }
    );
  }

  const emailCheck = validateRecoveryEmailFormat(cleanIdentifier);
  if (!emailCheck.valid || !emailCheck.normalized) {
    throw new AuthFlowError(emailCheck.error || 'El correo electrónico ingresado no es válido.', {
      code: 'auth/invalid-email',
    });
  }

  if (isDeviceOffline(deps)) {
    throw new AuthFlowError(
      'No hay conexión a internet. Conéctate para solicitar la recuperación de contraseña.',
      { code: 'auth/network-request-failed', isOfflineOrNetwork: true }
    );
  }

  const targetAuth = deps?.authInstance || auth;
  applyAuthLanguageCode(targetAuth, deps?.languageCode);

  const neutralMessage =
    'Si existe una cuenta asociada a ese correo electrónico, recibirás un enlace para restablecer tu contraseña en unos minutos. Revisa también tu carpeta de spam.';

  try {
    const resetFn = deps?.sendPasswordResetFn || sendPasswordResetEmail;
    await resetFn(targetAuth, emailCheck.normalized);
    return { email: emailCheck.normalized, neutralMessage };
  } catch (err) {
    const code = normalizeErrorCode((err as { code?: unknown })?.code);
    if (code === 'auth/user-not-found') {
      // Prevent account enumeration while preserving user experience
      return { email: emailCheck.normalized, neutralMessage };
    }
    throw mapAuthBackendError(err, 'reset_password');
  }
}

/**
 * Verifies a Firebase out-of-band password reset code (`oobCode`) if handled directly in-app.
 */
export async function verifyPasswordResetActionCode(
  oobCode: string,
  deps?: AuthAccountDeps
): Promise<string> {
  const cleanCode = typeof oobCode === 'string' ? oobCode.trim() : '';
  if (!cleanCode) {
    throw new AuthFlowError('El enlace de recuperación no es válido o está incompleto.', {
      code: 'auth/invalid-action-code',
    });
  }
  if (isDeviceOffline(deps)) {
    throw new AuthFlowError('No hay conexión a internet para validar el enlace de recuperación.', {
      code: 'auth/network-request-failed',
      isOfflineOrNetwork: true,
    });
  }

  const targetAuth = deps?.authInstance || auth;
  try {
    const verifyFn = deps?.verifyPasswordResetCodeFn || verifyPasswordResetCode;
    return await verifyFn(targetAuth, cleanCode);
  } catch (err) {
    throw mapAuthBackendError(err, 'reset_password');
  }
}

/**
 * Confirms a new password using a Firebase password reset `oobCode`.
 */
export async function confirmPasswordResetWithCode(
  oobCode: string,
  newPassword: string,
  deps?: AuthAccountDeps
): Promise<void> {
  const cleanCode = typeof oobCode === 'string' ? oobCode.trim() : '';
  if (!cleanCode) {
    throw new AuthFlowError('El enlace de recuperación no es válido o está incompleto.', {
      code: 'auth/invalid-action-code',
    });
  }

  const passCheck = validatePasswordFormat(newPassword);
  if (!passCheck.valid) {
    throw new AuthFlowError(passCheck.error || 'La nueva contraseña no es válida.', {
      code: 'auth/weak-password',
    });
  }

  if (isDeviceOffline(deps)) {
    throw new AuthFlowError('No hay conexión a internet para guardar la nueva contraseña.', {
      code: 'auth/network-request-failed',
      isOfflineOrNetwork: true,
    });
  }

  const targetAuth = deps?.authInstance || auth;
  await enforceFirebasePasswordPolicy(targetAuth, newPassword, deps);
  try {
    const confirmFn = deps?.confirmPasswordResetFn || confirmPasswordReset;
    await confirmFn(targetAuth, cleanCode, newPassword);
  } catch (err) {
    throw mapAuthBackendError(err, 'reset_password');
  }
}

/**
 * Links or updates a verified recovery email on the currently signed-in Email/Password user
 * via `reauthenticateWithCredential` + `verifyBeforeUpdateEmail`.
 */
export async function linkRecoveryEmail(
  currentPassword: string,
  recoveryEmail: string,
  deps?: AuthAccountDeps
): Promise<{ pendingEmail: string }> {
  const targetAuth = deps?.authInstance || auth;
  const currentUser = targetAuth.currentUser;

  if (!currentUser) {
    throw new AuthFlowError(
      'Debes iniciar sesión con una cuenta de usuario y contraseña NITA para vincular un correo de recuperación.',
      { code: 'auth/user-token-expired', isSessionRevoked: true }
    );
  }

  const hasPasswordProvider = Boolean(
    currentUser.providerData?.some((p) => p.providerId === 'password') ||
      isSyntheticNitaEmail(currentUser.email)
  );
  if (!hasPasswordProvider) {
    throw new AuthFlowError(
      'Esta operación solo está disponible para cuentas autenticadas con usuario y contraseña de NITA.',
      { code: 'functions/permission-denied', isSessionRevoked: false }
    );
  }

  if (typeof currentPassword !== 'string' || !currentPassword) {
    throw new AuthFlowError('Por favor, ingresa tu contraseña actual para confirmar tu identidad.', {
      code: 'auth/invalid-credential',
    });
  }
  if (currentPassword.length > MAX_PASSWORD_LENGTH) {
    throw new AuthFlowError('La contraseña actual excede la longitud máxima permitida.', {
      code: 'auth/invalid-credential',
    });
  }

  const emailCheck = validateRecoveryEmailFormat(recoveryEmail);
  if (!emailCheck.valid || !emailCheck.normalized) {
    throw new AuthFlowError(emailCheck.error || 'El correo electrónico ingresado no es válido.', {
      code: 'auth/invalid-email',
    });
  }

  if (isDeviceOffline(deps)) {
    throw new AuthFlowError(
      'No hay conexión a internet. Necesitas conexión para vincular un correo de recuperación.',
      { code: 'auth/network-request-failed', isOfflineOrNetwork: true }
    );
  }

  const existingSession = getActiveSession();
  const fallbackName =
    (existingSession?.uid === currentUser.uid && existingSession.displayName) ||
    currentUser.displayName ||
    '';
  const emailForReauth =
    (typeof currentUser.email === 'string' && currentUser.email.trim()) ||
    (fallbackName ? usernameToSyntheticEmail(fallbackName) : '');

  if (!emailForReauth) {
    throw new AuthFlowError(
      'Tu sesión actual no tiene credenciales válidas para esta operación. Vuelve a iniciar sesión.',
      { code: 'auth/user-token-expired', isSessionRevoked: true }
    );
  }

  applyAuthLanguageCode(targetAuth, deps?.languageCode);

  try {
    if (deps?.reauthenticateFn) {
      await deps.reauthenticateFn(currentUser, emailForReauth, currentPassword);
    } else {
      const cred = EmailAuthProvider.credential(emailForReauth, currentPassword);
      await reauthenticateWithCredential(currentUser, cred);
    }

    const updateEmailFn = deps?.verifyBeforeUpdateEmailFn || verifyBeforeUpdateEmail;
    await updateEmailFn(currentUser, emailCheck.normalized);
  } catch (err) {
    throw mapAuthBackendError(err, 'link_recovery_email');
  }

  return { pendingEmail: emailCheck.normalized };
}

/**
 * Resends verification email for a password user who already has a non-synthetic email that is not yet verified.
 */
export async function resendRecoveryVerificationEmail(deps?: AuthAccountDeps): Promise<void> {
  const targetAuth = deps?.authInstance || auth;
  const currentUser = targetAuth.currentUser;

  if (!currentUser) {
    throw new AuthFlowError('Debes iniciar sesión para reenviar el correo de verificación.', {
      code: 'auth/user-token-expired',
      isSessionRevoked: true,
    });
  }

  if (!currentUser.email || isSyntheticNitaEmail(currentUser.email)) {
    throw new AuthFlowError('Primero vincula un correo electrónico real de recuperación.', {
      code: 'auth/invalid-email',
    });
  }

  if (isDeviceOffline(deps)) {
    throw new AuthFlowError('No hay conexión a internet para reenviar la verificación.', {
      code: 'auth/network-request-failed',
      isOfflineOrNetwork: true,
    });
  }

  applyAuthLanguageCode(targetAuth, deps?.languageCode);

  try {
    const verifyFn = deps?.sendEmailVerificationFn || sendEmailVerification;
    await verifyFn(currentUser);
  } catch (err) {
    throw mapAuthBackendError(err, 'verify_email');
  }
}

/**
 * Changes password for the currently signed-in Email/Password user via native Firebase Authentication
 * (`reauthenticateWithCredential` + `updatePassword`), without requiring Cloud Functions.
 */
export async function changeUserPassword(
  currentPassword: string,
  newPassword: string,
  deps?: AuthAccountDeps
): Promise<{ uid: string }> {
  const targetAuth = deps?.authInstance || auth;
  const currentUser = targetAuth.currentUser;

  if (!currentUser) {
    throw new AuthFlowError('Debes iniciar sesión con una cuenta de usuario y contraseña NITA para cambiar tu clave.', {
      code: 'auth/user-token-expired',
      isSessionRevoked: true,
    });
  }

  const hasPasswordProvider = Boolean(
    currentUser.providerData?.some((p) => p.providerId === 'password') ||
      isSyntheticNitaEmail(currentUser.email)
  );
  if (!hasPasswordProvider) {
    throw new AuthFlowError('Esta operación solo está disponible para cuentas autenticadas con usuario y contraseña de NITA.', {
      code: 'functions/permission-denied',
      isSessionRevoked: false,
    });
  }

  if (typeof currentPassword !== 'string' || !currentPassword) {
    throw new AuthFlowError('Por favor, ingresa tu contraseña actual.', {
      code: 'auth/invalid-credential',
    });
  }
  if (currentPassword.length > MAX_PASSWORD_LENGTH) {
    throw new AuthFlowError('La contraseña actual excede la longitud máxima permitida.', {
      code: 'auth/invalid-credential',
    });
  }

  const existingSession = getActiveSession();
  const fallbackName =
    (existingSession?.uid === currentUser.uid && existingSession.displayName) ||
    currentUser.displayName ||
    '';

  const newPassCheck = validatePasswordFormat(newPassword, {
    username: fallbackName || undefined,
    email: isSyntheticNitaEmail(currentUser.email) ? undefined : currentUser.email || undefined,
  });
  if (!newPassCheck.valid) {
    throw new AuthFlowError(newPassCheck.error || 'La nueva contraseña no es válida.', {
      code: 'auth/weak-password',
    });
  }

  if (isDeviceOffline(deps)) {
    throw new AuthFlowError(
      'No hay conexión a internet. Necesitas conexión para cambiar tu contraseña.',
      { code: 'auth/network-request-failed', isOfflineOrNetwork: true }
    );
  }

  const emailForReauth =
    (typeof currentUser.email === 'string' && currentUser.email.trim()) ||
    (fallbackName ? usernameToSyntheticEmail(fallbackName) : '');

  if (!emailForReauth) {
    throw new AuthFlowError('Tu sesión actual no tiene credenciales válidas para esta operación. Vuelve a iniciar sesión.', {
      code: 'auth/user-token-expired',
      isSessionRevoked: true,
    });
  }

  await enforceFirebasePasswordPolicy(targetAuth, newPassword, deps);

  try {
    if (deps?.reauthenticateFn) {
      await deps.reauthenticateFn(currentUser, emailForReauth, currentPassword);
    } else {
      const cred = EmailAuthProvider.credential(emailForReauth, currentPassword);
      await reauthenticateWithCredential(currentUser, cred);
    }

    const updatePassFn = deps?.updatePasswordFn || updatePassword;
    await updatePassFn(currentUser, newPassword);

    if (typeof currentUser.getIdToken === 'function') {
      await currentUser.getIdToken(true).catch(() => {});
    }
  } catch (err) {
    throw mapAuthBackendError(err, 'change_password');
  }

  const displayName =
    (existingSession?.uid === currentUser.uid && existingSession.displayName) ||
    currentUser.displayName ||
    stripSyntheticEmailUsername(currentUser.email) ||
    'Usuario';

  const visibleEmail = isSyntheticNitaEmail(currentUser.email) ? null : currentUser.email ?? null;

  setSyncSessionValidationState(currentUser.uid, true);

  saveActiveSession({
    uid: currentUser.uid,
    displayName,
    email: visibleEmail,
    emailVerified: Boolean(currentUser.emailVerified),
    photoURL: null,
    providerId: 'password',
    providerData: [{ providerId: 'password', displayName, email: visibleEmail, photoURL: null }],
    isOfflineSession: false,
  });

  return {
    uid: currentUser.uid,
  };
}

/**
 * Saves non-sensitive active session metadata in localStorage (never passwords, salts, hashes, or tokens).
 */
export function saveActiveSession(user: CachedUserData | null): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(LEGACY_LOCAL_ACCOUNTS_KEY);

    if (user) {
      const safeEmail = isSyntheticNitaEmail(user.email) ? null : user.email ?? null;
      const safeMetadata: CachedUserData = {
        uid: user.uid,
        email: safeEmail,
        ...(typeof user.emailVerified === 'boolean' ? { emailVerified: user.emailVerified } : {}),
        displayName: user.displayName ?? null,
        photoURL: user.photoURL ?? null,
        providerId: user.providerId,
        ...(isValidPositiveEpoch(user.sessionEpoch) ? { sessionEpoch: user.sessionEpoch } : {}),
        providerData: user.providerData,
        isOfflineSession: false,
      };
      localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(safeMetadata));
      localStorage.setItem('nita_cached_user', JSON.stringify(safeMetadata));
      const choice = user.providerId === 'google.com' ? 'google' : 'password';
      localStorage.setItem('nita_auth_choice', choice);
    } else {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      localStorage.removeItem('nita_cached_user');
      localStorage.removeItem('nita_auth_choice');
    }
  } catch (e) {
    console.error('Error saving active session:', e);
  }
}

/**
 * Loads lightweight active session metadata from localStorage.
 * Note: This metadata alone does NOT grant authenticated access without a valid Firebase Auth `currentUser`.
 */
export function getActiveSession(): CachedUserData | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY) || localStorage.getItem('nita_cached_user');
    if (raw) {
      const data = JSON.parse(raw);
      if (data && typeof data.uid === 'string' && data.uid.trim() && data.displayName) {
        return data;
      }
    }
  } catch (e) {
    console.error('Error reading active session:', e);
  }
  return null;
}
