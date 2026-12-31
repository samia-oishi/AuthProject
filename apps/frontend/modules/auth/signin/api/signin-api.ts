import { apiRequest } from '@/shared/api/fetch-with-cookies';
import type { SessionInfoResponseType } from '@repo/schema-types/signin/session-info.types';
import { SIGNIN_ENDPOINTS } from './api-constants';

/** GET /api/auth/session → "who am I?" plus my CSRF token. Never cached. A guest gets 401. */
export function getSession() {
  return apiRequest<SessionInfoResponseType>('GET', SIGNIN_ENDPOINTS.SESSION);
}
