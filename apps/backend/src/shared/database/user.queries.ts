import { eq } from 'drizzle-orm';
import { db, type DbOrTx } from '@/shared/database/db';
import { users } from '@/shared/database/schema';

/** Finding a user: sign up and sign in both need this, so it lives in shared/. */

/** The type of a full users row, worked out by Drizzle from the table definition. */
export type User = typeof users.$inferSelect;

/** Find a user by (already lowercased) email. Returns undefined if there is none. */
export async function findUserByEmail(email: string, client: DbOrTx = db): Promise<User | undefined> {
  const [user] = await client.select().from(users).where(eq(users.email, email)).limit(1);
  return user;
}
