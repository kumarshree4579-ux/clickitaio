/**
 * @package @ecom/shared/apiFetch
 *
 * Shared authenticated fetch factory used by both `apps/web` and `apps/admin`.
 *
 * ## Why this exists
 * Both Next.js apps need identical token-attach + silent-refresh logic.
 * Rather than duplicating it, each app calls `createApiFetch` once and gets
 * back a pre-configured `apiFetch` function.
 *
 * ## Token storage
 * Tokens are read from `localStorage` (`token`, `refreshToken`).
 * The admin app additionally mirrors the access token into a cookie so that
 * Next.js middleware can read it server-side — this is handled via the
 * `onTokenRefresh` / `onLogout` callbacks, keeping this file storage-agnostic.
 *
 * ## Silent refresh flow
 * 1. Every request attaches `Authorization: Bearer <token>` from localStorage.
 * 2. On a 401 response the factory attempts a single `POST /auth/refresh`.
 * 3. A module-level `refreshPromise` deduplicate concurrent 401s — only one
 *    refresh request is ever in-flight at a time.
 * 4. On success: new token is stored, `onTokenRefresh` is called, and the
 *    original request is retried with the new token.
 * 5. On failure: tokens are cleared, `onLogout` is called, and the user is
 *    redirected to `/login`.
 *
 * ## Usage
 *
 * ### Web app (`apps/web/lib/apiFetch.ts`)
 * ```ts
 * export const apiFetch = createApiFetch(API);
 * ```
 *
 * ### Admin app (`apps/admin/lib/apiFetch.ts`)
 * ```ts
 * const _apiFetch = createApiFetch(API);
 * export function apiFetch(endpoint, options = {}) {
 *   return _apiFetch(endpoint, {
 *     onLogout: clearAdminCookies,
 *     onTokenRefresh: setAdminTokenCookie,
 *     ...options,
 *   });
 * }
 * ```
 */

/** Module-level deduplication — only one refresh request in-flight at a time. */
let refreshPromise: Promise<string | null> | null = null;

export interface ApiFetchOptions extends RequestInit {
  /** Called with the new access token after a successful silent refresh. */
  onTokenRefresh?: (newToken: string) => void;
  /** Called after tokens are cleared, before redirect. Use to clear cookies etc. */
  onLogout?: () => void;
}

/**
 * Creates a fetch wrapper bound to `apiBase`.
 * Attaches Bearer token from localStorage and handles silent refresh on 401.
 * On refresh failure: clears stored tokens, calls `onLogout`, redirects to /login.
 */
export function createApiFetch(apiBase: string) {
  return async function apiFetch(
    endpoint: string,
    options: ApiFetchOptions = {}
  ): Promise<Response> {
    const { onLogout, onTokenRefresh, ...fetchOptions } = options;

    const token =
      typeof window !== 'undefined' ? localStorage.getItem('token') : null;

    const headers = new Headers(fetchOptions.headers);
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    let res = await fetch(`${apiBase}${endpoint}`, { ...fetchOptions, headers });

    if (res.status === 401 && typeof window !== 'undefined') {
      const refreshToken = localStorage.getItem('refreshToken');

      if (refreshToken) {
        if (!refreshPromise) {
          refreshPromise = (async () => {
            try {
              const refreshRes = await fetch(`${apiBase}/auth/refresh`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ refreshToken }),
              });
              if (refreshRes.ok) {
                const data = await refreshRes.json();
                localStorage.setItem('token', data.accessToken);
                onTokenRefresh?.(data.accessToken);
                return data.accessToken as string;
              }
              throw new Error('Refresh failed');
            } catch {
              localStorage.removeItem('token');
              localStorage.removeItem('refreshToken');
              localStorage.removeItem('user');
              onLogout?.();
              window.location.href = '/login';
              return null;
            } finally {
              refreshPromise = null;
            }
          })();
        }

        const newToken = await refreshPromise;
        if (newToken) {
          headers.set('Authorization', `Bearer ${newToken}`);
          res = await fetch(`${apiBase}${endpoint}`, { ...fetchOptions, headers });
        }
      } else {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        onLogout?.();
        window.location.href = '/login';
      }
    }

    return res;
  };
}
