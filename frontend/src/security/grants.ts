/**
 * What a sub-user may do, for each location and each floor. Plain data, read by the server and the
 * pages; the server is what enforces it (proxy.ts, the pages and the floors' services), the pages only
 * leave out what would be refused.
 *
 * Three rights, each given by itself. None of them gives another:
 * - View: sees the floor's dashboard (and its 3D view, when the location's 3D View is ticked), and changes nothing.
 * - Edit: changes the floor: layout, equipment, device mapping, clusters, operators, pop-ups and time settings.
 *   It takes nothing away: a save that would remove a card, a zone or a piece of equipment needs Delete as well.
 * - Delete: deletes the floor's dashboard or the floor, its elements, pictures and pop-ups. It edits nothing.
 * Nothing can be edited or deleted unseen: Edit and Delete work only on a floor the person may also view
 * (`allows`). Given without View they are kept as the master user ticked them, and do nothing until View is given.
 * A floor with no View is not shown to the sub-user at all.
 * What is set on a location holds for every floor of it, until a floor is given its own setting. A floor has one
 * dashboard, so a floor's setting is its dashboard's setting.
 *
 * A location is opened in two ways, given one by one: its dashboards ("Dashboard") and its 3D view ("3D View").
 * Each needs its own tick and at least one floor to view. The 3D view is open only when it was ticked; the
 * dashboards are open unless the tick was taken away.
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
  /** The location's 3D view may be opened (left out: no, it is given explicitly). */
  threeD?: boolean;
}
/** By location id. */
export type Access = Record<string, LocationAccess>;

export const NO_GRANT: Grant = { view: false, edit: false, delete: false };

/** A grant as it was ticked: each right by itself, none added. */
export function cleanGrant(raw: unknown): Grant {
  const g = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<Record<Need, unknown>>;
  return { view: g.view === true, edit: g.edit === true, delete: g.delete === true };
}

/** The ways into a location as a setting says them. */
const dashboardOpen = (place: LocationAccess) => place.dashboard !== false;
const threeDOpen = (place: LocationAccess) => place.threeD === true;
/** Is this way into a location ticked? */
export const surfaceTicked = (place: LocationAccess, surface: Surface): boolean => (surface === "dashboard" ? dashboardOpen(place) : threeDOpen(place));

/** The grant of one floor as it was ticked: its own setting when it has one, otherwise its location's. What it lets the person do: `allows`. */
export function grantOf(access: Access | undefined, location: string, floor: string | null): Grant {
  const place = access?.[location];
  if (!place) return NO_GRANT;
  return (floor !== null && Object.hasOwn(place.floors, floor) && place.floors[floor]) || place.all;
}

/** Does the right work: it is ticked, the floor may be viewed, and the location can be opened one way or the other. */
const works = (place: LocationAccess, grant: Grant, need: Need) => grant.view && grant[need] && (dashboardOpen(place) || threeDOpen(place));

/** May this be done on the floor (floor null: on the location as a whole)? The one rule, used by the server and the pages. */
export function allows(access: Access | undefined, location: string, floor: string | null, need: Need): boolean {
  const place = access?.[location];
  return !!place && works(place, grantOf(access, location, floor), need);
}

/** May this be done on any floor at all, of any location? */
export const allowsSomewhere = (access: Access | undefined, need: Need): boolean => Object.values(access ?? {}).some((place) => [place.all, ...Object.values(place.floors)].some((g) => works(place, g, need)));

/** True when anything of the location may be seen: the location itself, or one of its floors. */
export function seesLocation(access: Access | undefined, location: string): boolean {
  const place = access?.[location];
  return !!place && [place.all, ...Object.values(place.floors)].some((g) => works(place, g, "view"));
}

/** May the location be opened this way: the tick of that way, and something of the location to view. */
export function opensSurface(access: Access | undefined, location: string, surface: Surface): boolean {
  const place = access?.[location];
  return !!place && seesLocation(access, location) && surfaceTicked(place, surface);
}

const either = (a: Grant, b: Grant): Grant => ({ view: a.view || b.view, edit: a.edit || b.edit, delete: a.delete || b.delete });

/**
 * The access of a person in several IOsense roles: everything any of the roles gives. A floor gets
 * the most any role gives it (its own setting, or its location's); a way into a location (Dashboard,
 * 3D View) is open when a role that shows something of the location opens it.
 */
export function unionAccess(list: Access[]): Access {
  const out: Access = {};
  for (const access of list) {
    for (const [id, place] of Object.entries(access)) {
      const shows = seesLocation(access, id);
      const [dashboard, threeD] = [shows && dashboardOpen(place), shows && threeDOpen(place)];
      const had = out[id];
      if (!had) {
        out[id] = { all: { ...place.all }, floors: { ...place.floors }, dashboard, threeD };
        continue;
      }
      const floors: LocationAccess["floors"] = {};
      for (const key of new Set([...Object.keys(had.floors), ...Object.keys(place.floors)])) floors[key] = either(had.floors[key] ?? had.all, place.floors[key] ?? place.all);
      out[id] = { all: either(had.all, place.all), floors, dashboard: had.dashboard || dashboard, threeD: had.threeD || threeD };
    }
  }
  // A location no role gives View of: its ways in are shown as the roles have them ticked. Nothing opens by it.
  for (const [id, place] of Object.entries(out)) {
    if ([place.all, ...Object.values(place.floors)].some((g) => g.view)) continue;
    const given = list.flatMap((access) => access[id] ?? []);
    out[id] = { ...place, dashboard: given.some(dashboardOpen), threeD: given.some(threeDOpen) };
  }
  return out;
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
  return allows(viewer.access, location, floor, need);
}
/** May the person open the location's dashboards, or its 3D view (the pages hide the button; the server refuses the page). */
export function mayOpen(viewer: ViewerInfo | null | undefined, location: string, surface: Surface): boolean {
  if (!viewer || viewer.kind === "open" || viewer.kind === "master") return true;
  if (viewer.kind === "blocked") return false;
  return opensSurface(viewer.access, location, surface);
}
/** Adding a floor and setting a location up are the master user's (and, while nobody is identified, as before). */
export const mayManage = (viewer: ViewerInfo | null | undefined): boolean => !viewer || viewer.kind === "open" || viewer.kind === "master";
