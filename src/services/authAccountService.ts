import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  updatePassword,
  updateProfile,
  type Auth,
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
export const MAX_PASSWORD_LENGTH = 1024;
export const NITA_SYNTHETIC_EMAIL_DOMAIN = 'users.nita.app';

export interface AuthAccountDeps {
  authInstance?: Auth;
  ensurePersistence?: () => Promise<void>;
  isOnlineFn?: () => boolean;
  createUserFn?: (authInst: Auth, email: string, password: string) => Promise<{ user: User }>;
  signInFn?: (authInst: Auth, email: string, password: string) => Promise<{ user: User }>;
  updateProfileFn?: (user: User, profile: { displayName?: string | null }) => Promise<void>;
  reauthenticateFn?: (user: User, email: string, currentPassword: string) => Promise<void>;
  updatePasswordFn?: (user: User, newPassword: string) => Promise<void>;
}

export type AuthOperation = 'register' | 'signin' | 'change_password';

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

  // 4. Credenciales incorrectas en login o cambio de contraseña (antes de evaluar revocación por user-not-found)
  if (
    rawCode === 'auth/invalid-credential' ||
    rawCode === 'auth/wrong-password' ||
    rawCode === 'auth/invalid-login-credentials' ||
    (operation === 'signin' && rawCode === 'auth/user-not-found')
  ) {
    if (operation === 'change_password') {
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

  // 5. Sesión revocada / token expirado / usuario eliminado durante sesión activa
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

  // 6. Error de Custom Token inválido o expirado
  if (rawCode === 'auth/invalid-custom-token' || rawCode === 'auth/custom-token-mismatch') {
    return new AuthFlowError(
      'No se pudo validar la sesión segura con Firebase Authentication. Intenta iniciar sesión nuevamente.',
      { code: rawCode }
    );
  }

  // 7. Rate limit / protección contra abuso
  if (shortCode === 'resource-exhausted' || rawCode === 'auth/too-many-requests') {
    return new AuthFlowError(
      'Demasiados intentos en poco tiempo. Espera unos minutos antes de volver a intentarlo.',
      { code: rawCode || 'auth/too-many-requests' }
    );
  }

  // 8. Nombre de usuario ya existente
  if (shortCode === 'already-exists' || rawCode === 'auth/email-already-in-use') {
    return new AuthFlowError(
      'Ese nombre de usuario ya está en uso. Por favor, elige otro o inicia sesión.',
      { code: rawCode || 'auth/email-already-in-use' }
    );
  }

  // 9. Contraseña débil / correo sintético inválido
  if (rawCode === 'auth/weak-password') {
    return new AuthFlowError('La contraseña debe tener al menos 6 caracteres.', { code: rawCode });
  }
  if (rawCode === 'auth/invalid-email') {
    return new AuthFlowError('El nombre de usuario ingresado no es válido.', { code: rawCode });
  }

  // 10. Unauthenticated heredado
  if (shortCode === 'unauthenticated') {
    if (operation === 'change_password') {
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

  // 11. Precondición fallida
  if (shortCode === 'failed-precondition') {
    return new AuthFlowError(
      'No fue posible completar la autenticación por una inconsistencia de seguridad en la cuenta. Intenta nuevamente o contacta soporte.',
      { code: rawCode || 'functions/failed-precondition' }
    );
  }

  // 12. Permiso denegado
  if (shortCode === 'permission-denied') {
    return new AuthFlowError(
      'Esta operación solo está disponible para cuentas autenticadas con usuario y contraseña de NITA.',
      { code: rawCode || 'functions/permission-denied' }
    );
  }

  // 13. Argumentos inválidos
  if (shortCode === 'invalid-argument') {
    return new AuthFlowError(
      sanitizeSafeValidationMessage(rawMessage, 'Los datos ingresados no son válidos.'),
      { code: rawCode || 'functions/invalid-argument' }
    );
  }

  // 14. Conflicto transaccional / abortado
  if (shortCode === 'aborted') {
    return new AuthFlowError(
      'La operación fue interrumpida por un cambio simultáneo en la cuenta. Intenta nuevamente.',
      { code: rawCode || 'functions/aborted' }
    );
  }

  // 15. Genérico seguro (nunca exponer detalles internos)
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
 * Validates password format:
 * - 6 to 1024 characters
 */
export function validatePasswordFormat(password: string): { valid: boolean; error?: string } {
  if (typeof password !== 'string' || !password) {
    return { valid: false, error: 'Por favor, ingresa una contraseña.' };
  }
  if (password.length < 6) {
    return { valid: false, error: 'La contraseña debe tener al menos 6 caracteres.' };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { valid: false, error: 'La contraseña excede la longitud máxima permitida.' };
  }
  return { valid: true };
}

async function ensureTargetPersistence(deps?: AuthAccountDeps): Promise<void> {
  if (deps?.ensurePersistence) {
    await deps.ensurePersistence().catch(() => {});
  } else if (!deps?.authInstance) {
    await ensureAuthPersistence().catch(() => {});
  }
}

/**
 * Registers a new user with username and password using native Firebase Authentication (Email/Password),
 * mapping username deterministically to `<usernameLower>@users.nita.app` without requiring Cloud Functions.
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

  const passwordCheck = validatePasswordFormat(password);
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
  const syntheticEmail = usernameToSyntheticEmail(cleanUsername);
  const targetAuth = deps?.authInstance || auth;
  await ensureTargetPersistence(deps);

  let fbUser: User;
  try {
    const createFn = deps?.createUserFn || createUserWithEmailAndPassword;
    const credential = await createFn(targetAuth, syntheticEmail, password);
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

  setSyncSessionValidationState(fbUser.uid, true);

  const userData: CachedUserData = {
    uid: fbUser.uid,
    displayName: cleanUsername,
    email: null,
    photoURL: null,
    providerId: 'password',
    providerData: [
      { providerId: 'password', displayName: cleanUsername, email: null, photoURL: null },
    ],
    isOfflineSession: false,
  };

  saveActiveSession(userData);
  return userData;
}

/**
 * Signs in an existing user with username and password using native Firebase Authentication (Email/Password).
 */
export async function signInUserAccount(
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

  const cleanUsername = username.trim();
  const syntheticEmail = usernameToSyntheticEmail(cleanUsername);
  const targetAuth = deps?.authInstance || auth;
  await ensureTargetPersistence(deps);

  let fbUser: User;
  try {
    const signInFn = deps?.signInFn || signInWithEmailAndPassword;
    const credential = await signInFn(targetAuth, syntheticEmail, password);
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
    (typeof fbUser.displayName === 'string' && fbUser.displayName.trim()) || cleanUsername;

  setSyncSessionValidationState(fbUser.uid, true);

  const userData: CachedUserData = {
    uid: fbUser.uid,
    displayName: finalDisplayName,
    email: isSyntheticNitaEmail(fbUser.email) ? null : fbUser.email ?? null,
    photoURL: null,
    providerId: 'password',
    providerData: [
      {
        providerId: 'password',
        displayName: finalDisplayName,
        email: isSyntheticNitaEmail(fbUser.email) ? null : fbUser.email ?? null,
        photoURL: null,
      },
    ],
    isOfflineSession: false,
  };

  saveActiveSession(userData);
  return userData;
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

  const newPassCheck = validatePasswordFormat(newPassword);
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

  const existingSession = getActiveSession();
  const fallbackName =
    (existingSession?.uid === currentUser.uid && existingSession.displayName) ||
    currentUser.displayName ||
    '';
  const emailForReauth =
    (typeof currentUser.email === 'string' && currentUser.email.trim()) ||
    (fallbackName ? usernameToSyntheticEmail(fallbackName) : '');

  if (!emailForReauth) {
    throw new AuthFlowError('Tu sesión actual no tiene credenciales válidas para esta operación. Vuelve a iniciar sesión.', {
      code: 'auth/user-token-expired',
      isSessionRevoked: true,
    });
  }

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
