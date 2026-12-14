"use client";

import { useFloor } from "@/components/floors/FloorContext";
import { useEffect, useMemo, useState } from "react";
import { floor4Widgets, type Floor4Layout, type Floor4Mapping, type Floor4Source, type Floor4Widget } from "@/services/dashboard/floor4";
import { popupUnits } from "@/services/dashboard/floor4Equipment";
import { Floor4PopupForm } from "./Floor4PopupForm";
import { Floor4Info } from "./Floor4Info";
import { Floor4ImageEdit } from "./Floor4ImageEdit";
import { SearchSelect, type Choice } from "./SearchSelect";
import { elementDefaults, elementEffective, OPERATOR_INPUTS_MAX, OWN_PRESETS, overPeriod, type ElementInput, type ElementPopup, type ElementSettings, type ElementSettingsView, type Operation, type OwnPreset } from "@/services/dashboard/elementConfig";
import { InputRows, OperationsBlock, Switch } from "./ElementControls";
import { ElementPopupEdit } from "./ElementPopupEdit";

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

/** An element's time and Cluster Operator while the table is open. `extra`: the inputs after the element's own device and sensor. */
interface Setting {
  global: boolean;
  period: OwnPreset;
  operator: boolean;
  operation: Operation;
  extra: ElementInput[];
  popup: boolean;
}

/** The settings of the rows as saved, with each element's defaults filled in. */
const settingsOf = (widgets: Floor4Widget[], saved: ElementSettings, floorPreset: OwnPreset, savedMapping: Floor4Mapping): Record<string, Setting> =>
  Object.fromEntries(
    widgets.map((w) => {
      const e = elementEffective(w, saved[w.id], floorPreset);
      const own = savedMapping[w.id];
      // The inputs after the element's own device and sensor (which stays its mapping).
      const extra = (saved[w.id]?.operator?.inputs ?? []).filter((x) => !(own?.mode === "sensor" && own.devID === x.devID && own.sensor === x.sensor));
      return [w.id, { global: e.global, period: e.period, operator: !!saved[w.id]?.operator, operation: e.operation, extra, popup: !!saved[w.id]?.popup?.on }];
    }),
  );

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
export function Floor4Edit({ start = "mapping", layout, mapping, image, onImage, onSaved, onEquipment, onElements, onClose }: { /** What the window opens with: the floor's information, or the data mapping. */ start?: "info" | "mapping"; layout: Floor4Layout; mapping: Floor4Mapping; image: string | null; onImage: (image: string | null) => void; onSaved: (mapping: Floor4Mapping) => void; /** A unit's pop-up settings were saved. */ onEquipment: () => void; /** The settings of the elements were saved (time, Cluster Operator, Configure Pop-up). */ onElements?: (view: ElementSettingsView) => void; onClose: () => void }) {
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
  // The settings of the elements: Connect to Global Time Picker, their own time period, Cluster Operator, Configure Pop-up.
  const [view, setView] = useState<ElementSettingsView | null>(null);
  const [settings, setSettings] = useState<Record<string, Setting>>({});
  // The element whose pop-up layout image is being set up.
  const [popupEdit, setPopupEdit] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // The saved mapping is read again with the lists, so the table opens with what is on the server now.
    Promise.all([readJson<Options>(`${api}/options`, { signal: controller.signal }), readJson<Floor4Mapping>(`${api}/mapping`, { signal: controller.signal }), readJson<ElementSettingsView>(`${api}/elements`, { signal: controller.signal })])
      .then(([nextOptions, saved, elements]) => {
        setOptions(nextOptions);
        setDrafts(Object.fromEntries(widgets.map((w) => [w.id, draftOf(saved[w.id])])));
        setView(elements);
        setSettings(settingsOf(widgets, elements.settings, elements.floorPreset, saved));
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
  const setSetting = (id: string, change: Partial<Setting>) => setSettings((all) => ({ ...all, [id]: { ...all[id], ...change } }));
  const extraDone = (x: ElementInput) => !!x.devID && !!x.sensor;
  const complete = (d: Draft) => (d.cluster ? !!d.clusterID : !!d.devID && !!d.sensor);
  const started = (d: Draft) => (d.cluster ? false : !!d.devID && !d.sensor);
  const half = widgets.filter((w) => started(drafts[w.id]));

  const save = async () => {
    if (half.length) {
      setError(`Select a sensor for: ${half.map((w) => w.name).join(", ")}.`);
      return;
    }
    // A Cluster Operator works out its inputs: it needs at least one, each with a device and a sensor (or the cluster).
    const unfinished = widgets.filter((w) => {
      const st = settings[w.id];
      const d = drafts[w.id];
      if (!st?.operator) return false;
      if (d.cluster) return !d.clusterID;
      return st.extra.some((x) => !extraDone(x)) || (!complete(d) && st.extra.length === 0);
    });
    if (unfinished.length) {
      setError(`Cluster Operator: pick a device and a sensor for every input of: ${unfinished.map((w) => w.name).join(", ")}.`);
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
      if (view) {
        // What differs from an element's defaults (what it does today) is kept; the rest is taken away.
        const elements = Object.fromEntries(
          widgets.map((w) => {
            const st = settings[w.id];
            const d = drafts[w.id];
            const base = elementDefaults(w, view.floorPreset);
            const own = !d.cluster && complete(d) ? [{ devID: d.devID, sensor: d.sensor }] : [];
            return [
              w.id,
              {
                ...(st.global !== base.global ? { global: st.global } : {}),
                ...(!st.global && st.period !== base.period ? { period: st.period } : {}),
                ...(st.operator ? { operator: { operation: st.operation, inputs: d.cluster ? [] : [...own, ...st.extra] } } : {}),
                popup: st.popup,
              },
            ];
          }),
        );
        onElements?.(await readJson<ElementSettingsView>(`${api}/elements`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ elements }) }));
      }
      onSaved(await readJson<Floor4Mapping>(`${api}/mapping`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mapping: next }) }));
    } catch (e) {
      setError((e as Error)?.message || "The mapping could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const words = filter.toLowerCase().trim();
  const rows = words ? widgets.filter((w) => `${w.name} ${w.type} ${w.id}`.toLowerCase().includes(words)) : widgets;
  const operated = (id: string) => !!settings[id]?.operator && settings[id].extra.some(extraDone);
  const mappedCount = widgets.filter((w) => complete(drafts[w.id]) || operated(w.id)).length;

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
                const st = settings[w.id];
                const done = complete(d) || operated(w.id);
                const base = view ? elementDefaults(w, view.floorPreset) : null;
                // The element's own time period matters when what it shows is read over a period.
                const timed = !!st && overPeriod(st.operator ? st.operation : (base?.operation ?? "instant"));
                const popup: ElementPopup | undefined = view?.settings[w.id]?.popup;
                return (
                  <tr key={w.id} data-testid={`f4-row-${w.id}`} data-widget={w.id} data-type={w.type} data-mapped={done} data-global={st?.global ?? ""} data-operator={st?.operator ?? ""} className="border-t border-[#EEF0F2] align-top">
                    <td className="px-5 py-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <b className="block font-semibold">{w.name}</b>
                        {st ? <Switch testId={`f4-global-${w.id}`} label="Connect to Global Time Picker" title="On: the element reads over the period picked on the page, and follows it. Off: it reads over its own time period." checked={st.global} onChange={(global) => setSetting(w.id, { global })} /> : null}
                      </div>
                      <small className="text-[11px] text-[#98A2B3]">ID: {w.id}</small>
                      {st && !st.global && timed ? (
                        <label className="mt-1 flex items-center gap-1.5 text-[11.5px] text-[#40566D]">
                          Time period
                          <select data-testid={`f4-period-${w.id}`} value={st.period} onChange={(e) => setSetting(w.id, { period: e.target.value as OwnPreset })} className="rounded border border-[#CFD3D8] bg-white px-1.5 py-0.5 text-[11.5px] outline-none focus:border-[#2F55D4]">
                            {OWN_PRESETS.map((p) => (
                              <option key={p.id} value={p.id}>{p.label}</option>
                            ))}
                          </select>
                        </label>
                      ) : null}
                      {popups.some((u) => u.row === w.id) ? (
                        <button type="button" data-testid={`f4-popup-${popups.find((u) => u.row === w.id)!.id}`} aria-haspopup="dialog" disabled={!options} title="The device and sensors of this unit's pop-up dashboard" onClick={() => setPopup(popups.find((u) => u.row === w.id)!.id)} className="mt-1 block cursor-pointer rounded border border-[#CFD3D8] bg-white px-2 py-0.5 text-[11.5px] font-semibold text-[#2F55D4] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-50">Configure pop-up</button>
                      ) : null}
                      {st ? (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <Switch
                            testId={`f4-element-popup-toggle-${w.id}`}
                            label="Configure Pop-up"
                            title="On: a press on the element opens a pop-up drawn on a dashboard layout image. Off: it works as before."
                            checked={st.popup}
                            disabled={!options}
                            onChange={(on) => {
                              setSetting(w.id, { popup: on });
                              // On: the layout image is asked for at once.
                              if (on) setPopupEdit(w.id);
                            }}
                          />
                          {st.popup ? (
                            <button type="button" data-testid={`f4-element-popup-setup-${w.id}`} aria-haspopup="dialog" disabled={!options} onClick={() => setPopupEdit(w.id)} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-2 py-0.5 text-[11.5px] font-semibold text-[#2F55D4] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-50">
                              {popup?.image ? `Layout image · ${popup.areas.length} area${popup.areas.length === 1 ? "" : "s"}` : "Upload layout image"}
                            </button>
                          ) : null}
                        </div>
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
                      {st ? (
                        <div className="mt-2">
                          <Switch testId={`f4-operator-${w.id}`} label="Cluster Operator" title="On: the element's figure is worked out from one or more inputs (or its cluster) by the operation you pick. Off: it works as before." checked={st.operator} onChange={(operator) => setSetting(w.id, { operator })} />
                        </div>
                      ) : null}
                    </td>
                    {d.cluster ? (
                      <td colSpan={2} className="px-3 py-2">
                        <SearchSelect testId={`f4-clu-${w.id}`} placeholder="Select Cluster" choices={clusterChoices} value={d.clusterID} onChange={(clusterID) => set(w.id, { clusterID })} disabled={!options} wide />
                        {st?.operator ? <OperationsBlock testId={`f4-op-${w.id}`} value={st.operation} onChange={(operation) => setSetting(w.id, { operation })} /> : null}
                      </td>
                    ) : st?.operator ? (
                      // Cluster Operator: the element's own device and sensor, then its other inputs, and the operation.
                      <td colSpan={2} className="px-3 py-2" data-testid={`f4-operator-panel-${w.id}`}>
                        <InputRows
                          testId={`f4-in-${w.id}`}
                          inputs={st.extra}
                          onChange={(extra) => setSetting(w.id, { extra })}
                          options={options}
                          max={OPERATOR_INPUTS_MAX}
                          first={
                            <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                              <SearchSelect testId={`f4-dev-${w.id}`} placeholder="Select Device" choices={deviceChoices} value={d.devID} onChange={(devID) => set(w.id, { devID, sensor: "" })} disabled={!options} />
                              <SearchSelect testId={`f4-sen-${w.id}`} placeholder="Select Sensor" choices={sensorChoices(d.devID)} value={d.sensor} onChange={(sensor) => set(w.id, { sensor })} disabled={!options || !d.devID} />
                              <span className="w-[26px]" />
                            </div>
                          }
                        />
                        <OperationsBlock testId={`f4-op-${w.id}`} value={st.operation} onChange={(operation) => setSetting(w.id, { operation })} />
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
                      {st?.operator ? <small data-testid={`f4-operator-summary-${w.id}`} className="mt-1 block whitespace-nowrap text-[11px] text-[#646465]">{d.cluster ? "Cluster" : `${(complete(d) ? 1 : 0) + st.extra.filter(extraDone).length} input${(complete(d) ? 1 : 0) + st.extra.filter(extraDone).length === 1 ? "" : "s"}`}</small> : null}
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
      {popupEdit && options && view ? (
        <ElementPopupEdit
          key={popupEdit}
          api={api}
          element={{ id: popupEdit, name: widgets.find((w) => w.id === popupEdit)?.name ?? popupEdit }}
          popup={view.settings[popupEdit]?.popup}
          options={options}
          onUploaded={(uploaded) => {
            setView((v) => (v ? { ...v, settings: { ...v.settings, [popupEdit]: { ...v.settings[popupEdit], popup: uploaded } } } : v));
            onElements?.({ ...view, settings: { ...view.settings, [popupEdit]: { ...view.settings[popupEdit], popup: uploaded } } });
          }}
          onSaved={(saved) => {
            setView((v) => (v ? { ...v, settings: { ...v.settings, [popupEdit]: { ...v.settings[popupEdit], popup: saved } } } : v));
            onElements?.({ ...view, settings: { ...view.settings, [popupEdit]: { ...view.settings[popupEdit], popup: saved } } });
            setSetting(popupEdit, { popup: true });
            setPopupEdit(null);
          }}
          onRemoved={() => {
            const rest = { ...view.settings[popupEdit] };
            delete rest.popup;
            setView((v) => (v ? { ...v, settings: { ...v.settings, [popupEdit]: rest } } : v));
            onElements?.({ ...view, settings: { ...view.settings, [popupEdit]: rest } });
            setSetting(popupEdit, { popup: false });
            setPopupEdit(null);
          }}
          onClose={() => {
            // Closed with no image: Configure Pop-up stays off.
            if (!view.settings[popupEdit]?.popup?.image) setSetting(popupEdit, { popup: false });
            setPopupEdit(null);
          }}
        />
      ) : null}
    </div>
  );
}
