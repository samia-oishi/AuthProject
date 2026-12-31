import { CSRF_HEADER_NAME } from '@repo/schema-types/constants/variables';
import type { SessionInfoResponseType } from '@repo/schema-types/signin/session-info.types';
import { ERROR_CODES } from '@repo/schema-types/constants/error-codes';
import { getCsrfToken, setCsrfToken } from './csrf-token';
import { isApiError, serviceUnavailableError, toApiError } from '@/shared/utils/error-handling';

/**
 * The ONLY place in the frontend that calls fetch().
 *
 *   const data = await apiRequest<SessionInfoResponseType>('GET', '/auth/session');
 *
 * What it does for you:
 *  1. adds the /api prefix (Next.js forwards /api/... to Express)
 *  2. on POST/PATCH/DELETE, adds the X-CSRF-Token header when signed in (a guest has no token
 *     and needs none: the backend's Origin check protects guest requests)
 *  3. if the token was stale (403 FORBIDDEN), forgets it and retries ONCE
 *  4. remembers any csrfToken the backend sends back
 *  5. returns the JSON body on success, and THROWS an ApiError on any failure
 */
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export async function apiRequest<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const response = await send(method, path, body);

  // A stale token: someone signed in or out in another tab, so the secret changed. Retry once.
  if (response.status === 403 && method !== 'GET') {
    const error = await toApiError(response.clone());
    if (error.code === ERROR_CODES.FORBIDDEN) {
      setCsrfToken(null);
      return parse<T>(await send(method, path, body));
    }
  }
  return parse<T>(response);
}

async function send(method: Method, path: string, body: unknown): Promise<Response> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') {
    const token = await ensureCsrfToken();
    if (token) headers[CSRF_HEADER_NAME] = token;
  }

  try {
    return await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin', // send our cookies (sid, signup_token) with the request
      cache: 'no-store', // never reuse an old answer
    });
  } catch {
    // fetch() only throws when there is no answer at all: the server is down or unreachable.
    throw serviceUnavailableError();
  }
}

async function parse<T>(response: Response): Promise<T> {
  if (!response.ok) throw await toApiError(response);
  const data = (await response.json()) as T;
  // Session and sign-in replies carry a (new) token: keep it.
  if (typeof data === 'object' && data !== null && 'csrfToken' in data && typeof data.csrfToken === 'string') {
    setCsrfToken(data.csrfToken);
  }
  return data;
}

/** Returns the current CSRF token, asking the backend if we don't have one. null = a guest. */
async function ensureCsrfToken(): Promise<string | null> {
  const existing = getCsrfToken();
  if (existing) return existing;
  try {
    const data = await apiRequest<SessionInfoResponseType>('GET', '/auth/session');
    return data.csrfToken;
  } catch (error) {
    if (isApiError(error, ERROR_CODES.UNAUTHORIZED)) return null; // 401 = a guest, who needs no token
    throw error;
  }
}
