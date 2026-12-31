import { hash, verify } from '@node-rs/argon2';
import { generateToken } from '@/shared/utils/security.utils';

/**
 * argon2id settings recommended by OWASP: 19 MiB of memory, 2 passes, 1 thread.
 * Hashing deliberately takes ~50 ms and needs lots of memory, so an attacker with a stolen
 * hash can only try a few guesses per second instead of billions.
 * (@node-rs/argon2 uses the argon2id variant by default.)
 */
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

/** Turns "my password" into "$argon2id$v=19$m=19456,t=2,p=1$…". The salt is random and stored inside it. */
export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

/** true if the password matches the stored hash. Never throws: a broken hash just means "no". */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/**
 * Board, sign-in ②: "No user → compare against a dummy hash (same timing)".
 * If we answered "wrong email" instantly but "wrong password" after 50 ms, an attacker could
 * tell which emails have accounts just by timing us. So when there's no user we still do one
 * full argon2 check against a throwaway hash.
 */
let dummyHash: Promise<string> | undefined;
export async function burnPasswordCheckTime(password: string): Promise<void> {
  dummyHash ??= hashPassword(generateToken()); // created on first use, then reused
  await verifyPassword(await dummyHash, password);
}
