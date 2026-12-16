"use client";

import { EditClose, useEditPanel } from "@/components/editing/EditPanel";
import { sameDraft } from "@/components/editing/sameDraft";
import { useFloor } from "@/components/floors/FloorContext";
import { useMayHere } from "@/components/floors/useMayHere";
import { useState } from "react";
import { floor4Custom, FLOOR4_GROUPS, FLOOR4_LABEL_MAX, type Floor4Group, type Floor4Layout, type Floor4Mapping, type KpiKind } from "@/services/dashboard/floor4";

/** One element while the panel is open. `id` is empty for an element that was added here. */
interface Draft {
  key: string;
  id: string;
  label: string;
  kind: KpiKind;
}

const LEFT: Floor4Group[] = ["energyRows", "btuMeters", "kpis"];
const RIGHT: Floor4Group[] = ["ahuCsu", "vrv", "yoga"];
const small = "cursor-pointer rounded border border-[#CFD3D8] bg-white px-1.5 py-1 text-[12px] leading-none text-[#40566D] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-40";

/**
 * EDIT LAYOUT of the 4th floor: the elements of each card can be added, renamed, put in another
 * order or removed. Saving writes this app's own layout for the user's organisation; the page and
 * the EDIT mapping table are drawn from it. An element that stays keeps its id, and so its mapping.
 */
export function Floor4LayoutEdit({ layout, onSaved, onClose }: { layout: Floor4Layout; onSaved: (layout: Floor4Layout, mapping: Floor4Mapping) => void; onClose: () => void }) {
  const { api, name: floorName, record } = useFloor();
  // Without the Delete right only a piece added in this window, not saved yet, can be taken out again.
  const { remove: mayRemove } = useMayHere();
  // An added floor has only the equipment that is installed on it: a list (but the headline cards) can be empty.
  const least = (key: Floor4Group) => (record && key !== "kpis" ? 0 : 1);
  // The lists as the window opened with them.
  const [opened] = useState<Record<Floor4Group, Draft[]>>(() => {
    const custom = floor4Custom(layout);
    return Object.fromEntries(FLOOR4_GROUPS.map((g) => [g.key, custom[g.key].map((i) => ({ key: i.id, id: i.id, label: i.label, kind: i.kind ?? "average" }))])) as Record<Floor4Group, Draft[]>;
  });
  const [drafts, setDrafts] = useState(opened);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const [count, setCount] = useState(0);

  const change = (group: Floor4Group, list: (old: Draft[]) => Draft[]) => {
    setError("");
    setDrafts((all) => ({ ...all, [group]: list(all[group]) }));
  };
  const add = (group: Floor4Group) => {
    const key = `new-${count}`;
    setCount(count + 1);
    setAdded(key);
    change(group, (old) => [...old, { key, id: "", label: "", kind: "average" }]);
  };
  const move = (group: Floor4Group, index: number, by: number) =>
    change(group, (old) => {
      const list = [...old];
      const [item] = list.splice(index, 1);
      list.splice(index + by, 0, item);
      return list;
    });

  const save = async () => {
    for (const g of FLOOR4_GROUPS) {
      if (drafts[g.key].some((d) => !d.label.trim())) {
        setError(`${g.title}: give every element a name, or remove the empty one.`);
        return;
      }
    }
    setSaving(true);
    setError("");
    try {
      const body = Object.fromEntries(FLOOR4_GROUPS.map((g) => [g.key, drafts[g.key].map((d) => ({ id: d.id || undefined, label: d.label, ...(g.key === "kpis" ? { kind: d.kind } : {}) }))]));
      const res = await fetch(`${api}/layout`, { method: "PUT", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ layout: body }) });
      const json = await res.json().catch(() => null);
      if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then edit the layout.");
      if (!res.ok || !json?.success) throw new Error(json?.error || "The layout could not be saved.");
      onSaved(json.data.layout as Floor4Layout, json.data.mapping as Floor4Mapping);
    } catch (e) {
      setError((e as Error)?.message || "The layout could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const { close, question } = useEditPanel({ dirty: !sameDraft(opened, drafts), busy: saving, onSave: save, onClose });

  const section = (key: Floor4Group) => {
    const group = FLOOR4_GROUPS.find((g) => g.key === key)!;
    const list = drafts[key];
    return (
      <div key={key} data-testid={`f4-layout-group-${key}`} data-count={list.length} className="overflow-hidden rounded-lg border border-[#E5E5E5]">
        <div className="flex items-center gap-2 bg-[#F3F4F5] px-3.5 py-2 text-[13.5px] font-semibold">
          <span className="min-w-0 truncate">{group.title}</span>
          <small className="shrink-0 font-medium text-[#646465]">{list.length} {list.length === 1 ? group.one : group.many}</small>
          <button type="button" data-testid={`f4-layout-add-${key}`} disabled={list.length >= group.max} title={list.length >= group.max ? `At most ${group.max} ${group.many} fit on the page` : undefined} onClick={() => add(key)} className="ml-auto shrink-0 cursor-pointer whitespace-nowrap rounded border border-[#2F55D4] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#2F55D4] hover:bg-[#EEF2FF] disabled:cursor-not-allowed disabled:opacity-40">
            + Add {group.one}
          </button>
        </div>
        {list.map((d, i) => (
          <div key={d.key} data-testid={`f4-layout-item-${key}-${i}`} data-id={d.id} className="flex items-center gap-2 border-t border-[#EEF0F2] px-3.5 py-1.5 text-[13.5px]">
            <button type="button" aria-label="Move up" data-testid={`f4-layout-up-${key}-${i}`} disabled={i === 0} onClick={() => move(key, i, -1)} className={small}>↑</button>
            <button type="button" aria-label="Move down" data-testid={`f4-layout-down-${key}-${i}`} disabled={i === list.length - 1} onClick={() => move(key, i, 1)} className={small}>↓</button>
            <input
              type="text"
              value={d.label}
              maxLength={FLOOR4_LABEL_MAX}
              autoFocus={d.key === added}
              placeholder={`Type the name of the new ${group.one}…`}
              aria-label={`${group.title}: name ${i + 1}`}
              data-testid={`f4-layout-name-${key}-${i}`}
              onChange={(e) => change(key, (old) => old.map((o) => (o.key === d.key ? { ...o, label: e.target.value } : o)))}
              className="min-w-0 flex-1 rounded border border-[#CFD3D8] px-2.5 py-1.5 outline-none focus:border-[#2F55D4] focus:shadow-[0_0_0_3px_rgba(47,85,212,0.15)]"
            />
            {key === "kpis" && !d.id ? (
              <select aria-label="What the card shows" data-testid={`f4-layout-kind-${i}`} value={d.kind} onChange={(e) => change(key, (old) => old.map((o) => (o.key === d.key ? { ...o, kind: e.target.value as KpiKind } : o)))} className="shrink-0 rounded border border-[#CFD3D8] bg-white px-1.5 py-1.5 text-[12.5px]">
                <option value="average">Reading / average</option>
                <option value="energy">Energy (kWh)</option>
              </select>
            ) : null}
            {d.id ? null : <span className="shrink-0 rounded-full bg-[#E8F7EE] px-2 py-0.5 text-[11.5px] font-bold text-[#15803D]">NEW</span>}
            {mayRemove || !d.id ? (
              <button type="button" data-testid={`f4-layout-remove-${key}-${i}`} disabled={list.length <= least(key)} title={list.length <= least(key) ? `Keep at least one ${group.one}` : undefined} onClick={() => change(key, (old) => old.filter((o) => o.key !== d.key))} className="shrink-0 cursor-pointer rounded border border-[#F3C4BF] bg-white px-2 py-1 text-[12.5px] font-semibold text-[#B42318] hover:bg-[#FEF3F2] disabled:cursor-not-allowed disabled:opacity-40">
                Remove
              </button>
            ) : null}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141C26]/45 p-4" data-testid="f4-layout-overlay">
      <section role="dialog" aria-modal="true" aria-labelledby="f4-layout-title" data-testid="f4-layout-panel" className="flex max-h-full w-full max-w-[1180px] flex-col overflow-hidden rounded-[10px] bg-white text-[#2B2B2B] shadow-2xl">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#E5E5E5] px-5 py-3">
          <div className="min-w-0">
            <h2 id="f4-layout-title" className="text-[17px] font-semibold leading-tight">Edit layout · {floorName}</h2>
            <p className="text-[12.5px] text-[#646465]">Add, rename or remove the elements of each card. The page and the EDIT mapping table follow at once.</p>
          </div>
          <EditClose testId="f4-layout-close" onClose={close} disabled={saving} className="ml-auto" />
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-auto p-5 lg:grid-cols-2">
          <div className="flex flex-col gap-3">{LEFT.map(section)}</div>
          <div className="flex flex-col gap-3">{RIGHT.map(section)}</div>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#E5E5E5] px-5 py-3 text-[12.5px] text-[#646465]">
          {error ? <p role="alert" data-testid="f4-layout-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <p className="min-w-0 flex-1">Removing an element also removes its saved mapping. The other elements keep theirs.</p>}
          <button type="button" data-testid="f4-layout-cancel" onClick={close} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">Cancel</button>
          <button type="button" data-testid="f4-layout-save" disabled={saving} onClick={save} className="cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? "Saving…" : "Save layout"}
          </button>
        </footer>
      </section>
      {question}
    </div>
  );
}
