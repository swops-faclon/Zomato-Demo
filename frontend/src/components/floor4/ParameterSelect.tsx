"use client";

import type { ClusterParameter } from "@/services/dashboard/elementConfig";
import { usePlacedList } from "./usePlacedList";

/**
 * The parameters of the picked cluster, by their names in IOsense: one, several or all of them are ticked. `value` null: a
 * cluster that was saved before its parameters could be picked, which uses them all.
 */
export function ParameterSelect({ testId, choices, value, onChange, disabled, bad, reading }: { testId: string; choices: ClusterParameter[]; value: string[] | null; onChange: (next: string[]) => void; disabled?: boolean; bad?: boolean; /** The cluster is being read. */ reading?: boolean }) {
  const { at, open, close, button, list } = usePlacedList();
  const picked = value ?? choices.map((c) => c.name);
  // (A saved parameter the cluster no longer has stays in the list, so it can be taken away.)
  const gone = reading ? [] : picked.filter((name) => !choices.some((c) => c.name === name));
  const all = choices.length > 0 && choices.every((c) => picked.includes(c.name));
  const said = picked.length === 0 ? "Select Parameter" : picked.length === 1 ? picked[0] : all && !gone.length ? `All ${picked.length} parameters` : `${picked.length} parameters`;
  const tick = (name: string) => onChange(picked.includes(name) ? picked.filter((p) => p !== name) : [...choices.map((c) => c.name), ...gone].filter((p) => p === name || picked.includes(p)));
  const row = (name: string, hint: string, on: boolean, press: () => void, id: string) => (
    <button key={id} type="button" role="option" aria-selected={on} data-value={name} data-testid={id} onClick={press} className={`flex w-full cursor-pointer items-start gap-2 rounded px-2 py-1.5 text-left hover:bg-[#F3F4F5] ${on ? "bg-[#EEF2FF]" : ""}`}>
      <span aria-hidden="true" className={`mt-[2px] flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[3px] border text-[10px] leading-none ${on ? "border-[#2F55D4] bg-[#2F55D4] text-white" : "border-[#98A2B3] bg-white"}`}>{on ? "✓" : ""}</span>
      <span className="min-w-0">
        <span className="break-words text-[#2B2B2B]">{name}</span>
        {hint ? <span className="ml-1.5 text-[11px] text-[#98A2B3]">{hint}</span> : null}
      </span>
    </button>
  );
  return (
    <>
      <button
        ref={button}
        type="button"
        disabled={disabled}
        data-testid={testId}
        data-value={picked.join("|")}
        data-bad={bad || undefined}
        aria-haspopup="listbox"
        aria-expanded={!!at}
        aria-label={`Parameter: ${said}`}
        title={picked.join(", ") || undefined}
        onClick={() => (at ? close() : open(Math.min(320, 24 + (choices.length + 1) * 34), 280))}
        className={`flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-[#2F55D4]/30 disabled:cursor-not-allowed disabled:bg-[#F7F8F9] ${bad ? "border-[#B42318] bg-[#FFFBFA] text-[#B42318]" : `${at ? "border-[#2F55D4]" : "border-[#CFD3D8]"} bg-white ${picked.length ? "text-[#2B2B2B]" : "text-[#98A2B3]"}`}`}
      >
        <span className="min-w-0 truncate">{reading && !value?.length ? "Reading…" : said}</span>
        <span aria-hidden="true" className="shrink-0 text-[#646465]">▾</span>
      </button>
      {at ? (
        <div ref={list} data-testid={`${testId}-list`} role="listbox" aria-multiselectable="true" aria-label="Parameters of the cluster" style={{ left: at.left, top: at.top, width: at.width }} className="fixed z-[70] max-h-[320px] overflow-y-auto rounded-md border border-[#CFD3D8] bg-white p-2 text-[13px] shadow-xl">
          {choices.length > 1 ? row("All parameters", "", all, () => onChange(all ? [] : choices.map((c) => c.name)), `${testId}-all`) : null}
          {choices.map((c) => row(c.name, [`${c.devices} device${c.devices === 1 ? "" : "s"}`, ...c.units].join(", "), picked.includes(c.name), () => tick(c.name), `${testId}-option`))}
          {gone.map((name) => row(name, "no longer in this cluster", true, () => tick(name), `${testId}-gone`))}
        </div>
      ) : null}
    </>
  );
}
