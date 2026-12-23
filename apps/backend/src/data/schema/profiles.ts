import { sql } from 'drizzle-orm';
import { check, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users';

/**
 * Table `profiles`: the public face of a user (display name, username, bio).
 * One profile per user at most: user_id is the PRIMARY KEY, so a second one is impossible.
 * It's optional — a new user has no profile until they create one.
 */
export const profiles = pgTable(
  'profiles',
  {
    userId: uuid('user_id')
      .primaryKey() // constraint name: profiles_pkey
      .references(() => users.id, { onDelete: 'cascade' }),
    displayName: varchar('display_name', { length: 50 }).notNull(),
    username: varchar('username', { length: 30 }).notNull().unique(), // constraint: profiles_username_unique
    bio: varchar('bio', { length: 280 }), // NULL = no bio
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // ~ is Postgres "matches this pattern": only a-z, 0-9 and _, 3 to 30 characters.
  (t) => [check('profiles_username_format', sql`${t.username} ~ '^[a-z0-9_]{3,30}$'`)],
);
