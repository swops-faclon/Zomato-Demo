"use client";

import { useState } from "react";
import { NO_GRANT, type Access, type Grant, type Need } from "@/security/grants";
import type { SubUser } from "@/security/subUsers";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { sendAdmin, type AdminData } from "./adminClient";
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

/** One sub-user: who they are, suspend, remove, and their grants. */
export function SubUserPanel({ user, locations, onData }: { user: SubUser; locations: LocationOverview[]; onData: (data: AdminData) => void }) {
  const [draft, setDraft] = useState<Access>(user.access);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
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
            <span data-testid="subuser-state" className={`${chip} ${user.suspended ? bad : good}`}>{user.suspended ? "Suspended" : "Active"}</span>
          </div>
          <p className="mt-0.5 break-words text-[13px] text-[#40566D]">{user.kind === "iosense" ? `${user.email} · signs in with an IOsense SSO token` : `${user.loginId ?? ""} · made before sign-in became IOsense SSO only: it cannot sign in. Remove it, or set the person up from IOsense.`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} data-testid="subuser-suspend" onClick={() => void run(() => sendAdmin(url, "PUT", { suspended: !user.suspended }))} className={plain}>{user.suspended ? "Resume" : "Suspend"}</button>
          <button type="button" disabled={busy} data-testid="subuser-remove" onClick={() => setRemoving(true)} className={`${plain} text-[#B42318]`}>Remove sub-user</button>
        </div>
      </div>
      {removing ? (
        <div role="alertdialog" aria-label="Remove sub-user" data-testid="subuser-remove-confirm" className="flex flex-wrap items-center gap-3 rounded-lg border border-[#B42318] bg-[#FDF5F4] px-5 py-4 text-[14px] text-[#192839]">
          <p className="min-w-0 flex-1">Remove <b>{user.name}</b>? The person can no longer open any location. No floor and no other user is changed.</p>
          <button type="button" disabled={busy} onClick={() => setRemoving(false)} className={plain}>Cancel</button>
          <button type="button" disabled={busy} data-testid="subuser-remove-yes" onClick={() => void run(() => sendAdmin(url, "DELETE"))} className="min-h-[40px] cursor-pointer rounded border border-[#B42318] bg-[#B42318] px-3.5 text-[14px] font-semibold text-white disabled:opacity-50">Remove</button>
        </div>
      ) : null}
      <AccessTable locations={locations} draft={draft} onChange={(next) => { setDraft(next); setSaved(false); }} />
      <p className="rounded border border-[#CBD5E2] bg-[#F1F5FA] px-4 py-3 text-[13px] leading-relaxed text-[#40566D]">
        <b className="text-[#192839]">Dashboard</b> and <b className="text-[#192839]">3D View</b> open that view of the location, each on its own. <b className="text-[#192839]">View</b> shows the floor in the views that are open. <b className="text-[#192839]">Edit</b> changes layout, equipment, device mapping and time settings. <b className="text-[#192839]">Delete</b> removes a dashboard. No box ticked means the sub-user does not see that location or floor at all.
      </p>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {error ? <p role="alert" data-testid="subuser-error" className="min-w-0 flex-1 text-[13px] text-[#B42318]">{error}</p> : saved ? <p role="status" data-testid="access-saved" className="min-w-0 flex-1 text-[13px] text-[#008542]">Access saved.</p> : <span className="flex-1" />}
        <button type="button" disabled={busy || !changed} data-testid="access-cancel" onClick={() => setDraft(user.access)} className={plain}>Cancel</button>
        <button type="button" disabled={busy || !changed} data-testid="access-save" onClick={() => void run(() => sendAdmin(url, "PUT", { access: draft }), () => setSaved(true))} className={primary}>{busy ? "Saving…" : "Save access"}</button>
      </div>
    </div>
  );
}
