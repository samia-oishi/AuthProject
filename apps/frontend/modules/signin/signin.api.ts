import { ERROR_CODES } from '@repo/contracts/constants/error-codes';
import { apiRequest } from '@/shared/api-client';
import { isApiError } from '@/shared/api-error';
import type { SessionInfoResponse } from '@repo/contracts/signin/session-info.types';

/**
 * GET /api/auth/session → "who am I?" plus my CSRF token. Never cached.
 * A guest gets 401 UNAUTHORIZED: that is not a failure here, it means "not signed in" → null.
 */
export async function getSession(): Promise<SessionInfoResponse | null> {
  try {
    return await apiRequest<SessionInfoResponse>('GET', '/auth/session');
  } catch (error) {
    if (isApiError(error, ERROR_CODES.UNAUTHORIZED)) return null;
    throw error; // anything else (API down…) is a real error
  }
}
