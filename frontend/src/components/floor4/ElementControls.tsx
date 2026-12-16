"use client";

import { OPERATIONS, type ElementInput, type Operation } from "@/services/dashboard/elementConfig";
import { SearchSelect, type Choice } from "./SearchSelect";

/** An ON / OFF switch of the EDIT table. Its column says what it is for: the label is for a screen reader. */
export function Switch({ testId, label, checked, onChange, disabled, title }: { testId: string; label: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; title?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} title={title} data-testid={testId} disabled={disabled} onClick={() => onChange(!checked)} className={`relative block h-[18px] w-[32px] shrink-0 cursor-pointer rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#2F55D4]/40 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${checked ? "bg-[#2F55D4]" : "bg-[#C6CFDA]"}`}>
      <span aria-hidden="true" className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-[0_1px_1px_rgba(0,0,0,0.25)] transition-[left] ${checked ? "left-[16px]" : "left-[2px]"}`} />
    </button>
  );
}

export interface DeviceOptions {
  devices: { devID: string; devName: string; sensors: { sensorId: string; sensorName: string }[] }[];
}
export const deviceChoicesOf = (options: DeviceOptions | null): Choice[] =>
  (options?.devices ?? []).map((d) => ({ value: d.devID, label: d.devName === d.devID ? d.devID : d.devName, hint: d.devName === d.devID ? undefined : d.devID }));
export const sensorChoicesOf = (options: DeviceOptions | null, devID: string): Choice[] =>
  (options?.devices.find((d) => d.devID === devID)?.sensors ?? []).map((s) => ({ value: s.sensorId, label: s.sensorName === s.sensorId ? s.sensorId : s.sensorName, hint: s.sensorName === s.sensorId ? undefined : s.sensorId }));

/** The inputs of an area of a pop-up: one device and sensor each, added or taken away. */
export function InputRows({ testId, inputs, onChange, options, max }: { testId: string; inputs: ElementInput[]; onChange: (inputs: ElementInput[]) => void; options: DeviceOptions | null; max: number }) {
  const devices = deviceChoicesOf(options);
  const set = (i: number, change: Partial<ElementInput>) => onChange(inputs.map((x, j) => (j === i ? { ...x, ...change } : x)));
  return (
    <div data-testid={`${testId}-inputs`} data-count={inputs.length} className="flex flex-col gap-1.5">
      {inputs.map((x, i) => (
        <div key={i} data-testid={`${testId}-input-${i}`} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
          <SearchSelect look="table" testId={`${testId}-dev-${i}`} label="Device ID" placeholder="Select Device" choices={devices} value={x.devID} onChange={(devID) => set(i, { devID, sensor: "" })} disabled={!options} />
          <SearchSelect look="table" testId={`${testId}-sen-${i}`} label="Sensor ID" placeholder="Select Sensor" choices={sensorChoicesOf(options, x.devID)} value={x.sensor} onChange={(sensor) => set(i, { sensor })} disabled={!options || !x.devID} />
          <button type="button" aria-label="Take this input away" data-testid={`${testId}-remove-${i}`} onClick={() => onChange(inputs.filter((_, j) => j !== i))} className="cursor-pointer rounded px-1.5 py-0.5 text-[13px] text-[#646465] hover:bg-[#F3F4F5]">✕</button>
        </div>
      ))}
      {inputs.length < max ? (
        <button type="button" data-testid={`${testId}-add`} disabled={!options} onClick={() => onChange([...inputs, { devID: "", sensor: "" }])} className="self-start cursor-pointer rounded border border-dashed border-[#9DB0D8] bg-white px-2 py-0.5 text-[11.5px] font-semibold text-[#2F55D4] hover:bg-[#F3F6FD] disabled:cursor-not-allowed disabled:opacity-50">
          + Add input
        </button>
      ) : null}
    </div>
  );
}

/** The Operations block: how the inputs are worked out (Instantaneous, Average, Consumption, MIN, MAX). */
export function OperationsBlock({ testId, value, onChange, children }: { testId: string; value: Operation; onChange: (op: Operation) => void; children?: React.ReactNode }) {
  const chosen = OPERATIONS.find((o) => o.id === value) ?? OPERATIONS[0];
  return (
    <div data-testid={testId} data-operation={value} className="mt-1.5 rounded border border-[#E3E8EF] bg-[#F8FAFC] px-2 py-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11.5px] font-semibold text-[#40566D]">Operations</span>
        <div role="radiogroup" aria-label="Operation" className="flex flex-wrap gap-1">
          {OPERATIONS.map((o) => (
            <button key={o.id} type="button" role="radio" aria-checked={value === o.id} title={o.hint} data-testid={`${testId}-${o.id}`} onClick={() => onChange(o.id)} className={`cursor-pointer rounded px-2 py-0.5 text-[11.5px] font-semibold ${value === o.id ? "bg-[#2F55D4] text-white" : "border border-[#CFD3D8] bg-white text-[#40566D] hover:bg-[#F3F4F5]"}`}>
              {o.label}
            </button>
          ))}
        </div>
        {children}
      </div>
      <p className="mt-1 text-[11px] leading-snug text-[#646465]">{chosen.hint}</p>
    </div>
  );
}
