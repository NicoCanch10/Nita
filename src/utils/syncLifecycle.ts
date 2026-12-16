export interface ShouldForceTokenRefreshOnResumeParams {
  isFirebaseAuthActive: boolean;
  lastCheckAt: number;
  tokenExpiresAtMs: number | null;
  now: number;
  activeCooldownMs?: number;
  degradedCooldownMs?: number;
  refreshBeforeExpiryMs?: number;
  fallbackRefreshIntervalMs?: number;
}

/**
 * Decides whether a visibility/focus/pageshow resume event should force-refresh the Firebase ID token.
 * - When the session is degraded/inactive, allows prompt recovery after a short debounce (1.5s).
 * - When the session is already active, avoids unnecessary force-refreshes on brief mobile unlocks
 *   that could fail transiently on waking cellular radios, while proactively refreshing near 1h expiry
 *   (or after the fallback interval).
 */
export function shouldForceTokenRefreshOnResume(
  params: ShouldForceTokenRefreshOnResumeParams
): boolean {
  const {
    isFirebaseAuthActive,
    lastCheckAt,
    tokenExpiresAtMs,
    now,
    activeCooldownMs = 15_000,
    degradedCooldownMs = 1_500,
    refreshBeforeExpiryMs = 5 * 60_000,
    fallbackRefreshIntervalMs = 45 * 60_000,
  } = params;

  const elapsedSinceLastCheck = now - lastCheckAt;
  if (!isFirebaseAuthActive) {
    return elapsedSinceLastCheck > degradedCooldownMs;
  }

  if (elapsedSinceLastCheck <= activeCooldownMs) {
    return false;
  }

  if (
    tokenExpiresAtMs !== null &&
    Number.isFinite(tokenExpiresAtMs) &&
    tokenExpiresAtMs > 0
  ) {
    return now >= tokenExpiresAtMs - refreshBeforeExpiryMs;
  }

  return elapsedSinceLastCheck >= fallbackRefreshIntervalMs;
}

export interface ShouldPullRemoteOnResumeParams {
  hasUser: boolean;
  isGuestMode: boolean;
  isOnline: boolean;
  isOfflineSession: boolean;
  isFirebaseAuthActive: boolean;
  isCloudSyncReady: boolean;
  hasPendingQueue: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error' | 'offline' | 'unauthenticated';
  lastServerSyncAt: number;
  now: number;
  minIntervalMs?: number;
}

/**
 * Determines whether foregrounding/focusing/reconnecting should perform an authoritative
 * server pull (`getDocsFromServer` + merge reconciliation) so cross-device updates
 * (e.g. expenses logged on phone 1h earlier) always appear reliably on other devices,
 * and queued local writes merge safely before uploading.
 */
export function shouldPullRemoteOnResume(
  params: ShouldPullRemoteOnResumeParams
): boolean {
  const {
    hasUser,
    isGuestMode,
    isOnline,
    isOfflineSession,
    isFirebaseAuthActive,
    isCloudSyncReady,
    hasPendingQueue,
    syncStatus,
    lastServerSyncAt,
    now,
    minIntervalMs = 15_000,
  } = params;

  if (!hasUser || isGuestMode || !isOnline || isOfflineSession || !isFirebaseAuthActive) {
    return false;
  }

  if (!isCloudSyncReady || hasPendingQueue || syncStatus === 'error' || syncStatus === 'offline') {
    return true;
  }

  if (lastServerSyncAt <= 0) {
    return true;
  }

  return now - lastServerSyncAt >= minIntervalMs;
}

export interface ShouldFlushOnBackgroundHideParams {
  visibilityState: string;
  hasUser: boolean;
  isGuestMode: boolean;
  isOnline: boolean;
  isOfflineSession: boolean;
  isFirebaseAuthActive: boolean;
  hasPendingQueue: boolean;
}

/**
 * Triggers a best-effort outgoing queue flush when the user backgrounds/hides the mobile tab
 * so newly logged expenses upload immediately before browser suspension.
 */
export function shouldFlushOnBackgroundHide(
  params: ShouldFlushOnBackgroundHideParams
): boolean {
  return Boolean(
    params.visibilityState === 'hidden' &&
      params.hasUser &&
      !params.isGuestMode &&
      params.isOnline &&
      !params.isOfflineSession &&
      params.isFirebaseAuthActive &&
      params.hasPendingQueue
  );
}
