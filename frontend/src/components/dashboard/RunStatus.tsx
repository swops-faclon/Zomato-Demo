import type { RunStatusItem } from "@/services/dashboard/types";
import { runSlug } from "@/services/dashboard/runStatus";
import { formatNumber } from "./format";

/**
 * ON / OFF of AHU ST-1, AHU ST-3 and the CSU: for each, its name, the reading
 * of its own run-status sensor, and the ON or OFF image. A reading that is
 * neither 1 nor 0 claims neither: it says "Unavailable". Signed out, only the
 * names are shown.
 */
export function RunStatus({ items, live }: { items: RunStatusItem[]; live: boolean }) {
  return (
    <div data-testid="run-status" className="flex min-w-0 flex-wrap items-center gap-2">
      {items.map((item) => (
        <div
          key={item.label}
          data-testid={`run-status-${runSlug(item.label)}`}
          data-device={item.devID}
          data-sensor={item.sensor}
          data-value={item.value ?? ""}
          data-status={item.status ?? "unavailable"}
          title={`${item.label}: ${item.devID} / ${item.sensor}${item.time ? `, read ${new Date(item.time).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}` : ""}`}
          className="flex h-[1.5rem] items-center gap-1.5 rounded border border-[#E5E5E5] bg-white px-2 text-[13px] leading-none"
        >
          <span
            aria-hidden="true"
            className="h-[0.5rem] w-[0.5rem] shrink-0 rounded-full"
            style={{ background: item.status === "on" ? "#0A8A26" : "#9AA1AB" }}
          />
          <span className="whitespace-nowrap text-[#646465]">{item.label}</span>
          {!live ? null : item.status ? (
            <>
              <span className="font-semibold text-[#2B2B2B]">{formatNumber(item.value, 0)}</span>
              {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied */}
              <img
                src={`/dashboard/unit-${item.status}.svg`}
                alt={item.status.toUpperCase()}
                width={item.status === "on" ? 27 : 32}
                height={16}
                className="h-[1.05em] w-auto shrink-0"
              />
            </>
          ) : (
            <span className="font-semibold text-[#646465]">Unavailable</span>
          )}
        </div>
      ))}
    </div>
  );
}
