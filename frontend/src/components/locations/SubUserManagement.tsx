"use client";

import { useState } from "react";
import { setUpIOsensePerson, SubUserPanel, summary, useIOsensePeople, type IOsensePerson } from "@/components/admin/AdminPage";
import type { LocationOverview } from "@/services/dashboard/locationOverview";

const chip = "whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold";
const plain = "min-h-[40px] cursor-pointer rounded border border-[#CBD5E2] bg-white px-3.5 text-[14px] font-semibold text-[#2F55D4] hover:bg-[#F1F5FA] disabled:cursor-not-allowed disabled:opacity-50";
const primary = "min-h-[40px] cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3.5 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50";

function statusChip(person: IOsensePerson) {
  const status = person.status || "not given";
  const look = status === "active" ? "border-[#008542] bg-[#F3FBF4] text-[#008542]" : status === "suspended" ? "border-[#B42318] bg-[#FDF5F4] text-[#B42318]" : "border-[#CBD5E2] bg-[#F1F5FA] text-[#40566D]";
  return <span className={`${chip} ${look}`}>{status[0].toUpperCase() + status.slice(1)}</span>;
}

/**
 * Sub-user management on the navigation page (master user only). The people are the sub-users of
 * the IOsense master account that signed in with SSO, read live from IOsense sub-user management;
 * nobody else is listed. For each one the master user sets up access here: which locations and
 * floors they may view, edit and delete, and whether the Dashboard and the 3D View open. The server
 * checks every person against IOsense again, and enforces the access on every page and API.
 */
export function SubUserManagement({ locations }: { locations: LocationOverview[] }) {
  const { people, error, loading, reload } = useIOsensePeople();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const chosen = people?.users.find((u) => u.userId === open) ?? null;

  const setUp = async (person: IOsensePerson) => {
    if (busy) return;
    setBusy(person.userId);
    setActionError("");
    try {
      await setUpIOsensePerson(person.userId);
      await reload();
      setOpen(person.userId);
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const master = people?.master;
  return (
    <section data-testid="subuser-management" data-count={people?.users.length ?? -1} className="flex flex-col gap-4 rounded-lg border border-[#CBD5E2] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-[820px]">
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">Sub-user management</p>
          <h2 className="mt-1 text-[22px] font-bold leading-tight text-[#192839]">
            Sub-users of <span data-testid="subuser-management-master">{master ? master.name || master.email : "your IOsense master account"}</span>
          </h2>
          <p className="mt-1 text-[14px] leading-relaxed text-[#40566D]">Read live from IOsense sub-user management: only the sub-users of the master account signed in with SSO are listed. Set up a person, then tick the locations and floors they may open. They sign in from the IOsense portal with their own login.</p>
        </div>
        <button type="button" disabled={loading} data-testid="subuser-management-refresh" onClick={() => void reload()} className={plain}>
          {loading ? "Reading IOsense…" : "Refresh"}
        </button>
      </div>

      {error ? (
        <p role="alert" data-testid="subuser-management-error" className="rounded border border-[#B42318] bg-[#FDF5F4] px-4 py-3 text-[14px] text-[#B42318]">{error}</p>
      ) : null}
      {people?.warning ? <p role="status" className="rounded border border-[#F2D58A] bg-[#FFF8E1] px-4 py-2.5 text-[13px] text-[#7A5600]">{people.warning} The list is shown as far as it was read.</p> : null}
      {actionError ? <p role="alert" data-testid="subuser-management-action-error" className="text-[13px] text-[#B42318]">{actionError}</p> : null}

      {loading && !people ? (
        <p role="status" className="text-[14px] text-[#40566D]">Reading the sub-users from IOsense…</p>
      ) : people && people.users.length === 0 ? (
        <p data-testid="subuser-management-empty" className="rounded border border-[#CBD5E2] bg-[#F1F5FA] px-4 py-3 text-[14px] leading-relaxed text-[#40566D]">
          This master account has no sub-users in IOsense. Add them in IOsense user management, then press Refresh.
        </p>
      ) : people ? (
        <div className="overflow-x-auto rounded border border-[#CBD5E2]">
          <table data-testid="subuser-management-table" className="w-full min-w-[760px] border-collapse text-[14px] text-[#192839]">
            <thead>
              <tr className="bg-[#40566D] text-left text-[12px] text-white">
                <th className="px-4 py-2.5 font-bold">Name</th>
                <th className="px-4 py-2.5 font-bold">E-mail</th>
                <th className="px-4 py-2.5 font-bold">IOsense role</th>
                <th className="px-4 py-2.5 font-bold">IOsense status</th>
                <th className="px-4 py-2.5 font-bold">Access in this application</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {people.users.map((person) => {
                const record = person.configured;
                return (
                  <tr key={person.userId || person.email} data-testid={`iosense-subuser-${person.userId}`} data-configured={!!record} aria-current={open === person.userId} className={open === person.userId ? "bg-[#E6EBFA]" : ""}>
                    <td className="border-t border-[#CBD5E2] px-4 py-3 font-semibold">{person.name || "—"}</td>
                    <td className="border-t border-[#CBD5E2] px-4 py-3 break-all">{person.email || "—"}</td>
                    <td className="border-t border-[#CBD5E2] px-4 py-3 text-[13px]">{person.roles.length ? person.roles.join(", ") : "—"}</td>
                    <td className="border-t border-[#CBD5E2] px-4 py-3">{statusChip(person)}</td>
                    <td className="border-t border-[#CBD5E2] px-4 py-3 text-[13px] text-[#40566D]">{record ? `${record.suspended ? "Suspended · " : ""}${summary(record.access, locations)}` : "Not set up"}</td>
                    <td className="border-t border-[#CBD5E2] px-4 py-3 text-right">
                      {record ? (
                        <button type="button" data-testid={`iosense-subuser-edit-${person.userId}`} onClick={() => setOpen(open === person.userId ? null : person.userId)} className={plain}>
                          {open === person.userId ? "Close" : "Edit access"}
                        </button>
                      ) : (
                        <button type="button" disabled={!!busy || !person.userId} data-testid={`iosense-subuser-setup-${person.userId}`} onClick={() => void setUp(person)} className={primary}>
                          {busy === person.userId ? "Setting up…" : "Set up access"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {chosen?.configured ? (
        <div data-testid="subuser-management-panel" className="rounded-lg border border-[#2F55D4] bg-[#F7F9FC] p-4">
          <SubUserPanel key={chosen.configured.id} user={chosen.configured} locations={locations} onData={() => void reload()} />
        </div>
      ) : null}

      {people?.notInAccount.length ? (
        <p data-testid="subuser-management-gone" className="rounded border border-[#F2D58A] bg-[#FFF8E1] px-4 py-3 text-[13px] leading-relaxed text-[#7A5600]">
          Set up here, but not a sub-user of this master account in IOsense: <b>{people.notInAccount.map((u) => u.email || u.name).join(", ")}</b>. They cannot sign in through IOsense; the Administration page can remove them.
        </p>
      ) : null}
    </section>
  );
}
