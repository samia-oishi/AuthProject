/** Every page of the site, in one place. Use ROUTES.SIGN_IN instead of typing '/signin'. */
export const ROUTES = {
  HOME: '/',
  SIGN_UP: '/signup',
  SIGN_IN: '/signin',
  PROFILE: '/profile',
  SERVICE_UNAVAILABLE: '/service-unavailable',
} as const;

/** Where to send someone whose session ended while they were on /profile. */
export const SESSION_EXPIRED_URL = `${ROUTES.SIGN_IN}?expired=1&returnTo=${encodeURIComponent(ROUTES.PROFILE)}`;

/** Pages only a signed-in user may open (proxy.ts sends visitors to sign in). */
export const PROTECTED_ROUTES: readonly string[] = [ROUTES.PROFILE];

/** Pages only a visitor may open (proxy.ts sends signed-in users home). */
export const GUEST_ONLY_ROUTES: readonly string[] = [ROUTES.SIGN_IN, ROUTES.SIGN_UP];
