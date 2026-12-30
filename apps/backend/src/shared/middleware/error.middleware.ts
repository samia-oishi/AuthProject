import type { ErrorRequestHandler, RequestHandler, Response } from 'express';
import { ERROR_CODES, type ErrorCode } from '@repo/contracts/constants/error-codes';
import { MESSAGES } from '@repo/contracts/constants/messages';
import { errorForLog, isDatabaseUnavailable } from '@/shared/utils/db-errors.utils';

/** Extra things an error can carry. */
type AppErrorOptions = {
  /** Which form fields are wrong, e.g. { email: 'Enter a valid email address.' } */
  fields?: Record<string, string>;
  /** Extra values added to the error body, e.g. { attemptsLeft: 3 } or { retryAfter: 42 } */
  extra?: Record<string, unknown>;
  /** Written to the server log only. NEVER sent to the browser. */
  logDetails?: string;
  /** Cookies to delete when sending this error, e.g. [clearSignupTokenCookie] */
  clearCookies?: Array<(res: Response) => void>;
};

/**
 * Our own error type. Anywhere in the code you can write
 *     throw createError.conflict(ERROR_CODES.ACCOUNT_EXISTS, MESSAGES.ACCOUNT_EXISTS);
 * and the errorHandler below turns it into the HTTP reply. No try/catch needed in controllers:
 * Express 5 automatically sends errors from async route handlers to the error handler.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly options: AppErrorOptions = {},
  ) {
    super(message);
  }
}

/** Short names for each HTTP status, so you don't have to remember the numbers. */
export const createError = {
  badRequest: (code: ErrorCode, message: string, options?: AppErrorOptions) => new AppError(400, code, message, options),
  unauthorized: (code: ErrorCode, message: string, options?: AppErrorOptions) => new AppError(401, code, message, options),
  forbidden: (code: ErrorCode, message: string, options?: AppErrorOptions) => new AppError(403, code, message, options),
  notFound: (code: ErrorCode, message: string, options?: AppErrorOptions) => new AppError(404, code, message, options),
  conflict: (code: ErrorCode, message: string, options?: AppErrorOptions) => new AppError(409, code, message, options),
  tooManyRequests: (code: ErrorCode, message: string, options?: AppErrorOptions) => new AppError(429, code, message, options),
  serviceUnavailable: (code: ErrorCode, message: string, options?: AppErrorOptions) => new AppError(503, code, message, options),
};

/** Runs when no route matched the URL. */
export const notFoundHandler: RequestHandler = () => {
  throw createError.notFound(ERROR_CODES.NOT_FOUND, MESSAGES.NOT_FOUND);
};

/**
 * THE error handler. Express knows it's an error handler because it has 4 parameters.
 * It must be the LAST app.use(...) in app.ts.
 * Every error reply has the board's shape: { error: { code, message, fields?, ...extra } }
 */
export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  // If part of the reply was already sent we can't send another one — let Express close it.
  if (res.headersSent) return next(error);

  let status: number = 500;
  let code: ErrorCode = ERROR_CODES.INTERNAL_ERROR;
  let message: string = MESSAGES.INTERNAL_ERROR;
  let fields: Record<string, string> | undefined;
  let extra: Record<string, unknown> = {};

  if (error instanceof AppError) {
    // 1. An error we threw on purpose.
    ({ status, code } = error);
    message = error.message;
    fields = error.options.fields;
    extra = error.options.extra ?? {};
    error.options.clearCookies?.forEach((clear) => clear(res));
    if (error.options.logDetails) console.warn(`[${status}] ${req.method} ${req.path} — ${error.options.logDetails}`);
  } else if (error?.type === 'entity.parse.failed') {
    // 2. express.json() couldn't read the body, e.g. '{bad' → the same 400 as a bad field, with no `fields`
    status = 400;
    code = ERROR_CODES.BAD_REQUEST;
    message = MESSAGES.BAD_REQUEST;
  } else if (error?.type === 'entity.too.large') {
    // 3. Body bigger than the 10 kb limit set in app.ts
    status = 413;
    code = ERROR_CODES.PAYLOAD_TOO_LARGE;
    message = MESSAGES.PAYLOAD_TOO_LARGE;
  } else if (isDatabaseUnavailable(error)) {
    // 4. Postgres is down → 503 "try again later", not "bug"
    status = 503;
    code = ERROR_CODES.SERVICE_UNAVAILABLE;
    message = MESSAGES.SERVICE_UNAVAILABLE;
    console.error(`[503] ${req.method} ${req.path} — database unavailable:`, errorForLog(error));
  } else {
    // 5. Anything else is a bug. Log it for us (without saved values), tell the user nothing specific.
    console.error(`[500] ${req.method} ${req.path}`, errorForLog(error));
  }

  res.status(status).json({ error: { code, message, ...(fields && { fields }), ...extra } });
};
