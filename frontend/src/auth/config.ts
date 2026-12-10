import "server-only";

/** Server-side IOsense + session settings. Everything is overridable from .env. */
export const IOSENSE_BASE_URL = (
  process.env.IOSENSE_BASE_URL || "https://connector.iosense.io"
).replace(/\/+$/, "");

export const IOSENSE_ORGANISATION =
  process.env.IOSENSE_ORGANISATION || "https://iosense.io";

/** Where a person goes to sign in: the IOsense portal, which opens this application with a one-time SSO token. */
export const IOSENSE_PORTAL_URL = process.env.IOSENSE_PORTAL_URL || IOSENSE_ORGANISATION;

export const SESSION_COOKIE = "iosense_session";

/** Cookie lifetime. The IOsense JWT may expire sooner; a 401 ends the session. */
export const SESSION_MAX_AGE_SECONDS = Number(
  process.env.SESSION_MAX_AGE_SECONDS || 60 * 60 * 8,
);
