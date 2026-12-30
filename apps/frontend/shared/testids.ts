/**
 * data-testid values for app-wide pieces. The Playwright tests import these same constants,
 * so renaming one breaks the build instead of silently breaking a test.
 */
export const HEADER_IDS = {
  ROOT: 'header',
  LOGO: 'header-logo',
  LOADING: 'header-loading',
  SIGN_IN_LINK: 'header-sign-in-link',
  REGISTER_LINK: 'header-register-link',
  PROFILE_LINK: 'header-profile-link', // signed in (F0001-US-2)
  SIGN_OUT_BUTTON: 'header-sign-out', // signed in (F0001-US-2)
} as const;

export const FOOTER_IDS = { ROOT: 'footer' } as const;

export const HOME_IDS = {
  TITLE: 'home-title',
  API_ERROR: 'home-api-error',
} as const;

export const ERROR_PAGE_IDS = {
  NOT_FOUND: 'not-found-page',
  SERVICE_UNAVAILABLE: 'service-unavailable-page',
  TRY_AGAIN: 'service-unavailable-try-again',
} as const;

export const PROFILE_PAGE_IDS = { SIGNED_IN_AS: 'profile-signed-in-as' } as const;
