import { z } from 'zod';

/**
 * Profile field rules. Sign up (F0001-US-1) collects them and edit profile (F0001-US-3) changes them,
 * so they live in shared/ and both features import them from here.
 */

/** Usernames that could be confused with pages or staff. Compared after lowercasing. */
const RESERVED_USERNAMES = new Set([
  'admin', 'root', 'support', 'api', 'me', 'profile', 'signin', 'signup', 'settings', 'help', 'null', 'undefined',
]);

/** "Alice_1" → "alice_1". Letters, digits and _ only, 3–30 characters, not reserved. */
export const UsernameSchema = z
  .string({ error: 'Choose a username.' })
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, 'Use 3–30 letters, numbers or underscores.')
  .refine((value) => !RESERVED_USERNAMES.has(value), 'That username is not available.');

/** Up to 280 characters. An empty bio (or null) is stored as NULL. */
export const BioSchema = z
  .string({ error: 'Bio must be text.' })
  .trim()
  .max(280, 'Use at most 280 characters.')
  .transform((value) => (value === '' ? null : value))
  .nullable();

/** What the API returns for a profile. Never the user id, never anything from the users table. */
export type Profile = {
  username: string;
  bio: string | null;
  createdAt: string; // dates become ISO strings in JSON, e.g. "2026-12-21T10:00:00.000Z"
  updatedAt: string;
};
