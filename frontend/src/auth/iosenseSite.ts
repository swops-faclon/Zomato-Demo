import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { hostOf, siteHostOfKey, type IOsenseSite } from "./iosenseSiteRules";

/**
 * The IOsense sites this server talks to (rules: auth/iosenseSiteRules.ts). Not "server-only":
 * auth/sharedSession.ts reads it, and the proxy reads that.
 *
 * - The default site: IOSENSE_BASE_URL and IOSENSE_ORGANISATION when set, else IOsense's own
 *   (https://connector.iosense.io, "https://iosense.io"). Setting IOSENSE_BASE_URL pins the API:
 *   then no other site is tried.
 * - Any other site is written down here (data/iosense-sites.json, out of git; IOSENSE_SITES_FILE
 *   names another) once IOsense there has accepted a sign-in. A session of an organisation of that
 *   site is sent there; an organisation key naming a site that is not written down is sent to the
 *   default site, where its token is refused and the session ends.
 * - Each IOsense token is sent to the site that issued it: the session that carries it names the
 *   site (through its organisation key), and the token is bound to it when the session is read.
 */
export const DEFAULT_SITE: IOsenseSite = {
  api: (process.env.IOSENSE_BASE_URL || "https://connector.iosense.io").replace(/\/+$/, ""),
  organisation: process.env.IOSENSE_ORGANISATION || "https://iosense.io",
};

/** IOSENSE_BASE_URL is set: the operator named the API, and no other site is tried. */
export const SITE_PINNED = Boolean(process.env.IOSENSE_BASE_URL);

/** A site written down here, with the portal it was opened from. */
export type KnownSite = IOsenseSite & { portal: string; firstSeen: string; lastSeen: string };

const file = () => process.env.IOSENSE_SITES_FILE || path.join(process.cwd(), "data", "iosense-sites.json");

const API = /^https:\/\/connector\.[a-z0-9.-]+$/;
const usable = (s: unknown): s is KnownSite =>
  typeof s === "object" && s !== null && typeof (s as KnownSite).api === "string" && API.test((s as KnownSite).api) && typeof (s as KnownSite).organisation === "string" && typeof (s as KnownSite).portal === "string";

function readKnown(): Record<string, KnownSite> {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { sites?: Record<string, unknown> } | null;
    const known: Record<string, KnownSite> = {};
    for (const [host, site] of Object.entries(parsed?.sites ?? {})) {
      if (usable(site) && hostOf(site.api) === host) known[host] = site;
    }
    return known;
  } catch (e) {
    console.error("[auth] could not read the IOsense sites:", (e as Error)?.message);
    return {};
  }
}

/** The site an organisation key names, when it is written down here (null for the default site's organisations). */
export function knownSiteOf(organisation: string | null | undefined): KnownSite | null {
  const host = siteHostOfKey(organisation);
  return host ? readKnown()[host] ?? null : null;
}

/** The site a session of this organisation is sent to. */
export function siteOfOrganisation(organisation: string | null | undefined): IOsenseSite {
  const known = knownSiteOf(organisation);
  return known ? { api: known.api, organisation: known.organisation } : DEFAULT_SITE;
}

/** Writes a site down once IOsense there has accepted a sign-in. The default site is never written. */
export function rememberSite(site: IOsenseSite, portal: string): void {
  if (site.api === DEFAULT_SITE.api || !API.test(site.api)) return;
  try {
    const known = readKnown();
    const host = hostOf(site.api);
    const now = new Date().toISOString();
    known[host] = { api: site.api, organisation: site.organisation, portal, firstSeen: known[host]?.firstSeen ?? now, lastSeen: now };
    const target = file();
    mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
    const draft = `${target}.${process.pid}.tmp`;
    writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ sites: known }, null, 1), { mode: 0o600 });
    renameSync(/* turbopackIgnore: true */ draft, target);
  } catch (e) {
    console.error("[auth] could not write the IOsense site down:", (e as Error)?.message);
  }
}

// Which site issued each token of another site. Kept on globalThis: every bundle of the server shares it.
const MAX_TOKENS = 2000;
const bound: Map<string, IOsenseSite> = ((globalThis as { __iosenseSiteOfToken?: Map<string, IOsenseSite> }).__iosenseSiteOfToken ??= new Map());

/** Sends this token to this site from now on (a token of the default site needs nothing). */
export function bindToken(token: string | undefined, site: IOsenseSite): void {
  if (!token) return;
  if (site.api === DEFAULT_SITE.api) {
    bound.delete(token);
    return;
  }
  if (!bound.has(token) && bound.size >= MAX_TOKENS) bound.delete(bound.keys().next().value as string);
  bound.set(token, site);
}

/** The site a token is sent to: the one it was bound to, else the default site. */
export function siteOfToken(token: string | undefined): IOsenseSite {
  return (token && bound.get(token)) || DEFAULT_SITE;
}
