"use client";

import { useMemo, useRef, useState } from "react";
import { CLUSTER_OPERATORS, COMPARISONS, IMAGE_CONDITIONS_MAX, LATEST_OPERATOR, PARAMETER_OPERATORS, type ImageCondition, type Operation, type ParameterOperator } from "@/services/dashboard/elementConfig";
import { deviceChoicesOf, sensorChoicesOf, type DeviceOptions } from "./ElementControls";
import { problemOf, type ClusterState, type ConditionDraft, type Draft } from "./mappingDraft";
import { SearchSelect } from "./SearchSelect";

/** A field of a Cluster or Image row of the EDIT table: its name over its box. (The fields of a Direct row are named by the table's head.) */
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="mb-[3px] block text-[11.5px] font-semibold leading-[15px] text-[#5B6673]">{label}</span>
      {children}
    </div>
  );
}
const named = (text: string) => /[\p{L}\p{N}]/u.test(text);
/** The three boxes of a row. The table's head has the same columns (DIRECT_FIELDS over them). */
export const COLUMNS = "grid grid-cols-3 items-start gap-2";
export const DIRECT_FIELDS = ["Device ID", "Sensor ID", "Parameter"];

/** Direct: the device, its sensor, and the parameter that sensor reads. A sensor can be picked by its ID or by its parameter's name. */
export function DirectFields({ id, d, options, onChange }: { id: string; d: Draft; options: DeviceOptions | null; onChange: (change: Partial<Draft>) => void }) {
  const sensors = options?.devices.find((x) => x.devID === d.devID)?.sensors ?? [];
  const called = (s: { sensorId: string; sensorName: string }) => (named(s.sensorName) ? s.sensorName : s.sensorId);
  const closed = !options || !d.devID;
  const devices = useMemo(() => deviceChoicesOf(options), [options]);
  return (
    <div className={COLUMNS}>
      <SearchSelect look="table" testId={`f4-dev-${id}`} label="Device ID" placeholder="Select Device" choices={devices} value={d.devID} onChange={(devID) => onChange({ devID, sensor: "" })} disabled={!options} />
      <SearchSelect look="table" testId={`f4-sen-${id}`} label="Sensor ID" placeholder="Select Sensor" choices={sensors.map((s) => ({ value: s.sensorId, label: s.sensorId, hint: called(s) === s.sensorId ? undefined : called(s) }))} value={d.sensor} onChange={(sensor) => onChange({ sensor })} disabled={closed} ask={!closed && !d.sensor} />
      <SearchSelect look="table" testId={`f4-par-${id}`} label="Parameter" placeholder="Select Parameter" choices={sensors.map((s) => ({ value: s.sensorId, label: called(s), hint: called(s) === s.sensorId ? undefined : s.sensorId }))} value={d.sensor} onChange={(sensor) => onChange({ sensor })} disabled={closed} />
    </div>
  );
}

/**
 * Cluster: a cluster of the signed-in account, the Operator Parameter that works out each device of it, and the Cluster
 * Operator that combines the devices. A saved cluster that the account no longer has is said so, and nothing is picked
 * in its place.
 */
export function ClusterFields({ id, d, clusters, state, onCluster, onChange }: { id: string; d: Draft; clusters: { id: string; name: string }[] | null; state: ClusterState | undefined; onCluster: (clusterID: string) => void; onChange: (change: Partial<Draft>) => void }) {
  const missing = state?.state === "missing";
  const view = state?.state === "ready" ? state.view : undefined;
  const clusterName = view?.name.trim() ?? clusters?.find((c) => c.id === d.clusterID)?.name ?? "";
  const savedName = d.saved?.clusterID === d.clusterID ? d.saved.name : "";
  const operator = CLUSTER_OPERATORS.find((o) => o.id === d.operation);
  const parameter = PARAMETER_OPERATORS.find((o) => o.id === d.parameter);
  const problem = problemOf(d, view);
  const strong = (text: string) => <strong className="text-[#192839]">{text}</strong>;
  const of = view ? ` (${[`${view.devices} device${view.devices === 1 ? "" : "s"}`, ...view.units].join(", ")})` : "";
  return (
    <div data-testid={`f4-cluster-panel-${id}`} data-cluster-state={d.clusterID ? (state?.state ?? "") : ""}>
      <div className={COLUMNS}>
        <Field label="Cluster">
          <SearchSelect look="table" testId={`f4-clu-${id}`} label="Cluster" placeholder="Select Cluster" choices={(clusters ?? []).map((c) => ({ value: c.id, label: c.name }))} value={d.clusterID} missing={clusters ? `${savedName || d.clusterID} (not available)` : savedName || "Reading…"} bad={missing || problem?.field === "cluster"} onChange={onCluster} disabled={!clusters} />
        </Field>
        <Field label="Operator Parameter">
          <SearchSelect look="table" testId={`f4-clupar-${id}`} label="Operator Parameter" placeholder="Select Parameter" short choices={PARAMETER_OPERATORS.map((o) => ({ value: o.id, label: o.label }))} value={d.parameter} bad={problem?.field === "parameter"} onChange={(next) => onChange({ parameter: next as ParameterOperator })} disabled={!d.clusterID || missing} />
          {d.clusterID && !missing && !d.parameter ? <p className="mt-1 text-[11.5px] leading-snug text-[#646465]">Works out each device of the cluster. The Cluster Operator then combines them.</p> : null}
        </Field>
        <Field label="Cluster Operator">
          <SearchSelect look="table" testId={`f4-cluop-${id}`} label="Cluster Operator" placeholder="Select Operator" short choices={CLUSTER_OPERATORS.map((o) => ({ value: o.id, label: o.label }))} value={d.operation} missing={LATEST_OPERATOR.label} bad={problem?.field === "operator"} onChange={(next) => onChange({ operation: next as Operation })} disabled={!d.clusterID || missing} />
        </Field>
      </div>
      {missing ? (
        <Warning testId={`f4-cluster-warning-${id}`}>The saved cluster is no longer in this account. Select another cluster. Nothing is chosen for you.</Warning>
      ) : state?.state === "failed" ? (
        <Warning testId={`f4-cluster-warning-${id}`}>{state.why}</Warning>
      ) : problem ? (
        <Warning testId={`f4-cluster-warning-${id}`}>{problem.text}</Warning>
      ) : d.operation === LATEST_OPERATOR.id && clusterName ? (
        <p data-testid={`f4-cluster-shows-${id}`} className="mt-1.5 text-[12px] text-[#40566D]">
          Shows: {strong(LATEST_OPERATOR.label)} from {strong(clusterName)}{of}. This is the latest reading, so the Operator Parameter does not change it.
        </p>
      ) : operator && parameter && clusterName ? (
        <p data-testid={`f4-cluster-shows-${id}`} title={operator.hint} className="mt-1.5 text-[12px] text-[#40566D]">
          Shows: {strong(operator.label)} of {strong(parameter.label)} from {strong(clusterName)}{of}
        </p>
      ) : null}
    </div>
  );
}

export function Warning({ testId, children }: { testId: string; children: React.ReactNode }) {
  return (
    <p role="alert" data-testid={testId} className="mt-2 flex items-center gap-2 rounded-md border border-[#F5C2BD] bg-[#FEF3F2] px-2.5 py-1.5 text-[12.5px] text-[#912018]">
      <svg viewBox="0 0 20 20" aria-hidden="true" className="h-[16px] w-[16px] shrink-0" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 3 18 17H2Z M10 8.4v3.8 M10 14.5v.1" />
      </svg>
      <span>{children}</span>
    </p>
  );
}

/** A small picture of an image, with a button that picks another. The image is kept on this server as soon as it is picked; the element uses it once the table is saved. */
function ImagePick({ testId, api, element, image, label, small, onPicked, onError }: { testId: string; /** In a condition: no empty thumbnail. */ small?: boolean; api: string; element: string; image: string | null; label: string; onPicked: (file: string) => void; onError: (why: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (picked: File | undefined) => {
    if (!picked) return;
    setBusy(true);
    onError("");
    try {
      const form = new FormData();
      form.set("file", picked);
      const res = await fetch(`${api}/element-image?${new URLSearchParams({ element })}`, { method: "POST", body: form, cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "The image could not be saved.");
      onPicked(json.data.file as string);
    } catch (e) {
      onError((e as Error)?.message || "The image could not be saved.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="flex min-w-0 items-center gap-2" data-testid={testId} data-image={image ?? ""} data-busy={busy}>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/svg+xml" data-testid={`${testId}-file`} aria-label={label} className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
      {small && !image ? null : <span className="flex h-[32px] w-[46px] shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#CBD2DA] bg-[#EEF1F5]">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- an uploaded image, served by this app's API
          <img src={`${api}/element-image?${new URLSearchParams({ file: image })}`} alt="" className="h-full w-full object-contain" />
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px] text-[#8A94A3]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 5h18v14H3Z M8 10.2a1.2 1.2 0 1 0 0-.1 M4 18l5-5 3 3 4-5 4 5" />
          </svg>
        )}
      </span>}
      <button type="button" data-testid={`${testId}-pick`} disabled={busy} onClick={() => input.current?.click()} className="min-w-0 cursor-pointer truncate h-[30px] rounded-md border border-[#CBD2DA] bg-white px-2.5 text-[12px] font-semibold text-[#2F55D4] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-50">
        {busy ? "Saving…" : image ? "Change" : "Upload image"}
      </button>
    </div>
  );
}

type ImageProps = { id: string; /** The element an image is kept for, when `id` is an area of its pop-up. */ element?: string; api: string; d: Draft; onChange: (change: (d: Draft) => Partial<Draft>) => void; onError: (why: string) => void };

/** Image: the Default Image of the element. */
export function DefaultImageField({ id, element = id, api, d, onChange, onError }: ImageProps) {
  return (
    <Field label="Default Image">
      <div className="flex items-center gap-2">
        <ImagePick testId={`f4-image-default-${id}`} api={api} element={element} image={d.image} label="Default Image" onPicked={(image) => onChange(() => ({ image }))} onError={onError} />
        {d.image ? <button type="button" data-testid={`f4-image-default-remove-${id}`} onClick={() => onChange(() => ({ image: null }))} className="cursor-pointer rounded-md px-1.5 py-1 text-[12.5px] text-[#5B6673] hover:bg-[#F3F4F5]">Remove</button> : null}
      </div>
    </Field>
  );
}

/** In a narrow place a condition has two lines, each box under its name; else one line under the names of all. */
const NARROW = "grid grid-cols-[64px_minmax(0,1fr)_minmax(0,1.2fr)_24px] gap-2";
const CONDITION = "grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_70px_120px_minmax(0,1fr)_24px] items-center gap-2";

/**
 * Image: the images that conditions give the element: while the latest reading of a device's sensor meets a condition, its
 * image is shown. The first condition that is met counts. Drawn under the row, over the width of its other columns, or
 * `narrow` in an area of a pop-up.
 */
export function ImageConditions({ id, element = id, api, d, options, narrow, onChange, onError }: ImageProps & { options: DeviceOptions | null; narrow?: boolean }) {
  const set = (i: number, change: Partial<ConditionDraft>) => onChange((now) => ({ conditions: now.conditions.map((c, n) => (n === i ? { ...c, ...change } : c)) }));
  const devices = useMemo(() => deviceChoicesOf(options), [options]);
  const field = "h-[30px] w-full min-w-0 rounded-md border border-[#CBD2DA] bg-white px-2 text-[12.5px] outline-none focus:border-[#2F55D4]";
  const box = (label: string, node: React.ReactNode, className?: string) => (narrow ? <div className={className}><Field label={label}>{node}</Field></div> : node);
  return (
    <div data-testid={`f4-image-panel-${id}`} data-conditions={d.conditions.length} className="rounded-lg border border-[#DFE5EE] bg-[#F7F9FC] px-3 py-2.5">
      <p className="text-[12.5px] font-semibold text-[#192839]">Condition-Based Image Mapping</p>
      {d.conditions.length && !narrow ? (
        <div className={`${CONDITION} mb-[3px] mt-2 text-[11.5px] font-semibold text-[#5B6673]`} aria-hidden="true">
          <span>Device ID</span>
          <span>Sensor ID</span>
          <span>Operator</span>
          <span className="whitespace-nowrap">Condition Value</span>
          <span>Associated Image</span>
          <span />
        </div>
      ) : null}
      <div className={`flex flex-col ${narrow && d.conditions.length ? "mt-2 gap-2.5 [&>*+*]:border-t [&>*+*]:border-[#DFE5EE] [&>*+*]:pt-2" : "gap-1.5"}`}>
        {d.conditions.map((c, i) => (
          <div key={i} data-testid={`f4-condition-${id}-${i}`} className={narrow ? NARROW : CONDITION}>
            {box("Device ID", <SearchSelect look="table" testId={`f4-condition-dev-${id}-${i}`} label="Device ID" placeholder="Select Device" choices={devices} value={c.devID} onChange={(devID) => set(i, { devID, sensor: "" })} disabled={!options} />, "col-span-2")}
            {box("Sensor ID", <SearchSelect look="table" testId={`f4-condition-sen-${id}-${i}`} label="Sensor ID" placeholder="Select Sensor" choices={sensorChoicesOf(options, c.devID)} value={c.sensor} onChange={(sensor) => set(i, { sensor })} disabled={!options || !c.devID} />)}
            {box(
              "Operator",
              <select aria-label="Operator" data-testid={`f4-condition-op-${id}-${i}`} value={c.operator} onChange={(e) => set(i, { operator: e.target.value as ImageCondition["operator"] })} className={field}>
                {COMPARISONS.map((o) => (
                  <option key={o.id} value={o.id} title={o.name}>{o.label}</option>
                ))}
              </select>,
            )}
            {box("Condition Value", <input type="text" aria-label="Condition Value" data-testid={`f4-condition-value-${id}-${i}`} value={c.value} maxLength={40} placeholder="Value" onChange={(e) => set(i, { value: e.target.value })} className={field} />)}
            {box("Associated Image", <ImagePick testId={`f4-condition-image-${id}-${i}`} api={api} element={element} image={c.image || null} label="Associated Image" small onPicked={(image) => set(i, { image })} onError={onError} />)}
            <button type="button" aria-label="Take this condition away" data-testid={`f4-condition-remove-${id}-${i}`} onClick={() => onChange((now) => ({ conditions: now.conditions.filter((_, n) => n !== i) }))} className={`cursor-pointer rounded-md px-1.5 py-0.5 text-[13px] text-[#5B6673] hover:bg-[#ECEEF0] ${narrow ? "col-start-4 row-start-1 mb-[4px] self-end" : ""}`}>✕</button>
          </div>
        ))}
      </div>
      {d.conditions.length < IMAGE_CONDITIONS_MAX ? (
        <button type="button" data-testid={`f4-condition-add-${id}`} disabled={!options} onClick={() => onChange((now) => ({ conditions: [...now.conditions, { devID: "", sensor: "", operator: "=", value: "", image: "" }] }))} className="mt-2 cursor-pointer rounded-md border border-dashed border-[#9DB0D8] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#2F55D4] hover:bg-[#F3F6FD] disabled:cursor-not-allowed disabled:opacity-50">
          + Add condition
        </button>
      ) : null}
      {d.conditions.length ? <p className="mt-2 text-[11.5px] leading-snug text-[#5B6673]">The latest reading is compared with the value. The first condition that is met gives the image; with none, the Default Image is shown.</p> : null}
    </div>
  );
}
