import { pressable } from "./pressable";
import { describePeriod, type Period } from "@/services/dashboard/period";
import { ElementPicture } from "./ElementPicture";
import { ICONS, type IconName } from "./icons";

const RED = "#D92D20";
const GREEN = "#00A251";

const kwh = (value: number) =>
  value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Change {
  direction: "up" | "down" | "same";
  /** Absolute difference in kWh. */
  difference: number;
  /** Absolute change in percent; null when the earlier period has no consumption to divide by. */
  percent: number | null;
}

/** ((current − previous) / previous) × 100, safe when the earlier value is missing or zero. */
export function consumptionChange(current: number | null, previous: number | null): Change | null {
  if (current === null || previous === null) return null;
  const difference = current - previous;
  // Compare what is shown (two decimals), so a rounding-sized difference counts as no change.
  const shown = Math.round(difference * 100) / 100;
  const direction = shown > 0 ? "up" : shown < 0 ? "down" : "same";
  const percent = previous > 0 ? Math.abs((difference / previous) * 100) : null;
  return { direction, difference: Math.abs(difference), percent };
}

export function Arrow({ direction }: { direction: "up" | "down" }) {
  return (
    <svg viewBox="0 0 16 16" className="h-[14px] w-[14px] shrink-0" aria-hidden="true">
      <path
        d={direction === "up" ? "M8 13V3M3.5 7.5 8 3l4.5 4.5" : "M8 3v10M3.5 8.5 8 13l4.5-4.5"}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface ComparisonCardProps {
  /** Test id of the card; `name` prefixes the ids of its three lines. */
  testId: string;
  name: string;
  title: string;
  unit: string;
  current: number | null;
  previous: number | null;
  /** Name and dates of the earlier period. */
  previousLabel: string;
  previousPeriod: Period;
  /** The period picked in the global time picker. */
  period: Period;
  /** "loading" while a newly picked range is being read; "signedOut" shows the empty layout. */
  state: "ready" | "loading" | "signedOut";
  icon: IconName;
  iconColor: string;
  glow: string;
  /** The line of the earlier period is left empty (a floor whose card has no earlier figure to show). */
  hidePrevious?: boolean;
  /** Image mode of the card (another floor's EDIT): its image in place of the figures. */
  image?: string | null;
  /** Why there is no figure, as a tooltip. */
  note?: string;
  /** A press on the card opens something (another floor's trend pop-up); left out, the card opens nothing. */
  onOpen?: () => void;
}

/**
 * A headline figure of the floor (an IOsense cluster) for the period of the
 * global time picker, the same figure for the earlier period, and the change
 * between them. Used for Total Consumption, Peak Demand and Average Temperature.
 */
export function ComparisonCard({
  testId,
  name,
  title,
  unit,
  current,
  previous,
  previousLabel,
  previousPeriod,
  period,
  state,
  icon,
  iconColor,
  glow,
  hidePrevious = false,
  image,
  note,
  onOpen,
}: ComparisonCardProps) {
  const { origin, size, d } = ICONS[icon];
  const change = consumptionChange(current, previous);
  const color = change?.direction === "up" ? RED : change?.direction === "down" ? GREEN : "#646465";
  const words = change?.direction === "up" ? "Increase" : change?.direction === "down" ? "Decrease" : "No change";

  return (
    <div
      data-testid={testId}
      data-current={current ?? ""}
      data-previous={previous ?? ""}
      data-change={change?.direction ?? ""}
      data-state={state}
      {...pressable(onOpen, `${title}: view trend`)}
      className="flex min-w-0 items-stretch justify-between gap-3 rounded border border-[#D2D2D2] px-5 py-3"
      style={{ cursor: onOpen ? "pointer" : undefined, background: `linear-gradient(120deg, #ffffff 66%, ${glow} 100%)` }}
    >
      <div className="flex min-w-0 flex-col justify-between">
        <p className="truncate text-[14px] leading-none text-[#646465]">{title}</p>
        <ElementPicture image={image} label={title} className="mt-2 max-h-24 min-h-0 flex-1 self-start object-left">
        <p
          data-testid={`${name}-current`}
          title={`${title}, ${describePeriod(period)}${current === null && note ? `: ${note}` : ""}`}
          className="truncate text-[24px] font-semibold leading-none text-[#2B2B2B]"
        >
          {state === "signedOut"
            ? ""
            : state === "loading"
              ? "Loading…"
              : current === null
                ? "No data"
                : `${kwh(current)} ${unit}`}
        </p>
        <p
          data-testid={`${name}-previous`}
          title={`${previousLabel}: ${describePeriod(previousPeriod)}`}
          className="truncate text-[14px] leading-none text-[#646465]"
        >
          {state !== "ready" || hidePrevious
            ? ""
            : `${previousLabel} (${previous === null ? "no data" : `${kwh(previous)} ${unit}`})`}
        </p>
        <p
          data-testid={`${name}-change`}
          className="flex items-center gap-1 truncate text-[13px] leading-none"
          style={{ color }}
        >
          {change ? (
            <>
              {change.direction === "same" ? <span aria-hidden="true">–</span> : <Arrow direction={change.direction} />}
              <span className="sr-only">{words}:</span>
              <span>
                {change.direction === "same"
                  ? "0.00 (0.00 %)"
                  : `${kwh(change.difference)}${change.percent === null ? "" : ` (${change.percent.toFixed(2)} %)`}`}
              </span>
            </>
          ) : null}
        </p>
        </ElementPicture>
      </div>
      <svg
        viewBox={`${origin[0]} ${origin[1]} ${size} ${size}`}
        className="h-12 w-12 shrink-0 self-center"
        aria-hidden="true"
      >
        <circle cx={origin[0] + size / 2} cy={origin[1] + size / 2} r={size / 2} fill={iconColor} />
        <path d={d} fill="none" stroke="white" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
