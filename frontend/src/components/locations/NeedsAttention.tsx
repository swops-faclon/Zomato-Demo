"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon, PLUS, Warn } from "./locationIcons";
import type { AttentionItem } from "./locationsModel";

type Filter = "all" | AttentionItem["kind"];

/**
 * What to fix before every floor is live, worked out from the locations: floors whose dashboard has no device,
 * locations with no floor and floors with no dashboard, each with the button that goes there.
 */
export function NeedsAttention({ items }: { items: AttentionItem[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const count = (kind: Filter) => (kind === "all" ? items.length : items.filter((i) => i.kind === kind).length);
  const shown = filter === "all" ? items : items.filter((i) => i.kind === filter);
  const chips: [Filter, string][] = [["all", "All"], ["device", "Devices"], ["dashboard", "Dashboards"]];

  return (
    <section data-testid="locations-attention" aria-labelledby="attention-title" className="loc-box flex min-w-0 flex-col px-5 pb-3 pt-5 sm:px-[22px]">
      <h2 id="attention-title" className="flex items-center gap-2.5 text-[17px] font-bold">
        Needs attention
        {items.length ? (
          <span data-testid="attention-count" className="rounded-full bg-[#fbb315] px-2 py-px text-[12px] font-bold text-[#1B1400]">
            {items.length}
          </span>
        ) : null}
      </h2>
      <p className="mt-0.5 text-[12.5px] text-[#95A3BB]">What to fix before every floor is live.</p>
      {items.length ? (
        <>
          <div role="group" aria-label="Show" className="mb-1.5 mt-3.5 flex flex-wrap gap-1.5">
            {chips.map(([kind, text]) => (
              <button
                key={kind}
                type="button"
                data-testid={`attention-filter-${kind}`}
                aria-pressed={filter === kind}
                disabled={!count(kind)}
                onClick={() => setFilter(kind)}
                className={`h-7 cursor-pointer rounded-full border px-3 text-[12px] font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${filter === kind ? "border-[#6D8BFF]/50 bg-[rgba(109,139,255,.16)] text-[#C7D3FF]" : "border-[#1D2942] text-[#95A3BB] hover:text-[#E8EDF7]"}`}
              >
                {text} {count(kind)}
              </button>
            ))}
          </div>
          <ul className="flex max-h-[360px] min-h-0 flex-col overflow-y-auto pr-1 [scrollbar-width:thin]">
            {shown.map((item) => (
              <li key={item.id} data-testid="attention-item" data-kind={item.kind} data-location={item.location} className="flex items-center gap-3 border-t border-[#18223A] py-3 first:border-t-0">
                {item.kind === "device" ? (
                  <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[11px] bg-[rgba(251,179,21,.13)] text-[#fbb315]">
                    <Warn size={16} />
                  </span>
                ) : (
                  <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[11px] bg-[rgba(109,139,255,.14)] text-[#A9BAFF]">
                    <Icon size={16} width={2.4}>{PLUS}</Icon>
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <b className="block text-[13.5px] leading-snug">{item.title}</b>
                  <span className="block text-[12px] text-[#95A3BB]">{item.note}</span>
                </div>
                {item.action ? (
                  <Link href={item.action.href} prefetch={false} data-testid="attention-action" className="inline-flex h-[34px] shrink-0 items-center whitespace-nowrap rounded-[9px] border border-[#1D2942] bg-[#0C1323] px-3 text-[12.5px] font-semibold text-[#C7D3FF] hover:border-[#6D8BFF]/50 hover:text-white">
                    {item.action.label}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div data-testid="attention-none" className="mt-4 flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#1D2942] px-4 py-10 text-center text-[13px] text-[#95A3BB]">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-[rgba(10,172,35,.15)] text-[18px] text-[#53c556]" aria-hidden>
            ✓
          </span>
          Nothing to fix: every floor with a dashboard has devices.
        </div>
      )}
    </section>
  );
}
