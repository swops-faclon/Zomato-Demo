"use client";

import { useEffect, useState } from "react";
import { formatNumber } from "@/components/dashboard/format";
import type { TimeSelection } from "@/components/dashboard/TimePicker";
import { OUTPUT_OPERATORS, PARAMETER_OPERATORS, type ClusterOutputs, type Operation, type OwnPreset, type ParameterOperator } from "@/services/dashboard/elementConfig";
import { describePeriod, presetLabel, presetPeriod, siteParts } from "@/services/dashboard/period";

/** The time an element reads over: the one picked on the page (Connect to Global Time Picker), or its own. */
export type OutputsTime = { global: true; selection: TimeSelection } | { global: false; period: OwnPreset };

const two = (n: number) => String(n).padStart(2, "0");
const when = (iso: string) => {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  const { year, month, day, hour, minute } = siteParts(time);
  return `${two(day)}/${two(month + 1)}/${year} ${two(hour)}:${two(minute)}`;
};
const shown = (value: number | null, unit: string) => (value === null ? "No reading" : `${formatNumber(value, 2)}${unit ? ` ${unit}` : ""}`);

type Answer = { key: string; data: ClusterOutputs } | { key: string; why: string };

/**
 * What the picked cluster and operators give now: the output of each reading of the cluster, and the final
 * one. Worked out by the server as the element's own card is, when it is asked for; it is read again when a pick changes.
 */
export function ClusterOutputsBox({ id, element, api, clusterID, parameter, operation, time, startOpen }: { id: string; element: string; api: string; clusterID: string; parameter: ParameterOperator; operation: Operation; time: OutputsTime; /** The picks were just made: their outputs are shown at once. */ startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [again, setAgain] = useState(0);
  const custom = time.global && time.selection.preset === "custom" ? time.selection.period : null;
  const preset = time.global ? time.selection.preset : time.period;
  const query = new URLSearchParams([["element", element], ["cluster", clusterID], ["parameter", parameter], ["operator", operation]]).toString();
  const key = `${again} ${query} ${time.global} ${preset} ${custom ? `${custom.startTime}/${custom.endTime}` : ""}`;
  const [start, end] = [custom?.startTime, custom?.endTime];
  const { global } = time;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    // Picks that follow each other quickly are read once.
    const wait = setTimeout(async () => {
      const period = start !== undefined && end !== undefined ? { startTime: start, endTime: end } : preset === "custom" ? null : presetPeriod(preset, Date.now());
      const span = global && period ? `&start=${period.startTime}&end=${period.endTime}` : `&period=${preset}`;
      try {
        const res = await fetch(`${api}/cluster-outputs?${query}${span}`, { cache: "no-store", signal: controller.signal });
        const json = await res.json().catch(() => null);
        setAnswer(res.ok && json?.success ? { key, data: json.data as ClusterOutputs } : { key, why: json?.error || "The outputs could not be read." });
      } catch {
        if (!controller.signal.aborted) setAnswer({ key, why: "The outputs could not be read." });
      }
    }, 350);
    return () => {
      clearTimeout(wait);
      controller.abort();
    };
  }, [open, api, query, key, global, preset, start, end]);

  const now = answer?.key === key ? answer : null;
  const data = now && "data" in now ? now.data : null;
  const [first, then] = [PARAMETER_OPERATORS.find((o) => o.id === parameter)?.label, OUTPUT_OPERATORS.find((o) => o.id === operation)?.label];
  // One parameter in the whole cluster: the devices' names say enough.
  const single = new Set(data?.each.map((o) => o.parameter)).size === 1;
  return (
    <div data-testid={`f4-outputs-${id}`} data-state={!open ? "closed" : data ? "ready" : now ? "failed" : "reading"} className="mt-2 rounded-md border border-[#DFE5EE] bg-[#F8FAFC] text-[12px]">
      <button type="button" data-testid={`f4-outputs-open-${id}`} aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-left font-semibold text-[#2F55D4] outline-none focus-visible:ring-2 focus-visible:ring-[#2F55D4]/30">
        <span>{open ? "Hide outputs" : "Show outputs"}</span>
        <span className="font-normal text-[#646465]">{preset === "custom" && custom ? describePeriod(custom) : presetLabel(preset)}{global ? " · Global Time Picker" : ""}</span>
      </button>
      {!open ? null : data ? (
        <div className="border-t border-[#E3E8EF] px-2.5 py-2">
          <p className="mb-1 font-semibold text-[#40566D]">Individual parameter outputs ({first})</p>
          <ul data-testid={`f4-outputs-each-${id}`} className="max-h-[168px] overflow-y-auto pr-1">
            {data.each.map((o, i) => (
              <li key={i} data-value={o.value ?? ""} className="flex items-baseline justify-between gap-3 border-t border-[#EEF0F2] py-1 first:border-t-0">
                <span className="min-w-0 break-words text-[#2B2B2B]">{o.device}{single ? "" : ` · ${o.parameter}`}</span>
                <span className="shrink-0 whitespace-nowrap text-right tabular-nums">
                  <span className={o.value === null ? "text-[#646465]" : "font-semibold text-[#192839]"}>{shown(o.value, data.unit)}</span>
                  {o.time ? <small className="ml-1.5 text-[11px] text-[#646465]">{when(o.time)}</small> : null}
                </span>
              </li>
            ))}
          </ul>
          <div data-testid={`f4-outputs-final-${id}`} data-value={data.final.value ?? ""} data-unit={data.unit} data-period={`${data.period.startTime}/${data.period.endTime}`} className="mt-1.5 flex items-baseline justify-between gap-3 border-t border-[#CFD9E8] pt-1.5">
            <span className="font-semibold text-[#40566D]">Final calculated output ({then})</span>
            <span className="shrink-0 whitespace-nowrap text-right tabular-nums">
              <strong className="text-[13.5px] text-[#192839]">{data.final.value === null ? "None" : shown(data.final.value, data.unit)}</strong>
              {data.final.time ? <small className="ml-1.5 text-[11px] text-[#646465]">{when(data.final.time)}</small> : null}
            </span>
          </div>
          {data.final.note ? <p data-testid={`f4-outputs-note-${id}`} className="mt-1 text-[11.5px] leading-snug text-[#646465]">{data.final.note}</p> : null}
        </div>
      ) : now && "why" in now ? (
        <p role="alert" className="border-t border-[#E3E8EF] px-2.5 py-2 text-[#B42318]">
          {now.why}{" "}
          <button type="button" onClick={() => setAgain((n) => n + 1)} className="cursor-pointer font-semibold text-[#2F55D4] underline">Try again</button>
        </p>
      ) : (
        <p role="status" className="border-t border-[#E3E8EF] px-2.5 py-2 text-[#646465]">Reading the outputs from IOsense…</p>
      )}
    </div>
  );
}
