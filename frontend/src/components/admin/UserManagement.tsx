"use client";

import { useRef, useState } from "react";
import type { SubUser } from "@/security/subUsers";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { sendAdmin, setUpIOsensePerson, summary, useIOsensePeople, type AdminData, type IOsensePeopleState, type IOsensePerson } from "./adminClient";
import { kindChip, SubUserPanel } from "./SubUserPanel";
import { bad, chip, field, good, label, plain, primary, quiet } from "./styles";

function statusChip(person: IOsensePerson) {
  const status = person.status || "not given";
  const look = status === "active" ? good : status === "suspended" ? bad : quiet;
  return <span className={`${chip} ${look}`}>{status[0].toUpperCase() + status.slice(1)}</span>;
}

/**
 * The sub-users of the IOsense master account signed in with SSO, read live from IOsense sub-user
 * management: nobody else is listed. Set up access adds the person here (the server checks them
 * against IOsense again); Edit access opens them in the Administration configuration below.
 */
function IOsenseSubUsers({ iosense, master, locations, picked, busy, onSetUp, onEdit }: { iosense: IOsensePeopleState; master: string; locations: LocationOverview[]; picked: string | null; busy: string | null; onSetUp: (person: IOsensePerson) => void; onEdit: (record: SubUser) => void }) {
  const { people, error, loading, reload } = iosense;
  return (
    <section data-testid="subuser-management" data-count={people?.users.length ?? -1} className="flex flex-col gap-4 rounded-lg border border-[#CBD5E2] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-[820px]">
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">Sub-user management</p>
          <h3 className="mt-1 text-[22px] font-bold leading-tight text-[#192839]">
            Sub-users of <span data-testid="subuser-management-master">{people?.master ? people.master.name || people.master.email : master}</span>
          </h3>
          <p className="mt-1 text-[14px] leading-relaxed text-[#40566D]">Read live from IOsense sub-user management: only the sub-users of the master account signed in with SSO are listed. Set up a person, then tick the locations and floors they may open in the Administration configuration below. They sign in with an SSO token of their own IOsense login.</p>
        </div>
        <button type="button" disabled={loading} data-testid="subuser-management-refresh" onClick={() => void reload()} className={plain}>
          {loading ? "Reading IOsense…" : "Refresh"}
        </button>
      </div>
      {error ? <p role="alert" data-testid="subuser-management-error" className="rounded border border-[#B42318] bg-[#FDF5F4] px-4 py-3 text-[14px] text-[#B42318]">{error}</p> : null}
      {people?.warning ? <p role="status" className="rounded border border-[#F2D58A] bg-[#FFF8E1] px-4 py-2.5 text-[13px] text-[#7A5600]">{people.warning} The list is shown as far as it was read.</p> : null}
      {loading && !people ? (
        <p role="status" className="text-[14px] text-[#40566D]">Reading the sub-users from IOsense…</p>
      ) : people && people.users.length === 0 ? (
        <p data-testid="subuser-management-empty" className="rounded border border-[#CBD5E2] bg-[#F1F5FA] px-4 py-3 text-[14px] leading-relaxed text-[#40566D]">This master account has no sub-users in IOsense. Add them in IOsense user management, then press Refresh.</p>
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
                const current = !!record && record.id === picked;
                return (
                  <tr key={person.userId || person.email} data-testid={`iosense-subuser-${person.userId}`} data-configured={!!record} aria-current={current} className={current ? "bg-[#E6EBFA]" : ""}>
                    <td className="border-t border-[#CBD5E2] px-4 py-3 font-semibold">{person.name || "—"}</td>
                    <td className="break-all border-t border-[#CBD5E2] px-4 py-3">{person.email || "—"}</td>
                    <td className="border-t border-[#CBD5E2] px-4 py-3 text-[13px]">{person.roles.length ? person.roles.join(", ") : "—"}</td>
                    <td className="border-t border-[#CBD5E2] px-4 py-3">{statusChip(person)}</td>
                    <td className="border-t border-[#CBD5E2] px-4 py-3 text-[13px] text-[#40566D]">{record ? `${record.suspended ? "Suspended · " : ""}${summary(record.access, locations)}` : "Not set up"}</td>
                    <td className="border-t border-[#CBD5E2] px-4 py-3 text-right">
                      {record ? (
                        <button type="button" data-testid={`iosense-subuser-edit-${person.userId}`} onClick={() => onEdit(record)} className={plain}>Edit access</button>
                      ) : (
                        <button type="button" disabled={!!busy || !person.userId} data-testid={`iosense-subuser-setup-${person.userId}`} onClick={() => onSetUp(person)} className={primary}>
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
      {people?.notInAccount.length ? (
        <p data-testid="subuser-management-gone" className="rounded border border-[#F2D58A] bg-[#FFF8E1] px-4 py-3 text-[13px] leading-relaxed text-[#7A5600]">
          Set up here, but not a sub-user of this master account in IOsense: <b>{people.notInAccount.map((u) => u.email || u.name).join(", ")}</b>. They cannot sign in through IOsense; remove them in the Administration configuration below.
        </p>
      ) : null}
    </section>
  );
}

/** The form that adds a sub-user: one of the sub-users of the IOsense master account that is not set up yet. */
function AddSubUser({ iosense, onAdded, onClose }: { iosense: IOsensePeopleState; onAdded: (user: SubUser) => Promise<void>; onClose: () => void }) {
  const [person, setPerson] = useState("");
  const free = (iosense.people?.users ?? []).filter((u) => !u.configured);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!person) throw new Error("Pick a sub-user of your IOsense master account.");
      const { user } = await setUpIOsensePerson(person);
      await onAdded(user);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <form data-testid="subuser-add-form" className="flex flex-col gap-3 rounded-lg border border-[#2F55D4] bg-white p-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h4 className="text-[15px] font-bold text-[#192839]">Add a sub-user</h4>
      <p className="text-[13px] leading-relaxed text-[#40566D]">Sub-users sign in with an SSO token of their own IOsense login. Pick one of the sub-users of your IOsense master account.</p>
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
      {error ? <p role="alert" data-testid="subuser-add-error" className="text-[13px] text-[#B42318]">{error}</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={busy} data-testid="subuser-add-cancel" onClick={onClose} className={plain}>Cancel</button>
        <button type="submit" disabled={busy} data-testid="subuser-add-save" className={primary}>{busy ? "Adding…" : "Add sub-user"}</button>
      </div>
      <p className="text-[12px] leading-relaxed text-[#40566D]">A new sub-user has no access until you tick it on the right and save.</p>
    </form>
  );
}

/**
 * The User management tab: the master account's sub-users as IOsense lists them, and under them the
 * Administration configuration (the master user, the sub-users set up here, and what each may view,
 * edit and delete on every location and floor). Every change is saved on the server, which also enforces it.
 */
export function UserManagement({ data, onData, master, email }: { data: AdminData; onData: (next: AdminData) => void; master: string; email?: string }) {
  const iosense = useIOsensePeople();
  const [picked, setPicked] = useState<string | null>(data.users[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const config = useRef<HTMLElement>(null);
  const user = data.users.find((u) => u.id === picked) ?? null;

  const open = (id: string) => {
    setPicked(id);
    setAdding(false);
    // The person's access opens in the configuration below the list.
    requestAnimationFrame(() => config.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  // A change from either part: both read again, so the list's access column and the configuration agree.
  const changed = (next: AdminData) => {
    onData(next);
    if (!next.users.some((u) => u.id === picked)) setPicked(next.users[0]?.id ?? null);
    void iosense.reload();
  };
  const added = async (record: SubUser) => {
    changed(await sendAdmin("/api/admin/sub-users", "GET"));
    open(record.id);
  };
  const setUp = async (person: IOsensePerson) => {
    if (busy) return;
    setBusy(person.userId);
    setActionError("");
    try {
      const { user: record } = await setUpIOsensePerson(person.userId);
      await added(record);
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div data-testid="admin-users" className="flex flex-col gap-5">
      <IOsenseSubUsers iosense={iosense} master={master} locations={data.locations} picked={picked} busy={busy} onSetUp={(p) => void setUp(p)} onEdit={(record) => open(record.id)} />
      {actionError ? <p role="alert" data-testid="subuser-management-action-error" className="text-[13px] text-[#B42318]">{actionError}</p> : null}

      <section ref={config} data-testid="admin-config" className="flex scroll-mt-4 flex-col gap-4">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">Administration configuration</p>
          <h3 className="mt-1 text-[22px] font-bold leading-tight text-[#192839]">Access in this application</h3>
        </div>
        <div className="flex flex-wrap items-start gap-5">
          <div className="flex min-w-0 max-w-full flex-1 basis-[280px] flex-col gap-4 lg:max-w-[340px]">
            <section className="rounded-lg border-2 border-[#2F55D4] bg-white p-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">Master user</p>
              <p data-testid="admin-master" className="mt-1 text-[18px] font-bold text-[#192839]">{master}</p>
              {email ? <p className="break-all text-[13px] text-[#40566D]">{email}</p> : null}
              <p className="mt-1 text-[13px] leading-relaxed text-[#40566D]">Owns the account. Full access to every location and floor. Only the master user adds sub-users and gives access.</p>
            </section>
            <section className="flex flex-col gap-2 rounded-lg border border-[#CBD5E2] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[16px] font-bold text-[#192839]">Sub-users</h4>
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
              <AddSubUser iosense={iosense} onClose={() => setAdding(false)} onAdded={added} />
            ) : user ? (
              <SubUserPanel key={user.id} user={user} locations={data.locations} onData={changed} />
            ) : (
              <p className="rounded-lg border border-[#CBD5E2] bg-white px-5 py-4 text-[14px] text-[#40566D]">Set up a sub-user from the list above, then tick what the person may view, edit and delete on each location and floor.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
