/**
 * The application inside the IOsense portal (the fix of 2026-12-14). Not "server-only": the proxy reads it.
 *
 * The IOsense portal opens the application inside a frame of its own page (demo.iosense.io holds the
 * deployed copy), so the application's cookies are those of a frame of another site. A browser keeps
 * them there only when they are SameSite=None and Secure. With SameSite=Lax, as before, a sign-in inside
 * the portal was accepted and forgotten at once: the next page found nobody signed in, and the same SSO
 * token pasted again was refused, as one already used.
 *
 * - Served by `next start` (production): SameSite=None; Secure. Opened on its own, the application
 *   keeps its cookies as before.
 * - Not Partitioned: a partitioned cookie is another cookie than the one a browser holds from before,
 *   so it could neither replace nor clear it (sign-out left the earlier one in place). A browser that
 *   refuses every other site's cookie (Safari; Chrome's incognito windows) still keeps no sign-in
 *   inside the portal: there the application is opened in a tab of its own.
 * - `next dev` (plain http): SameSite=Lax, as before.
 * - SESSION_SAME_SITE (lax, strict or none) still decides when it is set.
 * - Such cookies go along with requests that other sites' pages make, so a request that changes
 *   anything is taken only from this application's own pages (`fromOwnPage`, checked in proxy.ts).
 */
export function cookiePolicy() {
  const named = process.env.SESSION_SAME_SITE;
  const production = process.env.NODE_ENV === "production";
  const sameSite: "lax" | "strict" | "none" = named === "lax" || named === "strict" || named === "none" ? named : production ? "none" : "lax";
  return {
    httpOnly: true,
    sameSite,
    secure: sameSite === "none" || production,
    path: "/",
  };
}

/**
 * Did a page of this application make this request? The browser's own Sec-Fetch-Site says where the
 * request comes from (a proxy in front does not change it); a browser without it is judged by Origin.
 * A request with neither is no browser page's (a browser names one or the other when it sends one that
 * changes something), so another site's page cannot have made it.
 */
export function fromOwnPage(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = headers.get("origin");
  if (!origin) return true;
  try {
    const from = new URL(origin).host;
    return from === headers.get("x-forwarded-host") || from === headers.get("host");
  } catch {
    return false;
  }
}

/** Methods that only read. */
export const READS_ONLY = new Set(["GET", "HEAD", "OPTIONS"]);
