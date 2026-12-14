export interface PasswordResetLinkParams {
  mode: 'resetPassword';
  oobCode: string;
}

/**
 * Extracts `?mode=resetPassword&oobCode=...` parameters from a URL query string.
 * Returns null if either parameter is missing or invalid.
 */
export function parsePasswordResetLinkParams(search: string): PasswordResetLinkParams | null {
  if (typeof search !== 'string' || !search.trim()) {
    return null;
  }
  const normalizedSearch = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(normalizedSearch);
  const mode = params.get('mode')?.trim();
  const oobCode = params.get('oobCode')?.trim();
  if (mode !== 'resetPassword' || !oobCode) {
    return null;
  }
  return { mode: 'resetPassword', oobCode };
}

/**
 * Removes Firebase Auth action-link query parameters (`mode`, `oobCode`, `apiKey`, `continueUrl`, `lang`)
 * while preserving any unrelated query parameters and hash.
 */
export function buildCleanUrlWithoutResetParams(hrefOrPath: string): string {
  try {
    const parsed = new URL(hrefOrPath, 'https://nita.local');
    parsed.searchParams.delete('mode');
    parsed.searchParams.delete('oobCode');
    parsed.searchParams.delete('apiKey');
    parsed.searchParams.delete('continueUrl');
    parsed.searchParams.delete('lang');
    const search = parsed.searchParams.toString();
    return `${parsed.pathname}${search ? `?${search}` : ''}${parsed.hash || ''}`;
  } catch {
    return '/';
  }
}

export function clearPasswordResetParamsFromUrl(): void {
  if (typeof window === 'undefined') return;
  if (!window.location.search) return;
  const params = new URLSearchParams(window.location.search);
  if (!params.has('oobCode') && params.get('mode') !== 'resetPassword') {
    return;
  }
  const cleanUrl = buildCleanUrlWithoutResetParams(window.location.href);
  window.history.replaceState({}, document.title, cleanUrl);
}
