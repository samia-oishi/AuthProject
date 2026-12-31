/** A new email for every call, so tests can run at the same time and never collide. */
export function uniqueEmail(tag = 'user'): string {
  const email = `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.local`;
  usedEmails.push(email);
  return email;
}

/** Every email handed out so far. deleteTestRows() uses it to clean up. */
export const usedEmails: string[] = [];

/** A username that is new every time (3–30 characters, a-z 0-9 _). */
export function uniqueUsername(tag = 'u'): string {
  return `${tag}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** The profile fields every sign-up needs. A new username each call, so sign-ups never collide. */
export function profileFields(tag = 'u') {
  return { username: uniqueUsername(tag) };
}

export const STRONG_PASSWORD = 'correct horse battery staple 42';
export const OTHER_STRONG_PASSWORD = 'violet kettle marathon puzzle 77';
