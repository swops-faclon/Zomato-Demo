"use client";

import { EditClose, useEditPanel } from "@/components/editing/EditPanel";
import { sameDraft } from "@/components/editing/sameDraft";
import { useFloor } from "@/components/floors/FloorContext";
import { useCallback, useEffect, useMemo, useState } from "react";
import { floor4Widgets, type Floor4Layout, type Floor4Mapping, type Floor4Widget } from "@/services/dashboard/floor4";
import { popupUnits } from "@/services/dashboard/floor4Equipment";
import { Floor4PopupForm } from "./Floor4PopupForm";
import { Floor4Info } from "./Floor4Info";
import { Floor4ImageEdit } from "./Floor4ImageEdit";
import { draftOf, mappingSetting, rowStatus, sourceOfDraft, type ClusterState, type ClusterStates, type Draft } from "./mappingDraft";
import { ClusterFields, DirectFields, ImageFields } from "./MappingFields";
import { elementDefaults, elementEffective, isOperation, OPERATOR_INPUTS_MAX, OWN_PRESETS, overPeriod, type ClusterView, type ElementInput, type ElementPopup, type ElementSettings, type ElementSettingsView, type Operation, type OwnPreset } from "@/services/dashboard/elementConfig";
import { InputRows, OperationsBlock, Switch } from "./ElementControls";
import { ElementPopupEdit } from "./ElementPopupEdit";

interface Options {
  devices: { devID: string; devName: string; sensors: { sensorId: string; sensorName: string }[] }[];
  clusters: { id: string; name: string }[];
}

/** An element's time, and the Cluster Operator of its own inputs (direct mapping), while the table is open. `extra`: the inputs after the element's own device and sensor. */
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
      const inputs = saved[w.id]?.operator?.inputs ?? [];
      const extra = inputs.filter((x) => !(own?.mode === "sensor" && own.devID === x.devID && own.sensor === x.sensor));
      return [w.id, { global: e.global, period: e.period, operator: inputs.length > 0, operation: isOperation(e.operation) ? e.operation : e.defaults.operation, extra, popup: !!saved[w.id]?.popup?.on }];
    }),
  );

/** Every row's mapping as saved. */
const draftsOf = (widgets: Floor4Widget[], mapping: Floor4Mapping, settings: ElementSettings): Record<string, Draft> => Object.fromEntries(widgets.map((w) => [w.id, draftOf(w, mapping[w.id], settings[w.id])]));

async function readJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const json = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then edit the mapping.");
  if (!res.ok || !json?.success) throw new Error(json?.error || "The request failed.");
  return json.data as T;
}

/** One of the account's clusters with its parameters; "missing" when the account has no such cluster. */
async function readCluster(api: string, id: string, signal?: AbortSignal): Promise<ClusterState> {
  try {
    const res = await fetch(`${api}/cluster?${new URLSearchParams({ id })}`, { cache: "no-store", signal });
    if (res.status === 404) return { state: "missing" };
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) return { state: "failed", why: json?.error || "The cluster could not be read." };
    return { state: "ready", view: json.data as ClusterView };
  } catch {
    return { state: "failed", why: "The cluster could not be read." };
  }
}

const TONES = { good: "bg-[#E8F7EE] text-[#15803D]", wait: "bg-[#FEF3C7] text-[#92400E]", bad: "bg-[#FEE4E2] text-[#B42318]" };
/** What to do about a row that is not finished, by its status. */
const ASK: Record<string, string> = { "Cluster missing": "Select another cluster", "Parameter missing": "Select another parameter" };

/**
 * The EDIT table of the 4th floor: one row for every data-driven element of the floor's layout
 * (floor4Widgets), with what it shows: a device and sensor, or, with Enable Cluster / Image Mapping on, a parameter of
 * a cluster or an image. The devices, sensors and clusters are read from the signed-in user's IOsense account. Saving
 * writes this app's own mapping only; nothing is sent to a device, and no cluster is made.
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
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => draftsOf(widgets, mapping, {}));
  // The clusters the rows use, with their parameters.
  const [clusters, setClusters] = useState<ClusterStates>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("");
  // The settings of the elements: Connect to Global Time Picker, their own time period, Cluster Operator, Configure Pop-up.
  const [view, setView] = useState<ElementSettingsView | null>(null);
  const [settings, setSettings] = useState<Record<string, Setting>>({});
  const [savedMapping, setSavedMapping] = useState<Floor4Mapping | null>(null);
  // The rows as they are saved now: something is changed here when the table shows anything else.
  const kept = useMemo(() => (view && savedMapping ? { drafts: draftsOf(widgets, savedMapping, view.settings), settings: settingsOf(widgets, view.settings, view.floorPreset, savedMapping) } : null), [widgets, view, savedMapping]);
  // The element whose pop-up layout image is being set up.
  const [popupEdit, setPopupEdit] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // The saved mapping is read again with the lists, so the table opens with what is on the server now.
    Promise.all([readJson<Options>(`${api}/options`, { signal: controller.signal }), readJson<Floor4Mapping>(`${api}/mapping`, { signal: controller.signal }), readJson<ElementSettingsView>(`${api}/elements`, { signal: controller.signal })])
      .then(([nextOptions, saved, elements]) => {
        setOptions(nextOptions);
        setDrafts(draftsOf(widgets, saved, elements.settings));
        setView(elements);
        setSavedMapping(saved);
        setSettings(settingsOf(widgets, elements.settings, elements.floorPreset, saved));
        // The saved clusters are read again: their parameters, and whether the account still has them.
        for (const id of new Set(Object.values(saved).flatMap((s) => (s.mode === "cluster" ? [s.clusterID] : [])))) {
          setClusters((all) => ({ ...all, [id]: { state: "reading" } }));
          void readCluster(api, id, controller.signal).then((state) => {
            if (!controller.signal.aborted) setClusters((all) => ({ ...all, [id]: state }));
          });
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError((e as Error)?.message || "The lists could not be read.");
      });
    return () => controller.abort();
  }, [widgets, api]);

  const set = (id: string, change: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => setDrafts((all) => ({ ...all, [id]: { ...all[id], ...(typeof change === "function" ? change(all[id]) : change) } }));
  // Another cluster: its parameters are read, and the picked parameter, which was of the cluster before, is emptied.
  const pickCluster = useCallback(
    (id: string, clusterID: string) => {
      setDrafts((all) => ({ ...all, [id]: { ...all[id], clusterID, ...(clusterID === all[id].clusterID ? {} : { parameter: "" }) } }));
      if (!clusterID) return;
      setClusters((all) => (all[clusterID]?.state === "ready" ? all : { ...all, [clusterID]: { state: "reading" } }));
      void readCluster(api, clusterID).then((state) => setClusters((all) => ({ ...all, [clusterID]: state })));
    },
    [api],
  );
  const setSetting = (id: string, change: Partial<Setting>) => setSettings((all) => ({ ...all, [id]: { ...all[id], ...change } }));
  const extraDone = (x: ElementInput) => !!x.devID && !!x.sensor;
  const complete = (d: Draft) => !!d.devID && !!d.sensor;
  /** Whether the row's own inputs are worked out by an operation (direct mapping only). */
  const operatorOn = (id: string) => !drafts[id].on && !!settings[id]?.operator;
  const operated = (id: string) => operatorOn(id) && settings[id].extra.some(extraDone);

  const save = async () => {
    // Rows that were begun and not finished are named, by what each of them needs.
    const open: Record<string, string[]> = {};
    for (const w of widgets) {
      const row = rowStatus(drafts[w.id], clusters);
      if (row.open) (open[ASK[row.text] ?? row.text] ??= []).push(w.name);
    }
    if (Object.keys(open).length) {
      setError(Object.entries(open).map(([what, names]) => `${what} for: ${names.join(", ")}.`).join(" "));
      return;
    }
    // A Cluster Operator works out its inputs: it needs at least one, each with a device and a sensor.
    const unfinished = widgets.filter((w) => {
      if (!operatorOn(w.id)) return false;
      const { extra } = settings[w.id];
      return extra.some((x) => !extraDone(x)) || (!complete(drafts[w.id]) && extra.length === 0);
    });
    if (unfinished.length) {
      setError(`Cluster Operator: pick a device and a sensor for every input of: ${unfinished.map((w) => w.name).join(", ")}.`);
      return;
    }
    const next: Floor4Mapping = {};
    for (const w of widgets) {
      const source = sourceOfDraft(drafts[w.id]);
      if (source) next[w.id] = source;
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
            const own = complete(d) ? [{ devID: d.devID, sensor: d.sensor }] : [];
            return [
              w.id,
              {
                ...(st.global !== base.global ? { global: st.global } : {}),
                ...(!st.global && st.period !== base.period ? { period: st.period } : {}),
                ...(operatorOn(w.id) ? { operator: { operation: st.operation, inputs: [...own, ...st.extra] } } : mappingSetting(d)),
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

  const { close, question } = useEditPanel({ dirty: !!kept && !sameDraft(kept, { drafts, settings }), busy: saving, onSave: save, onClose });

  const words = filter.toLowerCase().trim();
  const rows = words ? widgets.filter((w) => `${w.name} ${w.type} ${w.id}`.toLowerCase().includes(words)) : widgets;
  const statusOf = (id: string) => (operated(id) && !rowStatus(drafts[id], clusters).open ? ({ text: "Mapped", tone: "good", open: false } as const) : rowStatus(drafts[id], clusters));
  const inputCount = (id: string) => (complete(drafts[id]) ? 1 : 0) + settings[id].extra.filter(extraDone).length;
  const mappedCount = widgets.filter((w) => statusOf(w.id).tone === "good").length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141C26]/45 p-4" data-testid="f4-edit-overlay">
      <section role="dialog" aria-modal="true" aria-labelledby="f4-edit-title" data-testid="f4-edit-panel" data-rows={widgets.length} data-ready={!!options} className="flex max-h-full w-full max-w-[1180px] flex-col overflow-hidden rounded-[10px] bg-white text-[#2B2B2B] shadow-2xl">
        <header className="relative flex shrink-0 flex-wrap items-center gap-3 border-b border-[#E5E5E5] py-3 pl-5 pr-[64px]">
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
          <EditClose testId="f4-edit-close" onClose={close} disabled={saving} corner />
        </header>
        {tab === "info" ? <Floor4Info layout={layout} image={image} /> : null}
        <div className={`min-h-0 flex-1 overflow-auto ${tab === "info" ? "hidden" : ""}`}>
          <table className="w-full min-w-[1060px] table-fixed border-collapse text-[13px]">
            <colgroup>
              <col className="w-[21%]" />
              <col className="w-[225px]" />
              <col />
              <col className="w-[152px]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-[#F3F4F5] text-left text-[12px] text-[#646465]">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Element</th>
                <th className="px-3 py-2.5 font-semibold">Cluster / Image Mapping</th>
                <th className="px-3 py-2.5 font-semibold">Data source</th>
                <th className="px-3 py-2.5 pr-5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((w) => {
                const d = drafts[w.id];
                const st = settings[w.id];
                const row = statusOf(w.id);
                const operator = operatorOn(w.id);
                const base = view ? elementDefaults(w, view.floorPreset) : null;
                // The element's own time period matters when what it shows is read over a period.
                const timed = !!st && !(d.on && d.kind === "image") && overPeriod((operator ? st.operation : d.on ? d.operation : "") || (base?.operation ?? "instant"));
                const popup: ElementPopup | undefined = view?.settings[w.id]?.popup;
                return (
                  <tr key={w.id} data-testid={`f4-row-${w.id}`} data-widget={w.id} data-type={w.type} data-mapped={row.tone === "good"} data-mode={d.on ? d.kind : "direct"} data-global={st?.global ?? ""} data-operator={st ? operator : ""} className="border-t border-[#EEF0F2] align-top">
                    <td className="px-5 py-3">
                      <b className="block break-words font-semibold">{w.name}</b>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <small className="text-[11px] text-[#98A2B3]">ID: {w.id}</small>
                        <span className="whitespace-nowrap rounded bg-[#EEF2FF] px-1.5 text-[11px] font-semibold text-[#2F55D4]">{w.type}</span>
                      </div>
                      <div className="mt-1.5">
                        {st ? <Switch testId={`f4-global-${w.id}`} label="Connect to Global Time Picker" title="On: the element reads over the period picked on the page, and follows it. Off: it reads over its own time period." checked={st.global} onChange={(global) => setSetting(w.id, { global })} /> : null}
                      </div>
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
                    <td className="px-3 py-3">
                      <button type="button" role="switch" aria-checked={d.on} aria-label={`${w.name}: Enable Cluster / Image Mapping`} data-testid={`f4-cluster-${w.id}`} disabled={!options} onClick={() => set(w.id, { on: !d.on })} className="flex cursor-pointer items-center gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#2F55D4]/30 disabled:cursor-not-allowed disabled:opacity-50">
                        <span className={`relative inline-block h-[18px] w-[32px] shrink-0 rounded-full transition-colors ${d.on ? "bg-[#2F55D4]" : "bg-[#CBD5E2]"}`}>
                          <span className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-[left] ${d.on ? "left-[16px]" : "left-[2px]"}`} />
                        </span>
                        <span className="whitespace-nowrap text-[12px] font-semibold text-[#2B2B2B]">Enable Cluster / Image Mapping</span>
                      </button>
                      {d.on ? (
                        <div role="radiogroup" aria-label={`${w.name}: what it shows`} className="mt-2 inline-flex overflow-hidden rounded-md border border-[#CFD3D8] text-[12.5px] font-semibold">
                          {(["cluster", "image"] as const).map((kind) => (
                            <button key={kind} type="button" role="radio" aria-checked={d.kind === kind} data-testid={`f4-mode-${kind}-${w.id}`} onClick={() => set(w.id, { kind })} className={`cursor-pointer px-4 py-1.5 ${d.kind === kind ? "bg-[#2F55D4] text-white" : "bg-white text-[#40566D] hover:bg-[#F3F4F5]"}`}>
                              {kind === "cluster" ? "Cluster" : "Image"}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[12px] text-[#646465]">Off: direct mapping</p>
                      )}
                      {st && !d.on ? (
                        <div className="mt-2">
                          <Switch testId={`f4-operator-${w.id}`} label="Cluster Operator" title="On: the element's figure is worked out from one or more devices and sensors by the operation you pick. Off: it works as before." checked={st.operator} onChange={(on) => setSetting(w.id, { operator: on })} />
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      {d.on && d.kind === "image" ? (
                        <ImageFields id={w.id} api={api} d={d} options={options} onChange={(change) => set(w.id, change)} onError={setError} />
                      ) : d.on ? (
                        <ClusterFields id={w.id} d={d} clusters={options?.clusters ?? null} state={clusters[d.clusterID]} onCluster={(clusterID) => pickCluster(w.id, clusterID)} onChange={(change) => set(w.id, change)} />
                      ) : operator ? (
                        // Cluster Operator: the element's own device and sensor, then its other inputs, and the operation.
                        <div data-testid={`f4-operator-panel-${w.id}`}>
                          <InputRows testId={`f4-in-${w.id}`} inputs={st.extra} onChange={(extra) => setSetting(w.id, { extra })} options={options} max={OPERATOR_INPUTS_MAX} first={<DirectFields id={w.id} d={d} options={options} onChange={(change) => set(w.id, change)} />} />
                          <OperationsBlock testId={`f4-op-${w.id}`} value={st.operation} onChange={(operation) => setSetting(w.id, { operation })} />
                        </div>
                      ) : (
                        <DirectFields id={w.id} d={d} options={options} onChange={(change) => set(w.id, change)} />
                      )}
                    </td>
                    <td className="px-3 py-3 pr-5">
                      <span data-testid={`f4-status-${w.id}`} data-tone={row.tone} className={`inline-block rounded-full px-2.5 py-1 text-[12px] font-semibold leading-tight ${TONES[row.tone]}`}>{row.text}</span>
                      {operator ? <small data-testid={`f4-operator-summary-${w.id}`} className="mt-1 block whitespace-nowrap text-[11px] text-[#646465]">{inputCount(w.id)} input{inputCount(w.id) === 1 ? "" : "s"}</small> : null}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 ? (
                <tr><td colSpan={4} className="px-5 py-6 text-[#646465]">No element of the layout matches the search.</td></tr>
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
          <button type="button" data-testid="f4-edit-cancel" onClick={close} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">{tab === "info" ? "Close" : "Cancel"}</button>
          {tab === "info" ? null : <button type="button" data-testid="f4-save" disabled={!options || saving} onClick={save} className="cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? "Saving…" : "Save mapping"}
          </button>}
        </footer>
      </section>
      {question}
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
