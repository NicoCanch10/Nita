import type { FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
  type AppCheck,
  type AppCheckOptions,
} from 'firebase/app-check';

export type RecaptchaProviderType = 'v3' | 'enterprise';

export interface AppCheckInitOptions {
  app: FirebaseApp;
  siteKey?: string | null;
  providerType?: string | null;
  debugToken?: string | null;
  isBrowser?: boolean;
  isEmulator?: boolean;
  hostname?: string;
  initFn?: typeof initializeAppCheck;
  createProviderFn?: (type: RecaptchaProviderType, siteKey: string) => AppCheckOptions['provider'];
}

export interface AppCheckStatus {
  initialized: boolean;
  configured: boolean;
  providerType: RecaptchaProviderType | null;
}

let cachedAppCheck: AppCheck | null = null;
let cachedStatus: AppCheckStatus = {
  initialized: false,
  configured: false,
  providerType: null,
};

export function normalizeRecaptchaProviderType(rawType?: string | null): RecaptchaProviderType {
  const clean = typeof rawType === 'string' ? rawType.trim().toLowerCase() : '';
  return clean === 'enterprise' ? 'enterprise' : 'v3';
}

export function resolveRecaptchaSiteKey(
  envSiteKey?: string | null,
  configSiteKey?: string | null
): string | null {
  const fromEnv = typeof envSiteKey === 'string' ? envSiteKey.trim() : '';
  if (fromEnv) return fromEnv;
  const fromConfig = typeof configSiteKey === 'string' ? configSiteKey.trim() : '';
  return fromConfig || null;
}

export function getAppCheckStatus(): AppCheckStatus {
  return { ...cachedStatus };
}

export function resetAppCheckForTests(): void {
  cachedAppCheck = null;
  cachedStatus = {
    initialized: false,
    configured: false,
    providerType: null,
  };
}

/**
 * Initializes Firebase App Check in browser environments when a reCAPTCHA v3 or Enterprise
 * site key is configured (`VITE_RECAPTCHA_SITE_KEY` or `firebase-applet-config.json#recaptchaSiteKey`).
 * Safe no-op in Node/SSR, emulators, or before the project site key is provisioned.
 */
export function initFirebaseAppCheck(options: AppCheckInitOptions): AppCheck | null {
  if (cachedAppCheck) {
    return cachedAppCheck;
  }

  const isBrowser = options.isBrowser ?? typeof window !== 'undefined';
  if (!isBrowser || options.isEmulator) {
    return null;
  }

  const cleanSiteKey = typeof options.siteKey === 'string' ? options.siteKey.trim() : '';
  if (!cleanSiteKey) {
    cachedStatus = {
      initialized: false,
      configured: false,
      providerType: null,
    };
    return null;
  }

  const providerType = normalizeRecaptchaProviderType(options.providerType);

  const hostname =
    options.hostname ??
    (typeof window !== 'undefined' && window.location ? window.location.hostname : '');
  const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1';
  const cleanDebugToken = typeof options.debugToken === 'string' ? options.debugToken.trim() : '';
  if (isLocalHost && cleanDebugToken && typeof self !== 'undefined') {
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN =
      cleanDebugToken === 'true' ? true : cleanDebugToken;
  }

  try {
    const provider: AppCheckOptions['provider'] = options.createProviderFn
      ? options.createProviderFn(providerType, cleanSiteKey)
      : providerType === 'enterprise'
        ? new ReCaptchaEnterpriseProvider(cleanSiteKey)
        : new ReCaptchaV3Provider(cleanSiteKey);

    const init = options.initFn ?? initializeAppCheck;
    cachedAppCheck = init(options.app, {
      provider,
      isTokenAutoRefreshEnabled: true,
    });
    cachedStatus = {
      initialized: true,
      configured: true,
      providerType,
    };
    return cachedAppCheck;
  } catch (err) {
    console.warn('[Firebase App Check] Initialization warning:', err);
    cachedStatus = {
      initialized: false,
      configured: true,
      providerType,
    };
    return null;
  }
}
