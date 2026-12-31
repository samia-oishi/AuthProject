import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ERROR_CODES } from '@repo/schema-types/constants/error-codes';
import { isApiError, type ApiError } from '@/shared/utils/error-handling';

/**
 * The backend answered 400 with { fields: { password: '…' } }: show each message under its field,
 * exactly like a browser-side error, and move the cursor to the first one.
 * Returns true if at least one field message was shown.
 */
export function applyFieldErrors<T extends FieldValues>(error: ApiError, setError: UseFormSetError<T>): boolean {
  const entries = Object.entries(error.fields);
  entries.forEach(([field, message], index) => {
    setError(field as Path<T>, { type: 'server', message }, { shouldFocus: index === 0 });
  });
  return entries.length > 0;
}

/**
 * The sentence to show for an error that doesn't belong under one field.
 * 429s get a "Try again in 3 minutes." built from retryAfter.
 */
export function errorMessage(error: unknown): string {
  if (!isApiError(error)) return 'Something went wrong. Please try again.';
  if (error.code === ERROR_CODES.RATE_LIMITED && error.retryAfter) {
    return `Too many attempts. Try again in ${formatWait(error.retryAfter)}.`;
  }
  return error.message;
}

/** 30 → "30 seconds", 60 → "1 minute", 600 → "10 minutes". For "Try again in …" messages. */
function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}
