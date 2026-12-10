"use client";

import { useRef, useState } from "react";
import type { SubUser } from "@/security/subUsers";
import { sendAdmin, setUpIOsensePerson, summary, useIOsensePeople, type AdminData, type IOsensePeopleState } from "./adminClient";
import { kindChip, SubUserPanel } from "./SubUserPanel";
import { field, label, plain, primary } from "./styles";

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
 * The User management tab: the Administration configuration, that is the sub-users set up here
 * (added from the sub-users of the IOsense master account) and what each may view, edit and delete
 * on every location and floor. Every change is saved on the server, which also enforces it.
 */
export function UserManagement({ data, onData }: { data: AdminData; onData: (next: AdminData) => void }) {
  const iosense = useIOsensePeople();
  const [picked, setPicked] = useState<string | null>(data.users[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  const config = useRef<HTMLElement>(null);
  const user = data.users.find((u) => u.id === picked) ?? null;

  const open = (id: string) => {
    setPicked(id);
    setAdding(false);
    requestAnimationFrame(() => config.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  // After a change the list of the master account's sub-users is read again, so "Add sub-user" offers the right people.
  const changed = (next: AdminData) => {
    onData(next);
    if (!next.users.some((u) => u.id === picked)) setPicked(next.users[0]?.id ?? null);
    void iosense.reload();
  };
  const added = async (record: SubUser) => {
    changed(await sendAdmin("/api/admin/sub-users", "GET"));
    open(record.id);
  };

  return (
    <div data-testid="admin-users" className="flex flex-col gap-5">
      <section ref={config} data-testid="admin-config" className="flex scroll-mt-4 flex-col gap-4">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">Administration configuration</p>
          <h3 className="mt-1 text-[22px] font-bold leading-tight text-[#192839]">Access in this application</h3>
        </div>
        <div className="flex flex-wrap items-start gap-5">
          <div className="flex min-w-0 max-w-full flex-1 basis-[280px] flex-col gap-4 lg:max-w-[340px]">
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
              <p className="rounded-lg border border-[#CBD5E2] bg-white px-5 py-4 text-[14px] text-[#40566D]">Add a sub-user with + Add sub-user, then tick what the person may view, edit and delete on each location and floor.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
