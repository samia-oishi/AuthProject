import { ERROR_CODES } from '@repo/schema-types/constants/error-codes';
import type { SessionInfoResponseType } from '@repo/schema-types/signin/session-info.types';
import { isApiError } from '@/shared/utils/error-handling';
import * as signinApi from '../api/signin-api';

/**
 * SERVICE: sits between the handlers and hooks above it and the api/ calls below it.
 * Plain functions: no React, no pop-up messages, no fetch().
 */

/**
 * Who is signed in, or null for a guest.
 * A guest gets 401 UNAUTHORIZED: that is not a failure here, it means "not signed in" → null.
 */
export async function getSession(): Promise<SessionInfoResponseType | null> {
  try {
    return await signinApi.getSession();
  } catch (error) {
    if (isApiError(error, ERROR_CODES.UNAUTHORIZED)) return null;
    throw error; // anything else (API down…) is a real error
  }
}
