import { useState, useEffect, useCallback, useRef } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { getTranslations } from '../utils/languages';

type PWAUpdateMessageKey =
  | 'pwaUpdateReady'
  | 'pwaUpdateFound'
  | 'pwaUpToDate'
  | 'pwaUpdateCheckedOk'
  | 'pwaUpdatingProgress'
  | 'pwaClearingCache';

export function usePWAUpdate(language: string = 'es') {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [lastCheckMessageKey, setLastCheckMessageKey] = useState<PWAUpdateMessageKey | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const hasCheckedRef = useRef(false);
  const userInitiatedUpdateRef = useRef(false);
  const lastCheckMessage = lastCheckMessageKey ? getTranslations(language)[lastCheckMessageKey] : null;

  // Helper to wipe CacheStorage only when user triggers emergency clean reload
  const clearAppCaches = async () => {
    try {
      if ('caches' in window) {
        const cacheKeys = await caches.keys();
        await Promise.all(cacheKeys.map((name) => caches.delete(name)));
      }
    } catch (e) {
      console.warn('[NITA PWA] Error clearing CacheStorage:', e);
    }
  };

  // Helper to strip legacy `?t=` cache-busting query params and reload cleanly
  const performCleanReload = () => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('t')) {
        url.searchParams.delete('t');
        const nextSearch = url.searchParams.toString();
        const cleanUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash || ''}`;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch {
      // Ignore URL normalization errors in non-standard environments
    }
    window.location.reload();
  };

  // Function to check if a new build/version is published on the server (prompt-first, non-destructive)
  const checkServerVersion = useCallback(async (registration?: ServiceWorkerRegistration | null) => {
    try {
      // 1. If Service Worker registration is present, ask it to check for updates silently
      const reg =
        registration ||
        registrationRef.current ||
        (await navigator.serviceWorker?.getRegistration?.().catch(() => null));
      if (reg) {
        registrationRef.current = reg;
        reg.update().catch(() => {});
        if (reg.waiting) {
          setUpdateAvailable(true);
          setLastCheckMessageKey((prev) => prev || 'pwaUpdateReady');
          return true;
        }
      }

      // 2. Fetch the light version manifest bypassing browser disk cache
      const response = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });

      if (response.ok) {
        const data = await response.json();
        const currentBuildId = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';
        const currentAppVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';

        const hasNewBuildId = Boolean(data.version && currentBuildId && data.version !== currentBuildId);
        const hasNewAppVersion = Boolean(data.appVersion && currentAppVersion && data.appVersion !== currentAppVersion);

        // Notify UI non-destructively instead of wiping caches or reloading mid-session
        if (hasNewBuildId || hasNewAppVersion) {
          setUpdateAvailable(true);
          setLastCheckMessageKey((prev) => prev || 'pwaUpdateFound');
          return true;
        }
      }
    } catch {
      // Offline or network error; gracefully continue with current cached version
    }
    return false;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    // Remove any lingering `?t=` query parameter from previous force-reload navigations
    try {
      const currentUrl = new URL(window.location.href);
      if (currentUrl.searchParams.has('t')) {
        currentUrl.searchParams.delete('t');
        const nextSearch = currentUrl.searchParams.toString();
        const cleanUrl = `${currentUrl.pathname}${nextSearch ? `?${nextSearch}` : ''}${currentUrl.hash || ''}`;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch {
      // Ignore
    }

    if (!('serviceWorker' in navigator)) {
      return;
    }

    let isReloading = false;
    const handleControllerChange = () => {
      if (!userInitiatedUpdateRef.current) {
        // A background worker activated (e.g. skipWaiting on new build); prompt user cleanly instead of interrupting active work
        setUpdateAvailable(true);
        setLastCheckMessageKey((prev) => prev || 'pwaUpdateReady');
        return;
      }

      if (!isReloading) {
        isReloading = true;
        sessionStorage.setItem('nita_updated_notice', 'true');
        performCleanReload();
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    // Register Service Worker: prompt user when an update is ready instead of auto-wiping caches/reloading
    const updateSW = registerSW({
      immediate: true,
      onNeedReload() {
        setUpdateAvailable(true);
        setLastCheckMessageKey((prev) => prev || 'pwaUpdateReady');
      },
      onRegisteredSW(_swScriptUrl, registration) {
        if (registration) {
          registrationRef.current = registration;

          // Check immediately upon opening the application
          if (!hasCheckedRef.current) {
            hasCheckedRef.current = true;
            void checkServerVersion(registration);
          }

          // If a new worker is already waiting, expose prompt to user
          if (registration.waiting) {
            setUpdateAvailable(true);
            setLastCheckMessageKey((prev) => prev || 'pwaUpdateReady');
          }

          // Listen for new service worker installation
          registration.addEventListener('updatefound', () => {
            const newWorker = registration.installing;
            if (newWorker) {
              newWorker.addEventListener('statechange', () => {
                if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  setUpdateAvailable(true);
                  setLastCheckMessageKey((prev) => prev || 'pwaUpdateReady');
                }
              });
            }
          });
        }
      },
      onRegisterError(error) {
        console.warn('[NITA PWA] Registration error:', error);
      },
    });

    // Silently check for updates when the user opens or returns to the application
    const handleAppResume = () => {
      if (document.visibilityState === 'visible') {
        void checkServerVersion(registrationRef.current);
      }
    };

    const handleWindowFocus = () => {
      void checkServerVersion(registrationRef.current);
    };

    const handlePageShow = () => {
      void checkServerVersion(registrationRef.current);
    };

    const handleOnline = () => {
      void checkServerVersion(registrationRef.current);
    };

    document.addEventListener('visibilitychange', handleAppResume);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('online', handleOnline);

    // Periodic silent check every 3 minutes while the app remains open
    const interval = setInterval(() => {
      void checkServerVersion(registrationRef.current);
    }, 3 * 60 * 1000);

    // Also run an immediate check on startup in case onRegisteredSW is delayed
    const startupTimeout = setTimeout(() => {
      void checkServerVersion();
    }, 1200);

    return () => {
      clearInterval(interval);
      clearTimeout(startupTimeout);
      document.removeEventListener('visibilitychange', handleAppResume);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('online', handleOnline);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      void updateSW;
    };
  }, [checkServerVersion]);

  // Manual check triggered by user from Settings
  const checkForUpdate = useCallback(async () => {
    if (typeof window === 'undefined') {
      return;
    }

    setIsChecking(true);
    setLastCheckMessageKey(null);
    sessionStorage.removeItem('nita_last_reload_version');

    try {
      let reg: ServiceWorkerRegistration | null = null;
      if ('serviceWorker' in navigator) {
        try {
          const queriedReg = await Promise.race([
            navigator.serviceWorker.getRegistration(),
            new Promise<null>((res) => setTimeout(() => res(null), 2500)),
          ]);
          reg = registrationRef.current || queriedReg || null;

          if (reg) {
            registrationRef.current = reg;
            await Promise.race([
              reg.update(),
              new Promise((res) => setTimeout(res, 3000)),
            ]).catch(() => {});

            if (reg.waiting) {
              setUpdateAvailable(true);
              setLastCheckMessageKey('pwaUpdateReady');
              setIsChecking(false);
              return;
            }
          }
        } catch (e) {
          console.warn('[NITA PWA] SW registration query warning:', e);
        }
      }

      // Check server version manifest directly
      const hasNewVersion = await checkServerVersion(reg);
      if (hasNewVersion) {
        setUpdateAvailable(true);
        setLastCheckMessageKey('pwaUpdateFound');
      } else {
        setLastCheckMessageKey('pwaUpToDate');
      }
    } catch {
      setLastCheckMessageKey('pwaUpdateCheckedOk');
    } finally {
      setIsChecking(false);
    }
  }, [checkServerVersion]);

  // Apply update action when explicitly requested by user, preserving offline Workbox caches
  const applyUpdate = useCallback(async () => {
    if (typeof window === 'undefined') return;

    userInitiatedUpdateRef.current = true;
    setIsUpdating(true);
    setLastCheckMessageKey('pwaUpdatingProgress');
    sessionStorage.setItem('nita_updated_notice', 'true');

    try {
      sessionStorage.removeItem('nita_last_reload_version');

      if ('serviceWorker' in navigator) {
        try {
          const reg = registrationRef.current || (await navigator.serviceWorker.getRegistration().catch(() => null));
          if (reg?.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        } catch (swErr) {
          console.warn('[NITA PWA] SW skip waiting note:', swErr);
        }
      }

      setTimeout(() => {
        performCleanReload();
      }, 300);
    } catch (err) {
      console.warn('[NITA PWA] Clean reload fallback:', err);
      performCleanReload();
    }
  }, []);

  // Emergency clean reload strictly on explicit user action for persistent cache locks
  const forceCleanReload = useCallback(async () => {
    userInitiatedUpdateRef.current = true;
    setIsUpdating(true);
    setLastCheckMessageKey('pwaClearingCache');
    sessionStorage.setItem('nita_updated_notice', 'true');

    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((r) => r.unregister().catch(() => {})));
      }
      await clearAppCaches();
      sessionStorage.removeItem('nita_last_reload_version');
    } catch (e) {
      console.warn('[NITA PWA] Clean reload warning:', e);
    }

    setTimeout(() => {
      performCleanReload();
    }, 250);
  }, []);

  return {
    updateAvailable,
    isChecking,
    isUpdating,
    lastCheckMessage,
    checkForUpdate,
    applyUpdate,
    forceCleanReload,
  };
}
