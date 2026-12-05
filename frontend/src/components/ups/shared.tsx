"use client";

import { onRefresh } from "@/components/dashboard/refresh";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { AhuTrend } from "@/services/dashboard/ahu";
import type { Period } from "@/services/dashboard/period";
import type { UpsDetail } from "@/services/dashboard/ups";
import { RunBadge } from "../dashboard/AhuParts";

export const REFRESH_MS = 60_000;

/** The three phases: the key of their chart line, their letter and their colour. */
export const PHASES = [
  { key: "r", name: "R", color: "#EF4444" },
  { key: "y", name: "Y", color: "#EAAA08" },
  { key: "b", name: "B", color: "#4F46E5" },
];

export async function fetchUpsDetail(unit: string, signal: AbortSignal): Promise<UpsDetail> {
  const res = await fetch(`/api/ups?${new URLSearchParams({ unit })}`, { cache: "no-store", signal });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the UPS");
  return json.data as UpsDetail;
}

export async function fetchUpsTrend(unit: string, metric: string, period: Period, signal: AbortSignal): Promise<AhuTrend> {
  const res = await fetch(`/api/ahu-trend?${new URLSearchParams({ unit, metric, start: String(period.startTime), end: String(period.endTime) })}`, { cache: "no-store", signal });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the trend");
  return json.data as AhuTrend;
}

/** The latest readings of a UPS page: what the server sent, then IOsense again every minute. */
export function useUpsDetail(initialData: UpsDetail, live: boolean): { data: UpsDetail; failed: string } {
  const [data, setData] = useState(initialData);
  const [failed, setFailed] = useState("");
  const { id } = initialData;
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const load = () => {
      fetchUpsDetail(id, controller.signal)
        .then((next) => {
          setData(next);
          setFailed("");
        })
        .catch((e) => {
          if (!controller.signal.aborted) setFailed((e as Error)?.message || "Could not read the UPS");
        });
    };
    const timer = setInterval(load, REFRESH_MS);
    // Also when the page's refresh button is pressed.
    const off = onRefresh(load);
    return () => {
      controller.abort();
      clearInterval(timer);
      off();
    };
  }, [live, id]);
  return { data, failed };
}

/** Five round steps that hold every point of a chart's lines (of the lines named by keys, when given). */
export function sharedTicks(points: AhuTrend["points"], keys?: string[]): number[] | undefined {
  const values = points.flatMap((p) => (keys ? keys.map((key) => p.values[key]) : Object.values(p.values))).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!values.length) return undefined;
  const low = Math.floor(Math.min(...values));
  const step = Math.max(1, Math.ceil((Math.ceil(Math.max(...values)) - low) / 4));
  return [0, 1, 2, 3, 4].map((i) => low + i * step);
}

const clock = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "";

/** Top bar of a UPS page: Back to the main dashboard, the unit's name and ON / OFF. */
export function UpsHeader({ data, live }: { data: UpsDetail; live: boolean }) {
  return (
    <header className="flex flex-wrap items-center gap-x-[16px] gap-y-[8px] rounded-[8px] bg-white px-[16px] py-[10px]">
      <Link
        href="/"
        prefetch={false}
        data-testid="ups-back"
        aria-label="Back to the main dashboard"
        className="flex h-[36px] shrink-0 items-center gap-[8px] rounded-[6px] border border-[#D0D5DD] px-[12px] text-[14px] font-semibold text-[#1F2933] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" className="h-[14px] w-[14px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9.5 3.5 5 8l4.5 4.5" />
        </svg>
        Back
      </Link>
      <div className="min-w-0">
        <div className="flex items-center gap-[10px]">
          <h1 data-testid="ups-title" className="truncate text-[20px] font-semibold leading-tight">{data.label}</h1>
          <span data-testid="ups-status" title={live ? `${data.devID} / ${data.network.sensor}: ${data.network.value ?? "no reading"}` : undefined} className="flex items-center">
            <RunBadge status={live ? data.status : null} live={live} />
          </span>
        </div>
        <p className="mt-[2px] text-[12px] text-[#667085]">
          UPS Room · 5th Floor{live && data.time ? ` · Updated ${clock(data.time)}` : ""}
        </p>
      </div>
      <span className="flex-1" />
      {live ? null : (
        <p role="status" data-testid="ups-signed-out" className="text-[13px] text-[#667085]">Not signed in to IOsense: no values are shown.</p>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
      <img src="/dashboard/eternal-logo.png" alt="eternal" width={2678} height={880} className="h-[40px] w-auto shrink-0 mix-blend-multiply" />
    </header>
  );
}
