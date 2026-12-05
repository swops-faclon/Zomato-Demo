import type { ReactNode } from "react";

interface PanelProps {
  title?: string;
  className?: string;
  testId?: string;
  /** Shown at the right of the title, on the same line. */
  aside?: ReactNode;
  children: ReactNode;
}

/** White dashboard card with the thin grey outline of the design. */
export function Panel({ title, className = "", testId, aside, children }: PanelProps) {
  return (
    <section
      data-testid={testId}
      className={`flex min-h-0 min-w-0 flex-col rounded border border-[#D2D2D2] bg-white p-3 ${className}`}
    >
      {title && aside ? (
        <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 className="text-[14px] font-semibold leading-none text-[#2B2B2B]">{title}</h2>
          {aside}
        </div>
      ) : title ? (
        <h2 className="mb-3 shrink-0 text-[14px] font-semibold leading-none text-[#2B2B2B]">
          {title}
        </h2>
      ) : null}
      {children}
    </section>
  );
}

/** Light grey box with a centred label and, under it, a value. */
export function Pill({ label, value, tone = "neutral" }: { label: string; value?: string | null; tone?: string }) {
  const toneClass =
    tone === "good"
      ? "text-[#0A8A26]"
      : tone === "bad"
        ? "text-[#D92D20]"
        : tone === "warn"
          ? "text-[#B07703]"
          : "text-[#2B2B2B]";
  return (
    <div className="flex min-h-[2.1875rem] min-w-0 flex-1 items-center justify-center gap-2 rounded bg-[#F3F4F5] max-lg:basis-[calc(50%-0.375rem)] px-2 py-1 text-[14px] leading-tight">
      <span className="truncate text-[#646465]">{label}</span>
      {value ? <span className={`shrink-0 font-semibold ${toneClass}`}>{value}</span> : null}
    </div>
  );
}
