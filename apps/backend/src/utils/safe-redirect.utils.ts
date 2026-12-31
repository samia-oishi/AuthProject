/**
 * Board, sign-in: "returnTo: relative path on your own site only (open redirect), else '/'".
 *
 * After sign-in we send the user back where they were, e.g. "/profile". If we blindly trusted
 * returnTo, an attacker could send a link like /signin?returnTo=https://evil.com and we'd forward
 * our user to a fake site. Tricks attackers use — all of these must become "/":
 *   "https://evil.com"   "//evil.com"   "/\evil.com"   "javascript:alert(1)"   "/%2F%2Fevil.com"   "/.//evil.com"
 */
const PLACEHOLDER_ORIGIN = 'http://placeholder.invalid';

export function safeRedirectPath(input: unknown, fallback = '/'): string {
  if (typeof input !== 'string' || input.length === 0 || input.length > 2048) return fallback;
  // Must start with exactly one "/" (a "//" start means "another website" to a browser).
  if (!input.startsWith('/') || input.startsWith('//') || input.startsWith('/\\')) return fallback;
  // No control characters (like line breaks) and no backslashes anywhere.
  if (/[\u0000-\u001f\u007f\\]/.test(input)) return fallback;
  try {
    // Let the URL parser decide: if it ends up on a different origin, refuse.
    const url = new URL(input, PLACEHOLDER_ORIGIN);
    if (url.origin !== PLACEHOLDER_ORIGIN) return fallback;
    const path = `${url.pathname}${url.search}${url.hash}`;
    // Check the RESULT again: the parser turns "/.//evil.com" into "//evil.com" (another website).
    // %2F and %5C are an encoded "/" and "\", so "/%2F%2Fevil.com" is a disguised "//" too.
    if (/^\/(\/|%2f|%5c)/i.test(path)) return fallback;
    return path;
  } catch {
    return fallback;
  }
}
