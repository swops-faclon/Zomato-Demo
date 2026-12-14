/**
 * Which IOsense site a sign-in belongs to, worked out from the sign-in itself (the rule of 2026-12-14):
 * the application can be deployed for an organisation whose IOsense portal and API are on its own
 * domain, and no address has to be set for it.
 *
 * - The portal that opens the application is the address the launch link names (?portal=), else the
 *   page the browser came from (Referer), unless that is a page of this application.
 * - A portal under the default site's domain (iosense.io), or no portal: the default site, as before.
 * - Another portal (e.g. https://iot.customer.com): its own connector first (connector.iot.customer.com),
 *   then the one a level up (connector.customer.com), each with the portal as the "organisation"
 *   header, then the default site (a portal on its own domain that IOsense's own servers answer for).
 *   A site counts as tried only when nothing IOsense answered there; an answer from IOsense, even a
 *   refusal, ends the search, so a token is not handed round.
 * - An organisation of another site is kept under its IOsense id and that site's API host
 *   ("<id>@connector.customer.com"), so one site can never stand in for an organisation of another.
 *
 * Only plain functions here (no files, no environment): the tests read them directly.
 */
export interface IOsenseSite {
  /** The connector API, e.g. https://connector.iosense.io (no trailing slash). */
  api: string;
  /** Sent in the "organisation" header of every request. */
  organisation: string;
}

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** An address as the https origin of a DNS name (no IP address, no port, no user name), or null. */
export function portalOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  const labels = host.split(".");
  if (host.length > 253 || labels.length < 2 || !labels.every((l) => LABEL.test(l)) || /^\d+$/.test(labels[labels.length - 1])) return null;
  return `https://${host}`;
}

/** The host name of an address. */
export const hostOf = (address: string): string => new URL(address).hostname.toLowerCase();

const under = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/**
 * The portal that opened the application: the one the launch link names, else the page the browser
 * came from. Null when neither is a usable portal, or when it is this application itself.
 */
export function launchPortal(named: string | null | undefined, referer: string | null | undefined, ownHost: string | null | undefined): string | null {
  const portal = portalOrigin(named) ?? portalOrigin(referer);
  if (!portal) return null;
  const own = (ownHost ?? "").split(",")[0].trim().replace(/:\d+$/, "").toLowerCase();
  return own && hostOf(portal) === own ? null : portal;
}

/**
 * The IOsense sites to try for an SSO token, in order. `pinned`: the operator named the API
 * (IOSENSE_BASE_URL), and no other site is tried.
 */
export function siteCandidates(portal: string | null, fallback: IOsenseSite, pinned: boolean): IOsenseSite[] {
  if (pinned || !portal) return [fallback];
  const host = hostOf(portal);
  if (under(host, hostOf(fallback.organisation)) || under(host, hostOf(fallback.api))) return [fallback];
  const labels = host.split(".");
  const hosts = labels.length > 2 ? [host, labels.slice(1).join(".")] : [host];
  return [...hosts.map((h) => ({ api: `https://connector.${h}`, organisation: portal })), fallback];
}

/**
 * The key the application keeps an organisation under: IOsense's id for the default site, the id
 * and the site's API host for any other.
 */
export function organisationKey(id: string, site: IOsenseSite, fallback: IOsenseSite): string {
  return site.api === fallback.api ? id : `${id}@${hostOf(site.api)}`;
}

/** The API host an organisation key names, or null for an organisation of the default site. */
export function siteHostOfKey(key: string | null | undefined): string | null {
  if (!key) return null;
  const at = key.lastIndexOf("@");
  return at > 0 && at < key.length - 1 ? key.slice(at + 1).toLowerCase() : null;
}
