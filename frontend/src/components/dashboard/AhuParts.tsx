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

/** A card of the pop-up's side column or right column, with a small title. */
export function Panel({ title, children, testId, device, className = "" }: { title: ReactNode; children: ReactNode; testId?: string; device?: string; className?: string }) {
  return (
    <section data-testid={testId} data-device={device} className={`shrink-0 rounded-[8px] border border-[#E3E7EC] bg-white ${className}`}>
      <h3 className="px-[16px] pb-[8px] pt-[12px] text-[11px] font-bold uppercase tracking-[0.08em] text-[#667085]">{title}</h3>
      {children}
    </section>
  );
}

/** One line of a panel: a name and, at the right, its value. */
export function Fact({ name, children, testId }: { name: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="flex min-h-[40px] items-center justify-between gap-[12px] border-t border-[#F0F2F5] px-[16px] py-[6px] text-[14px]">
      <span className="text-[#1F2933]">{name}</span>
      <span className="flex shrink-0 items-center font-bold text-[#1F2933]">{children}</span>
    </div>
  );
}

export type Tone = "good" | "warn" | "bad" | "neutral";
const TONE: Record<Tone, string> = {
  good: "bg-[#E7F6EC] text-[#067647]",
  warn: "bg-[#FEF0C7] text-[#B54708]",
  bad: "bg-[#FEE4E2] text-[#B42318]",
  neutral: "bg-[#EEF0F3] text-[#475467]",
};
export const TONE_TEXT: Record<Tone, string> = { good: "text-[#067647]", warn: "text-[#B54708]", bad: "text-[#B42318]", neutral: "text-[#475467]" };
export const TONE_FILL: Record<Tone, string> = { good: "#12B76A", warn: "#F79009", bad: "#F04438", neutral: "#98A2B3" };

/** A quiet state label: green only for good, amber or red only for a problem, grey for a neutral state. */
export function Chip({ text, tone }: { text: string; tone: Tone }) {
  return <span data-tone={tone} className={`rounded-[4px] px-[8px] py-[3px] text-[11px] font-bold leading-none tracking-[0.03em] ${TONE[tone]}`}>{text}</span>;
}

/**
 * A value tag of the process view: a small box over a part of the picture,
 * joined to it by a line. x is the part's place across the picture (0 to 1000).
 */
export function ValueTag({ x, label, children }: { x: number; label: string; children: ReactNode }) {
  return (
    <div className="absolute top-0 flex -translate-x-1/2 flex-col items-center" style={{ left: `${x / 10}%` }}>
      <div className="min-w-[96px] whitespace-nowrap rounded-[6px] border border-[#D0D5DD] bg-white px-[10px] py-[5px]">
        <p className="text-[10px] font-bold uppercase tracking-[0.04em] text-[#667085]">{label}</p>
        <div className="flex min-h-[22px] items-center gap-[6px] text-[15px] font-bold text-[#1F2933]">{children}</div>
      </div>
      <span className="block h-[22px] w-px bg-[#98A2B3]" />
    </div>
  );
}

/** The name of a part, under the picture. */
export function PartName({ x, children }: { x: number; children: ReactNode }) {
  return (
    <span className="absolute bottom-0 -translate-x-1/2 whitespace-nowrap text-[11px] text-[#667085]" style={{ left: `${x / 10}%` }}>
      {children}
    </span>
  );
}

/** A coloured dot before a state word. */
export function Dot({ tone }: { tone: Tone }) {
  return <span className="block h-[9px] w-[9px] shrink-0 rounded-full" style={{ background: TONE_FILL[tone] }} />;
}
