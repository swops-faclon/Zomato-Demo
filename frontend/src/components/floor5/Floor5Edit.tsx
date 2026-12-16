"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useEditPanel } from "@/components/editing/EditPanel";
import { GroupRow, groupsOf, MAPPING_SCROLL, MappingHead, MappingStatus, MappingWindow } from "@/components/editing/MappingWindow";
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

/** What a unit or a cluster reads: the built-in configuration, or a change that can be put back. */
function BuiltInStatus({ changed, testId, title, onPutBack }: { changed: boolean; testId: string; title: string; onPutBack: () => void }) {
  if (!changed) return <MappingStatus tone="good">Built-in</MappingStatus>;
  return (
    <div className="flex items-start gap-2">
      <MappingStatus tone="wait">Changed</MappingStatus>
      <button type="button" data-testid={testId} title={title} onClick={onPutBack} className="cursor-pointer text-[12px] font-semibold leading-[16px] text-[#2F55D4] outline-none hover:underline focus-visible:underline">Put back</button>
    </div>
  );
}

/**
 * The EDIT table of the Gurgaon 5th floor, in the window all floors share (MappingWindow): every unit of the floor with the device it reads and the sensor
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
    <MappingWindow
      testId="f5-edit"
      saveId="f5-save"
      data={{ "data-units": view?.units.length ?? 0, "data-ready": ready, "data-changed": changedCount }}
      title="Edit data mapping · 5th Floor"
      about="Each unit of the 5th floor, with the device and sensors it reads now."
      count={{ text: `${view?.units.length ?? 0} units · ${changedCount} changed` }}
      tabs={[{ id: "mapping", label: "Data mapping", on: true }]}
      search={{ value: filter, onChange: setFilter, label: "Search units" }}
      error={error}
      note={ready ? "Only what differs from the built-in configuration is saved. The 3D page reads the same configuration." : "Reading devices and clusters from IOsense…"}
      onClose={close}
      saving={saving}
      save={{ onSave: save, ready }}
      over={question}
    >
      <div className={MAPPING_SCROLL}>
        <table className="w-full min-w-[980px] table-fixed border-collapse">
          <colgroup>
            <col />
            <col className="w-[312px]" />
            <col className="w-[272px]" />
            <col className="w-[172px]" />
          </colgroup>
          <MappingHead>
            <th className="py-2 pl-6 font-semibold">Unit / Reading</th>
            <th className="py-2 pl-3 font-semibold">Device ID / Cluster</th>
            <th className="py-2 pl-3 font-semibold">Sensor ID</th>
            <th className="py-2 pl-3 pr-3 font-semibold">Status</th>
          </MappingHead>
          <tbody className="text-[13px]">
            {clusters.length ? <GroupRow title="Clusters" columns={4} /> : null}
            {clusters.map((c) => {
              const id = draft.clusters[c.key] ?? c.id;
              const changed = id !== c.builtIn.id;
              return (
                <tr key={c.key} data-testid={`f5-cluster-${c.key}`} data-changed={changed} className="border-t border-[#EDF0F4] align-top [tr[data-group]+&]:border-t-transparent">
                  <td className="py-[5px] pl-6">
                    <b className="block font-semibold leading-[1.3]">{c.label}</b>
                    <small className="block text-[11px] leading-[1.3] text-[#77828F]">Built-in: {c.builtIn.name}</small>
                  </td>
                  <td colSpan={2} className="py-[5px] pl-3">
                    <SearchSelect look="table" testId={`f5-clu-${c.key}`} placeholder="Select Cluster" choices={withCurrent(clusterChoices, id).map((x) => (x.value === c.builtIn.id && x.label === x.value ? { ...x, label: c.builtIn.name } : x))} value={id} onChange={(next) => setDraft((d) => ({ ...d, clusters: { ...d.clusters, [c.key]: next || c.builtIn.id } }))} disabled={!ready} />
                  </td>
                  <td className="py-3 pl-3 pr-3">
                    <BuiltInStatus changed={changed} testId={`f5-cluster-reset-${c.key}`} title="Put back the built-in cluster" onPutBack={() => setDraft((d) => ({ ...d, clusters: { ...d.clusters, [c.key]: c.builtIn.id } }))} />
                  </td>
                </tr>
              );
            })}
            {groupsOf(units, (u) => u.group).map((g) => (
              <Fragment key={g.title}>
                <GroupRow title={g.title} columns={4} />
                {g.rows.map((u) => {
                  const d = draft.units[u.id] ?? builtIn(u);
                  const changed = unitChanged(u);
                  const sensors = sensorChoices(d.devID);
                  return (
                    <Fragment key={u.id}>
                      <tr data-testid={`f5-unit-${u.id}`} data-unit={u.id} data-changed={changed} data-device={d.devID} className="border-t border-[#DFE4EA] align-top [tr[data-group]+&]:border-t-transparent">
                        <td className="py-[5px] pl-6">
                          <b className="block break-words font-semibold leading-[1.3]">{u.name}</b>
                          <small className="block break-words text-[11px] leading-[1.3] text-[#77828F]">ID: {u.id}{u.builtInDevID ? ` · built-in device ${u.builtInDevID}` : " · no built-in device"}</small>
                        </td>
                        <td className="py-[5px] pl-3">
                          <SearchSelect look="table" testId={`f5-dev-${u.id}`} placeholder="Select Device" choices={withCurrent(deviceChoices, d.devID)} value={d.devID} onChange={(devID) => setUnit(u.id, { devID: devID || u.builtInDevID })} disabled={!ready} />
                        </td>
                        <td className="py-3 pl-3 text-[12px] leading-[16px] text-[#5B6673]">{u.fields.length ? `${u.fields.length} reading${u.fields.length === 1 ? "" : "s"}` : "The readings of its page"}</td>
                        <td className="py-3 pl-3 pr-3">
                          <BuiltInStatus changed={changed} testId={`f5-reset-${u.id}`} title="Put back the built-in device and sensors of this unit" onPutBack={() => setUnit(u.id, builtIn(u))} />
                        </td>
                      </tr>
                      {u.fields.map((f) => {
                        const sensor = d.sensors[f.key] ?? f.builtIn;
                        return (
                          <tr key={f.key} data-testid={`f5-row-${u.id}-${f.key}`} data-sensor={sensor} data-changed={sensor !== f.builtIn} className="border-t border-[#EDF0F4]">
                            <td className="py-[4px] pl-10 text-[12.5px] text-[#40566D]">{f.label}</td>
                            <td className="py-[4px] pl-3 text-[12px] text-[#77828F]">Built-in sensor {f.builtIn}</td>
                            <td className="py-[4px] pl-3">
                              <SearchSelect look="table" testId={`f5-sen-${u.id}-${f.key}`} placeholder="Select Sensor" choices={withCurrent(sensors, sensor)} value={sensor} onChange={(next) => setSensor(u.id, f.key, next || f.builtIn)} disabled={!ready || !d.devID} />
                            </td>
                            <td className="py-[4px] pl-3 pr-3">{sensor !== f.builtIn ? <MappingStatus tone="wait">Changed</MappingStatus> : null}</td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })}
              </Fragment>
            ))}
            {ready && units.length + clusters.length === 0 ? (
              <tr><td colSpan={4} className="px-6 py-6 text-[#5B6673]">No unit of the floor matches the search.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </MappingWindow>
  );
}
