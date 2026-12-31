/**
 * Helpers to recognise database errors.
 * Postgres gives every error a short code (e.g. "23505" = "this value must be unique and already exists").
 * Drizzle sometimes wraps the original error, so the code can be on `error` or on `error.cause`.
 */
function pgCode(error: unknown): string | undefined {
  const e = error as { code?: unknown; cause?: { code?: unknown } } | null;
  if (typeof e?.code === 'string') return e.code;
  if (typeof e?.cause?.code === 'string') return e.cause.code;
  return undefined;
}

function pgConstraint(error: unknown): string | undefined {
  const e = error as { constraint?: unknown; cause?: { constraint?: unknown } } | null;
  const c = e?.constraint ?? e?.cause?.constraint;
  return typeof c === 'string' ? c : undefined;
}

/**
 * true when an INSERT/UPDATE broke a UNIQUE rule.
 * Pass the constraint name to check WHICH rule, e.g. 'users_email_unique'.
 */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  if (pgCode(error) !== '23505') return false;
  return constraint ? pgConstraint(error) === constraint : true;
}

/** true when we can't talk to Postgres at all (it's stopped, restarting, or full). → we answer 503. */
export function isDatabaseUnavailable(error: unknown): boolean {
  const code = pgCode(error);
  return (
    code === 'ECONNREFUSED' || // nothing listening on the port (container stopped)
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === '57P01' || // Postgres is shutting down
    code === '57P03' || // Postgres is starting up
    code === '53300' // too many connections
  );
}

/**
 * What we may write to the log about an error.
 * When a query fails, Drizzle's error text contains every value we tried to save: emails, password
 * hashes, even the 6-digit code. So for those we log only the SQL (it has $1, $2… instead of the
 * values) and the reason Postgres gave. Other errors are logged as they are.
 */
export function errorForLog(error: unknown): unknown {
  const e = error as { query?: unknown; params?: unknown; cause?: { message?: string; code?: string; stack?: string } } | null;
  if (typeof e?.query !== 'string' || !('params' in e)) return error;
  return { query: e.query, reason: e.cause?.message || e.cause?.code, code: e.cause?.code, stack: e.cause?.stack };
}
