/**
 * Teaches TypeScript what WE put on `res.locals` (Express's "bag" for passing data between
 * middleware and controllers). Without this, res.locals.session would be type `any`.
 * This file only contains types — it never runs.
 */
declare global {
  namespace Express {
    interface Locals {
      /** Set by validate(): the checked request body / params. */
      validated?: unknown;
      /** Set by loadSession() when the `sid` cookie belongs to a valid session. */
      session?: {
        id: string;
        userId: string;
        csrfSecret: string;
        rememberMe: boolean;
        expiresAt: Date;
        lastSeenAt: Date;
      };
      /** Set by loadSession() together with `session`. */
      user?: {
        id: string;
        email: string;
      };
    }
  }
}

// This line makes the file a "module", which `declare global` needs. It exports nothing.
export {};
