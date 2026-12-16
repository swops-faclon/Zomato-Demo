"use client";

import { useState } from "react";
import { NO_GRANT, surfaceTicked, unionAccess, type Access, type Grant, type LocationAccess, type Need } from "@/security/grants";
import type { SubUser } from "@/security/subUsers";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { assigned, sendAdmin, type IOsenseRole } from "./adminClient";
import { accent, bad, chip, eyebrow, good, plain, primary, quiet } from "./styles";

const NEEDS: { need: Need; label: string }[] = [
  { need: "view", label: "View" },
  { need: "edit", label: "Edit" },
  { need: "delete", label: "Delete" },
];

export const kindChip = (kind: SubUser["kind"]) => (
  <span className={`${chip} ${kind === "iosense" ? accent : quiet}`}>{kind === "iosense" ? "IOsense login" : "App account · cannot sign in"}</span>
);

/** One tick changes one right: none of the three gives or takes another. */
const toggled = (grant: Grant, need: Need): Grant => ({ ...grant, [need]: !grant[need] });

/** Why ticks of a row do nothing as they are, or null when they work (security/grants.ts: `allows`). */
function idle(place: LocationAccess, grant: Grant): string | null {
  if (!grant.view) return grant.edit || grant.delete ? `${grant.edit && grant.delete ? "Edit and Delete work" : grant.edit ? "Edit works" : "Delete works"} only with View` : null;
  return surfaceTicked(place, "dashboard") || surfaceTicked(place, "threeD") ? null : "Tick Dashboard or 3D View to open it";
}
const Idle = ({ why, id }: { why: string | null; id: string }) => (why ? <span data-testid={`${id}-idle`} className="ml-1.5 text-[12px] font-semibold text-[#F5C451]">{why}</span> : null);

/** The grants of one sub-user or one IOsense role: a row for each location, and under it a row for each of its floors. Read only: shown, not changed. */
export function AccessTable({ locations, draft, onChange, readOnly = false }: { locations: LocationOverview[]; draft: Access; onChange: (next: Access) => void; readOnly?: boolean }) {
  const place = (id: string) => draft[id] ?? { all: NO_GRANT, floors: {} };
  const setAll = (id: string, need: Need) => onChange({ ...draft, [id]: { ...place(id), all: toggled(place(id).all, need) } });
  const setFloor = (id: string, key: string, need: Need) => {
    const p = place(id);
    onChange({ ...draft, [id]: { ...p, floors: { ...p.floors, [key]: toggled(p.floors[key] ?? p.all, need) } } });
  };
  const setSurface = (id: string, surface: "dashboard" | "threeD") => onChange({ ...draft, [id]: { ...place(id), [surface]: !surfaceTicked(place(id), surface) } });
  const follow = (id: string, key: string) => {
    const p = place(id);
    const floors = { ...p.floors };
    delete floors[key];
    onChange({ ...draft, [id]: { ...p, floors } });
  };
  const box = (on: boolean, id: string, text: string, press: () => void, top: string) => (
    <td className={`w-[86px] ${top} px-3 py-2 text-center align-middle`}>
      <input type="checkbox" checked={on} disabled={readOnly} aria-label={text} data-testid={id} onChange={press} className="h-[19px] w-[19px] cursor-pointer align-middle accent-[#6D8BFF] disabled:cursor-default" />
    </td>
  );
  return (
    <div className="loc-box relative overflow-x-auto !rounded-2xl">
      <table data-testid="access-table" data-read-only={readOnly} className="w-full min-w-[520px] border-collapse text-[14px]">
        <thead>
          <tr className="bg-[#0C1426] text-left text-[11.5px] uppercase tracking-[0.07em] text-[#66758F]">
            <th className="py-3 pl-5 pr-4 font-bold">Access by Location and Floor</th>
            {NEEDS.map((n) => (
              <th key={n.need} className="px-3 py-3 text-center font-bold">{n.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {locations.map((location) => {
            const p = place(location.id);
            return [
              <tr key={location.id} className="bg-[rgba(109,139,255,0.06)]">
                <td className="border-t border-[#1D2942] py-3 pl-5 pr-4">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-2">
                    <span className="text-[15.5px] font-bold text-[#C7D3FF]">{location.name}</span>
                    <span className="text-[12px] text-[#66758F]">whole location</span>
                    {/* The two ways into the location, given one by one. */}
                    <span className="ml-2 inline-flex flex-wrap items-center gap-2 text-[12.5px] font-semibold">
                      {([["dashboard", "Dashboard"], ["threeD", "3D View"]] as const).map(([surface, text]) => {
                        const on = surfaceTicked(p, surface);
                        return (
                          <label key={surface} className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 pl-2 ${on ? "border-[rgba(109,139,255,0.45)] text-[#DCE3FF]" : "border-[#1D2942] text-[#95A3BB]"} bg-[#0B1221] ${readOnly ? "cursor-default" : "cursor-pointer"}`}>
                            <input type="checkbox" checked={on} disabled={readOnly} data-testid={`access-${location.id}-${surface}`} onChange={() => setSurface(location.id, surface)} className="h-4 w-4 cursor-pointer accent-[#6D8BFF] disabled:cursor-default" />
                            {text}
                          </label>
                        );
                      })}
                    </span>
                    <Idle why={idle(p, p.all)} id={`access-${location.id}-all`} />
                  </span>
                </td>
                {NEEDS.map((n) => box(p.all[n.need], `access-${location.id}-all-${n.need}`, `${location.name}: ${n.label}`, () => setAll(location.id, n.need), "border-t border-[#1D2942]"))}
              </tr>,
              ...location.floors.map((floor) => {
                const own = p.floors[floor.key];
                const grant = own ?? p.all;
                return (
                  <tr key={`${location.id}-${floor.key}`} data-own={!!own}>
                    <td className="border-t border-[#18223A] py-2.5 pl-10 pr-4">
                      <span className="font-semibold text-[#D5DDEC]">{floor.name}</span>{" "}
                      {own && !readOnly ? (
                        <button type="button" data-testid={`access-${location.id}-${floor.key}-follow`} onClick={() => follow(location.id, floor.key)} className="ml-1.5 cursor-pointer text-[12px] font-semibold text-[#A9BAFF] underline underline-offset-2 hover:text-white">
                          set for this floor · use the location’s
                        </button>
                      ) : (
                        <span className={`ml-1.5 text-[12px] font-semibold ${own ? "text-[#A9BAFF]" : "text-[#66758F]"}`}>{own ? "set for this floor" : "same as location"}</span>
                      )}
                      {own ? <Idle why={idle(p, own)} id={`access-${location.id}-${floor.key}`} /> : null}
                    </td>
                    {NEEDS.map((n) => box(grant[n.need], `access-${location.id}-${floor.key}-${n.need}`, `${location.name}, ${floor.name}: ${n.label}`, () => setFloor(location.id, floor.key, n.need), "border-t border-[#18223A]"))}
                  </tr>
                );
              }),
              location.floors.length === 0 ? (
                <tr key={`${location.id}-none`}>
                  <td colSpan={4} className="border-t border-[#18223A] py-2.5 pl-10 pr-4 text-[12.5px] text-[#95A3BB]">No floor yet. What is set on the location holds for the floors that are added later.</td>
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
  <p className="rounded-xl border border-[#18223A] bg-[#0D1527] px-4 py-3 text-[12.5px] leading-relaxed text-[#95A3BB]">
    <b className="text-[#E8EDF7]">Dashboard</b> and <b className="text-[#E8EDF7]">3D View</b> open that view of the location, each on its own. Each right is given by itself. <b className="text-[#E8EDF7]">View</b> shows the floor in the views that are open, and changes nothing. <b className="text-[#E8EDF7]">Edit</b> adds and changes: layout, equipment, device and cluster mapping, operators, pop-ups and time settings. It deletes nothing. <b className="text-[#E8EDF7]">Delete</b> deletes the floor or its dashboard; together with Edit it also removes single cards, zones and equipment. Edit and Delete work only on a floor with View. A floor has one dashboard, so a floor’s row is its dashboard’s row. No View means the location or floor is not shown at all.
  </p>
);

/** The access a person has now, in words: what is saved, not what is being ticked. */
function Assigned({ access, locations, suspended }: { access: Access; locations: LocationOverview[]; suspended: boolean }) {
  const places = assigned(access, locations);
  return (
    <div data-testid="access-assigned" className="flex flex-wrap items-start gap-x-4 gap-y-2 border-t border-[#18223A] px-5 pb-4 pt-3.5 text-[13px]">
      <span className={`${eyebrow} w-[70px] shrink-0 pt-[3px]`}>Assigned</span>
      <div className="flex min-w-0 flex-1 basis-[420px] flex-col gap-2">
        {suspended ? <p className="text-[#F97066]">Suspended: nothing can be opened until Resume. Kept for then:</p> : null}
        {places.length ? places.map((l) => (
          <p key={l.id} data-testid={`access-assigned-${l.id}`} className="leading-relaxed text-[#95A3BB]">
            <b className="font-semibold text-[#E8EDF7]">{l.name}</b> ({l.ways}): {l.floors.map((f, i) => <span key={f.key}>{i ? " · " : ""}<span className="text-[#D5DDEC]">{f.name}</span> – {f.rights}</span>)}
          </p>
        )) : <p className="text-[#95A3BB]">No access yet: no location is shown to this person.</p>}
      </div>
    </div>
  );
}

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
    <div data-testid="subuser-panel" data-user={record?.id ?? person.key} data-from={person.from} className="flex min-w-0 flex-col gap-3.5">
      <div className="loc-box overflow-hidden !rounded-2xl">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-4 pt-[18px]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span data-testid="subuser-panel-name" className="text-[21px] font-bold tracking-[-0.01em]">{person.name}</span>
              {kindChip(record?.kind ?? "iosense")}
              <span data-testid="subuser-state" className={`${chip} ${record?.suspended ? bad : good}`}>{record?.suspended ? "Suspended" : "Active"}</span>
            </div>
            <p className="mt-1 break-words text-[13px] text-[#95A3BB]">
              {record?.kind === "app" ? `${record.loginId ?? ""} · made before sign-in became IOsense SSO only: it cannot sign in. Remove it.` : `${person.email} · signs in with an IOsense SSO token`}
            </p>
            <p data-testid="subuser-roles" className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-[#95A3BB]">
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
              <button type="button" disabled={busy} data-testid="subuser-remove" onClick={() => setRemoving(true)} className={`${plain} !text-[#F97066]`}>Remove sub-user</button>
            ) : null}
          </div>
        </div>
        <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t border-[#18223A] px-5 pb-4 pt-3.5 text-[13.5px]">
          <legend className="sr-only">Access</legend>
          <span aria-hidden className={`${eyebrow} w-[70px] shrink-0`}>Access</span>
          <span className="grid min-w-0 flex-1 basis-[420px] grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className={`flex items-center gap-2.5 rounded-[11px] border px-[13px] py-[11px] ${mode === "role" ? "border-[rgba(109,139,255,0.6)] bg-[rgba(109,139,255,0.11)] text-[#DCE3FF]" : "border-[#1D2942] bg-[#0B1221] text-[#95A3BB]"} ${hasRoles ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}>
              <input type="radio" name={`from-${person.key}`} checked={mode === "role"} disabled={!hasRoles || busy} data-testid="access-from-role" onChange={() => choose("role")} className="h-[17px] w-[17px] shrink-0 accent-[#6D8BFF]" />
              <span>
                From IOsense {person.roles.length === 1 ? "role" : "roles"} <b className="font-semibold text-[#E8EDF7]">{roleNames}</b>
              </span>
            </label>
            <label className={`flex cursor-pointer items-center gap-2.5 rounded-[11px] border px-[13px] py-[11px] ${mode === "custom" ? "border-[rgba(109,139,255,0.6)] bg-[rgba(109,139,255,0.11)] text-[#DCE3FF]" : "border-[#1D2942] bg-[#0B1221] text-[#95A3BB]"}`}>
              <input type="radio" name={`from-${person.key}`} checked={mode === "custom"} disabled={busy} data-testid="access-from-custom" onChange={() => choose("custom")} className="h-[17px] w-[17px] shrink-0 accent-[#6D8BFF]" />
              <b className="font-semibold text-[#E8EDF7]">Custom for this person</b>
            </label>
          </span>
        </fieldset>
        <Assigned access={person.access} locations={locations} suspended={!!record?.suspended} />
      </div>
      {removing && record ? (
        <div role="alertdialog" aria-label="Remove sub-user" data-testid="subuser-remove-confirm" className="flex flex-wrap items-center gap-3 rounded-2xl border border-[rgba(249,112,102,0.5)] bg-[rgba(249,112,102,0.08)] px-5 py-4 text-[14px]">
          <p className="min-w-0 flex-1">Remove <b>{person.name}</b>? The person can no longer open any location. No floor and no other user is changed.</p>
          <button type="button" disabled={busy} onClick={() => setRemoving(false)} className={plain}>Cancel</button>
          <button type="button" disabled={busy} data-testid="subuser-remove-yes" onClick={() => void run(() => sendAdmin(`/api/admin/sub-users/${record.id}`, "DELETE"))} className="min-h-[38px] cursor-pointer rounded-[10px] bg-[#D92D20] px-4 text-[13.5px] font-semibold text-white disabled:opacity-50">Remove</button>
        </div>
      ) : null}
      {mode === "role" ? (
        <p data-testid="access-role-note" className="text-[13px] text-[#95A3BB]">
          {person.roles.length > 1 ? "Everything these roles are given. " : ""}Change it on the role in <b>IOsense roles</b>: it then changes for everyone in the role.
        </p>
      ) : null}
      <AccessTable locations={locations} draft={mode === "role" ? roleAccess : draft} readOnly={mode === "role"} onChange={(next) => { setDraft(next); setSaved(false); }} />
      {EXPLAIN}
      <div className="flex flex-wrap items-center justify-end gap-2.5 rounded-[14px] border border-[#1D2942] bg-[rgba(12,19,35,0.92)] px-4 py-3">
        {error ? <p role="alert" data-testid="subuser-error" className="min-w-0 flex-1 text-[13px] text-[#F97066]">{error}</p> : saved ? <p role="status" data-testid="access-saved" className="min-w-0 flex-1 text-[13px] font-semibold text-[#53C556]">Access saved.</p> : <span className="flex-1" />}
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
    <div data-testid="role-panel" data-role={role.id} className="flex min-w-0 flex-col gap-3.5">
      <div className="loc-box !rounded-2xl px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span data-testid="role-panel-name" className="text-[21px] font-bold tracking-[-0.01em]">{role.name}</span>
          <span className={`${chip} ${accent}`}>IOsense role</span>
        </div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#95A3BB]">
          Everyone in this role gets the access below{custom.length ? `, except ${custom.map((m) => m.name).join(", ")} (Custom access)` : ""}. {members.length ? `${members.length} ${members.length === 1 ? "person" : "people"}: ${members.map((m) => m.name).join(", ")}.` : "Nobody is in this role yet."}
        </p>
      </div>
      <AccessTable locations={locations} draft={draft} onChange={(next) => { setDraft(next); setSaved(false); }} />
      {EXPLAIN}
      <div className="flex flex-wrap items-center justify-end gap-2.5 rounded-[14px] border border-[#1D2942] bg-[rgba(12,19,35,0.92)] px-4 py-3">
        {error ? <p role="alert" data-testid="role-error" className="min-w-0 flex-1 text-[13px] text-[#F97066]">{error}</p> : saved ? <p role="status" data-testid="role-saved" className="min-w-0 flex-1 text-[13px] font-semibold text-[#53C556]">Access of the role saved.</p> : <span className="flex-1" />}
        <button type="button" disabled={busy || !changed} data-testid="role-cancel" onClick={() => setDraft(role.access)} className={plain}>Cancel</button>
        <button type="button" disabled={busy || !changed} data-testid="role-save" onClick={() => void save()} className={primary}>{busy ? "Saving…" : "Save role access"}</button>
      </div>
    </div>
  );
}
