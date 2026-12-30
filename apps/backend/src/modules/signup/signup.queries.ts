import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { db, type DbOrTx, type Tx } from '@/shared/database/db';
import { otpCodes, pendingSignups, profiles } from '@/shared/database/schema';

/**
 * SIGN UP, file 4 of 4: the database queries. The service calls these.
 */
export type PendingSignup = typeof pendingSignups.$inferSelect;

/** Delete this browser's previous pending sign-up (its codes go too, thanks to CASCADE). */
export async function deletePendingByTokenHash(tx: Tx, signupTokenHash: string): Promise<void> {
  await tx.delete(pendingSignups).where(eq(pendingSignups.signupTokenHash, signupTokenHash));
}

export async function insertPending(
  tx: Tx,
  values: {
    signupTokenHash: string;
    email: string;
    passwordHash: string;
    username: string;
    bio: string | null;
    expiresAt: Date;
  },
): Promise<PendingSignup> {
  // One waiting sign-up per email. If another browser already has one for this email,
  // ON CONFLICT … DO UPDATE overwrites that row in place, so its old cookie stops working.
  // Postgres does this in one step, so two sign-ups at the same moment can't both insert.
  const [row] = await tx
    .insert(pendingSignups)
    .values(values)
    .onConflictDoUpdate({
      target: pendingSignups.email,
      set: { ...values, attempts: 0, createdAt: new Date() },
    })
    .returning();
  return row!; // "!" = "I know this exists": an INSERT … RETURNING always returns the row
}

/** Remove the codes of a pending sign-up (when it was overwritten by a newer one). */
export async function deleteOtpsForPending(tx: Tx, pendingSignupId: string): Promise<void> {
  await tx.delete(otpCodes).where(eq(otpCodes.pendingSignupId, pendingSignupId));
}

export async function insertOtp(tx: Tx, values: { pendingSignupId: string; codeHash: string; expiresAt: Date }) {
  await tx.insert(otpCodes).values(values);
}

/** The pending sign-up for this cookie, if it hasn't expired. */
export async function findActivePending(signupTokenHash: string, client: DbOrTx = db): Promise<PendingSignup | undefined> {
  const [row] = await client
    .select()
    .from(pendingSignups)
    .where(and(eq(pendingSignups.signupTokenHash, signupTokenHash), gt(pendingSignups.expiresAt, new Date())))
    .limit(1);
  return row;
}

/**
 * Same, but LOCKS the row until the transaction ends (SELECT … FOR UPDATE).
 * If two "verify" requests arrive at once, the second waits for the first to finish,
 * so the same code can never create two accounts.
 */
export async function findActivePendingForUpdate(tx: Tx, signupTokenHash: string): Promise<PendingSignup | undefined> {
  const [row] = await tx
    .select()
    .from(pendingSignups)
    .where(and(eq(pendingSignups.signupTokenHash, signupTokenHash), gt(pendingSignups.expiresAt, new Date())))
    .limit(1)
    .for('update');
  return row;
}

/** The code of a pending sign-up (the newest, to be safe — there is only ever one). */
export async function findNewestOtp(pendingSignupId: string, client: DbOrTx = db) {
  const [row] = await client
    .select()
    .from(otpCodes)
    .where(eq(otpCodes.pendingSignupId, pendingSignupId))
    .orderBy(desc(otpCodes.createdAt))
    .limit(1);
  return row;
}

/** attempts = attempts + 1, done by Postgres itself, and returns the new number. */
export async function incrementAttempts(tx: Tx, pendingSignupId: string): Promise<number> {
  const [row] = await tx
    .update(pendingSignups)
    .set({ attempts: sql`${pendingSignups.attempts} + 1` })
    .where(eq(pendingSignups.id, pendingSignupId))
    .returning({ attempts: pendingSignups.attempts });
  return row?.attempts ?? 0;
}

/** Finds the account that already uses this (lowercased) username, or undefined if it's free. */
export async function findProfileByUsername(username: string, client: DbOrTx = db): Promise<{ userId: string } | undefined> {
  const [row] = await client
    .select({ userId: profiles.userId })
    .from(profiles)
    .where(eq(profiles.username, username))
    .limit(1);
  return row;
}

export async function deletePendingById(pendingSignupId: string, client: DbOrTx = db): Promise<void> {
  await client.delete(pendingSignups).where(eq(pendingSignups.id, pendingSignupId));
}
