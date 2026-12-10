"use client";

import { useMemo, useRef, useState } from "react";
import type { SubUser } from "@/security/subUsers";
import { sendAdmin, setUpIOsensePerson, summary, useIOsensePeople, type AdminData } from "./adminClient";
import { PersonPanel, RolePanel, type PersonRow } from "./SubUserPanel";
import { bad, chip, field, plain, quiet } from "./styles";

type Picked = { kind: "role"; id: string } | { kind: "person"; key: string } | null;
/** The drop-down's choice for the people with no IOsense role (and those set up here that IOsense does not list). */
const NO_ROLE = "-";

const matches = (record: SubUser, person: { userId: string; email: string }) => (!!person.userId && record.iosenseUserId === person.userId) || (!!person.email && record.email === person.email);

/**
 * The User management tab: access by IOsense role. The master account's IOsense roles, each with the
 * access this application gives everybody in it; and the sub-users of the master account, as
 * IOsense lists them: not all at once, only those of the role chosen in the drop-down, or those a search finds. A person's access is their roles' access, or their own (Custom).
 * Every change is saved on the server, which also enforces it.
 */
export function UserManagement({ data, onData }: { data: AdminData; onData: (next: AdminData) => void }) {
  const iosense = useIOsensePeople();
  const { people } = iosense;
  const [picked, setPicked] = useState<Picked>(null);
  const [query, setQuery] = useState("");
  // The role chosen in the drop-down: the list shows the people in it ("" = nobody until a role is chosen or a search typed).
  const [roleId, setRoleId] = useState("");
  const panel = useRef<HTMLDivElement>(null);

  // Every person: the master account's IOsense sub-users, then the people set up here that IOsense does not list.
  const rows = useMemo<PersonRow[]>(() => {
    const listed: PersonRow[] = (people?.users ?? []).map((p) => ({ key: `io:${p.userId || p.email}`, name: p.name || p.email || "IOsense sub-user", email: p.email, userId: p.userId, roles: p.roles, roleIds: p.roleIds, status: p.status, record: p.configured, inIOsense: true, from: p.from, access: p.access }));
    const others: PersonRow[] = data.users
      .filter((u) => !(people?.users ?? []).some((p) => matches(u, p)))
      .map((u) => ({ key: u.id, name: u.name, email: u.email ?? u.loginId ?? "", userId: u.iosenseUserId ?? "", roles: [], roleIds: [], status: "", record: u, inIOsense: !people, from: u.accessFrom, access: u.accessFrom === "custom" ? u.access : {} }));
    return [...listed, ...others];
  }, [people, data.users]);
  const roles = useMemo(() => people?.roles ?? [], [people]);

  const inRole = roles.find((r) => r.id === roleId) ?? null;
  const roleless = rows.filter((r) => r.roleIds.length === 0);
  const noRole = roleId === NO_ROLE && roleless.length > 0;
  const chosen = !!inRole || noRole;
  const words = query.trim().toLowerCase();
  // A role chosen: its people. No role chosen: only what a search finds, in everybody.
  const members = inRole ? rows.filter((r) => r.roleIds.includes(inRole.id)) : noRole ? roleless : words ? rows : [];
  const shown = words ? members.filter((r) => [r.name, r.email, ...r.roles].some((text) => text.toLowerCase().includes(words))) : members;
  const person = picked?.kind === "person" ? (rows.find((r) => r.key === picked.key) ?? null) : null;
  const role = picked?.kind === "role" ? (roles.find((r) => r.id === picked.id) ?? null) : null;

  const open = (next: Picked) => {
    setPicked(next);
    // On a narrow screen the panel is under the lists.
    requestAnimationFrame(() => {
      const box = panel.current?.getBoundingClientRect();
      if (box && (box.top < 0 || box.top > window.innerHeight)) panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };
  // After a change both are read again: the people with their access (from the last IOsense reading: a change here changes nothing in IOsense), and the records of this application.
  // Refresh reads IOsense again.
  const reread = async (fromIOsense: boolean) => {
    const [next] = await Promise.all([sendAdmin("/api/admin/sub-users", "GET"), iosense.reload(!fromIOsense)]);
    onData(next);
  };
  const changed = () => reread(false);
  // A role chosen: its people are listed and its access opens on the right. "All sub-users": the whole list again.
  const chooseRole = (id: string) => {
    setRoleId(id);
    if (id && id !== NO_ROLE) open({ kind: "role", id });
    else if (picked?.kind === "role") setPicked(null);
  };
  // A person never set up here is set up first (the server checks them against IOsense again), so they can be suspended or given Custom access.
  const ensureRecord = async (row: PersonRow): Promise<SubUser> => {
    if (row.record) return row.record;
    const { user } = await setUpIOsensePerson(row.userId);
    return user;
  };
  const readAt = people?.rolesReadAt ? new Date(people.rolesReadAt) : null;

  return (
    <div data-testid="admin-users" className="flex flex-col gap-5">
      <section data-testid="admin-config" className="flex scroll-mt-4 flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">Administration configuration</p>
            <h3 className="mt-1 text-[22px] font-bold leading-tight text-[#192839]">Access by IOsense role</h3>
            <p className="mt-1 max-w-[760px] text-[13.5px] leading-relaxed text-[#40566D]">Set the access of each IOsense role once: everybody in the role gets it when they sign in with their SSO token. A person can be given Custom access instead, or be suspended.</p>
          </div>
          <div className="flex items-center gap-3">
            {readAt ? <span data-testid="roles-read-at" className="text-[12px] text-[#40566D]">Roles read from IOsense {readAt.toLocaleString()}</span> : null}
            <button type="button" disabled={iosense.loading} data-testid="subuser-refresh" onClick={() => void reread(true)} className={plain}>
              {iosense.loading ? "Reading IOsense…" : "Refresh"}
            </button>
          </div>
        </div>
        {iosense.error ? <p role="alert" data-testid="subuser-list-error" className="rounded border border-[#B42318] bg-[#FDF5F4] px-4 py-3 text-[14px] text-[#B42318]">{iosense.error}</p> : null}
        {people?.warning ? <p role="status" className="rounded border border-[#F2D58A] bg-[#FFF8E1] px-4 py-2.5 text-[13px] text-[#7A5600]">{people.warning} The list is shown as far as it was read.</p> : null}
        <div className="flex flex-wrap items-start gap-5">
          <div className="flex min-w-0 max-w-full flex-1 basis-[300px] flex-col gap-4 lg:max-w-[360px]">
            <section data-testid="subuser-list" data-count={rows.length} data-role={chosen ? roleId : ""} className="flex flex-col gap-2 rounded-lg border border-[#CBD5E2] bg-white p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="text-[16px] font-bold text-[#192839]">Sub-users</h4>
                <span data-testid="subuser-count" className="text-[12px] text-[#40566D]">{words || chosen ? `${shown.length} of ${rows.length}` : `${rows.length} in all`}</span>
              </div>
              <label className="block text-[12.5px] font-semibold text-[#40566D]">
                IOsense role
                <select value={chosen ? roleId : ""} disabled={!people} data-testid="role-select" onChange={(e) => chooseRole(e.target.value)} className={`${field} cursor-pointer`}>
                  <option value="">{people ? "Choose a role…" : "Reading the roles from IOsense…"}</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>{`${r.name} (${r.people} ${r.people === 1 ? "person" : "people"})`}</option>
                  ))}
                  {roleless.length ? <option value={NO_ROLE}>{`No IOsense role (${roleless.length})`}</option> : null}
                </select>
              </label>
              {people && roles.length === 0 ? <p className="text-[13px] text-[#40566D]">IOsense gave no role for this master account.</p> : null}
              {inRole ? (
                <div data-testid="role-summary" className="flex items-center justify-between gap-3 rounded border border-[#CBD5E2] bg-[#F1F5FA] px-3 py-2">
                  <span className="min-w-0 text-[12.5px] text-[#40566D]">
                    Role access: <b className="font-semibold text-[#192839]">{summary(inRole.access, data.locations)}</b>
                  </span>
                  <button type="button" data-testid="role-open" aria-pressed={role?.id === inRole.id} onClick={() => open({ kind: "role", id: inRole.id })} className={`${plain} min-h-[34px] shrink-0 px-2.5 text-[13px]`}>
                    {role?.id === inRole.id ? "Editing" : "Set access"}
                  </button>
                </div>
              ) : null}
              <input type="search" value={query} placeholder="Search name, e-mail or role" aria-label="Search the sub-users" data-testid="subuser-search" onChange={(e) => setQuery(e.target.value)} className={`${field} mt-0`} />
              {!people && iosense.loading ? <p role="status" className="text-[13px] text-[#40566D]">Reading the sub-users from IOsense…</p> : null}
              {people && rows.length === 0 ? <p data-testid="subuser-none" className="text-[13px] text-[#40566D]">This master account has no sub-users in IOsense. Add them in IOsense user management, then press Refresh.</p> : null}
              {people && rows.length > 0 && !chosen && !words ? (
                <p data-testid="subuser-choose" className="rounded border border-dashed border-[#CBD5E2] px-3 py-3 text-[13px] leading-relaxed text-[#40566D]">
                  Choose a role to see the sub-users in it, or search by name, e-mail or role.
                </p>
              ) : null}
              {inRole && members.length === 0 ? <p data-testid="role-empty" className="text-[13px] text-[#40566D]">Nobody is in this role in IOsense.</p> : null}
              {words && shown.length === 0 && (!inRole || members.length > 0) ? <p data-testid="subuser-no-match" className="text-[13px] text-[#40566D]">Nobody matches “{query.trim()}”{inRole ? ` in ${inRole.name}` : ""}.</p> : null}
              {shown.map((r) => (
                <button key={r.key} type="button" data-testid={r.record ? `subuser-${r.record.id}` : `subuser-io-${r.userId}`} data-name={r.name} data-from={r.from} aria-current={person?.key === r.key} onClick={() => open({ kind: "person", key: r.key })} className={`flex min-h-[44px] cursor-pointer flex-col gap-1 rounded border px-3 py-2 text-left ${person?.key === r.key ? "border-[#2F55D4] bg-[#E6EBFA]" : "border-[#CBD5E2] bg-white hover:bg-[#F1F5FA]"}`}>
                  <span className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="min-w-0 truncate text-[14px] font-semibold text-[#192839]">{r.name}</span>
                    <span className="flex shrink-0 flex-wrap gap-1">
                      {r.record?.suspended ? <span className={`${chip} ${bad}`}>Suspended</span> : null}
                      {r.from === "custom" ? <span className={`${chip} border-[#2F55D4] bg-white text-[#2F55D4]`}>Custom</span> : null}
                      {!r.inIOsense ? <span className={`${chip} ${bad}`}>Not in IOsense</span> : null}
                    </span>
                  </span>
                  <span className="truncate text-[12px] text-[#40566D]">{[r.roles.join(", ") || "No IOsense role", r.email].filter(Boolean).join(" · ")}</span>
                  <span className="text-[12px] text-[#192839]">{summary(r.access, data.locations)}</span>
                </button>
              ))}
            </section>
          </div>
          <div ref={panel} className="min-w-0 flex-[999] basis-[560px] scroll-mt-4">
            {person ? (
              <PersonPanel key={person.key} person={person} roles={roles} locations={data.locations} ensureRecord={ensureRecord} onChanged={changed} />
            ) : role ? (
              <RolePanel key={role.id} role={role} members={rows.filter((r) => r.roleIds.includes(role.id))} locations={data.locations} onChanged={changed} />
            ) : (
              <p data-testid="admin-config-hint" className={`rounded-lg border bg-white px-5 py-4 text-[14px] leading-relaxed ${quiet}`}>
                Choose an <b className="text-[#192839]">IOsense role</b> in the drop-down to see the sub-users in it and set what everybody in it may view, edit and delete on each location and floor, or pick a <b className="text-[#192839]">sub-user</b> to see their access, give them Custom access or suspend them.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
