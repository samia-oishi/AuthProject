import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { ERROR_CODES } from '@repo/contracts/constants/error-codes';
import { MESSAGES } from '@repo/contracts/constants/messages';
import { createError } from '@/middleware/error.middleware';

/**
 * Checks the request with a zod schema BEFORE the controller runs.
 *
 *   router.post('/signup', validate(SignupBodySchema), signupController)
 *
 * - Bad input → 400 VALIDATION_ERROR with one message per field:
 *     { "error": { "code": "VALIDATION_ERROR", "message": "...", "fields": { "email": "Enter a valid email address." } } }
 * - Good input → the cleaned-up data (trimmed, lowercased, defaults filled in) is put in
 *   res.locals.validated for the controller to use.
 *
 * `source` says what to check: the JSON body (default) or the URL params (e.g. /sessions/:id).
 */
export const validate =
  (schema: ZodType, source: 'body' | 'params' = 'body'): RequestHandler =>
  (req, res, next) => {
    // req.body is undefined when no JSON was sent; treat that as an empty object
    const result = schema.safeParse(req[source] ?? {});

    if (!result.success) {
      const fields: Record<string, string> = {};
      for (const issue of result.error.issues) {
        // issue.path is like ['email'] → key "email". An empty path means "the whole form".
        const key = issue.path.join('.') || '_form';
        fields[key] ??= issue.message; // keep only the FIRST message for each field
      }
      throw createError.badRequest(ERROR_CODES.VALIDATION_ERROR, MESSAGES.VALIDATION_ERROR, { fields });
    }

    res.locals.validated = result.data;
    next();
  };
