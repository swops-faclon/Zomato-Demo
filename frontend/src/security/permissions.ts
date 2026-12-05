import type { PublicUser } from "./users";

/** The one floor a visitor may go to. */
export const VISITOR_FLOOR = 5;

/**
 * The floors a user may open on the 3D page while Security Mode is ON (no node code here, so the
 * browser can use it too). Admin and Employer: all nine. Visitor: Floor 5 only. Nobody: none.
 */
export function mayOpenFloor(user: PublicUser | null, floor: number): boolean {
  if (!user) return false;
  if (user.role === "visitor") return floor === VISITOR_FLOOR;
  return user.role === "admin" || user.role === "employer";
}
