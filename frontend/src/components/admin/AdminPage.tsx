"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { NO_GRANT, type Access, type Grant, type Need } from "@/security/grants";
import type { SubUser } from "@/security/subUsers";
import { PASSWORD_RULE, PasswordField } from "./PasswordField";
import type { LocationOverview } from "@/services/dashboard/locationOverview";

export interface AdminData {
  users: SubUser[];
  seen: { email: string; name: string }[];
  locations: LocationOverview[];
}

const NEEDS: { need: Need; label: string }[] = [
  { need: "view", label: "View" },
  { need: "edit", label: "Edit" },
  { need: "delete", label: "Delete" },
];
const field = "mt-1.5 w-full rounded border border-[#CBD5E2] bg-white px-3 py-2 text-[14px] font-normal text-[#192839] outline-none focus:border-[#2F55D4] focus:shadow-[0_0_0_3px_rgba(47,85,212,0.15)]";
const label = "block text-[12.5px] font-semibold text-[#40566D]";
const plain = "min-h-[40px] cursor-pointer rounded border border-[#CBD5E2] bg-white px-3.5 text-[14px] font-semibold text-[#2F55D4] hover:bg-[#F1F5FA] disabled:cursor-not-allowed disabled:opacity-50";
const primary = "min-h-[40px] cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3.5 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50";
const chip = "whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold";
const kindChip = (kind: SubUser["kind"]) => <span className={`${chip} ${kind === "iosense" ? "border-[#2F55D4] bg-[#E6EBFA] text-[#2F55D4]" : "border-[#CBD5E2] bg-[#F1F5FA] text-[#40566D]"}`}>{kind === "iosense" ? "IOsense login" : "App account"}</span>;

/** Ticking Edit or Delete ticks View with it; unticking View clears the other two. */
function toggled(grant: Grant, need: Need): Grant {
  const next = { ...grant, [need]: !grant[need] };
  if (need === "view" && !next.view) return { ...NO_GRANT };
  if (next.edit || next.delete) next.view = true;
  return next;
}

/** One line under a sub-user's name: where they have access. */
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

/** The master account's sub-users from IOsense; reload() asks again. */
export function useIOsensePeople() {
  const [people, setPeople] = useState<IOsensePeople | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/iosense-sub-users", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "IOsense did not give the sub-users.");
      setPeople(json.data as IOsensePeople);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the first read of an outside system
  useEffect(() => void reload(), [reload]);
  return { people, error, loading, reload, setPeople };
}

/** Sets up one of the master account's IOsense sub-users here (no access yet); the server checks the person against IOsense. */
export async function setUpIOsensePerson(userId: string): Promise<IOsensePeople & { user: SubUser }> {
  const res = await fetch("/api/admin/iosense-sub-users", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId }) });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "The sub-user could not be set up.");
  return json.data as IOsensePeople & { user: SubUser };
}

async function send(url: string, method: string, body?: unknown): Promise<AdminData & { user?: SubUser }> {
  const res = await fetch(url, { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "The change could not be saved.");
  return json.data as AdminData & { user?: SubUser };
}

/** The form that adds a sub-user: an IOsense login (by its e-mail address) or an app account (a login name and a password). */
function AddSubUser({ onAdded, onClose }: { onAdded: (data: AdminData, user: SubUser) => void; onClose: () => void }) {
  const [kind, setKind] = useState<SubUser["kind"]>("iosense");
  const [name, setName] = useState("");
  const [person, setPerson] = useState("");
  const iosense = useIOsensePeople();
  const free = (iosense.people?.users ?? []).filter((u) => !u.configured);
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (kind === "iosense") {
        if (!person) throw new Error("Pick a sub-user of your IOsense master account.");
        const { user } = await setUpIOsensePerson(person);
        onAdded(await send("/api/admin/sub-users", "GET"), user);
        return;
      }
      const data = await send("/api/admin/sub-users", "POST", { kind, name, loginId, password });
      onAdded(data, data.user as SubUser);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <form data-testid="subuser-add-form" className="flex flex-col gap-3 rounded-lg border border-[#2F55D4] bg-white p-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h3 className="text-[15px] font-bold text-[#192839]">Add a sub-user</h3>
      <fieldset className="flex flex-col gap-2 text-[13px] text-[#192839]">
        <legend className={label}>HOW THE PERSON SIGNS IN</legend>
        <label className="mt-1.5 flex cursor-pointer items-start gap-2">
          <input type="radio" name="subuser-kind" checked={kind === "iosense"} data-testid="subuser-kind-iosense" onChange={() => setKind("iosense")} className="mt-[3px] accent-[#2F55D4]" />
          <span><b>IOsense login.</b> A sub-user of your IOsense master account. The person opens the application from the IOsense portal; the password stays in IOsense.</span>
        </label>
        <label className="flex cursor-pointer items-start gap-2">
          <input type="radio" name="subuser-kind" checked={kind === "app"} data-testid="subuser-kind-app" onChange={() => setKind("app")} className="mt-[3px] accent-[#2F55D4]" />
          <span><b>App account.</b> The person’s e-mail address as the login and a password made here, for a person with no IOsense login.</span>
        </label>
      </fieldset>
      {kind === "iosense" ? (
        <label className={label}>
          SUB-USER OF YOUR IOSENSE MASTER ACCOUNT
          <select value={person} disabled={iosense.loading || !!iosense.error} data-testid="subuser-iosense-pick" onChange={(e) => setPerson(e.target.value)} className={`${field} cursor-pointer`}>
            <option value="">{iosense.loading ? "Reading IOsense…" : free.length ? "Choose a person" : "Nobody left to set up"}</option>
            {free.map((u) => (
              <option key={u.userId} value={u.userId}>{u.name ? `${u.name} · ${u.email}` : u.email}</option>
            ))}
          </select>
          <span className="mt-1.5 block text-[12px] font-normal leading-relaxed">{iosense.error || "Read from IOsense sub-user management: only the sub-users of the master account are offered."}</span>
        </label>
      ) : (
        <>
          <label className={label}>
            NAME
            <input type="text" value={name} maxLength={60} data-testid="subuser-name" onChange={(e) => setName(e.target.value)} className={field} />
          </label>
          <label className={label}>
            EMAIL (USED AS THE LOGIN)
            <input type="email" autoComplete="off" placeholder="name@company.com" value={loginId} maxLength={120} data-testid="subuser-login" onChange={(e) => setLoginId(e.target.value)} className={field} />
          </label>
          <label className={label}>
            PASSWORD
            <PasswordField autoComplete="new-password" value={password} maxLength={200} data-testid="subuser-password" onChange={(e) => setPassword(e.target.value)} className={field} />
            <span data-testid="subuser-password-rule" className="mt-1 block text-[12px] font-normal normal-case tracking-normal text-[#40566D]">{PASSWORD_RULE}</span>
          </label>
        </>
      )}
      {error ? <p role="alert" data-testid="subuser-add-error" className="text-[13px] text-[#B42318]">{error}</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={busy} data-testid="subuser-add-cancel" onClick={onClose} className={plain}>Cancel</button>
        <button type="submit" disabled={busy} data-testid="subuser-add-save" className={primary}>{busy ? "Adding…" : "Add sub-user"}</button>
      </div>
      <p className="text-[12px] leading-relaxed text-[#40566D]">A new sub-user has no access until you tick it on the right and save.</p>
    </form>
  );
}

/** The grants of one sub-user: a row for each location, and under it a row for each of its floors. */
function AccessTable({ locations, draft, onChange }: { locations: LocationOverview[]; draft: Access; onChange: (next: Access) => void }) {
  const place = (id: string) => draft[id] ?? { all: NO_GRANT, floors: {} };
  const setAll = (id: string, need: Need) => onChange({ ...draft, [id]: { ...place(id), all: toggled(place(id).all, need) } });
  const setFloor = (id: string, key: string, need: Need) => {
    const p = place(id);
    onChange({ ...draft, [id]: { ...p, floors: { ...p.floors, [key]: toggled(p.floors[key] ?? p.all, need) } } });
  };
  const setSurface = (id: string, surface: "dashboard" | "threeD") => onChange({ ...draft, [id]: { ...place(id), [surface]: place(id)[surface] === false } });
  const follow = (id: string, key: string) => {
    const p = place(id);
    const floors = { ...p.floors };
    delete floors[key];
    onChange({ ...draft, [id]: { ...p, floors } });
  };
  const box = (on: boolean, id: string, text: string, press: () => void) => (
    <td className="border-t border-[#CBD5E2] px-3 py-2 text-center">
      <input type="checkbox" checked={on} aria-label={text} data-testid={id} onChange={press} className="h-[20px] w-[20px] cursor-pointer accent-[#2F55D4]" />
    </td>
  );
  return (
    <div className="overflow-x-auto rounded-lg border border-[#CBD5E2] bg-white">
      <table data-testid="access-table" className="w-full min-w-[520px] border-collapse text-[14px] text-[#192839]">
        <thead>
          <tr className="bg-[#40566D] text-left text-[12px] text-white">
            <th className="px-4 py-2.5 font-bold">Access by Location and Floor</th>
            {NEEDS.map((n) => (
              <th key={n.need} className="px-3 py-2.5 text-center font-bold">{n.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {locations.map((location) => {
            const p = place(location.id);
            return [
              <tr key={location.id} className="bg-[#E6EBFA]">
                <td className="border-t border-[#CBD5E2] px-4 py-2.5">
                  <span className="text-[16px] font-bold text-[#2F55D4]">{location.name}</span> <span className="text-[12px] text-[#40566D]">whole location</span>
                  {/* The two ways into the location, given one by one. */}
                  <span className="ml-4 inline-flex flex-wrap items-center gap-x-4 gap-y-1 align-middle text-[12.5px] font-semibold text-[#192839]">
                    {([["dashboard", "Dashboard"], ["threeD", "3D View"]] as const).map(([surface, text]) => (
                      <label key={surface} className="inline-flex cursor-pointer items-center gap-1.5">
                        <input type="checkbox" checked={p[surface] !== false} data-testid={`access-${location.id}-${surface}`} onChange={() => setSurface(location.id, surface)} className="h-[18px] w-[18px] cursor-pointer accent-[#2F55D4]" />
                        {text}
                      </label>
                    ))}
                  </span>
                </td>
                {NEEDS.map((n) => box(p.all[n.need], `access-${location.id}-all-${n.need}`, `${location.name}: ${n.label}`, () => setAll(location.id, n.need)))}
              </tr>,
              ...location.floors.map((floor) => {
                const own = p.floors[floor.key];
                const grant = own ?? p.all;
                return (
                  <tr key={`${location.id}-${floor.key}`} data-own={!!own}>
                    <td className="border-t border-[#CBD5E2] py-2 pl-9 pr-4">
                      <span className="font-semibold">{floor.name}</span>{" "}
                      {own ? (
                        <button type="button" data-testid={`access-${location.id}-${floor.key}-follow`} onClick={() => follow(location.id, floor.key)} className="cursor-pointer text-[12px] font-semibold text-[#2F55D4] underline">
                          set for this floor · use the location’s
                        </button>
                      ) : (
                        <span className="text-[12px] text-[#40566D]">same as location</span>
                      )}
                    </td>
                    {NEEDS.map((n) => box(grant[n.need], `access-${location.id}-${floor.key}-${n.need}`, `${location.name}, ${floor.name}: ${n.label}`, () => setFloor(location.id, floor.key, n.need)))}
                  </tr>
                );
              }),
              location.floors.length === 0 ? (
                <tr key={`${location.id}-none`}>
                  <td colSpan={4} className="border-t border-[#CBD5E2] py-2 pl-9 pr-4 text-[12.5px] text-[#40566D]">No floor yet. What is set on the location holds for the floors that are added later.</td>
                </tr>
              ) : null,
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}

/** One sub-user: who they are, suspend, a new password (app account), remove, and their grants. */
export function SubUserPanel({ user, locations, onData }: { user: SubUser; locations: LocationOverview[]; onData: (data: AdminData) => void }) {
  const [draft, setDraft] = useState<Access>(user.access);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [newPassword, setNewPassword] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(user.access);
  const run = async (work: () => Promise<AdminData>, done?: () => void) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      onData(await work());
      done?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const url = `/api/admin/sub-users/${user.id}`;
  return (
    <div data-testid="subuser-panel" data-user={user.id} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#CBD5E2] bg-white px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span data-testid="subuser-panel-name" className="text-[20px] font-bold text-[#192839]">{user.name}</span>
            {kindChip(user.kind)}
            <span data-testid="subuser-state" className={`${chip} ${user.suspended ? "border-[#B42318] bg-[#FDF5F4] text-[#B42318]" : "border-[#008542] bg-[#F3FBF4] text-[#008542]"}`}>{user.suspended ? "Suspended" : "Active"}</span>
          </div>
          <p className="mt-0.5 truncate text-[13px] text-[#40566D]">{user.kind === "iosense" ? `${user.email} · the password is managed in IOsense` : `Login: ${user.loginId} · the password is set and never shown`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} data-testid="subuser-suspend" onClick={() => void run(() => send(url, "PUT", { suspended: !user.suspended }))} className={plain}>{user.suspended ? "Resume" : "Suspend"}</button>
          {user.kind === "app" ? <button type="button" disabled={busy} data-testid="subuser-reset" onClick={() => setNewPassword("")} className={plain}>Reset password</button> : null}
          <button type="button" disabled={busy} data-testid="subuser-remove" onClick={() => setRemoving(true)} className={`${plain} text-[#B42318]`}>Remove sub-user</button>
        </div>
      </div>
      {newPassword !== null ? (
        <form className="flex flex-wrap items-end gap-3 rounded-lg border border-[#CBD5E2] bg-white px-5 py-4" onSubmit={(e) => { e.preventDefault(); void run(() => send(url, "PUT", { password: newPassword }), () => setNewPassword(null)); }}>
          <label className={`${label} min-w-[220px] flex-1`}>
            NEW PASSWORD
            <PasswordField autoComplete="new-password" value={newPassword} maxLength={200} data-testid="subuser-new-password" onChange={(e) => setNewPassword(e.target.value)} className={field} />
            <span className="mt-1 block text-[12px] font-normal normal-case tracking-normal text-[#40566D]">{PASSWORD_RULE}</span>
          </label>
          <button type="button" disabled={busy} onClick={() => setNewPassword(null)} className={plain}>Cancel</button>
          <button type="submit" disabled={busy} data-testid="subuser-new-password-save" className={primary}>Save password</button>
        </form>
      ) : null}
      {removing ? (
        <div role="alertdialog" aria-label="Remove sub-user" data-testid="subuser-remove-confirm" className="flex flex-wrap items-center gap-3 rounded-lg border border-[#B42318] bg-[#FDF5F4] px-5 py-4 text-[14px] text-[#192839]">
          <p className="min-w-0 flex-1">Remove <b>{user.name}</b>? The person can no longer open any location. No floor and no other user is changed.</p>
          <button type="button" disabled={busy} onClick={() => setRemoving(false)} className={plain}>Cancel</button>
          <button type="button" disabled={busy} data-testid="subuser-remove-yes" onClick={() => void run(() => send(url, "DELETE"))} className="min-h-[40px] cursor-pointer rounded border border-[#B42318] bg-[#B42318] px-3.5 text-[14px] font-semibold text-white disabled:opacity-50">Remove</button>
        </div>
      ) : null}
      <AccessTable locations={locations} draft={draft} onChange={(next) => { setDraft(next); setSaved(false); }} />
      <p className="rounded border border-[#CBD5E2] bg-[#F1F5FA] px-4 py-3 text-[13px] leading-relaxed text-[#40566D]">
        <b className="text-[#192839]">Dashboard</b> and <b className="text-[#192839]">3D View</b> open that view of the location, each on its own. <b className="text-[#192839]">View</b> shows the floor in the views that are open. <b className="text-[#192839]">Edit</b> changes layout, equipment, device mapping and time settings. <b className="text-[#192839]">Delete</b> removes a dashboard. No box ticked means the sub-user does not see that location or floor at all.
      </p>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {error ? <p role="alert" data-testid="subuser-error" className="min-w-0 flex-1 text-[13px] text-[#B42318]">{error}</p> : saved ? <p role="status" data-testid="access-saved" className="min-w-0 flex-1 text-[13px] text-[#008542]">Access saved.</p> : <span className="flex-1" />}
        <button type="button" disabled={busy || !changed} data-testid="access-cancel" onClick={() => setDraft(user.access)} className={plain}>Cancel</button>
        <button type="button" disabled={busy || !changed} data-testid="access-save" onClick={() => void run(() => send(url, "PUT", { access: draft }), () => setSaved(true))} className={primary}>{busy ? "Saving…" : "Save access"}</button>
      </div>
    </div>
  );
}

/** Locations and floors: what each has, and who may see it. Information only: nothing is added or deleted here. */
function LocationsInfo({ locations }: { locations: LocationOverview[] }) {
  const stat = (value: number, text: string, id: string) => (
    <div className="min-w-[110px] flex-1">
      <div data-testid={id} className="text-[22px] font-bold leading-tight text-[#192839]">{value}</div>
      <div className="text-[12px] text-[#40566D]">{text}</div>
    </div>
  );
  const th = "whitespace-nowrap px-4 py-2.5 text-[12px] font-bold";
  const td = "border-t border-[#CBD5E2] px-4 py-3";
  return (
    <div data-testid="admin-locations" className="flex flex-col gap-4">
      <p className="max-w-[820px] text-[15px] leading-relaxed text-[#40566D]">Information only: the floors, the devices mapped on them and who has access, for each location. Nothing is added or deleted from this page.</p>
      {locations.map((location) => (
        <section key={location.id} data-testid={`admin-location-${location.id}`} className="overflow-hidden rounded-lg border border-[#CBD5E2] bg-white">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4">
            <div className="flex min-w-[200px] flex-1 items-center gap-3">
              <span className="text-[22px] font-bold text-[#2F55D4]">{location.name}</span>
              <span className={`${chip} ${location.devices ? "border-[#008542] bg-[#F3FBF4] text-[#008542]" : "border-[#CBD5E2] bg-[#F1F5FA] text-[#40566D]"}`}>{location.devices ? "Live" : location.floors.length ? "No device mapped yet" : "Setup pending"}</span>
            </div>
            {stat(location.floors.length, "Floors", `admin-floors-${location.id}`)}
            {stat(location.devices, "Total devices mapped", `admin-devices-${location.id}`)}
            {stat(location.equipment, "Equipment", `admin-equipment-${location.id}`)}
            {stat(location.subUsers ?? 0, "Sub-users with access", `admin-subusers-${location.id}`)}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-[14px] text-[#192839]">
              <thead>
                <tr className="bg-[#E6EBFA] text-left">
                  <th className={th}>Floor</th>
                  <th className={th}>Status</th>
                  <th className={`${th} text-right`}>Devices mapped</th>
                  <th className={`${th} text-right`}>Equipment</th>
                  <th className={`${th} text-right`}>Zones</th>
                  <th className={`${th} text-right`}>Sub-users</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody>
                {location.floors.length ? (
                  location.floors.map((floor) => (
                    <tr key={floor.key} data-testid={`admin-floor-${floor.key}`}>
                      <td className={`${td} font-semibold`}>{floor.name}</td>
                      <td className={td}><span className={`${chip} ${floor.devices ? "border-[#008542] bg-[#F3FBF4] text-[#008542]" : "border-[#CBD5E2] bg-[#F1F5FA] text-[#40566D]"}`}>{floor.devices ? "Live" : "No device mapped"}</span></td>
                      <td className={`${td} text-right`}>{floor.devices}</td>
                      <td className={`${td} text-right`}>{floor.equipment}</td>
                      <td className={`${td} text-right`}>{floor.zones}</td>
                      <td className={`${td} text-right`}>{floor.subUsers ?? 0}</td>
                      <td className={`${td} text-right`}><Link href={floor.href} prefetch={false} className="whitespace-nowrap text-[13px] font-semibold text-[#2F55D4]">Open →</Link></td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className={`${td} text-[13px] text-[#40566D]`}>No floor yet. Open the location to set it up.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

/**
 * The Administration page, for the master user (the Admin) only. Two parts: the sub-users with
 * what each may view, edit and delete on every location and floor; and the locations with their
 * floors, as information. Every change is saved on the server, which is also what enforces it.
 */
export function AdminPage({ initial, master }: { initial: AdminData; master: string }) {
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<"users" | "locations">("users");
  const [picked, setPicked] = useState<string | null>(initial.users[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const user = useMemo(() => data.users.find((u) => u.id === picked) ?? null, [data.users, picked]);
  const signOut = async () => {
    setBusy(true);
    try {
      await fetch("/api/access/logout", { method: "POST", cache: "no-store" });
    } finally {
      // A full load: the server decides afresh what this browser may see.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
    }
  };
  const tabButton = (value: "users" | "locations", text: string) => (
    <button type="button" role="tab" aria-selected={tab === value} data-testid={`admin-tab-${value}`} onClick={() => setTab(value)} className={`min-h-[44px] cursor-pointer border-b-[3px] px-4 text-[14px] font-semibold ${tab === value ? "border-[#2F55D4] text-[#2F55D4]" : "border-transparent text-[#40566D]"}`}>
      {text}
    </button>
  );
  return (
    <div data-testid="admin-page" data-users={data.users.length} className="flex min-h-dvh flex-col gap-3">
      <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 rounded bg-white px-5 py-3">
        <h1 className="text-[18px] font-bold text-[#192839]">Building Management System</h1>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <Link href="/" prefetch={false} data-testid="admin-back" className="px-1 text-[14px] font-semibold text-[#2F55D4]">← All locations</Link>
          <span className="rounded-full border border-[#CBD5E2] bg-[#F1F5FA] px-3 py-1.5 text-[13px] text-[#40566D]">Master user · {master}</span>
          <button type="button" disabled={busy} data-testid="admin-signout" onClick={() => void signOut()} className={plain}>Sign out</button>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-5 px-1 py-4 sm:px-4">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">Admin only</p>
          <h2 className="mt-1 text-[32px] font-bold leading-tight text-[#192839]">Administration</h2>
        </div>
        <div role="tablist" className="flex flex-wrap gap-1 border-b border-[#CBD5E2]">
          {tabButton("users", "Sub-users and access")}
          {tabButton("locations", "Locations and floors")}
        </div>
        {tab === "locations" ? (
          <LocationsInfo locations={data.locations} />
        ) : (
          <div className="flex flex-wrap items-start gap-5">
            <div className="flex min-w-0 max-w-full flex-1 basis-[280px] flex-col gap-4 lg:max-w-[340px]">
              <section className="rounded-lg border-2 border-[#2F55D4] bg-white p-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">Master user</p>
                <p data-testid="admin-master" className="mt-1 text-[18px] font-bold text-[#192839]">{master}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-[#40566D]">Owns the account. Full access to every location and floor. Only the master user adds sub-users and gives access.</p>
              </section>
              <section className="flex flex-col gap-2 rounded-lg border border-[#CBD5E2] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[16px] font-bold text-[#192839]">Sub-users</h3>
                  <button type="button" data-testid="subuser-add" onClick={() => setAdding(true)} className={primary}>+ Add sub-user</button>
                </div>
                {data.users.length === 0 ? <p data-testid="subuser-none" className="text-[13px] text-[#40566D]">No sub-user yet.</p> : null}
                {data.users.map((u) => (
                  <button key={u.id} type="button" data-testid={`subuser-${u.id}`} data-name={u.name} aria-current={u.id === picked} onClick={() => { setPicked(u.id); setAdding(false); }} className={`flex min-h-[44px] cursor-pointer flex-col gap-1 rounded border px-3 py-2 text-left ${u.id === picked ? "border-[#2F55D4] bg-[#E6EBFA]" : "border-[#CBD5E2] bg-white hover:bg-[#F1F5FA]"}`}>
                    <span className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[14px] font-semibold text-[#192839]">{u.name}</span>
                      {kindChip(u.kind)}
                    </span>
                    <span className="text-[12px] text-[#40566D]">{u.suspended ? "Suspended · " : ""}{summary(u.access, data.locations)}</span>
                  </button>
                ))}
              </section>
            </div>
            <div className="min-w-0 flex-[999] basis-[560px]">
              {adding ? (
                <AddSubUser onClose={() => setAdding(false)} onAdded={(next, added) => { setData(next); setPicked(added.id); setAdding(false); }} />
              ) : user ? (
                <SubUserPanel key={user.id} user={user} locations={data.locations} onData={(next) => { setData(next); if (!next.users.some((u) => u.id === picked)) setPicked(next.users[0]?.id ?? null); }} />
              ) : (
                <p className="rounded-lg border border-[#CBD5E2] bg-white px-5 py-4 text-[14px] text-[#40566D]">Add a sub-user, then tick what the person may view, edit and delete on each location and floor.</p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
