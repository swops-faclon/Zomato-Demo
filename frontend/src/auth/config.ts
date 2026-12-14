import "server-only";

/**
 * Server-side session settings. Everything is overridable from .env.
 * The IOsense addresses are not set here: each sign-in names its own IOsense site (auth/iosenseSite.ts).
 */
export const SESSION_COOKIE = "iosense_session";

/** Cookie lifetime. The IOsense JWT may expire sooner; a 401 ends the session. */
export const SESSION_MAX_AGE_SECONDS = Number(
  process.env.SESSION_MAX_AGE_SECONDS || 60 * 60 * 8,
);
