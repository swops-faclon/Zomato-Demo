"use client";

import { EditClose, useEditPanel } from "@/components/editing/EditPanel";
import { sameDraft } from "@/components/editing/sameDraft";
import { useFloor } from "@/components/floors/FloorContext";
import { useMayHere } from "@/components/floors/useMayHere";
import { useEffect, useMemo, useState } from "react";
import { AHU_FIELDS, CSU_BTU_FIELDS, fillAhuSensors, fillPurifiers, POPUP_FIELDS, POPUP_NAME, shiftSensor, YOGA_NAME_MAX, YOGA_PURIFIER_MAX, type Floor4Equipment, type Floor4PopupConfig, type PopupField, type PopupKind, type PopupUnit } from "@/services/dashboard/floor4Equipment";
import { SearchSelect, type Choice } from "./SearchSelect";

type Device = { devID: string; devName: string; sensors: { sensorId: string; sensorName: string }[] };
type Sensors = Record<string, string>;
type Purifier = { name: string; sensor: string };

async function readJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const json = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then try again.");
  if (!res.ok || !json?.success) throw new Error(json?.error || "The request failed.");
  return json.data as T;
}

const small = "cursor-pointer rounded border border-[#CFD3D8] bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-50";
const NOTE: Record<PopupKind, string> = {
  ahu: "One device for the unit, and the sensor of each reading. The run status stays the unit's own row of the EDIT table.",
  csu: "The CSU panel's device with its trip and mode sensors, and its BTU meter's device with flow and two temperatures. The run status stays the unit's own row of the EDIT table.",
  vrv: "The device and sensor of the unit's on / off reading. Room temperature and error stay the unit's own rows of the EDIT table.",
  yoga: "The location's device and the current sensor of each air purifier. A purifier is ON above 60 mA, as on the 5th floor.",
};

/**
 * The pop-up settings of one unit of the 4th floor (an AHU, the CSU, a VRV unit or a Yoga location):
 * its device, picked once, and the sensor of each reading of its pop-up. Two units can use one device
 * with different sensors. The fill and copy helpers only fill the rows; every row can be corrected by
 * hand. Saving writes this app's own settings only; nothing is sent to a device.
 */
export function Floor4PopupForm({ unit, units, devices, onSaved, onClose }: { unit: PopupUnit; /** Every unit that can have a pop-up, to copy from. */ units: PopupUnit[]; devices: Device[]; onSaved: (equipment: Floor4Equipment) => void; onClose: () => void }) {
  const { api } = useFloor();
  // Edit does not delete: the settings of a pop-up are taken away by a person with the Delete right only.
  const { remove: mayRemove } = useMayHere();
  const [saved, setSaved] = useState<Floor4Equipment | null>(null);
  const [kind, setKind] = useState<PopupKind>(unit.kinds[0]);
  const [devID, setDevID] = useState("");
  const [sensors, setSensors] = useState<Sensors>({});
  const [btuDev, setBtuDev] = useState("");
  const [btuSensors, setBtuSensors] = useState<Sensors>({});
  const [faultRule, setFaultRule] = useState<"nonZero" | "zeroOne">("zeroOne");
  const [purifiers, setPurifiers] = useState<Purifier[]>([]);
  const [first, setFirst] = useState("");
  const [count, setCount] = useState("6");
  const [step, setStep] = useState("2");
  const [from, setFrom] = useState("");
  const [by, setBy] = useState("16");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [values, setValues] = useState<{ key: string; byId: Record<string, number | null> }>({ key: "", byId: {} });

  useEffect(() => {
    const controller = new AbortController();
    readJson<{ equipment: Floor4Equipment }>(`${api}/equipment?settings=1`, { signal: controller.signal })
      .then(({ equipment }) => {
        const mine = equipment[unit.id];
        setSaved(equipment);
        if (!mine) return;
        setKind(mine.kind);
        setDevID(mine.devID);
        setSensors(mine.sensors);
        setBtuDev(mine.btu?.devID ?? "");
        setBtuSensors(mine.btu?.sensors ?? {});
        setFaultRule(mine.faultRule ?? "zeroOne");
        setPurifiers(mine.purifiers ?? []);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError((e as Error)?.message || "The settings could not be read.");
      });
    return () => controller.abort();
  }, [unit.id, api]);

  const fields = POPUP_FIELDS[kind];
  const device = devices.find((d) => d.devID === devID);
  const btuDevice = devices.find((d) => d.devID === btuDev);
  const deviceChoices = useMemo<Choice[]>(() => devices.map((d) => ({ value: d.devID, label: d.devName === d.devID ? d.devID : d.devName, hint: d.devName === d.devID ? undefined : d.devID })), [devices]);
  const choicesOf = (d: Device | undefined): Choice[] => (d?.sensors ?? []).map((s) => ({ value: s.sensorId, label: s.sensorName === s.sensorId ? s.sensorId : s.sensorName, hint: s.sensorName === s.sensorId ? undefined : s.sensorId }));
  const sensorChoices = useMemo(() => choicesOf(device), [device]);
  const btuChoices = useMemo(() => choicesOf(btuDevice), [btuDevice]);

  // Every device and sensor picked now, and how many readings that is.
  const pairs = [
    ...fields.map((f) => sensors[f.key]).filter(Boolean).map((sensor) => `${devID}/${sensor}`),
    ...(kind === "csu" ? CSU_BTU_FIELDS.map((f) => btuSensors[f.key]).filter(Boolean).map((sensor) => `${btuDev}/${sensor}`) : []),
    ...(kind === "yoga" ? purifiers.filter((p) => p.sensor).map((p) => `${devID}/${p.sensor}`) : []),
  ];
  const mapped = pairs.length;
  const total = kind === "yoga" ? purifiers.length : fields.length + (kind === "csu" ? CSU_BTU_FIELDS.length : 0);

  // The value now of each picked sensor, so a wrong pick is seen before saving. Read only.
  const wanted = [...new Set(pairs)].sort().join(",");
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const asked = wanted.split(",").map((pair) => ({ devID: pair.slice(0, pair.indexOf("/")), sensor: pair.slice(pair.indexOf("/") + 1) }));
      readJson<{ devID: string; sensor: string; value: number | null }[]>("/api/iosense/getLastDataPoints", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ devices: asked }), signal: controller.signal })
        .then((points) => setValues({ key: wanted, byId: Object.fromEntries(points.map((p) => [`${p.devID}/${p.sensor}`, typeof p.value === "number" ? p.value : null])) }))
        .catch(() => undefined);
    }, 400);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [wanted]);
  const now = (dev: string, sensor: string | undefined) => (sensor && values.key === wanted && `${dev}/${sensor}` in values.byId ? values.byId[`${dev}/${sensor}`] : undefined);
  const shown = (value: number | null | undefined) => (value === undefined ? "" : value === null ? <span className="font-normal text-[#98A2B3]">no reading</span> : Math.round(value * 100) / 100);

  const told = (text = "") => {
    setError("");
    setNote(text);
  };
  const pickKind = (next: PopupKind) => {
    setKind(next);
    setSensors({});
    setBtuDev("");
    setBtuSensors({});
    setPurifiers([]);
    told();
  };
  const fill = () => {
    const ids = (device?.sensors ?? []).map((s) => s.sensorId);
    if (kind === "yoga") {
      const n = Number(count);
      const move = Number(step);
      if (!Number.isInteger(n) || n < 1 || n > YOGA_PURIFIER_MAX || !Number.isInteger(move) || move < 1) return setError(`Give 1 to ${YOGA_PURIFIER_MAX} purifiers and a step of 1 or more.`);
      const filled = fillPurifiers(unit.label, first, n, move, ids);
      if (filled.length === 0) return setError("Pick the first purifier's sensor.");
      setPurifiers(filled);
      return told(`${filled.length} of ${n} purifiers filled, each ${move} places after the one before. Check each row.`);
    }
    const filled = fillAhuSensors(first, ids);
    const n = Object.keys(filled).length;
    if (n === 0) return setError("Pick a first sensor whose ID ends in a number (for example D32).");
    setSensors(filled);
    told(`${n} of ${AHU_FIELDS.length} readings filled in the 5th floor's order. Check each row.`);
  };
  const copyable = units.filter((u) => u.id !== unit.id && saved?.[u.id]?.kind === kind);
  const copy = () => {
    const source = saved?.[from];
    const places = Number(by);
    if (!source || !Number.isInteger(places)) return setError("Pick a unit to copy from and give a whole number of places.");
    const move = (dev: string, list: PopupField[], old: Sensors) => {
      const has = new Set(devices.find((d) => d.devID === dev)?.sensors.map((s) => s.sensorId));
      const next: Sensors = {};
      for (const f of list) {
        const id = old[f.key] ? shiftSensor(old[f.key], places) || (places === 0 ? old[f.key] : "") : "";
        if (id && has.has(id)) next[f.key] = id;
      }
      return next;
    };
    setDevID(source.devID);
    setSensors(move(source.devID, fields, source.sensors));
    setBtuDev(source.btu?.devID ?? "");
    setBtuSensors(source.btu ? move(source.btu.devID, CSU_BTU_FIELDS, source.btu.sensors) : {});
    setFaultRule(source.faultRule ?? "zeroOne");
    if (source.purifiers) {
      const has = new Set(devices.find((d) => d.devID === source.devID)?.sensors.map((s) => s.sensorId));
      setPurifiers(source.purifiers.map((p, i) => ({ name: `${unit.label} Air Purifier-${i + 1}`.slice(0, YOGA_NAME_MAX), sensor: shiftSensor(p.sensor, places) })).filter((p) => has.has(p.sensor)));
    }
    told(`Copied from ${units.find((u) => u.id === from)?.label ?? "the unit"}, each sensor moved by ${places}. Check each row.`);
  };
  const send = async (config: Floor4PopupConfig | null) => {
    setSaving(true);
    setError("");
    try {
      onSaved(await readJson<Floor4Equipment>(`${api}/equipment`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ unit: unit.id, config }) }));
    } catch (e) {
      setError((e as Error)?.message || "The settings could not be saved.");
    } finally {
      setSaving(false);
    }
  };
  const save = () => {
    if (!devID) return setError("Select the unit's device.");
    if (mapped === 0) return setError(kind === "yoga" ? "Add at least one air purifier." : "Select at least one sensor.");
    const config: Floor4PopupConfig = { kind, devID, sensors: kind === "yoga" ? {} : sensors };
    if (kind === "csu" && btuDev && Object.keys(btuSensors).length) config.btu = { devID: btuDev, sensors: btuSensors };
    if (kind === "vrv") config.faultRule = faultRule;
    if (kind === "yoga") {
      if (purifiers.some((p) => !p.name.trim() || !p.sensor)) return setError("Give every air purifier a name and a sensor, or remove its row.");
      if (new Set(purifiers.map((p) => p.sensor)).size !== purifiers.length) return setError("Two air purifiers have the same sensor.");
      config.purifiers = purifiers.map((p) => ({ name: p.name.trim(), sensor: p.sensor }));
    }
    void send(config);
  };
  // What the form opened with: the unit's saved settings, or the empty form of a unit that has none.
  const mine = saved?.[unit.id];
  const opened = { kind: mine?.kind ?? unit.kinds[0], devID: mine?.devID ?? "", sensors: mine?.sensors ?? {}, btuDev: mine?.btu?.devID ?? "", btuSensors: mine?.btu?.sensors ?? {}, faultRule: mine?.faultRule ?? "zeroOne", purifiers: mine?.purifiers ?? [] };
  const { close, question } = useEditPanel({ dirty: !!saved && !sameDraft(opened, { kind, devID, sensors, btuDev, btuSensors, faultRule, purifiers }), busy: saving, onSave: save, onClose });
  const setOne = (set: (next: Sensors) => void, old: Sensors, key: string, sensor: string) => {
    const next = { ...old };
    if (sensor) next[key] = sensor;
    else delete next[key];
    set(next);
    told();
  };
  const rows = (list: PopupField[], group: string, dev: string, has: boolean, choices: Choice[], old: Sensors, set: (next: Sensors) => void) =>
    list.map((f) => (
      <tr key={`${group}-${f.key}`} data-testid={`f4-popup-form-row-${f.key}`} data-sensor={old[f.key] ?? ""} className="border-t border-[#EEF0F2]">
        <td className="px-3 py-1.5">
          <b className="block font-semibold">{f.label}</b>
          <small className="text-[11px] text-[#98A2B3]">{f.hint}</small>
        </td>
        <td className="px-3 py-1.5">
          <SearchSelect testId={`f4-popup-form-sen-${f.key}`} placeholder="Not mapped" choices={choices} value={old[f.key] ?? ""} onChange={(sensor) => setOne(set, old, f.key, sensor)} disabled={!has} wide />
        </td>
        <td data-testid={`f4-popup-form-now-${f.key}`} className="px-3 py-1.5 text-right font-semibold tabular-nums">{shown(now(dev, old[f.key]))}</td>
      </tr>
    ));
  const head = (name: string) => (
    <thead className="bg-[#F3F4F5] text-left text-[12px] text-[#646465]">
      <tr>
        <th className="px-3 py-2 font-semibold">{name}</th>
        <th className="w-[340px] px-3 py-2 font-semibold">Sensor ID</th>
        <th className="px-3 py-2 text-right font-semibold">Value now</th>
      </tr>
    </thead>
  );
  const filling = kind === "ahu" || kind === "yoga";

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#141C26]/45 p-4" data-testid="f4-popup-form-overlay">
      <section role="dialog" aria-modal="true" aria-labelledby="f4-popup-form-title" data-testid="f4-popup-form" data-unit={unit.id} data-kind={kind} data-ready={!!saved} data-mapped={mapped} className="flex max-h-full w-full max-w-[860px] flex-col overflow-hidden rounded-[10px] bg-white text-[#2B2B2B] shadow-2xl">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#E5E5E5] px-5 py-3">
          <div className="min-w-0 flex-1">
            <h2 id="f4-popup-form-title" className="truncate text-[17px] font-semibold leading-tight">{unit.label} · pop-up readings</h2>
            <p className="text-[12.5px] text-[#646465]">{NOTE[kind]}</p>
          </div>
          <span data-testid="f4-popup-form-count" className="shrink-0 rounded-full bg-[#E8F7EE] px-3 py-1 text-[12px] font-semibold text-[#15803D]">{kind === "yoga" ? `${mapped} purifiers` : `${mapped} of ${total} mapped`}</span>
          <EditClose testId="f4-popup-form-close" onClose={close} disabled={saving} />
        </header>
        <div className="min-h-0 flex-1 overflow-auto px-5 py-3 text-[13px]">
          <div className="mb-3 grid grid-cols-1 gap-3 rounded border border-[#E5E5E5] bg-[#F8FAFD] p-3 md:grid-cols-2">
            {unit.kinds.length > 1 ? (
              <label className="flex min-w-0 items-center gap-2 md:col-span-2">
                <span className="text-[12px] font-semibold text-[#646465]">Pop-up type</span>
                <select data-testid="f4-popup-form-kind" value={kind} onChange={(e) => pickKind(e.target.value as PopupKind)} className="h-[32px] rounded border border-[#CFD3D8] bg-white px-2 text-[13px]">
                  {unit.kinds.map((k) => <option key={k} value={k}>{POPUP_NAME[k]}</option>)}
                </select>
              </label>
            ) : null}
            <label className={`flex min-w-0 flex-col gap-1${filling ? "" : " md:col-span-2"}`}>
              <span className="text-[12px] font-semibold text-[#646465]">{kind === "csu" ? "CSU panel device" : "Device"}</span>
              <SearchSelect testId="f4-popup-form-device" placeholder="Select Device" choices={deviceChoices} value={devID} onChange={(next) => { setDevID(next); setSensors({}); setPurifiers([]); setFirst(""); told(); }} disabled={!saved} wide />
            </label>
            {filling ? (
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-[12px] font-semibold text-[#646465]">{kind === "ahu" ? "First sensor of the unit (return air temperature)" : "First air purifier's sensor"}</span>
                <div className="flex min-w-0 items-center gap-2">
                  <div className="min-w-0 flex-1"><SearchSelect testId="f4-popup-form-first" placeholder="Select Sensor" choices={sensorChoices} value={first} onChange={setFirst} disabled={!device} wide /></div>
                  {kind === "yoga" ? (
                    <>
                      <input data-testid="f4-popup-form-count-in" type="number" min={1} max={YOGA_PURIFIER_MAX} step={1} value={count} onChange={(e) => setCount(e.target.value)} aria-label="Number of air purifiers" title="Number of air purifiers" className="h-[32px] w-[58px] rounded border border-[#CFD3D8] px-2 text-[13px]" />
                      <input data-testid="f4-popup-form-step" type="number" min={1} step={1} value={step} onChange={(e) => setStep(e.target.value)} aria-label="Places between two purifiers' sensors" title="Places between two purifiers' sensors" className="h-[32px] w-[52px] rounded border border-[#CFD3D8] px-2 text-[13px]" />
                    </>
                  ) : null}
                  <button type="button" data-testid="f4-popup-form-fill" disabled={!first} onClick={fill} className={small}>{kind === "ahu" ? "Fill the rest" : "Fill"}</button>
                </div>
              </div>
            ) : null}
            {copyable.length ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2 md:col-span-2">
                <span className="text-[12px] font-semibold text-[#646465]">Copy from</span>
                <select data-testid="f4-popup-form-from" value={from} onChange={(e) => setFrom(e.target.value)} className="h-[32px] rounded border border-[#CFD3D8] bg-white px-2 text-[13px]">
                  <option value="">Select unit</option>
                  {copyable.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
                </select>
                <span className="text-[12px] text-[#646465]">moved by</span>
                <input data-testid="f4-popup-form-by" type="number" step={1} value={by} onChange={(e) => setBy(e.target.value)} aria-label="Places to move each sensor" className="h-[32px] w-[72px] rounded border border-[#CFD3D8] px-2 text-[13px]" />
                <span className="text-[12px] text-[#646465]">places</span>
                <button type="button" data-testid="f4-popup-form-copy" disabled={!from} onClick={copy} className={small}>Copy</button>
              </div>
            ) : null}
          </div>
          {kind === "yoga" ? (
            <table className="w-full border-collapse">
              {head("Air purifier")}
              <tbody>
                {purifiers.map((p, i) => (
                  <tr key={i} data-testid={`f4-popup-form-purifier-${i}`} data-sensor={p.sensor} className="border-t border-[#EEF0F2]">
                    <td className="px-3 py-1.5">
                      <input data-testid={`f4-popup-form-name-${i}`} value={p.name} maxLength={YOGA_NAME_MAX} onChange={(e) => { setPurifiers(purifiers.map((q, j) => (j === i ? { ...q, name: e.target.value } : q))); told(); }} aria-label={`Name of air purifier ${i + 1}`} className="h-[32px] w-full rounded border border-[#CFD3D8] px-2 text-[13px]" />
                    </td>
                    <td className="px-3 py-1.5">
                      <SearchSelect testId={`f4-popup-form-psen-${i}`} placeholder="Select Sensor" choices={sensorChoices} value={p.sensor} onChange={(sensor) => { setPurifiers(purifiers.map((q, j) => (j === i ? { ...q, sensor } : q))); told(); }} disabled={!device} wide />
                    </td>
                    <td className="whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums">
                      {shown(now(devID, p.sensor))}
                      <button type="button" data-testid={`f4-popup-form-drop-${i}`} aria-label={`Remove air purifier ${i + 1}`} onClick={() => { setPurifiers(purifiers.filter((_, j) => j !== i)); told(); }} className="ml-3 cursor-pointer rounded px-1.5 text-[14px] font-normal text-[#B42318] hover:bg-[#FDF5F4]">✕</button>
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-[#EEF0F2]">
                  <td colSpan={3} className="px-3 py-2">
                    <button type="button" data-testid="f4-popup-form-add" disabled={!device || purifiers.length >= YOGA_PURIFIER_MAX} onClick={() => { setPurifiers([...purifiers, { name: `${unit.label} Air Purifier-${purifiers.length + 1}`.slice(0, YOGA_NAME_MAX), sensor: "" }]); told(); }} className={small}>Add air purifier</button>
                  </td>
                </tr>
              </tbody>
            </table>
          ) : (
            <table className="w-full border-collapse">
              {head("Reading")}
              <tbody>{rows(fields, "main", devID, !!device, sensorChoices, sensors, setSensors)}</tbody>
            </table>
          )}
          {kind === "vrv" ? (
            <label className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-semibold text-[#646465]">Error reading</span>
              <select data-testid="f4-popup-form-rule" value={faultRule} onChange={(e) => setFaultRule(e.target.value as "nonZero" | "zeroOne")} className="h-[32px] rounded border border-[#CFD3D8] bg-white px-2 text-[13px]">
                <option value="zeroOne">0 Normal, 1 Malfunction, anything else Unknown</option>
                <option value="nonZero">0 Normal, any other number Malfunction</option>
              </select>
            </label>
          ) : null}
          {kind === "csu" ? (
            <>
              <label className="mb-2 mt-4 flex min-w-0 flex-col gap-1">
                <span className="text-[12px] font-semibold text-[#646465]">BTU meter device</span>
                <SearchSelect testId="f4-popup-form-btu-device" placeholder="Select Device" choices={deviceChoices} value={btuDev} onChange={(next) => { setBtuDev(next); setBtuSensors({}); told(); }} disabled={!saved} wide />
              </label>
              <table className="w-full border-collapse">
                {head("BTU meter reading")}
                <tbody>{rows(CSU_BTU_FIELDS, "btu", btuDev, !!btuDevice, btuChoices, btuSensors, setBtuSensors)}</tbody>
              </table>
            </>
          ) : null}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#E5E5E5] px-5 py-3 text-[12.5px] text-[#646465]">
          {error ? <p role="alert" data-testid="f4-popup-form-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <p data-testid="f4-popup-form-note" className="min-w-0 flex-1">{note || (saved ? "A reading with no sensor shows no value in the pop-up." : "Reading the saved settings…")}</p>}
          {saved?.[unit.id] && mayRemove ? <button type="button" data-testid="f4-popup-form-remove" disabled={saving} onClick={() => void send(null)} className={small}>Remove pop-up settings</button> : null}
          <button type="button" data-testid="f4-popup-form-cancel" onClick={close} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">Cancel</button>
          <button type="button" data-testid="f4-popup-form-save" disabled={!saved || saving} onClick={save} className="cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Saving…" : "Save pop-up"}</button>
        </footer>
      </section>
      {question}
    </div>
  );
}
