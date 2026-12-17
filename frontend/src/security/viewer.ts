import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { HOME_LOCATION, locationOf } from "@/services/dashboard/locations";
import { ACCESS_COOKIE, readAccessToken, readToken, signToken } from "./access";
import { allows, allowsSomewhere, opensSurface, seesLocation, type Access, type Need, type Surface, type ViewerInfo } from "./grants";
import { resolveIosensePerson } from "./subUsers";

/**
 * Who is using the application, as far as access goes. One place, used by the route guard
 * (proxy.ts), the pages and the APIs.
 *
 * - master: the Admin, verified with the Admin's password (the access session of security/access.ts), or
 *   the IOsense master account itself, signed in with SSO (IOsense says it has no master above it).
 *   The master user owns the account: every location and floor, and the Administration page.
 * - sub: a sub-user of the master account in IOsense, signed in with their own IOsense login (IOUSER_COOKIE,
 *   set at SSO sign-in): one the master user set up here, or one in the master account's IOsense list with a
 *   role. Their grants are the access of their IOsense roles, or their own (Custom). Held to them on every
 *   page and every API, whatever Security Mode is.
 *   Sign-in is by IOsense SSO only (2026-12-10): the app accounts with a password of before sign in no more.
 * - blocked: a sub-user who is suspended. Nothing is shown and no data is given.
 * - null: nobody is identified. The application's other rules decide (Security Mode).
 * Every cookie here is signed by the server and httpOnly: a browser can neither make nor change one.
 */
export type Viewer =
  | { kind: "master"; name: string; signIn: "app" | "iosense"; /** iosense: the organisation of that SSO sign-in. */ organisation?: string; /** iosense: the e-mail address of the IOsense login. */ email?: string }
  | { kind: "sub"; id: string; name: string; organisation: string; signIn: "app" | "iosense"; access: Access; email?: string }
  | { kind: "blocked"; name: string }
  | null;

/** The session cookie of the app-account sub-users of before SSO-only sign-in: no longer read, only cleared at sign-out. */
export const SUB_COOKIE = "bms_sub";

/**
 * The IOsense login of this browser's own SSO sign-in, signed. It says who signed in; it carries no token.
 * role: what IOsense said at that sign-in (master: an account with no master above it; sub: a sub-user
 * of `masters`; unknown: IOsense did not say, held as a sub-user). A cookie from before 2026-12-10 has no role.
 */
export const IOUSER_COOKIE = "iosense_user";
export const IOUSER_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
export interface IoUser {
  userId: string;
  email: string;
  organisation: string;
  role?: "master" | "sub" | "unknown";
  name?: string;
  /** The IOsense user ids of the master accounts above a sub-user. */
  masters?: string[];
}
export const makeIoUserToken = (who: IoUser): string => signToken("iouser", who, IOUSER_MAX_AGE_SECONDS);

type Jar = (name: string) => string | undefined;

export function viewerOf(cookie: Jar): Viewer {
  const admin = readAccessToken(cookie(ACCESS_COOKIE));
  if (admin?.role === "admin") return { kind: "master", name: admin.displayName, signIn: "app" };
  const io = readToken<IoUser>("iouser", cookie(IOUSER_COOKIE));
  if (io) {
    // The IOsense master account: the owner of the account, so the master user of its organisation.
    if (io.role === "master") return { kind: "master", name: io.name || io.email || "IOsense master account", signIn: "iosense", organisation: io.organisation, ...(io.email ? { email: io.email } : {}) };
    // Their access: their own ticks (Custom), or what their IOsense roles are given (security/subUsers.ts).
    const { user, listed, access } = resolveIosensePerson(io.organisation, io);
    const masters = Array.isArray(io.masters) ? io.masters : [];
    const email = io.email ? { email: io.email } : {};
    if (user) {
      // Tied to a master account: only while IOsense, at this person's sign-in, named that account as their master.
      const underMaster = !user.masterUserId || masters.includes(user.masterUserId);
      if (underMaster) return user.suspended ? { kind: "blocked", name: user.name } : { kind: "sub", id: user.id, name: user.name, organisation: io.organisation, signIn: "iosense", access, ...email };
    } else if (listed && masters.includes(listed.masterUserId)) {
      // Never set up here, but in the master account's IOsense list: the access of their IOsense roles.
      return { kind: "sub", id: `io:${listed.userId || listed.email}`, name: listed.name || io.name || io.email || "IOsense sub-user", organisation: io.organisation, signIn: "iosense", access, ...email };
    }
  }
  return null;
}

/** What a page may know of the viewer. */
export const viewerInfo = (viewer: Viewer): ViewerInfo => (viewer === null ? { kind: "open", name: "" } : viewer.kind === "sub" ? { kind: "sub", name: viewer.name, signIn: viewer.signIn, access: viewer.access, ...(viewer.email ? { email: viewer.email } : {}) } : viewer.kind === "master" ? { kind: "master", name: viewer.name, signIn: viewer.signIn, ...(viewer.email ? { email: viewer.email } : {}) } : { kind: viewer.kind, name: viewer.name });

/**
 * A short mark of who is using the browser and what they may do. Each page carries the mark it was made for
 * (data-grants), and the watch (security/SecurityWatch.tsx) asks for the mark of now: when it differs, the master
 * user changed the person's access, and the page is drawn again by the server. The mark says nothing by itself.
 */
export const accessMark = (viewer: Viewer): string => createHash("sha256").update(JSON.stringify(viewer === null ? null : [viewer.kind, viewer.kind === "sub" ? [viewer.id, viewer.organisation, viewer.access] : viewer.name])).digest("hex").slice(0, 16);

/** May the viewer do this on a floor (floor null: on the location as a whole)? Nobody identified: the other rules decide, so yes here. */
export function can(viewer: Viewer, location: string, floor: string | null, need: Need): boolean {
  if (viewer === null || viewer.kind === "master") return true;
  if (viewer.kind === "blocked") return false;
  return allows(viewer.access, location, floor, need);
}
/** May the viewer see anything of the location? */
export const seesAny = (viewer: Viewer, location: string): boolean => viewer === null || viewer.kind === "master" || (viewer.kind === "sub" && seesLocation(viewer.access, location));
/** May the viewer open the location's dashboards, or its 3D view? Checked one by one, on the server. */
export const opens = (viewer: Viewer, location: string, surface: Surface): boolean => viewer === null || viewer.kind === "master" || (viewer.kind === "sub" && opensSurface(viewer.access, location, surface));
export const isMaster = (viewer: Viewer): boolean => viewer?.kind === "master";
/** Adding a floor and setting a location up: the master user, and (as before) a browser nobody is identified in. Never a sub-user. */
export const mayManage = (viewer: Viewer): boolean => viewer === null || viewer.kind === "master";

/** The location of an added floor of an organisation, read from the saved list of floors; null when the floor is not in it. */
export function locationOfAddedFloor(organisation: string, floorId: string): string | null {
  const target = process.env.FLOORS_FILE || path.join(process.cwd(), "data", "floors.json");
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return null;
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { organisations?: Record<string, { id?: string; location?: string }[]> } | null;
    const floor = (parsed?.organisations?.[organisation] ?? []).find((f) => f?.id === floorId);
    if (!floor) return null;
    return locationOf(floor);
  } catch {
    return null;
  }
}

/**
 * What a request to an API needs, for a sub-user. One table for every data API, so no address is
 * left out: an address that is not named here is the 5th floor's (the first dashboard's data).
 * - open: no grant is needed (sign-in, sign-out, who am I, the Security Mode setting).
 * - master: the master user only.
 * - any: a sub-user who may view anything; the handler gives only what the sub-user may see.
 * - anyEdit: a sub-user who may edit a floor, whichever it is: the account's lists of devices and clusters, for the editors.
 * - floor: the right `need` on that floor. A read needs View, and what only the editors read needs Edit; a DELETE
 *   needs Delete, whatever it takes away; every other change needs Edit. (A change that would take an element away
 *   is refused without Delete by the floor's own service: services/dashboard/keptElements.ts.)
 */
export type ApiRule = { rule: "open" } | { rule: "master" } | { rule: "any" } | { rule: "anyEdit" } | { rule: "floor"; floor: string; added: boolean; need: Need };

/** What a floor of the 4th floor's kind answers to its editors only: no dashboard and no 3D view shows it. */
const EDITORS_READ = new Set(["options", "cluster", "cluster-outputs", "detect", "design"]);
/** The same on the 5th floor (/api/floor5/…). Its picture is drawn on the dashboard. */
const EDITORS_READ_5 = new Set(["mapping", "layout", "plan"]);
/** The functions of the generic reader of IOsense data that the editors use; the others are the master user's. */
const EDITOR_FUNCTIONS = new Set(["getLastDataPoints"]);

export function apiRule(pathname: string, method: string): ApiRule {
  const parts = pathname.split("/").filter(Boolean).slice(1); // after "api"
  const read = method === "GET" || method === "HEAD";
  const need: Need = read ? "view" : method === "DELETE" ? "delete" : "edit";
  const [first, second, third] = parts;
  if (first === "auth" || first === "access" || first === "security-mode") return { rule: "open" };
  if (first === "admin") return { rule: "master" };
  // The list and a location's picture are read by anyone signed in (the handler gives a sub-user only their own locations); adding, changing and deleting a location is the master user's.
  if (first === "locations") return read && (parts.length === 1 || third === "image") ? { rule: "any" } : { rule: "master" };
  if (first === "floors") {
    if (!second) return read ? { rule: "any" } : { rule: "master" };
    return { rule: "floor", floor: second, added: true, need: read && third && EDITORS_READ.has(third) ? "edit" : need };
  }
  if (first === "floor-settings") {
    if (!second) return read ? { rule: "any" } : { rule: "master" };
    // Starting a dashboard on a floor without one adds a dashboard: the master user's, as adding a floor is.
    if (third === "dashboard" && !read && method !== "DELETE") return { rule: "master" };
    return { rule: "floor", floor: second, added: second !== "4" && second !== "5", need };
  }
  if (first === "floor4") {
    // The same lists for every floor (the 5th floor's EDIT reads them here too).
    if (read && (second === "options" || second === "cluster")) return { rule: "anyEdit" };
    return { rule: "floor", floor: "4", added: false, need: read && second && EDITORS_READ.has(second) ? "edit" : need };
  }
  if (first === "floor5") return { rule: "floor", floor: "5", added: false, need: read && second && EDITORS_READ_5.has(second) ? "edit" : need };
  if (first === "iosense") return second && EDITOR_FUNCTIONS.has(second) ? { rule: "anyEdit" } : { rule: "master" };
  return { rule: "floor", floor: "5", added: false, need };
}

/** Does the sub-user pass the rule? */
export function passes(viewer: Extract<Viewer, { kind: "sub" }>, rule: ApiRule): boolean {
  if (rule.rule === "open") return true;
  if (rule.rule === "master") return false;
  if (rule.rule === "any") return allowsSomewhere(viewer.access, "view");
  if (rule.rule === "anyEdit") return allowsSomewhere(viewer.access, "edit");
  const location = rule.added ? locationOfAddedFloor(viewer.organisation, rule.floor) : HOME_LOCATION;
  return location !== null && allows(viewer.access, location, rule.floor, rule.need);
}
