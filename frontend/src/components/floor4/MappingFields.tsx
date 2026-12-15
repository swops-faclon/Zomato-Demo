"use client";

import { useMemo, useRef, useState } from "react";
import { ALL_PARAMETERS, CLUSTER_OPERATORS, COMPARISONS, IMAGE_CONDITIONS_MAX, type ImageCondition, type Operation } from "@/services/dashboard/elementConfig";
import { deviceChoicesOf, sensorChoicesOf, type DeviceOptions } from "./ElementControls";
import { clusterSumProblem, parameterOf, type ClusterState, type ConditionDraft, type Draft } from "./mappingDraft";
import { SearchSelect, type Choice } from "./SearchSelect";

/** A field of the EDIT table: its name over its box. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-[12px] font-semibold text-[#40566D]">{label}</span>
      {children}
    </div>
  );
}
const named = (text: string) => /[\p{L}\p{N}]/u.test(text);
const COLUMNS = "grid grid-cols-3 items-start gap-3";

/** Enable Cluster / Image Mapping off: the device, its sensor, and the parameter that sensor reads. A sensor can be picked by its ID or by its parameter's name. */
export function DirectFields({ id, d, options, onChange }: { id: string; d: Draft; options: DeviceOptions | null; onChange: (change: Partial<Draft>) => void }) {
  const sensors = options?.devices.find((x) => x.devID === d.devID)?.sensors ?? [];
  const called = (s: { sensorId: string; sensorName: string }) => (named(s.sensorName) ? s.sensorName : s.sensorId);
  const closed = !options || !d.devID;
  const devices = useMemo(() => deviceChoicesOf(options), [options]);
  return (
    <div className={COLUMNS}>
      <Field label="Device ID">
        <SearchSelect testId={`f4-dev-${id}`} label="Device ID" placeholder="Select Device" choices={devices} value={d.devID} onChange={(devID) => onChange({ devID, sensor: "" })} disabled={!options} />
      </Field>
      <Field label="Sensor ID">
        <SearchSelect testId={`f4-sen-${id}`} label="Sensor ID" placeholder="Select Sensor" choices={sensors.map((s) => ({ value: s.sensorId, label: s.sensorId, hint: called(s) === s.sensorId ? undefined : called(s) }))} value={d.sensor} onChange={(sensor) => onChange({ sensor })} disabled={closed} />
      </Field>
      <Field label="Parameter">
        <SearchSelect testId={`f4-par-${id}`} label="Parameter" placeholder="Select Parameter" choices={sensors.map((s) => ({ value: s.sensorId, label: called(s), hint: called(s) === s.sensorId ? undefined : s.sensorId }))} value={d.sensor} onChange={(sensor) => onChange({ sensor })} disabled={closed} />
      </Field>
    </div>
  );
}

/**
 * Cluster: a cluster of the signed-in account, its parameter and the operator that works on it. The parameters are those of
 * the picked cluster; they are read again, and the picked one is emptied, when the cluster changes. A saved cluster that
 * the account no longer has is said so, and nothing is picked in its place.
 */
export function ClusterFields({ id, d, clusters, state, onCluster, onChange }: { id: string; d: Draft; clusters: { id: string; name: string }[] | null; state: ClusterState | undefined; onCluster: (clusterID: string) => void; onChange: (change: Partial<Draft>) => void }) {
  const missing = state?.state === "missing";
  const view = state?.state === "ready" ? state.view : undefined;
  const shown = parameterOf(d, view);
  const value = shown?.sensor ?? d.parameter;
  const parameters: Choice[] = view
    ? [
        ...(view.all || (d.parameter === ALL_PARAMETERS && view.parameters.length > 1) ? [{ value: ALL_PARAMETERS, label: "All parameters of the cluster", hint: view.parameters.map((p) => p.sensor).join(", ") }] : []),
        ...view.parameters.map((p) => ({ value: p.sensor, label: p.name, hint: [p.sensor, p.unit, `${p.members} device${p.members === 1 ? "" : "s"}`].filter(Boolean).join(" · ") })),
      ]
    : [];
  const clusterName = view?.name.trim() ?? clusters?.find((c) => c.id === d.clusterID)?.name ?? "";
  const savedName = d.saved?.clusterID === d.clusterID ? d.saved.name : "";
  const lost = !!view && !!d.parameter && !parameters.some((p) => p.value === value);
  const operator = CLUSTER_OPERATORS.find((o) => o.id === d.operation);
  const parameter = parameters.find((p) => p.value === value);
  const problem = clusterSumProblem(d, view);
  return (
    <div data-testid={`f4-cluster-panel-${id}`} data-cluster-state={d.clusterID ? (state?.state ?? "") : ""}>
      <div className={COLUMNS}>
        <Field label="Cluster">
          <SearchSelect testId={`f4-clu-${id}`} label="Cluster" placeholder="Select Cluster" choices={(clusters ?? []).map((c) => ({ value: c.id, label: c.name }))} value={d.clusterID} missing={clusters ? `${savedName || d.clusterID} (not available)` : savedName || "Reading…"} bad={missing} onChange={onCluster} disabled={!clusters} />
        </Field>
        <Field label="Operator Parameter">
          <SearchSelect testId={`f4-clupar-${id}`} label="Operator Parameter" placeholder={state?.state === "reading" ? "Reading…" : "Select Parameter"} choices={parameters} value={value} missing={view ? `${value} (not available)` : value === ALL_PARAMETERS ? "All parameters of the cluster" : value} bad={lost} onChange={(next) => onChange({ parameter: next })} disabled={!d.clusterID || missing || !view} />
          {view && !d.parameter ? <p className="mt-1 text-[11.5px] leading-snug text-[#646465]">Lists only the parameters of the chosen cluster. It empties when the cluster changes.</p> : null}
        </Field>
        <Field label="Cluster Operator">
          <SearchSelect testId={`f4-cluop-${id}`} label="Cluster Operator" placeholder="Select Operator" short choices={CLUSTER_OPERATORS.map((o) => ({ value: o.id, label: o.label }))} value={d.operation} bad={!!problem} onChange={(next) => onChange({ operation: next as Operation })} disabled={!d.clusterID || missing} />
        </Field>
      </div>
      {missing ? (
        <Warning testId={`f4-cluster-warning-${id}`}>The saved cluster is no longer in this account. Select another cluster. Nothing is chosen for you.</Warning>
      ) : state?.state === "failed" ? (
        <Warning testId={`f4-cluster-warning-${id}`}>{state.why}</Warning>
      ) : lost ? (
        <Warning testId={`f4-cluster-warning-${id}`}>The saved parameter is no longer in this cluster. Select another parameter. Nothing is chosen for you.</Warning>
      ) : problem ? (
        <Warning testId={`f4-cluster-warning-${id}`}>{problem}</Warning>
      ) : operator && parameter && clusterName ? (
        <p data-testid={`f4-cluster-shows-${id}`} title={operator.hint} className="mt-1.5 text-[12px] text-[#40566D]">
          Shows: <strong className="text-[#192839]">{operator.label}</strong> of <strong className="text-[#192839]">{parameter.label}</strong> from <strong className="text-[#192839]">{clusterName}</strong>
          {shown ? ` (${shown.members} device${shown.members === 1 ? "" : "s"}${shown.unit ? `, ${shown.unit}` : ""})` : ""}
        </p>
      ) : null}
    </div>
  );
}

function Warning({ testId, children }: { testId: string; children: React.ReactNode }) {
  return (
    <p role="alert" data-testid={testId} className="mt-2 flex items-center gap-2 rounded border border-[#F5C2BD] bg-[#FEF3F2] px-2.5 py-1.5 text-[12.5px] text-[#912018]">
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
      {small && !image ? null : <span className="flex h-[32px] w-[46px] shrink-0 items-center justify-center overflow-hidden rounded border border-[#CFD3D8] bg-[#EEF1F5]">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- an uploaded image, served by this app's API
          <img src={`${api}/element-image?${new URLSearchParams({ file: image })}`} alt="" className="h-full w-full object-contain" />
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px] text-[#8A94A3]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 5h18v14H3Z M8 10.2a1.2 1.2 0 1 0 0-.1 M4 18l5-5 3 3 4-5 4 5" />
          </svg>
        )}
      </span>}
      <button type="button" data-testid={`${testId}-pick`} disabled={busy} onClick={() => input.current?.click()} className="min-w-0 cursor-pointer truncate rounded border border-[#CFD3D8] bg-white px-2 py-1.5 text-[12px] font-semibold text-[#2F55D4] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-50">
        {busy ? "Saving…" : image ? "Change" : "Upload image"}
      </button>
    </div>
  );
}

/**
 * Image: the Default Image of the element, and images that conditions give it: while the latest reading of a device's
 * sensor meets a condition, its image is shown. The first condition that is met counts.
 */
export function ImageFields({ id, api, d, options, onChange, onError }: { id: string; api: string; d: Draft; options: DeviceOptions | null; onChange: (change: (d: Draft) => Partial<Draft>) => void; onError: (why: string) => void }) {
  const set = (i: number, change: Partial<ConditionDraft>) => onChange((now) => ({ conditions: now.conditions.map((c, n) => (n === i ? { ...c, ...change } : c)) }));
  const devices = useMemo(() => deviceChoicesOf(options), [options]);
  const GRID = "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_58px_94px_minmax(0,1.1fr)_24px] items-center gap-1.5";
  return (
    <div data-testid={`f4-image-panel-${id}`} data-conditions={d.conditions.length}>
      <Field label="Default Image">
        <div className="flex items-center gap-2">
          <ImagePick testId={`f4-image-default-${id}`} api={api} element={id} image={d.image} label="Default Image" onPicked={(image) => onChange(() => ({ image }))} onError={onError} />
          {d.image ? <button type="button" data-testid={`f4-image-default-remove-${id}`} onClick={() => onChange(() => ({ image: null }))} className="cursor-pointer rounded px-1.5 py-1 text-[12.5px] text-[#646465] hover:bg-[#F3F4F5]">Remove</button> : null}
        </div>
      </Field>
      <div className="mt-2 rounded border border-[#E3E8EF] bg-[#F8FAFC] px-2.5 py-2">
        <p className="text-[12.5px] font-semibold text-[#192839]">Condition-Based Image Mapping</p>
        {d.conditions.length ? (
          <div className={`${GRID} mb-1 mt-1.5 text-[11.5px] font-semibold text-[#40566D]`} aria-hidden="true">
            <span>Device ID</span>
            <span>Sensor ID</span>
            <span>Operator</span>
            <span className="whitespace-nowrap">Condition Value</span>
            <span>Associated Image</span>
            <span />
          </div>
        ) : null}
        <div className="flex flex-col gap-1.5">
          {d.conditions.map((c, i) => (
            <div key={i} data-testid={`f4-condition-${id}-${i}`} className={GRID}>
              <SearchSelect testId={`f4-condition-dev-${id}-${i}`} label="Device ID" placeholder="Device" choices={devices} value={c.devID} onChange={(devID) => set(i, { devID, sensor: "" })} disabled={!options} />
              <SearchSelect testId={`f4-condition-sen-${id}-${i}`} label="Sensor ID" placeholder="Sensor" choices={sensorChoicesOf(options, c.devID)} value={c.sensor} onChange={(sensor) => set(i, { sensor })} disabled={!options || !c.devID} />
              <select aria-label="Operator" data-testid={`f4-condition-op-${id}-${i}`} value={c.operator} onChange={(e) => set(i, { operator: e.target.value as ImageCondition["operator"] })} className="w-full rounded border border-[#CFD3D8] bg-white px-1.5 py-1.5 text-[13px] outline-none focus:border-[#2F55D4]">
                {COMPARISONS.map((o) => (
                  <option key={o.id} value={o.id} title={o.name}>{o.label}</option>
                ))}
              </select>
              <input type="text" aria-label="Condition Value" data-testid={`f4-condition-value-${id}-${i}`} value={c.value} maxLength={40} placeholder="Value" onChange={(e) => set(i, { value: e.target.value })} className="w-full min-w-0 rounded border border-[#CFD3D8] bg-white px-2 py-1.5 text-[13px] outline-none focus:border-[#2F55D4]" />
              <ImagePick testId={`f4-condition-image-${id}-${i}`} api={api} element={id} image={c.image || null} label="Associated Image" small onPicked={(image) => set(i, { image })} onError={onError} />
              <button type="button" aria-label="Take this condition away" data-testid={`f4-condition-remove-${id}-${i}`} onClick={() => onChange((now) => ({ conditions: now.conditions.filter((_, n) => n !== i) }))} className="cursor-pointer rounded px-1.5 py-0.5 text-[13px] text-[#646465] hover:bg-[#ECEEF0]">✕</button>
            </div>
          ))}
        </div>
        {d.conditions.length < IMAGE_CONDITIONS_MAX ? (
          <button type="button" data-testid={`f4-condition-add-${id}`} disabled={!options} onClick={() => onChange((now) => ({ conditions: [...now.conditions, { devID: "", sensor: "", operator: "=", value: "", image: "" }] }))} className="mt-1.5 cursor-pointer rounded border border-dashed border-[#9DB0D8] bg-white px-2 py-0.5 text-[12px] font-semibold text-[#2F55D4] hover:bg-[#F3F6FD] disabled:cursor-not-allowed disabled:opacity-50">
            + Add condition
          </button>
        ) : null}
        {d.conditions.length ? <p className="mt-1.5 text-[11.5px] leading-snug text-[#646465]">The latest reading is compared with the value. The first condition that is met gives the image; with none, the Default Image is shown.</p> : null}
      </div>
    </div>
  );
}
