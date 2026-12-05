import { NextResponse } from "next/server";
import { ACCESS_COOKIE, accessCookieOptions, makeAccessToken, VISITOR_FLOOR } from "@/security/access";
import { adminNames, type PublicUser } from "@/security/users";
import { recordVisit, visitorKey } from "@/security/visitors";

const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
// Registrations of one address in the last ten minutes.
const asked = new Map<string, number[]>();

/**
 * A visit, after the visitor confirmed the details: { name, visitorId, host }. The profile is
 * saved (or brought up to date), the visit is added to the history, and the visitor's access
 * session is set: Floor 5 only. A visitor's details are not verified; that is why a visitor gets
 * the floor as a place and no monitoring data.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    // Refused below.
  }
  const name = clean(body.name, 80);
  const visitorId = clean(body.visitorId, 60);
  const host = clean(body.host, 80);
  if (!name) return json({ success: false, error: "Please enter your full name." }, 400);
  if (!visitorId) return json({ success: false, error: "Please enter your Visitor ID." }, 400);
  if (!adminNames().includes(host)) return json({ success: false, error: "Please choose whom you would like to meet." }, 400);

  const who = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const now = Date.now();
  const recent = (asked.get(who) ?? []).filter((t) => now - t < 600_000);
  if (recent.length >= 20) return json({ success: false, error: "Too many requests. Please wait a few minutes and try again." }, 429);
  recent.push(now);
  asked.set(who, recent);

  let returning = false;
  try {
    returning = recordVisit(name, visitorId, host, VISITOR_FLOOR).returning;
  } catch (e) {
    console.error("[visitor] the visit could not be saved:", (e as Error)?.message);
    return json({ success: false, error: "Your visit could not be saved. Please contact reception." }, 500);
  }
  const user: PublicUser = { userId: `visitor:${visitorKey(visitorId)}`, role: "visitor", displayName: name, host };
  const response = json({ success: true, user, floor: VISITOR_FLOOR, returning });
  response.cookies.set(ACCESS_COOKIE, makeAccessToken(user), accessCookieOptions());
  return response;
}
