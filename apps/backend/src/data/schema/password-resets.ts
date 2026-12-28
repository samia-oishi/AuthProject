import { sql } from 'drizzle-orm';
import { index, integer, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users';

/**
 * Table `password_resets`: someone clicked "forgot password".
 * Found by the hash of the `reset_token` cookie.
 *
 * user_id may be NULL: that's a "decoy" row for an email that has no account. It behaves exactly
 * like a real one (cookie, cooldown, attempts, errors) but no email is ever sent. That way nobody
 * can find out whether an email has an account by using this form.
 */
export const passwordResets = pgTable(
  'password_resets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    resetTokenHash: varchar('reset_token_hash', { length: 64 }).notNull().unique(),
    // NULL allowed (decoy). No .notNull() here.
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    email: varchar('email', { length: 254 }).notNull(),
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    // How many codes this reset has emailed (first one + resends).
    sendCount: integer('send_count').notNull().default(1),
    codeExpiresAt: timestamp('code_expires_at', { withTimezone: true }).notNull(), // the code: 10 min
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(), // the whole reset: 30 min
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('password_resets_email_idx').on(t.email),
    // A "partial unique index": at most ONE reset per real user. Decoys (user_id NULL) are ignored.
    uniqueIndex('password_resets_user_id_unique').on(t.userId).where(sql`${t.userId} is not null`),
  ],
);
