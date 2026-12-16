"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { allows, opensSurface, type Access, type Need } from "@/security/grants";
import type { SubUser } from "@/security/subUsers";
import type { LocationOverview } from "@/services/dashboard/locationOverview";

/** What the Administration page holds: the sub-users set up here, the people seen signing in, the locations. */
export interface AdminData {
  users: SubUser[];
  seen: { email: string; name: string }[];
  locations: LocationOverview[];
}

/** One of the master account's sub-users, as IOsense sub-user management lists them, with the access set up here. */
export interface IOsensePerson {
  userId: string;
  email: string;
  name: string;
  status: string;
  roles: string[];
  roleIds: string[];
  configured: SubUser | null;
  /** Where the person's access comes from (their IOsense roles, or their own ticks), and that access. */
  from: SubUser["accessFrom"];
  access: Access;
}
/** One IOsense role of the master account, with the access this application gives its people. */
export interface IOsenseRole {
  id: string;
  name: string;
  people: number;
  access: Access;
}
export interface IOsensePeople {
  master: { userId: string; email: string; name: string };
  users: IOsensePerson[];
  roles: IOsenseRole[];
  rolesReadAt: string | null;
  notInAccount: SubUser[];
  warning?: string;
}

/** One line for a sub-user: where they have access. */
export function summary(access: Access, locations: LocationOverview[]): string {
  const parts = locations
    .map((l) => {
      const whole = allows(access, l.id, null, "view");
      const seen = l.floors.filter((f) => allows(access, l.id, f.key, "view")).length;
      return seen ? `${l.name} · ${seen === l.floors.length && whole ? "all floors" : `${seen} ${seen === 1 ? "floor" : "floors"}`}` : whole ? `${l.name}` : "";
    })
    .filter(Boolean);
  return parts.length ? parts.join(", ") : "No access yet";
}

const RIGHTS: [Need, string][] = [["view", "View"], ["edit", "Edit"], ["delete", "Delete"]];
/** What an access lets a person do, in words: for each location they can open, the ways into it and each floor with its rights. */
export function assigned(access: Access, locations: LocationOverview[]): { id: string; name: string; ways: string; floors: { key: string; name: string; rights: string }[] }[] {
  const rights = (id: string, floor: string | null) => RIGHTS.filter(([need]) => allows(access, id, floor, need)).map(([, label]) => label).join(", ");
  return locations.flatMap((l) => {
    const ways = [opensSurface(access, l.id, "dashboard") ? "Dashboard" : "", opensSurface(access, l.id, "threeD") ? "3D View" : ""].filter(Boolean).join(", ");
    if (!ways) return [];
    const floors = l.floors.map((f) => ({ key: f.key, name: f.name, rights: rights(l.id, f.key) })).filter((f) => f.rights);
    return [{ id: l.id, name: l.name, ways, floors: floors.length ? floors : [{ key: "all", name: "Whole location", rights: rights(l.id, null) }] }];
  });
}

/** The master account's sub-users from IOsense; reload() asks IOsense again, reload(true) only rebuilds the list (with the access as it is now) from the last reading. */
export function useIOsensePeople() {
  const [people, setPeople] = useState<IOsensePeople | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  // Several reads can be in flight (one after each change): only the latest one asked is shown.
  const latest = useRef(0);
  const reload = useCallback(async (saved = false) => {
    const ask = ++latest.current;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/iosense-sub-users${saved ? "?saved=1" : ""}`, { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "IOsense did not give the sub-users.");
      if (ask === latest.current) setPeople(json.data as IOsensePeople);
    } catch (e) {
      if (ask === latest.current) setError((e as Error).message);
    } finally {
      if (ask === latest.current) setLoading(false);
    }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the first read of an outside system
  useEffect(() => void reload(), [reload]);
  return { people, error, loading, reload };
}
export type IOsensePeopleState = ReturnType<typeof useIOsensePeople>;

/** Sets up one of the master account's IOsense sub-users here (no access yet); the server checks the person against IOsense. */
export async function setUpIOsensePerson(userId: string): Promise<IOsensePeople & { user: SubUser }> {
  const res = await fetch("/api/admin/iosense-sub-users", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId }) });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "The sub-user could not be set up.");
  return json.data as IOsensePeople & { user: SubUser };
}

/** A call to the sub-users API; every answer carries the whole of the Administration data again. */
export async function sendAdmin(url: string, method: string, body?: unknown): Promise<AdminData & { user?: SubUser }> {
  const res = await fetch(url, { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "The change could not be saved.");
  return json.data as AdminData & { user?: SubUser };
}
