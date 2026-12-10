/**
 * What a sub-user may do, for each location and each floor. Plain data, read by the server and the
 * pages; the server is what enforces it (proxy.ts and the pages), the pages only hide what would
 * be refused.
 *
 * - View: sees the floor's dashboard and its 3D view.
 * - Edit: changes the floor's layout, equipment, device mapping and time settings.
 * - Delete: deletes the floor's dashboard.
 * Edit and Delete include View. A floor with nothing granted is not shown to the sub-user at all.
 * What is set on a location holds for every floor of it, until a floor is given its own setting.
 *
 * A location is opened in two ways, given one by one: its dashboards ("Open dashboards") and its 3D view.
 * Each needs its own tick and at least one floor to view. A setting saved before these ticks came
 * (no value) opens both, as it did then.
 */
/** What a person reads when the server refuses them. */
export const DENIED_MESSAGE = "You do not have permission to access this section. Please contact your administrator.";
/** The two ways into a location. */
export type Surface = "dashboard" | "threeD";
export interface Grant {
  view: boolean;
  edit: boolean;
  delete: boolean;
}
export type Need = keyof Grant;
export interface LocationAccess {
  all: Grant;
  /** A floor with its own setting, by its key: "4", "5" or the id of an added floor. */
  floors: Record<string, Grant>;
  /** The location's dashboards may be opened (left out: yes). */
  dashboard?: boolean;
  /** The location's 3D view may be opened (left out: yes). */
  threeD?: boolean;
}
/** By location id. */
export type Access = Record<string, LocationAccess>;

export const NO_GRANT: Grant = { view: false, edit: false, delete: false };

export function cleanGrant(raw: unknown): Grant {
  const g = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<Record<Need, unknown>>;
  const edit = g.edit === true;
  const del = g.delete === true;
  return { view: g.view === true || edit || del, edit, delete: del };
}

/** The grant of one floor: its own setting when it has one, otherwise its location's. */
export function grantOf(access: Access | undefined, location: string, floor: string | null): Grant {
  const place = access?.[location];
  if (!place) return NO_GRANT;
  return (floor !== null && place.floors[floor]) || place.all;
}

/** True when anything of the location is granted: the location itself, or one of its floors. */
export function seesLocation(access: Access | undefined, location: string): boolean {
  const place = access?.[location];
  return !!place && (place.all.view || Object.values(place.floors).some((g) => g.view)) && (place.dashboard !== false || place.threeD !== false);
}

/** May the location be opened this way: the tick of that way, and something of the location to view. */
export function opensSurface(access: Access | undefined, location: string, surface: Surface): boolean {
  return seesLocation(access, location) && access?.[location]?.[surface] !== false;
}

/** What a page shows of the person using it (never a password, never another user's data). */
export interface ViewerInfo {
  /** master: the Admin who owns the account. sub: a sub-user. blocked: a suspended sub-user. open: nobody is identified. */
  kind: "master" | "sub" | "blocked" | "open";
  name: string;
  /** How the master user or a sub-user signed in: the application's own sign-in, or IOsense SSO. */
  signIn?: "app" | "iosense";
  /** The e-mail address of the IOsense login (signed in with SSO): shown to that person only. */
  email?: string;
  /** A sub-user's grants. */
  access?: Access;
}

/** What the person may do on a floor, as the pages use it. An unidentified browser is held by the application's other rules only. */
export function mayOn(viewer: ViewerInfo | null | undefined, location: string, floor: string | null, need: Need): boolean {
  if (!viewer || viewer.kind === "open" || viewer.kind === "master") return true;
  if (viewer.kind === "blocked") return false;
  return grantOf(viewer.access, location, floor)[need];
}
/** May the person open the location's dashboards, or its 3D view (the pages hide the button; the server refuses the page). */
export function mayOpen(viewer: ViewerInfo | null | undefined, location: string, surface: Surface): boolean {
  if (!viewer || viewer.kind === "open" || viewer.kind === "master") return true;
  if (viewer.kind === "blocked") return false;
  return opensSurface(viewer.access, location, surface);
}
/** Adding a floor and setting a location up are the master user's (and, while nobody is identified, as before). */
export const mayManage = (viewer: ViewerInfo | null | undefined): boolean => !viewer || viewer.kind === "open" || viewer.kind === "master";
