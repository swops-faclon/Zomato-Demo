import type { ReactNode } from "react";
import { formatNumber } from "./format";

/** Small pieces shared by the pop-up dashboards of the AHUs and the CSU. */

/** Shown for a parameter that has no device or sensor mapped to it yet. */
export const NOT_MAPPED = "—";
/** Shown for a mapped parameter whose reading is missing or not valid. */
export const NO_READING = "--";

export const usable = (value: number | null | undefined): value is number => value !== null && value !== undefined && Number.isFinite(value);
/** "22.90 °C", or "--" without a reading. */
export const temperature = (value: number | null): string => (usable(value) ? `${formatNumber(value, 2)} °C` : NO_READING);
/** A whole number or one decimal, as the reading needs: "20", "2.1". */
export const upToOne = (value: number) => value.toLocaleString("en-IN", { maximumFractionDigits: 1 });
export const titleCase = (text: string) => text[0] + text.slice(1).toLowerCase();

export const STATE_COLOR: Record<string, string> = { Clean: "#3BA7D9", Dirty: "#C2410C", Close: "#B42318", Open: "#0A8A26" };

/** A state shown as a small coloured label. */
export function StateBadge({ text, color }: { text: string; color: string }) {
  return (
    <span className="rounded-[3px] px-1.5 py-[3px] text-[12px] font-semibold leading-none text-white" style={{ background: color }}>
      {text}
    </span>
  );
}

/** The fan mark beside the title. Running: red and turning. Stopped or unknown: grey and still. */
export function FanMark({ running, hub }: { running: boolean; hub: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      data-testid="ahu-fan-mark"
      data-running={running}
      className={`h-10 w-10 shrink-0 ${running ? "ahu-fan-run text-[#EF4444]" : "text-[#9AA1AB]"}`}
      style={{ transformOrigin: "50% 50%" }}
      fill="currentColor"
    >
      {[0, 90, 180, 270].map((a) => (
        <path key={a} transform={`rotate(${a} 16 16)`} d="M16 15c-1-4 0-8 3-11 4-1 7 2 7 5-1 4-5 6-10 6z" />
      ))}
      <circle cx="16" cy="16" r="3" fill={hub} stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

/** One row of a list: a parameter and, at the right, its value. */
export function Row({ name, children, testId }: { name: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="flex min-h-[48px] items-center justify-between gap-4 border-t border-[#EFEFEF] px-3.5 text-[15px] first:border-t-0">
      <span className="text-[#2B2B2B]">{name}</span>
      <span className="flex shrink-0 items-center font-semibold text-[#2B2B2B]">{children}</span>
    </div>
  );
}

/** The ON / OFF image of a run status, or the words for no reading. */
export function RunBadge({ status, live, title, unknown = "Unavailable" }: { status: "on" | "off" | null; live: boolean; title?: string; unknown?: string }) {
  if (!status) return <span className="font-normal text-[#9AA1AB]">{live ? unknown : NOT_MAPPED}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied
    <img src={`/dashboard/unit-${status}.svg`} alt={status.toUpperCase()} title={title} width={status === "on" ? 27 : 32} height={16} className="h-[18px] w-auto" />
  );
}
