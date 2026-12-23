import { boolean, index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users';

/**
 * Table `sessions`: one row per signed-in browser.
 * The browser keeps a random ID in the `sid` cookie. We store only its SHA-256 hash, so someone
 * who reads this table still can't use the sessions. Deleting a row = signing that browser out.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // SHA-256 written in hex is always 64 characters.
    sessionIdHash: varchar('session_id_hash', { length: 64 }).notNull().unique(),
    // references(...) = foreign key. onDelete 'cascade': deleting a user deletes their sessions too.
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Secret used to make this session's CSRF token. A new one on every sign-in / password change.
    csrfSecret: text('csrf_secret').notNull(),
    rememberMe: boolean('remember_me').notNull().default(false),
    // Absolute end: after this the session is dead no matter what.
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    // Last time this browser made a request. Too long ago → idle timeout.
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    // 45 characters = the longest way to write an IPv6 address.
    ip: varchar('ip', { length: 45 }),
    // The browser's description of itself (shown in "my devices"). We cut it to 512 characters.
    userAgent: varchar('user_agent', { length: 512 }),
  },
  // Indexes make lookups by these columns fast ("all sessions of user X", "all expired sessions").
  (t) => [index('sessions_user_id_idx').on(t.userId), index('sessions_expires_at_idx').on(t.expiresAt)],
);
