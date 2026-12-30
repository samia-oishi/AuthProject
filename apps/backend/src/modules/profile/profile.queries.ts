import { eq } from 'drizzle-orm';
import { db } from '@/shared/database/db';
import { profiles } from '@/shared/database/schema';
import type { Profile } from '@repo/contracts/shared/profile-fields.schema';

/** PROFILE, file 4 of 4: the database queries. The service calls these. */

type ProfileRow = typeof profiles.$inferSelect;

/** Database row → the shape the API sends (drops user_id, turns dates into strings). */
export function toProfile(row: ProfileRow): Profile {
  return {
    username: row.username,
    bio: row.bio,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function findProfile(userId: string): Promise<ProfileRow | undefined> {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  return row;
}

/** Changes only the fields given. Returns undefined if the user has no profile row. */
export async function updateProfile(
  userId: string,
  changes: Partial<{ username: string; bio: string | null }>,
): Promise<ProfileRow | undefined> {
  const [row] = await db.update(profiles).set(changes).where(eq(profiles.userId, userId)).returning();
  return row;
}
