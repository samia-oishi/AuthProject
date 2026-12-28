import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/**
 * Table `users`: one row per VERIFIED account.
 * (A row only appears here after the email code was confirmed — until then it's a pending_signups row.)
 *
 * Left side  = the name we use in TypeScript (camelCase).
 * In quotes  = the real column name in Postgres (snake_case).
 */
export const users = pgTable(
  'users',
  {
    // uuid = a random ID like "3f0c2b9e-…". defaultRandom() lets Postgres create it.
    id: uuid('id').primaryKey().defaultRandom(),
    // 254 = the longest valid email address. .unique() creates the constraint "users_email_unique".
    email: varchar('email', { length: 254 }).notNull().unique(),
    // The argon2id hash of the password — NEVER the password itself.
    passwordHash: text('password_hash').notNull(),
    // false = disabled account (no admin yet, but the session middleware already respects it).
    isActive: boolean('is_active').notNull().default(true),
    // Wrong passwords in a row. Reset by a successful sign-in, or when a lock expires.
    failedAttempts: integer('failed_attempts').notNull().default(0),
    // How many times this account got locked. Makes each next lock longer. Reset on success.
    lockCount: integer('lock_count').notNull().default(0),
    // While this is in the future, sign-in is refused. null = not locked.
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    // $onUpdate: Drizzle sets this to "now" whenever it updates the row.
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // Table-level rules. This CHECK makes Postgres itself refuse an email with capital letters,
  // so "Alice@x.com" and "alice@x.com" can never become two accounts.
  (t) => [check('users_email_lowercase', sql`${t.email} = lower(${t.email})`)],
);
