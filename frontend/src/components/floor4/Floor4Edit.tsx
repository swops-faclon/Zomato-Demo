"use client";

import { useFloor } from "@/components/floors/FloorContext";
import { useEffect, useMemo, useState } from "react";
import { floor4Widgets, type Floor4Layout, type Floor4Mapping, type Floor4Source } from "@/services/dashboard/floor4";
import { popupUnits } from "@/services/dashboard/floor4Equipment";
import { Floor4PopupForm } from "./Floor4PopupForm";
import { Floor4Info } from "./Floor4Info";
import { Floor4ImageEdit } from "./Floor4ImageEdit";
import { SearchSelect, type Choice } from "./SearchSelect";

interface Options {
  devices: { devID: string; devName: string; sensors: { sensorId: string; sensorName: string }[] }[];
  clusters: { id: string; name: string }[];
}

/** What a row holds while the table is open. */
interface Draft {
  cluster: boolean;
  devID: string;
  sensor: string;
  clusterID: string;
}

const draftOf = (source: Floor4Source | undefined): Draft =>
  source?.mode === "cluster" ? { cluster: true, devID: "", sensor: "", clusterID: source.clusterID } : { cluster: false, devID: source?.devID ?? "", sensor: source?.sensor ?? "", clusterID: "" };

async function readJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const json = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then edit the mapping.");
  if (!res.ok || !json?.success) throw new Error(json?.error || "The request failed.");
  return json.data as T;
}

/**
 * The EDIT table of the 4th floor: one row for every data-driven element of the floor's layout
 * (floor4Widgets), with the device and sensor, or the cluster, it shows. The devices, sensors and
 * clusters are read from the signed-in user's IOsense account. Saving writes this app's own
 * mapping only; nothing is sent to a device.
 */
export function Floor4Edit({ start = "mapping", layout, mapping, image, onImage, onSaved, onEquipment, onClose }: { /** What the window opens with: the floor's information, or the data mapping. */ start?: "info" | "mapping"; layout: Floor4Layout; mapping: Floor4Mapping; image: string | null; onImage: (image: string | null) => void; onSaved: (mapping: Floor4Mapping) => void; /** A unit's pop-up settings were saved. */ onEquipment: () => void; onClose: () => void }) {
  // The rows: the layout as it is now.
  const widgets = useMemo(() => floor4Widgets(layout), [layout]);
  const { api, name: floorName } = useFloor();
  const [picture, setPicture] = useState(false);
  const [tab, setTab] = useState(start);
  // The unit (AHU, CSU, VRV unit, Yoga location) whose pop-up settings are open.
  const [popup, setPopup] = useState<string | null>(null);
  const popups = useMemo(() => popupUnits(layout), [layout]);
  const popupUnit = popups.find((u) => u.id === popup);
  const [options, setOptions] = useState<Options | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(widgets.map((w) => [w.id, draftOf(mapping[w.id])])));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    // The saved mapping is read again with the lists, so the table opens with what is on the server now.
    Promise.all([readJson<Options>(`${api}/options`, { signal: controller.signal }), readJson<Floor4Mapping>(`${api}/mapping`, { signal: controller.signal })])
      .then(([nextOptions, saved]) => {
        setOptions(nextOptions);
        setDrafts(Object.fromEntries(widgets.map((w) => [w.id, draftOf(saved[w.id])])));
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError((e as Error)?.message || "The lists could not be read.");
      });
    return () => controller.abort();
  }, [widgets, api]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const deviceChoices = useMemo<Choice[]>(() => (options?.devices ?? []).map((d) => ({ value: d.devID, label: d.devName === d.devID ? d.devID : d.devName, hint: d.devName === d.devID ? undefined : d.devID })), [options]);
  const clusterChoices = useMemo<Choice[]>(() => (options?.clusters ?? []).map((c) => ({ value: c.id, label: c.name })), [options]);
  const sensorChoices = (devID: string): Choice[] =>
    (options?.devices.find((d) => d.devID === devID)?.sensors ?? []).map((s) => ({ value: s.sensorId, label: s.sensorName === s.sensorId ? s.sensorId : s.sensorName, hint: s.sensorName === s.sensorId ? undefined : s.sensorId }));

  const set = (id: string, change: Partial<Draft>) => setDrafts((all) => ({ ...all, [id]: { ...all[id], ...change } }));
  const complete = (d: Draft) => (d.cluster ? !!d.clusterID : !!d.devID && !!d.sensor);
  const started = (d: Draft) => (d.cluster ? false : !!d.devID && !d.sensor);
  const half = widgets.filter((w) => started(drafts[w.id]));

  const save = async () => {
    if (half.length) {
      setError(`Select a sensor for: ${half.map((w) => w.name).join(", ")}.`);
      return;
    }
    const next: Floor4Mapping = {};
    for (const w of widgets) {
      const d = drafts[w.id];
      if (!complete(d)) continue;
      next[w.id] = d.cluster ? { mode: "cluster", clusterID: d.clusterID } : { mode: "sensor", devID: d.devID, sensor: d.sensor };
    }
    setSaving(true);
    setError("");
    try {
      onSaved(await readJson<Floor4Mapping>(`${api}/mapping`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mapping: next }) }));
    } catch (e) {
      setError((e as Error)?.message || "The mapping could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const words = filter.toLowerCase().trim();
  const rows = words ? widgets.filter((w) => `${w.name} ${w.type} ${w.id}`.toLowerCase().includes(words)) : widgets;
  const mappedCount = widgets.filter((w) => complete(drafts[w.id])).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141C26]/45 p-4" data-testid="f4-edit-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="f4-edit-title" data-testid="f4-edit-panel" data-rows={widgets.length} data-ready={!!options} className="flex max-h-full w-full max-w-[1180px] flex-col overflow-hidden rounded-[10px] bg-white text-[#2B2B2B] shadow-2xl">
        <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[#E5E5E5] px-5 py-3">
          <div className="min-w-0">
            <h2 id="f4-edit-title" className="text-[17px] font-semibold leading-tight">{tab === "info" ? "Floor information" : "Edit data mapping"} · {floorName}</h2>
            <p className="text-[12.5px] text-[#646465]">{tab === "info" ? "The floor, its zones and the equipment installed on it." : `The rows are the elements of the ${floorName} layout as it is now.`}</p>
          </div>
          <div role="tablist" aria-label="What to show" className="flex shrink-0 gap-1 rounded-lg bg-[#F1F5FA] p-1 text-[13px] font-semibold">
            {(["info", "mapping"] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} data-testid={`f4-edit-tab-${t}`} onClick={() => setTab(t)} className={`cursor-pointer rounded-md px-3 py-1.5 ${tab === t ? "bg-white text-[#2F55D4] shadow-sm" : "text-[#40566D] hover:text-[#192839]"}`}>
                {t === "info" ? "Floor information" : "Data mapping"}
              </button>
            ))}
          </div>
          {tab === "info" ? <span className="ml-auto" /> : <><input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search elements…" aria-label="Search elements" data-testid="f4-edit-filter" className="ml-auto w-[220px] rounded border border-[#CFD3D8] px-2.5 py-1.5 text-[13px] outline-none focus:border-[#2F55D4]" />
          <button type="button" data-testid="f4-image-open" aria-haspopup="dialog" title="The picture behind the zones of the floor plan" onClick={() => setPicture(true)} className="shrink-0 cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-[#111827]">LAYOUT</button>
          <span data-testid="f4-edit-count" className="shrink-0 rounded-full bg-[#E8F7EE] px-3 py-1 text-[12px] font-semibold text-[#15803D]">{widgets.length} elements · {mappedCount} mapped</span></>}
          <button type="button" aria-label="Close" data-testid="f4-edit-close" onClick={onClose} className="shrink-0 cursor-pointer rounded px-2 py-1 text-[16px] text-[#646465] hover:bg-[#F3F4F5]">✕</button>
        </header>
        {tab === "info" ? <Floor4Info layout={layout} image={image} /> : null}
        <div className={`min-h-0 flex-1 overflow-auto ${tab === "info" ? "hidden" : ""}`}>
          <table className="w-full min-w-[980px] border-collapse text-[13px]">
            <thead className="sticky top-0 z-10 bg-[#F3F4F5] text-left text-[12px] text-[#646465]">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Element Name (Auto-Fetched)</th>
                <th className="px-3 py-2.5 font-semibold">Element Type</th>
                <th className="px-3 py-2.5 font-semibold">Cluster</th>
                <th className="w-[270px] px-3 py-2.5 font-semibold">Device ID</th>
                <th className="w-[250px] px-3 py-2.5 font-semibold">Sensor ID</th>
                <th className="px-3 py-2.5 pr-5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((w) => {
                const d = drafts[w.id];
                const done = complete(d);
                return (
                  <tr key={w.id} data-testid={`f4-row-${w.id}`} data-widget={w.id} data-type={w.type} data-mapped={done} className="border-t border-[#EEF0F2]">
                    <td className="px-5 py-2">
                      <b className="block font-semibold">{w.name}</b>
                      <small className="text-[11px] text-[#98A2B3]">ID: {w.id}</small>
                      {popups.some((u) => u.row === w.id) ? (
                        <button type="button" data-testid={`f4-popup-${popups.find((u) => u.row === w.id)!.id}`} aria-haspopup="dialog" disabled={!options} title="The device and sensors of this unit's pop-up dashboard" onClick={() => setPopup(popups.find((u) => u.row === w.id)!.id)} className="mt-1 block cursor-pointer rounded border border-[#CFD3D8] bg-white px-2 py-0.5 text-[11.5px] font-semibold text-[#2F55D4] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-50">Configure pop-up</button>
                      ) : null}
                    </td>
                    <td className="px-3 py-2"><span className="whitespace-nowrap rounded bg-[#EEF2FF] px-2 py-0.5 text-[12px] font-semibold text-[#2F55D4]">{w.type}</span></td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {w.cluster ? (
                        <button type="button" role="switch" aria-checked={d.cluster} aria-label={`${w.name}: use a cluster`} data-testid={`f4-cluster-${w.id}`} onClick={() => set(w.id, { cluster: !d.cluster })} className="flex cursor-pointer items-center gap-2 outline-none">
                          <span className={`relative inline-block h-[20px] w-[36px] rounded-full transition-colors ${d.cluster ? "bg-[#2F55D4]" : "bg-[#CBD5E2]"}`}>
                            <span className={`absolute top-[2px] h-[16px] w-[16px] rounded-full bg-white shadow transition-[left] ${d.cluster ? "left-[18px]" : "left-[2px]"}`} />
                          </span>
                          <span className="text-[11.5px] font-bold text-[#646465]">{d.cluster ? "ON" : "OFF"}</span>
                        </button>
                      ) : (
                        <span className="text-[#C3C7CC]">—</span>
                      )}
                    </td>
                    {d.cluster ? (
                      <td colSpan={2} className="px-3 py-2">
                        <SearchSelect testId={`f4-clu-${w.id}`} placeholder="Select Cluster" choices={clusterChoices} value={d.clusterID} onChange={(clusterID) => set(w.id, { clusterID })} disabled={!options} wide />
                      </td>
                    ) : (
                      <>
                        <td className="px-3 py-2">
                          <SearchSelect testId={`f4-dev-${w.id}`} placeholder="Select Device" choices={deviceChoices} value={d.devID} onChange={(devID) => set(w.id, { devID, sensor: "" })} disabled={!options} />
                        </td>
                        <td className="px-3 py-2">
                          <SearchSelect testId={`f4-sen-${w.id}`} placeholder="Select Sensor" choices={sensorChoices(d.devID)} value={d.sensor} onChange={(sensor) => set(w.id, { sensor })} disabled={!options || !d.devID} />
                        </td>
                      </>
                    )}
                    <td className="px-3 py-2 pr-5">
                      <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold ${done ? "bg-[#E8F7EE] text-[#15803D]" : "bg-[#FEF3C7] text-[#92400E]"}`}>{done ? "Mapped" : started(d) ? "Select a sensor" : "Not mapped"}</span>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-6 text-[#646465]">No element of the layout matches the search.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#E5E5E5] px-5 py-3 text-[12.5px] text-[#646465]">
          {error ? (
            <p role="alert" data-testid="f4-edit-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p>
          ) : (
            <p className="min-w-0 flex-1">{tab === "info" ? "To change the zones, the equipment or the picture, use EDIT FLOOR LAYOUT. The devices and sensors are under Data mapping." : options ? "The mapping is saved by element ID, so a renamed element keeps its mapping." : "Reading devices and clusters from IOsense…"}</p>
          )}
          <button type="button" data-testid="f4-edit-cancel" onClick={onClose} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">{tab === "info" ? "Close" : "Cancel"}</button>
          {tab === "info" ? null : <button type="button" data-testid="f4-save" disabled={!options || saving} onClick={save} className="cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? "Saving…" : "Save mapping"}
          </button>}
        </footer>
      </section>
      {popupUnit && options ? <Floor4PopupForm key={popupUnit.id} unit={popupUnit} units={popups} devices={options.devices} onSaved={() => { onEquipment(); setPopup(null); }} onClose={() => setPopup(null)} /> : null}
      {picture ? <Floor4ImageEdit image={image} onSaved={(next) => { onImage(next); setPicture(false); }} onClose={() => setPicture(false)} /> : null}
    </div>
  );
}
