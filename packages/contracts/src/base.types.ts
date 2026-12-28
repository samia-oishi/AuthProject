/**
 * "Contracts" describe exactly what each endpoint accepts and returns.
 * They live in this shared package, so the backend and the frontend import the very same files.
 */

/** The error body every endpoint uses: { error: { code, message, fields? } } */
export interface ErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
    [extra: string]: unknown; // e.g. attemptsLeft, retryAfter
  };
}

/** A reply that only carries a message. */
export interface MessageBody {
  message: string;
}
