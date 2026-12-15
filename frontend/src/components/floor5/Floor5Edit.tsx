"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { EditClose, useEditPanel } from "@/components/editing/EditPanel";
import { sameDraft } from "@/components/editing/sameDraft";
import type { Floor5Unit } from "@/services/dashboard/floor5Config";
import type { Floor5View } from "@/services/dashboard/floor5Store";
import { SearchSelect, type Choice } from "@/components/floor4/SearchSelect";

interface Options {
  devices: { devID: string; devName: string; sensors: { sensorId: string; sensorName: string }[] }[];
  clusters: { id: string; name: string }[];
}

/** What the table holds while it is open: per unit its device and sensors, and the clusters. */
interface Draft {
  units: Record<string, { devID: string; sensors: Record<string, string> }>;
  clusters: Record<string, string>;
}

const draftOf = (view: Floor5View): Draft => ({
  units: Object.fromEntries(view.units.map((u) => [u.id, { devID: u.devID, sensors: Object.fromEntries(u.fields.map((f) => [f.key, f.sensor])) }])),
  clusters: Object.fromEntries(view.clusters.map((c) => [c.key, c.id])),
});

async function readJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const json = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then edit the mapping.");
  if (!res.ok || !json?.success) throw new Error(json?.error || "The request failed.");
  return json.data as T;
}

/** The list with the value in use added when the IOsense list does not have it, so the box always shows what is read now. */
const withCurrent = (choices: Choice[], value: string): Choice[] => (!value || choices.some((c) => c.value === value) ? choices : [{ value, label: value, hint: "in use" }, ...choices]);

const pill = "whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold";

/**
 * The EDIT table of the 5th floor: every unit of the floor with the device it reads and the sensor
 * of each of its readings, and the clusters of the headline figures. It opens with the floor's
 * configuration as it is now (the built-in one, with this organisation's saved changes). Saving
 * keeps only what differs from the built-in configuration; "Built-in" puts a unit back. The devices,
 * sensors and clusters are read from the signed-in user's IOsense account. Nothing is sent to a device.
 */
export function Floor5Edit({ onSaved, onClose }: { onSaved: (view: Floor5View) => void; onClose: () => void }) {
  const [view, setView] = useState<Floor5View | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [draft, setDraft] = useState<Draft>({ units: {}, clusters: {} });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([readJson<Options>("/api/floor4/options", { signal: controller.signal }), readJson<Floor5View>("/api/floor5/mapping", { signal: controller.signal })])
      .then(([nextOptions, saved]) => {
        setOptions(nextOptions);
        setView(saved);
        setDraft(draftOf(saved));
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError((e as Error)?.message || "The lists could not be read.");
      });
    return () => controller.abort();
  }, []);

  const deviceChoices = useMemo<Choice[]>(() => (options?.devices ?? []).map((d) => ({ value: d.devID, label: d.devName === d.devID ? d.devID : d.devName, hint: d.devName === d.devID ? undefined : d.devID })), [options]);
  const clusterChoices = useMemo<Choice[]>(() => (options?.clusters ?? []).map((c) => ({ value: c.id, label: c.name })), [options]);
  const sensorChoices = (devID: string): Choice[] =>
    (options?.devices.find((d) => d.devID === devID)?.sensors ?? []).map((s) => ({ value: s.sensorId, label: s.sensorName === s.sensorId ? s.sensorId : s.sensorName, hint: s.sensorName === s.sensorId ? undefined : s.sensorId }));

  const setUnit = (id: string, change: Partial<Draft["units"][string]>) => setDraft((d) => ({ ...d, units: { ...d.units, [id]: { ...d.units[id], ...change } } }));
  const setSensor = (id: string, key: string, sensor: string) => setDraft((d) => ({ ...d, units: { ...d.units, [id]: { ...d.units[id], sensors: { ...d.units[id].sensors, [key]: sensor } } } }));
  const builtIn = (u: Floor5Unit) => ({ devID: u.builtInDevID, sensors: Object.fromEntries(u.fields.map((f) => [f.key, f.builtIn])) });
  const unitChanged = (u: Floor5Unit) => {
    const d = draft.units[u.id];
    return !!d && (d.devID !== u.builtInDevID || u.fields.some((f) => d.sensors[f.key] !== f.builtIn));
  };
  const ready = !!view && !!options;
  const changedCount = view ? view.units.filter(unitChanged).length + view.clusters.filter((c) => draft.clusters[c.key] !== c.builtIn.id).length : 0;

  /** True when it was saved. The table stays open after its own Save. */
  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const saved = await readJson<Floor5View>("/api/floor5/mapping", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mapping: draft }) });
      setView(saved);
      setDraft(draftOf(saved));
      onSaved(saved);
      return true;
    } catch (e) {
      setError((e as Error)?.message || "The mapping could not be saved.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const { close, question } = useEditPanel({
    dirty: !!view && !sameDraft(draftOf(view), draft),
    busy: saving,
    onSave: async () => {
      if (await save()) onClose();
    },
    onClose,
  });

  const words = filter.toLowerCase().trim();
  const units = (view?.units ?? []).filter((u) => !words || `${u.name} ${u.group} ${u.id} ${u.fields.map((f) => f.label).join(" ")}`.toLowerCase().includes(words));
  const clusters = (view?.clusters ?? []).filter((c) => !words || `${c.label} cluster`.toLowerCase().includes(words));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141C26]/45 p-4" data-testid="f5-edit-overlay">
      <section role="dialog" aria-modal="true" aria-labelledby="f5-edit-title" data-testid="f5-edit-panel" data-units={view?.units.length ?? 0} data-ready={ready} data-changed={changedCount} className="flex max-h-full w-full max-w-[1180px] flex-col overflow-hidden rounded-[10px] bg-white text-[#2B2B2B] shadow-2xl">
        <header className="relative flex shrink-0 flex-wrap items-center gap-3 border-b border-[#E5E5E5] py-3 pl-5 pr-[64px]">
          <div className="min-w-0">
            <h2 id="f5-edit-title" className="text-[17px] font-semibold leading-tight">Edit data mapping · 5th Floor</h2>
            <p className="text-[12.5px] text-[#646465]">Each unit of the 5th floor, with the device and sensors it reads now.</p>
          </div>
          <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search units…" aria-label="Search units" data-testid="f5-edit-filter" className="ml-auto w-[220px] rounded border border-[#CFD3D8] px-2.5 py-1.5 text-[13px] outline-none focus:border-[#2F55D4]" />
          <span data-testid="f5-edit-count" className="shrink-0 rounded-full bg-[#E8F7EE] px-3 py-1 text-[12px] font-semibold text-[#15803D]">{view?.units.length ?? 0} units · {changedCount} changed</span>
          <EditClose testId="f5-edit-close" onClose={close} disabled={saving} corner />
        </header>
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[980px] border-collapse text-[13px]">
            <thead className="sticky top-0 z-10 bg-[#F3F4F5] text-left text-[12px] text-[#646465]">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Unit / Reading</th>
                <th className="px-3 py-2.5 font-semibold">Group</th>
                <th className="w-[300px] px-3 py-2.5 font-semibold">Device ID / Cluster</th>
                <th className="w-[260px] px-3 py-2.5 font-semibold">Sensor ID</th>
                <th className="px-3 py-2.5 pr-5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {clusters.map((c) => {
                const id = draft.clusters[c.key] ?? c.id;
                const changed = id !== c.builtIn.id;
                return (
                  <tr key={c.key} data-testid={`f5-cluster-${c.key}`} data-changed={changed} className="border-t border-[#EEF0F2]">
                    <td className="px-5 py-2">
                      <b className="block font-semibold">{c.label}</b>
                      <small className="text-[11px] text-[#98A2B3]">Built-in: {c.builtIn.name}</small>
                    </td>
                    <td className="px-3 py-2"><span className="whitespace-nowrap rounded bg-[#EEF2FF] px-2 py-0.5 text-[12px] font-semibold text-[#2F55D4]">Cluster</span></td>
                    <td colSpan={2} className="px-3 py-2">
                      <SearchSelect testId={`f5-clu-${c.key}`} placeholder="Select Cluster" choices={withCurrent(clusterChoices, id).map((x) => (x.value === c.builtIn.id && x.label === x.value ? { ...x, label: c.builtIn.name } : x))} value={id} onChange={(next) => setDraft((d) => ({ ...d, clusters: { ...d.clusters, [c.key]: next || c.builtIn.id } }))} disabled={!ready} wide />
                    </td>
                    <td className="px-3 py-2 pr-5">
                      {changed ? (
                        <button type="button" data-testid={`f5-cluster-reset-${c.key}`} title="Put back the built-in cluster" onClick={() => setDraft((d) => ({ ...d, clusters: { ...d.clusters, [c.key]: c.builtIn.id } }))} className={`${pill} cursor-pointer bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A]`}>Changed · put back</button>
                      ) : (
                        <span className={`${pill} bg-[#E8F7EE] text-[#15803D]`}>Built-in</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {units.map((u) => {
                const d = draft.units[u.id] ?? builtIn(u);
                const changed = unitChanged(u);
                const sensors = sensorChoices(d.devID);
                return (
                  <Fragment key={u.id}>
                    <tr data-testid={`f5-unit-${u.id}`} data-unit={u.id} data-changed={changed} data-device={d.devID} className="border-t border-[#DDE1E6] bg-[#FAFBFC]">
                      <td className="px-5 py-2">
                        <b className="block font-semibold">{u.name}</b>
                        <small className="text-[11px] text-[#98A2B3]">ID: {u.id}{u.builtInDevID ? ` · built-in device ${u.builtInDevID}` : " · no built-in device"}</small>
                      </td>
                      <td className="px-3 py-2"><span className="whitespace-nowrap rounded bg-[#EEF2FF] px-2 py-0.5 text-[12px] font-semibold text-[#2F55D4]">{u.group}</span></td>
                      <td className="px-3 py-2">
                        <SearchSelect testId={`f5-dev-${u.id}`} placeholder="Select Device" choices={withCurrent(deviceChoices, d.devID)} value={d.devID} onChange={(devID) => setUnit(u.id, { devID: devID || u.builtInDevID })} disabled={!ready} />
                      </td>
                      <td className="px-3 py-2 text-[#98A2B3]">{u.fields.length ? `${u.fields.length} reading${u.fields.length === 1 ? "" : "s"}` : "The readings of its page"}</td>
                      <td className="px-3 py-2 pr-5">
                        {changed ? (
                          <button type="button" data-testid={`f5-reset-${u.id}`} title="Put back the built-in device and sensors of this unit" onClick={() => setUnit(u.id, builtIn(u))} className={`${pill} cursor-pointer bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A]`}>Changed · put back</button>
                        ) : (
                          <span className={`${pill} bg-[#E8F7EE] text-[#15803D]`}>Built-in</span>
                        )}
                      </td>
                    </tr>
                    {u.fields.map((f) => {
                      const sensor = d.sensors[f.key] ?? f.builtIn;
                      return (
                        <tr key={f.key} data-testid={`f5-row-${u.id}-${f.key}`} data-sensor={sensor} data-changed={sensor !== f.builtIn} className="border-t border-[#EEF0F2]">
                          <td className="py-1.5 pl-9 pr-5 text-[#2B2B2B]">{f.label}</td>
                          <td className="px-3 py-1.5" />
                          <td className="px-3 py-1.5 text-[12px] text-[#98A2B3]">Built-in sensor {f.builtIn}</td>
                          <td className="px-3 py-1.5">
                            <SearchSelect testId={`f5-sen-${u.id}-${f.key}`} placeholder="Select Sensor" choices={withCurrent(sensors, sensor)} value={sensor} onChange={(next) => setSensor(u.id, f.key, next || f.builtIn)} disabled={!ready || !d.devID} />
                          </td>
                          <td className="px-3 py-1.5 pr-5 text-[12px] text-[#92400E]">{sensor !== f.builtIn ? "Changed" : ""}</td>
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })}
              {ready && units.length + clusters.length === 0 ? (
                <tr><td colSpan={5} className="px-5 py-6 text-[#646465]">No unit of the floor matches the search.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#E5E5E5] px-5 py-3 text-[12.5px] text-[#646465]">
          {error ? (
            <p role="alert" data-testid="f5-edit-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p>
          ) : (
            <p className="min-w-0 flex-1">{ready ? "Only what differs from the built-in configuration is saved. The 3D page reads the same configuration." : "Reading devices and clusters from IOsense…"}</p>
          )}
          <button type="button" data-testid="f5-edit-cancel" onClick={close} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">Cancel</button>
          <button type="button" data-testid="f5-save" disabled={!ready || saving} onClick={save} className="cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? "Saving…" : "Save mapping"}
          </button>
        </footer>
      </section>
      {question}
    </div>
  );
}
