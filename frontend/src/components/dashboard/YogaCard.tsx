"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { YogaLocation, YogaPurifier } from "@/services/dashboard/types";
import { formatNumber } from "./format";
import { Panel } from "./Panel";

function Badge({ state }: { state: "on" | "off" }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied
    <img
      src={`/dashboard/unit-${state}.svg`}
      alt={state.toUpperCase()}
      width={state === "on" ? 27 : 32}
      height={16}
      className="h-[1.15em] w-auto shrink-0"
    />
  );
}

const LIST_WIDTH = 300;

/**
 * An info icon that opens the list of a location's purifiers: each one's
 * name, latest reading and ON / OFF badge. The list is drawn over the page,
 * above the icon, so the card around it does not cut it off.
 */
function PurifierInfo({ testId, label, purifiers, empty }: { testId: string; label: string; purifiers: YogaPurifier[]; empty: string }) {
  const [at, setAt] = useState<{ left: number; bottom: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!button.current?.contains(target) && !list.current?.contains(target)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
    };
  }, [at]);

  const toggle = () => {
    if (at) return setAt(null);
    const box = button.current!.getBoundingClientRect();
    setAt({
      left: Math.max(8, Math.min(box.left - 40, window.innerWidth - LIST_WIDTH - 8)),
      bottom: window.innerHeight - box.top + 8,
    });
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={at !== null}
        data-testid={testId}
        onClick={toggle}
        className="flex shrink-0 cursor-pointer items-center justify-center rounded-full outline-none hover:bg-[#ECEEF0] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied */}
        <img src="/dashboard/info.svg" alt="" width={16} height={16} className="h-[1.1em] w-[1.1em]" />
      </button>
      {at
        ? createPortal(
            <div
              ref={list}
              role="dialog"
              aria-label={label}
              data-testid={`${testId}-list`}
              className="fixed z-50 max-h-[70vh] overflow-y-auto rounded-lg bg-white py-1.5 text-[#2B2B2B] shadow-[0_8px_28px_rgba(16,24,40,0.24)]"
              style={{ left: at.left, bottom: at.bottom, width: LIST_WIDTH }}
            >
              {purifiers.length === 0 ? <p className="px-4 py-3 text-[13px] text-[#646465]">{empty}</p> : null}
              {purifiers.map((p) => (
                <div
                  key={p.sensor}
                  data-testid={`${testId}-${p.sensor}`}
                  data-status={p.status ?? "unavailable"}
                  data-value={p.value ?? ""}
                  className="flex items-center justify-between gap-3 px-4 py-2.5"
                >
                  <span className="min-w-0 text-[13px] leading-snug text-[#3A3A3A]">{p.name}</span>
                  <span className="flex shrink-0 items-center gap-2 text-[14px]">
                    {p.status ? (
                      <>
                        <span className="font-semibold text-[#2B2B2B]">
                          {formatNumber(p.value, 0)} {p.unit}
                        </span>
                        <Badge state={p.status} />
                      </>
                    ) : (
                      // No usable reading: neither ON nor OFF is claimed.
                      <span className="rounded bg-[#F3F4F5] px-2 py-1 text-[12px] font-semibold leading-none text-[#646465]">Unavailable</span>
                    )}
                  </span>
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/** The yoga air purifiers at each location: how many there are, and how many are on and off. */
export function YogaCard({ locations }: { locations: YogaLocation[] }) {
  return (
    <Panel title="YOGA (Air Purifier) Devices" testId="yoga-card" className="lg:flex-[491]">
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
        {locations.map((location) => {
          const slug = location.label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
          const rows = [
            {
              key: "total",
              value: location.total,
              name: <span className="text-[#646465]">Total</span>,
              info: { label: `${location.label}: every air purifier`, purifiers: location.purifiers, empty: "No readings to show." },
            },
            { key: "on", value: location.on, name: <Badge state="on" />, info: null },
            {
              key: "off",
              value: location.off,
              name: <Badge state="off" />,
              info: {
                label: `${location.label}: air purifiers that are off`,
                purifiers: location.purifiers.filter((p) => p.status === "off"),
                empty: "No air purifier is off.",
              },
            },
          ];
          return (
            <div key={location.label} className="flex min-h-0 min-w-0 flex-col">
              <p className="mb-2 shrink-0 text-[14px] leading-none text-[#2B2B2B]">{location.label}</p>
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded border border-[#E5E5E5] text-[14px]">
                {rows.map((row, i) => (
                  <div
                    key={row.key}
                    data-testid={`yoga-${slug}-${row.key}`}
                    data-value={row.value ?? ""}
                    className={`flex min-h-[1.5rem] flex-1 items-center justify-between gap-2 px-2 ${i ? "border-t border-[#E5E5E5]" : ""}`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {row.name}
                      {row.info ? <PurifierInfo testId={`yoga-${slug}-${row.key}-info`} {...row.info} /> : null}
                    </span>
                    {/* With a reading missing, the ON and OFF counts are withheld, not guessed. */}
                    {location.missing > 0 && row.key !== "total" ? (
                      <span className="truncate font-semibold text-[#646465]" title={`${location.missing} of ${location.total} purifiers have no reading`}>
                        N/A
                      </span>
                    ) : (
                      <span className="truncate font-semibold text-[#2B2B2B]">{formatNumber(row.value, 0)}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
