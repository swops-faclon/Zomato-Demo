"use client";

import { useEditPanel } from "@/components/editing/EditPanel";
import { GroupRow, groupsOf, MAPPING_SCROLL, MappingHead, MappingWindow } from "@/components/editing/MappingWindow";
import { sameDraft } from "@/components/editing/sameDraft";
import { useFloor } from "@/components/floors/FloorContext";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { CARDS_GROUP } from "@/services/dashboard/design";
import { floor4Widgets, type Floor4Layout, type Floor4Mapping, type Floor4Widget } from "@/services/dashboard/floor4";
import { popupUnits } from "@/services/dashboard/floor4Equipment";
import { Floor4PopupForm } from "./Floor4PopupForm";
import { Floor4Info } from "./Floor4Info";
import { Floor4ImageEdit } from "./Floor4ImageEdit";
import { draftOf, mappingSetting, rowStatus, sourceOfDraft, type ClusterState, type ClusterStates, type Draft } from "./mappingDraft";
import { COLUMNS, DIRECT_FIELDS } from "./MappingFields";
import { MappingRow, type MappingOptions, type Setting } from "./MappingRow";
import type { TimeSelection } from "@/components/dashboard/TimePicker";
import { clusterPanelOf, elementDefaults, elementEffective, overPeriod, type ClusterView, type ElementSettings, type ElementSettingsView, type OwnPreset } from "@/services/dashboard/elementConfig";
import { ElementPopupEdit } from "./ElementPopupEdit";

/** The settings of the rows as saved, with each element's defaults filled in. */
const settingsOf = (widgets: Floor4Widget[], saved: ElementSettings, floorPreset: OwnPreset): Record<string, Setting> =>
  Object.fromEntries(
    widgets.map((w) => {
      const e = elementEffective(w, saved[w.id], floorPreset);
      const operator = saved[w.id]?.operator;
      return [w.id, { global: e.global, period: e.period, inputs: operator?.inputs.length ? operator : null, popup: !!saved[w.id]?.popup?.on }];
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

/** One of the account's clusters; "missing" when the account has no such cluster. */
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

/** What to do about a row that is not finished, by its status. */
const ASK: Record<string, string> = { "Cluster missing": "Select another cluster" };

/**
 * The EDIT table of a floor with a layout (every floor but the Gurgaon 5th), in the window all floors share
 * (MappingWindow): one row for every data-driven element of the floor's layout (floor4Widgets), under the heading of its
 * card, with what it shows: Direct (a device and sensor), Cluster or Image. The devices, sensors and clusters are read from the signed-in user's IOsense account. Saving
 * writes this app's own mapping only; nothing is sent to a device, and no cluster is made.
 */
export function Floor4Edit({ start = "mapping", layout, mapping, image, picked, onImage, onSaved, onEquipment, onElements, onClose }: { /** What the window opens with: the floor's information, or the data mapping. */ start?: "info" | "mapping"; layout: Floor4Layout; mapping: Floor4Mapping; image: string | null; /** The time picked on the page. */ picked: TimeSelection; onImage: (image: string | null) => void; onSaved: (mapping: Floor4Mapping) => void; /** A unit's pop-up settings were saved. */ onEquipment: () => void; /** The settings of the elements were saved (time, Cluster Operator, Configure Pop-up). */ onElements?: (view: ElementSettingsView) => void; onClose: () => void }) {
  // The rows: the layout as it is now.
  const widgets = useMemo(() => floor4Widgets(layout), [layout]);
  const { api, name: floorName, record } = useFloor();
  // How a cluster is set up on the floors of this location.
  const panel = clusterPanelOf(record?.location);
  const [picture, setPicture] = useState(false);
  const [tab, setTab] = useState(start);
  // The unit (AHU, CSU, VRV unit, Yoga location) whose pop-up settings are open.
  const [popup, setPopup] = useState<string | null>(null);
  const popups = useMemo(() => popupUnits(layout), [layout]);
  const popupUnit = popups.find((u) => u.id === popup);
  const [options, setOptions] = useState<MappingOptions | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => draftsOf(widgets, mapping, {}));
  // The clusters the rows use.
  const [clusters, setClusters] = useState<ClusterStates>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("");
  // The settings of the elements: Connect to Global Time Picker, their own time period, Configure Pop-up.
  const [view, setView] = useState<ElementSettingsView | null>(null);
  const [settings, setSettings] = useState<Record<string, Setting>>({});
  const [savedMapping, setSavedMapping] = useState<Floor4Mapping | null>(null);
  // The rows as they are saved now: something is changed here when the table shows anything else.
  const kept = useMemo(() => (view && savedMapping ? { drafts: draftsOf(widgets, savedMapping, view.settings), settings: settingsOf(widgets, view.settings, view.floorPreset) } : null), [widgets, view, savedMapping]);
  // The element whose pop-up layout image is being set up.
  const [popupEdit, setPopupEdit] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // The saved mapping is read again with the lists, so the table opens with what is on the server now.
    Promise.all([readJson<MappingOptions>(`${api}/options`, { signal: controller.signal }), readJson<Floor4Mapping>(`${api}/mapping`, { signal: controller.signal }), readJson<ElementSettingsView>(`${api}/elements`, { signal: controller.signal })])
      .then(([nextOptions, saved, elements]) => {
        setOptions(nextOptions);
        setDrafts(draftsOf(widgets, saved, elements.settings));
        setView(elements);
        setSavedMapping(saved);
        setSettings(settingsOf(widgets, elements.settings, elements.floorPreset));
        // The saved clusters are read again: what they hold, and whether the account still has them.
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
  // Another cluster: what it holds is read. The Operator Parameter and the Cluster Operator stay as they are picked.
  const pickCluster = useCallback(
    (id: string, clusterID: string) => {
      const outputs = panel === "outputs";
      // The parameters are those of the new cluster: they are picked again.
      setDrafts((all) => ({ ...all, [id]: { ...all[id], clusterID, ...(outputs && all[id].clusterID !== clusterID ? { parameters: [] } : {}) } }));
      if (!clusterID) return;
      setClusters((all) => (all[clusterID]?.state === "ready" ? all : { ...all, [clusterID]: { state: "reading" } }));
      void readCluster(api, clusterID).then((state) => {
        setClusters((all) => ({ ...all, [clusterID]: state }));
        // A cluster with one parameter only: there is nothing to choose.
        const only = outputs && state.state === "ready" && state.view.parameters.length === 1 ? state.view.parameters[0].name : null;
        if (only) setDrafts((all) => (all[id]?.clusterID === clusterID && all[id].parameters?.length === 0 ? { ...all, [id]: { ...all[id], parameters: [only] } } : all));
      });
    },
    [api, panel],
  );
  const setSetting = (id: string, change: Partial<Setting>) => setSettings((all) => ({ ...all, [id]: { ...all[id], ...change } }));
  /** The several devices and sensors a direct mapping was saved with before, while the row is not changed. */
  const inputsOf = (id: string) => (drafts[id].on ? null : (settings[id]?.inputs ?? null));
  // The row's own device or sensor is picked: that is what it shows from now on.
  const setDirect = (id: string, change: Partial<Draft>) => {
    set(id, change);
    setSetting(id, { inputs: null });
  };

  const save = async () => {
    // Rows that were begun and not finished are named, by what each of them needs.
    const open: Record<string, string[]> = {};
    for (const w of widgets) {
      const row = rowStatus(drafts[w.id], clusters, panel);
      if (row.open) (open[ASK[row.text] ?? row.text] ??= []).push(w.name);
    }
    if (Object.keys(open).length) {
      setError(Object.entries(open).map(([what, names]) => `${what} for: ${names.join(", ")}.`).join(" "));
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
            const base = elementDefaults(w, view.floorPreset);
            const inputs = inputsOf(w.id);
            return [
              w.id,
              {
                ...(st.global !== base.global ? { global: st.global } : {}),
                ...(!st.global && st.period !== base.period ? { period: st.period } : {}),
                ...(inputs ? { operator: inputs } : mappingSetting(drafts[w.id])),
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
  const rows = words ? widgets.filter((w) => `${w.name} ${w.group} ${w.type} ${w.id}`.toLowerCase().includes(words)) : widgets;
  const statusOf = (id: string) => (inputsOf(id) ? ({ text: "Mapped", tone: "good", open: false } as const) : rowStatus(drafts[id], clusters, panel));
  const mappedCount = widgets.filter((w) => statusOf(w.id).tone === "good").length;

  const info = tab === "info";
  const groups = groupsOf(rows, (w) => w.group);
  return (
    <MappingWindow
      testId="f4-edit"
      saveId="f4-save"
      data={{ "data-rows": widgets.length, "data-ready": !!options }}
      title={`${info ? "Floor information" : "Edit data mapping"} · ${floorName}`}
      about={info ? "The floor, its zones and the equipment installed on it." : `The rows are the elements of the ${floorName} layout as it is now.`}
      count={info ? undefined : { text: `${widgets.length} elements · ${mappedCount} mapped`, good: mappedCount > 0 }}
      tabs={[
        { id: "info", label: "Floor information", on: info, onPick: () => setTab("info") },
        { id: "mapping", label: "Data mapping", on: !info, onPick: () => setTab("mapping") },
      ]}
      search={info ? undefined : { value: filter, onChange: setFilter, label: "Search elements" }}
      tools={info ? null : <button type="button" data-testid="f4-image-open" aria-haspopup="dialog" title="The picture behind the zones of the floor plan" onClick={() => setPicture(true)} className="h-[32px] shrink-0 cursor-pointer rounded-md border border-[#1F2933] bg-white px-3.5 text-[12.5px] font-semibold text-[#1F2933] hover:bg-[#F3F4F5]">LAYOUT</button>}
      error={error}
      note={info ? "To change the zones, the equipment or the picture, use EDIT FLOOR LAYOUT. The devices and sensors are under Data mapping." : options ? "The mapping is saved by element ID, so a renamed element keeps its mapping." : "Reading devices and clusters from IOsense…"}
      cancel={info ? "Close" : "Cancel"}
      onClose={close}
      saving={saving}
      save={info ? undefined : { onSave: save, ready: !!options }}
      over={
        <>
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
        </>
      }
    >
      {info ? <Floor4Info layout={layout} image={image} /> : null}
      <div className={`${MAPPING_SCROLL} ${info ? "hidden" : ""}`}>
        <table className="w-full min-w-[1140px] table-fixed border-collapse">
          <colgroup>
            <col className="w-[222px]" />
            <col className="w-[178px]" />
            <col className="w-[432px]" />
            <col className="w-[118px]" />
            <col className="w-[90px]" />
            <col />
          </colgroup>
          <MappingHead>
            <th className="py-2 pl-6 font-semibold">Element</th>
            <th className="py-2 pl-3 font-semibold">Cluster / Image Mapping</th>
            <th className="py-2 pl-3 font-semibold">
              <span className={COLUMNS}>{DIRECT_FIELDS.map((name) => <span key={name}>{name}</span>)}</span>
            </th>
            <th className="py-2 pl-3 font-semibold">Connect to Global Time Picker</th>
            <th className="py-2 pl-3 font-semibold">Configure Pop-up</th>
            <th className="py-2 pl-3 pr-3 font-semibold">Status</th>
          </MappingHead>
          <tbody>
            {groups.map((g) => {
              const types = new Set(g.rows.map((w) => w.type));
              return (
                <Fragment key={g.title}>
                  <GroupRow title={g.title} tag={types.size === 1 && g.title !== CARDS_GROUP ? g.rows[0].type : undefined} columns={6} />
                  {g.rows.map((w) => {
                    const d = drafts[w.id];
                    const inputs = inputsOf(w.id);
                    const base = view ? elementDefaults(w, view.floorPreset) : null;
                    const unit = popups.find((u) => u.row === w.id)?.id;
                    return (
                      <MappingRow
                        key={w.id}
                        w={w}
                        tagged={types.size > 1}
                        d={d}
                        st={settings[w.id]}
                        status={statusOf(w.id)}
                        inputs={inputs}
                        // The element's own time period matters when what it shows is read over a period.
                        timed={!(d.on && d.kind === "image") && overPeriod((inputs ? inputs.operation : d.on ? d.operation : "") || (base?.operation ?? "instant"))}
                        popup={view?.settings[w.id]?.popup}
                        unitPopup={unit}
                        options={options}
                        api={api}
                        panel={panel}
                        clusters={clusters}
                        picked={picked}
                        actions={{
                          onDraft: (change) => set(w.id, change),
                          onDirect: (change) => setDirect(w.id, change),
                          onCluster: (clusterID) => pickCluster(w.id, clusterID),
                          onSetting: (change) => setSetting(w.id, change),
                          onError: setError,
                          onUnitPopup: () => setPopup(unit ?? null),
                          onPopupSetup: () => setPopupEdit(w.id),
                        }}
                      />
                    );
                  })}
                </Fragment>
              );
            })}
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="px-6 py-6 text-[13px] text-[#5B6673]">No element of the layout matches the search.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </MappingWindow>
  );
}
