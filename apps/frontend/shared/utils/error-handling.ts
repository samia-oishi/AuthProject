import { ERROR_CODES, type ErrorCode } from '@repo/schema-types/constants/error-codes';
import { MESSAGES } from '@repo/schema-types/constants/messages';
import type { ErrorBody } from '@repo/schema-types/base.types';

/**
 * Every failed API call becomes an ApiError. It carries the backend's error body:
 * { error: { code, message, fields?, attemptsLeft?, retryAfter? } }
 *
 * Components decide what to do by looking at `code` (never at the message text).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Field name → message, e.g. { password: 'Use at least 8 characters.' }. Empty if none. */
  readonly fields: Record<string, string>;
  /** Sign-up codes only: how many tries are left. */
  readonly attemptsLeft?: number;
  /** 429 only: how many seconds to wait. */
  readonly retryAfter?: number;

  constructor(status: number, error: ErrorBody['error']) {
    super(error.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = error.code;
    this.fields = error.fields ?? {};
    if (typeof error.attemptsLeft === 'number') this.attemptsLeft = error.attemptsLeft;
    if (typeof error.retryAfter === 'number') this.retryAfter = error.retryAfter;
  }
}

/** true if `error` is an ApiError (optionally: with this exact code). */
export function isApiError(error: unknown, code?: ErrorCode): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}

/** Used when the API can't be reached at all (server stopped, network down). */
export function serviceUnavailableError(): ApiError {
  return new ApiError(503, {
    code: ERROR_CODES.SERVICE_UNAVAILABLE,
    message: MESSAGES.SERVICE_UNAVAILABLE,
  });
}

/**
 * Turns a failed Response into an ApiError.
 * If the body isn't our JSON error shape (for example an HTML error page from a proxy),
 * it becomes a 503 for 5xx answers and a generic error otherwise.
 */
export async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null);
  if (isErrorBody(body)) return new ApiError(response.status, body.error);
  if (response.status >= 500) return serviceUnavailableError();
  return new ApiError(response.status, {
    code: ERROR_CODES.INTERNAL_ERROR,
    message: MESSAGES.INTERNAL_ERROR,
  });
}

function isErrorBody(body: unknown): body is ErrorBody {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false;
  const error = (body as { error: unknown }).error;
  return typeof error === 'object' && error !== null && 'code' in error && 'message' in error;
}
