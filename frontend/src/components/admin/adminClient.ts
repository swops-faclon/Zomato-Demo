"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Access } from "@/security/grants";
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
  configured: SubUser | null;
}
export interface IOsensePeople {
  master: { userId: string; email: string; name: string };
  users: IOsensePerson[];
  notInAccount: SubUser[];
  warning?: string;
}

/** One line for a sub-user: where they have access. */
export function summary(access: Access, locations: LocationOverview[]): string {
  const parts = locations
    .map((l) => {
      const place = access[l.id];
      const seen = l.floors.filter((f) => ((place?.floors[f.key] ?? place?.all)?.view ?? false)).length;
      return seen ? `${l.name} · ${seen === l.floors.length && place?.all.view ? "all floors" : `${seen} ${seen === 1 ? "floor" : "floors"}`}` : place?.all.view ? `${l.name}` : "";
    })
    .filter(Boolean);
  return parts.length ? parts.join(", ") : "No access yet";
}

/** The master account's sub-users from IOsense; reload() asks again. */
export function useIOsensePeople() {
  const [people, setPeople] = useState<IOsensePeople | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  // Several reads can be in flight (one after each change): only the latest one asked is shown.
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const ask = ++latest.current;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/iosense-sub-users", { cache: "no-store" });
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
