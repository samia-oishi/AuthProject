import { useSyncExternalStore } from 'react';

/**
 * Remembers the email of a sign-up that is waiting for its code, in sessionStorage
 * (this tab only, gone when the tab closes). It's only the EMAIL — never the password or the code.
 * After a refresh the page can then offer "Continue verifying alice@example.com".
 */
const KEY = 'pendingSignupEmail';
const listeners = new Set<() => void>();

export function savePendingSignup(email: string) {
  sessionStorage.setItem(KEY, email);
  listeners.forEach((notify) => notify());
}

export function clearPendingSignup() {
  sessionStorage.removeItem(KEY);
  listeners.forEach((notify) => notify());
}

/**
 * The pending email, or null. useSyncExternalStore reads a value that lives outside React:
 * on the server (no sessionStorage there) it uses the third function and returns null.
 */
export function usePendingSignup(): string | null {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => sessionStorage.getItem(KEY),
    () => null,
  );
}
