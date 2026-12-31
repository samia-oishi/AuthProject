import { pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { pendingSignups } from './pending-signups';

/**
 * Table `otp_codes`: the 6-digit code emailed during sign-up. One per pending sign-up (the UNIQUE rule):
 * signing up again replaces the pending sign-up, and its old code is deleted before the new one is saved.
 */
export const otpCodes = pgTable('otp_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  pendingSignupId: uuid('pending_signup_id')
    .notNull()
    .unique()
    .references(() => pendingSignups.id, { onDelete: 'cascade' }),
  // HMAC of the code (see security.utils.ts) — never the code itself.
  codeHash: varchar('code_hash', { length: 64 }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
