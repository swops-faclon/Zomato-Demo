"use client";

import { useState } from "react";
import { NO_GRANT, unionAccess, type Access, type Grant, type Need } from "@/security/grants";
import type { SubUser } from "@/security/subUsers";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { sendAdmin, type IOsenseRole } from "./adminClient";
import { bad, chip, good, plain, primary, quiet } from "./styles";

const NEEDS: { need: Need; label: string }[] = [
  { need: "view", label: "View" },
  { need: "edit", label: "Edit" },
  { need: "delete", label: "Delete" },
];

export const kindChip = (kind: SubUser["kind"]) => (
  <span className={`${chip} ${kind === "iosense" ? "border-[#2F55D4] bg-[#E6EBFA] text-[#2F55D4]" : quiet}`}>{kind === "iosense" ? "IOsense login" : "App account · cannot sign in"}</span>
);

/** Ticking Edit or Delete ticks View with it; unticking View clears the other two. */
function toggled(grant: Grant, need: Need): Grant {
  const next = { ...grant, [need]: !grant[need] };
  if (need === "view" && !next.view) return { ...NO_GRANT };
  if (next.edit || next.delete) next.view = true;
  return next;
}

/** The grants of one sub-user or one IOsense role: a row for each location, and under it a row for each of its floors. Read only: shown, not changed. */
export function AccessTable({ locations, draft, onChange, readOnly = false }: { locations: LocationOverview[]; draft: Access; onChange: (next: Access) => void; readOnly?: boolean }) {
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
      <input type="checkbox" checked={on} disabled={readOnly} aria-label={text} data-testid={id} onChange={press} className="h-[20px] w-[20px] cursor-pointer accent-[#2F55D4] disabled:cursor-default" />
    </td>
  );
  return (
    <div className="overflow-x-auto rounded-lg border border-[#CBD5E2] bg-white">
      <table data-testid="access-table" data-read-only={readOnly} className="w-full min-w-[520px] border-collapse text-[14px] text-[#192839]">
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
                        <input type="checkbox" checked={p[surface] !== false} disabled={readOnly} data-testid={`access-${location.id}-${surface}`} onChange={() => setSurface(location.id, surface)} className="h-[18px] w-[18px] cursor-pointer accent-[#2F55D4] disabled:cursor-default" />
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
                      {own && !readOnly ? (
                        <button type="button" data-testid={`access-${location.id}-${floor.key}-follow`} onClick={() => follow(location.id, floor.key)} className="cursor-pointer text-[12px] font-semibold text-[#2F55D4] underline">
                          set for this floor · use the location’s
                        </button>
                      ) : (
                        <span className="text-[12px] text-[#40566D]">{own ? "set for this floor" : "same as location"}</span>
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

const EXPLAIN = (
  <p className="rounded border border-[#CBD5E2] bg-[#F1F5FA] px-4 py-3 text-[13px] leading-relaxed text-[#40566D]">
    <b className="text-[#192839]">Dashboard</b> and <b className="text-[#192839]">3D View</b> open that view of the location, each on its own. <b className="text-[#192839]">View</b> shows the floor in the views that are open. <b className="text-[#192839]">Edit</b> changes layout, equipment, device mapping and time settings. <b className="text-[#192839]">Delete</b> removes a dashboard. No box ticked means the location or floor is not shown at all.
  </p>
);

/** One row of the sub-user list: a person of the master account's IOsense list, or a person set up here that IOsense no longer lists. */
export interface PersonRow {
  key: string;
  name: string;
  email: string;
  userId: string;
  roles: string[];
  roleIds: string[];
  status: string;
  record: SubUser | null;
  /** False: set up here, but not in the master account's IOsense list (cannot sign in through it). */
  inIOsense: boolean;
  from: SubUser["accessFrom"];
  access: Access;
}

/**
 * One person: who they are, their IOsense roles, Suspend, and where their access comes from: their
 * IOsense roles (the access set for each role, shown here, changed on the role) or Custom (their own ticks).
 */
export function PersonPanel({ person, roles, locations, ensureRecord, onChanged }: { person: PersonRow; roles: IOsenseRole[]; locations: LocationOverview[]; ensureRecord: (person: PersonRow) => Promise<SubUser>; onChanged: () => Promise<void> }) {
  const record = person.record;
  const hasRoles = person.roleIds.length > 0;
  // Without an IOsense role there is no role's access to follow: the person's own ticks are all there is.
  const shownFrom = hasRoles ? person.from : "custom";
  const roleAccess = unionAccess(person.roleIds.map((id) => roles.find((r) => r.id === id)?.access ?? {}));
  const [mode, setMode] = useState<SubUser["accessFrom"]>(shownFrom);
  const [draft, setDraft] = useState<Access>(person.from === "custom" && record ? record.access : roleAccess);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [removing, setRemoving] = useState(false);
  const changed = mode !== shownFrom || (mode === "custom" && JSON.stringify(draft) !== JSON.stringify(record?.access ?? {}));
  const run = async (work: () => Promise<unknown>, done?: () => void) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await work();
      await onChanged();
      done?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const put = async (body: unknown) => {
    const user = await ensureRecord(person);
    await sendAdmin(`/api/admin/sub-users/${user.id}`, "PUT", body);
  };
  const choose = (next: SubUser["accessFrom"]) => {
    setMode(next);
    setSaved(false);
    // Custom starts from what the person has now, so nothing is lost by switching.
    if (next === "custom" && person.from !== "custom") setDraft(roleAccess);
  };
  const roleNames = person.roles.length ? person.roles.join(", ") : "none";
  return (
    <div data-testid="subuser-panel" data-user={record?.id ?? person.key} data-from={person.from} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#CBD5E2] bg-white px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span data-testid="subuser-panel-name" className="text-[20px] font-bold text-[#192839]">{person.name}</span>
            {kindChip(record?.kind ?? "iosense")}
            <span data-testid="subuser-state" className={`${chip} ${record?.suspended ? bad : good}`}>{record?.suspended ? "Suspended" : "Active"}</span>
          </div>
          <p className="mt-0.5 break-words text-[13px] text-[#40566D]">
            {record?.kind === "app" ? `${record.loginId ?? ""} · made before sign-in became IOsense SSO only: it cannot sign in. Remove it.` : `${person.email} · signs in with an IOsense SSO token`}
          </p>
          <p data-testid="subuser-roles" className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-[#40566D]">
            IOsense {person.roles.length === 1 ? "role" : "roles"}:
            {person.roles.length ? person.roles.map((r) => <span key={r} className={`${chip} ${quiet}`}>{r}</span>) : <span>none</span>}
            {!person.inIOsense ? <span className={`${chip} ${bad}`}>Not in your IOsense list</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {record?.kind !== "app" ? (
            <button type="button" disabled={busy} data-testid="subuser-suspend" onClick={() => void run(() => put({ suspended: !record?.suspended }))} className={plain}>{record?.suspended ? "Resume" : "Suspend"}</button>
          ) : null}
          {record && !person.inIOsense ? (
            <button type="button" disabled={busy} data-testid="subuser-remove" onClick={() => setRemoving(true)} className={`${plain} text-[#B42318]`}>Remove sub-user</button>
          ) : null}
        </div>
      </div>
      {removing && record ? (
        <div role="alertdialog" aria-label="Remove sub-user" data-testid="subuser-remove-confirm" className="flex flex-wrap items-center gap-3 rounded-lg border border-[#B42318] bg-[#FDF5F4] px-5 py-4 text-[14px] text-[#192839]">
          <p className="min-w-0 flex-1">Remove <b>{person.name}</b>? The person can no longer open any location. No floor and no other user is changed.</p>
          <button type="button" disabled={busy} onClick={() => setRemoving(false)} className={plain}>Cancel</button>
          <button type="button" disabled={busy} data-testid="subuser-remove-yes" onClick={() => void run(() => sendAdmin(`/api/admin/sub-users/${record.id}`, "DELETE"))} className="min-h-[40px] cursor-pointer rounded border border-[#B42318] bg-[#B42318] px-3.5 text-[14px] font-semibold text-white disabled:opacity-50">Remove</button>
        </div>
      ) : null}
      <fieldset className="flex flex-wrap gap-x-6 gap-y-2 rounded-lg border border-[#CBD5E2] bg-white px-5 py-3 text-[14px] text-[#192839]">
        <legend className="px-1 text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">Access</legend>
        <label className={`inline-flex items-center gap-2 ${hasRoles ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}>
          <input type="radio" name={`from-${person.key}`} checked={mode === "role"} disabled={!hasRoles || busy} data-testid="access-from-role" onChange={() => choose("role")} className="h-[18px] w-[18px] accent-[#2F55D4]" />
          <span>
            From IOsense {person.roles.length === 1 ? "role" : "roles"} <b>{roleNames}</b>
          </span>
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input type="radio" name={`from-${person.key}`} checked={mode === "custom"} disabled={busy} data-testid="access-from-custom" onChange={() => choose("custom")} className="h-[18px] w-[18px] accent-[#2F55D4]" />
          <span>Custom for this person</span>
        </label>
      </fieldset>
      {mode === "role" ? (
        <p data-testid="access-role-note" className="text-[13px] text-[#40566D]">
          {person.roles.length > 1 ? "Everything these roles are given. " : ""}Change it on the role in <b>IOsense roles</b>: it then changes for everyone in the role.
        </p>
      ) : null}
      <AccessTable locations={locations} draft={mode === "role" ? roleAccess : draft} readOnly={mode === "role"} onChange={(next) => { setDraft(next); setSaved(false); }} />
      {EXPLAIN}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {error ? <p role="alert" data-testid="subuser-error" className="min-w-0 flex-1 text-[13px] text-[#B42318]">{error}</p> : saved ? <p role="status" data-testid="access-saved" className="min-w-0 flex-1 text-[13px] text-[#008542]">Access saved.</p> : <span className="flex-1" />}
        <button type="button" disabled={busy || !changed} data-testid="access-cancel" onClick={() => { setMode(shownFrom); setDraft(person.from === "custom" && record ? record.access : roleAccess); }} className={plain}>Cancel</button>
        <button type="button" disabled={busy || !changed} data-testid="access-save" onClick={() => void run(() => put(mode === "custom" ? { access: draft } : { accessFrom: "role" }), () => setSaved(true))} className={primary}>{busy ? "Saving…" : "Save access"}</button>
      </div>
    </div>
  );
}

/** One IOsense role: the access this application gives everybody in it (a person with Custom access keeps their own). */
export function RolePanel({ role, members, locations, onChanged }: { role: IOsenseRole; members: PersonRow[]; locations: LocationOverview[]; onChanged: () => Promise<void> }) {
  const [draft, setDraft] = useState<Access>(role.access);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(role.access);
  const custom = members.filter((m) => m.from === "custom");
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await sendAdmin(`/api/admin/roles/${encodeURIComponent(role.id)}`, "PUT", { access: draft });
      await onChanged();
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div data-testid="role-panel" data-role={role.id} className="flex min-w-0 flex-col gap-4">
      <div className="rounded-lg border border-[#CBD5E2] bg-white px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span data-testid="role-panel-name" className="text-[20px] font-bold text-[#192839]">{role.name}</span>
          <span className={`${chip} border-[#2F55D4] bg-[#E6EBFA] text-[#2F55D4]`}>IOsense role</span>
        </div>
        <p className="mt-1 text-[13px] leading-relaxed text-[#40566D]">
          Everyone in this role gets the access below{custom.length ? `, except ${custom.map((m) => m.name).join(", ")} (Custom access)` : ""}. {members.length ? `${members.length} ${members.length === 1 ? "person" : "people"}: ${members.map((m) => m.name).join(", ")}.` : "Nobody is in this role yet."}
        </p>
      </div>
      <AccessTable locations={locations} draft={draft} onChange={(next) => { setDraft(next); setSaved(false); }} />
      {EXPLAIN}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {error ? <p role="alert" data-testid="role-error" className="min-w-0 flex-1 text-[13px] text-[#B42318]">{error}</p> : saved ? <p role="status" data-testid="role-saved" className="min-w-0 flex-1 text-[13px] text-[#008542]">Access of the role saved.</p> : <span className="flex-1" />}
        <button type="button" disabled={busy || !changed} data-testid="role-cancel" onClick={() => setDraft(role.access)} className={plain}>Cancel</button>
        <button type="button" disabled={busy || !changed} data-testid="role-save" onClick={() => void save()} className={primary}>{busy ? "Saving…" : "Save role access"}</button>
      </div>
    </div>
  );
}
