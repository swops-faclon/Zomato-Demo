"use client";

import { useEffect, useRef, useState } from "react";
import { monthName, siteParts } from "@/services/dashboard/period";
import type { Periodicity, TrendPoint } from "@/services/dashboard/zone";

/** One line of the chart. The first series uses the left axis, the second the right one. */
export interface ChartSeries {
  key: string;
  label: string;
  unit: string;
  color: string;
  marker: "circle" | "diamond";
  /** A fixed axis (five tick values, low to high); without it the axis follows the values. */
  ticks?: number[];
  /** Text of an axis tick; default the number itself. */
  tickLabel?: (value: number) => string;
  /** Text of a value on a point and in the tooltip; default the number with its unit. */
  valueLabel?: (value: number) => string;
  /** Draws flat steps instead of sloping lines: for a state that holds until it changes. */
  step?: boolean;
  /** The lowest value the axis may show (0 for a quantity that cannot be negative). */
  floor?: number;
}

const HEIGHT = 320;
const MARGIN = { top: 26, right: 62, bottom: 34, left: 70 };
/** Value labels are drawn on the points only while there is room for them. */
const MAX_LABELLED_POINTS = 26;
const TICKS = 4;

const two = (n: number) => String(n).padStart(2, "0");

/** Text under the axis for a point. */
function axisLabel(time: number, periodicity: Periodicity): string {
  const { year, month, day, hour } = siteParts(time);
  if (periodicity === "hour") return `${two(hour)}:00`;
  if (periodicity === "day") return `${two(day)} ${monthName(month)}`;
  return `${monthName(month)} ${year}`;
}

/** Full timestamp of a point, for the tooltip. */
function fullLabel(time: number, periodicity: Periodicity): string {
  const { year, month, day, hour } = siteParts(time);
  if (periodicity === "month") return `${monthName(month)} ${year}`;
  const date = `${two(day)} ${monthName(month)} ${year}`;
  return periodicity === "hour" ? `${date}, ${two(hour)}:00` : date;
}

interface Scale {
  min: number;
  max: number;
  ticks: number[];
}

/** An axis that holds every value, with round steps. */
function scaleFor(values: number[]): Scale | null {
  if (!values.length) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const rough = Math.max(high - low, 0.5) / (TICKS - 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  const min = Math.floor((low - step * 0.25) / step) * step;
  const max = Math.max(Math.ceil((high + step * 0.25) / step) * step, min + step * TICKS);
  const ticks = Array.from({ length: TICKS + 1 }, (_, i) => min + ((max - min) / TICKS) * i);
  return { min, max, ticks };
}

const tickText = (value: number) => String(Math.round(value * 100) / 100);

/** A reading on its line: a white dot ringed in the line's colour; the hovered one is filled, with a soft halo. */
function Marker({ series, x, y, large }: { series: ChartSeries; x: number; y: number; large?: boolean }) {
  const halo = large ? <circle cx={x} cy={y} r={9} fill={series.color} fillOpacity={0.16} /> : null;
  if (series.marker === "circle") {
    return (
      <>
        {halo}
        <circle cx={x} cy={y} r={large ? 4.5 : 3.2} fill={large ? series.color : "#FFFFFF"} stroke={large ? "#FFFFFF" : series.color} strokeWidth={1.8} />
      </>
    );
  }
  const half = large ? 4 : 3;
  return (
    <>
      {halo}
      <rect
        x={x - half}
        y={y - half}
        width={half * 2}
        height={half * 2}
        rx={1}
        fill={large ? series.color : "#FFFFFF"}
        stroke={large ? "#FFFFFF" : series.color}
        strokeWidth={1.8}
        transform={`rotate(45 ${x} ${y})`}
      />
    </>
  );
}

type XY = [number, number];

/**
 * A smooth line through the readings that never overshoots them (monotone
 * cubic): between two readings the curve stays between their two values, so
 * it shows no peak or dip that was not measured.
 */
function smoothPath(pts: XY[]): string {
  const f = (n: number) => n.toFixed(1);
  if (pts.length === 0) return "";
  if (pts.length < 3) return pts.map(([x, y], i) => `${i ? "L" : "M"}${f(x)} ${f(y)}`).join("");
  const n = pts.length;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    slope.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1));
  }
  const tangent: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (2 * slope[i - 1] * slope[i]) / (slope[i - 1] + slope[i]));
  }
  tangent.push(slope[n - 2]);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const third = dx[i] / 3;
    d += `C${f(pts[i][0] + third)} ${f(pts[i][1] + tangent[i] * third)} ${f(pts[i + 1][0] - third)} ${f(pts[i + 1][1] - tangent[i + 1] * third)} ${f(pts[i + 1][0])} ${f(pts[i + 1][1])}`;
  }
  return d;
}

/** Flat steps: each state holds until the next reading. */
function stepPath(pts: XY[]): string {
  return pts.map(([x, y], i) => (i ? `H${x.toFixed(1)}V${y.toFixed(1)}` : `M${x.toFixed(1)} ${y.toFixed(1)}`)).join("");
}

interface TrendChartProps {
  points: TrendPoint[];
  /** One or two lines; each keeps its own axis and scale. */
  series: ChartSeries[];
  periodicity: Periodicity;
  /** True while a newly picked period is being read. */
  loading: boolean;
  /** The marker on every reading; default shown. The hovered reading is always marked. */
  showPoints?: boolean;
  /** The value written on every reading, while there is room; default shown. */
  showLabels?: boolean;
  /** The legend under the chart; default shown. */
  showLegend?: boolean;
  /**
   * For a chart whose lines can be hidden from its legend: every line of the
   * chart in legend order (series then holds only the visible ones), and what a
   * press on a name does. Default: the legend lists series and is not pressed.
   */
  legendSeries?: ChartSeries[];
  onLegendToggle?: (key: string) => void;
  /** A soft fill under each line; default none. */
  gradient?: boolean;
  /** Both lines are the same quantity on the same scale: one axis at the left with this title, none at the right. Default: an axis per line. */
  sharedAxis?: string;
  /** A level drawn across the chart as a dashed line, on the first line's scale (a set point). Default none. */
  reference?: { value: number; label: string; color: string; /** Half-width of a soft band around the level. */ band?: number };
}

/**
 * Line chart of a zone's readings over time. Each series is drawn on its own
 * axis (first left, second right), so different units never share a scale.
 */
export function TrendChart({
  points,
  series,
  periodicity,
  loading,
  showPoints = true,
  showLabels = true,
  showLegend = true,
  gradient = false,
  sharedAxis,
  reference,
  legendSeries,
  onLegendToggle,
}: TrendChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const plot = {
    left: MARGIN.left,
    right: Math.max(width - MARGIN.right, MARGIN.left + 1),
    top: MARGIN.top,
    bottom: HEIGHT - MARGIN.bottom,
  };
  const scales = series.map((s): Scale | null => {
    const known = points.map((p) => p.values[s.key]).filter((v): v is number => v !== null && v !== undefined);
    if (!known.length) return null;
    if (s.ticks) return { min: s.ticks[0], max: s.ticks[s.ticks.length - 1], ticks: s.ticks };
    const scale = scaleFor(known);
    if (!scale || s.floor === undefined || scale.min >= s.floor) return scale;
    // The round steps reached under the floor: the axis starts at the floor and keeps its top.
    const min = s.floor;
    return { min, max: scale.max, ticks: scale.ticks.map((_, i) => min + ((scale.max - min) / TICKS) * i) };
  });
  const hasData = scales.some((scale) => scale !== null);

  const xOf = (i: number) =>
    points.length === 1
      ? (plot.left + plot.right) / 2
      : plot.left + ((plot.right - plot.left) * i) / (points.length - 1);
  const yOf = (value: number, scale: Scale) =>
    plot.bottom - ((value - scale.min) / (scale.max - scale.min)) * (plot.bottom - plot.top);
  const valueAt = (p: TrendPoint, s: ChartSeries) => p.values[s.key] ?? null;

  /** The unbroken stretches of one series: a line breaks where a point has no reading. */
  const stretchesOf = (s: ChartSeries, scale: Scale) => {
    const stretches: XY[][] = [];
    let current: XY[] | null = null;
    points.forEach((p, i) => {
      const value = valueAt(p, s);
      if (value === null) {
        current = null;
        return;
      }
      if (!current) stretches.push((current = []));
      current.push([xOf(i), yOf(value, scale)]);
    });
    return stretches;
  };
  const lineOf = (s: ChartSeries, pts: XY[]) => (s.step ? stepPath(pts) : smoothPath(pts));
  const pathOf = (s: ChartSeries, scale: Scale) => stretchesOf(s, scale).map((pts) => lineOf(s, pts)).join("");
  /** The shape under each stretch of a line, down to the axis: what the gradient fills. */
  const areaOf = (s: ChartSeries, scale: Scale) =>
    stretchesOf(s, scale)
      .map((pts) => `${lineOf(s, pts)}L${pts[pts.length - 1][0].toFixed(1)} ${plot.bottom}L${pts[0][0].toFixed(1)} ${plot.bottom}Z`)
      .join("");

  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor((plot.right - plot.left) / 90))));
  const showValues = showLabels && points.length <= MAX_LABELLED_POINTS;
  const hovered = hover !== null ? points[hover] : undefined;
  const textOf = (s: ChartSeries, value: number, decimals: number) =>
    s.valueLabel ? s.valueLabel(value) : `${value.toFixed(decimals)}${decimals === 2 && s.unit ? ` ${s.unit}` : ""}`;
  const axisTitle = (s: ChartSeries) => (s.unit ? `${s.label} (${s.unit})` : s.label);

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!points.length) return;
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const ratio = points.length === 1 ? 0 : (x - plot.left) / (plot.right - plot.left);
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(ratio * (points.length - 1)))));
  };

  return (
    <div data-testid="zone-chart" data-points={points.length} data-periodicity={periodicity}>
      <div ref={box} className="relative" style={{ height: HEIGHT }}>
        {width > 0 ? (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`${series.map((s) => s.label).join(" and ")} over time`}
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
            className="block text-[12px]"
          >
            {/* Grid and the value axes */}
            {Array.from({ length: TICKS + 1 }, (_, i) => {
              const y = plot.bottom - ((plot.bottom - plot.top) / TICKS) * i;
              return (
                <g key={i}>
                  <line x1={plot.left} x2={plot.right} y1={y} y2={y} stroke={i === 0 ? "#AEB5BE" : "#E6E9ED"} strokeWidth={1} strokeDasharray={i === 0 ? undefined : "3 4"} />
                  {series.slice(0, sharedAxis ? 1 : 2).map((s, n) => {
                    const scale = scales[n];
                    if (!scale) return null;
                    const tick = scale.ticks[i];
                    return (
                      <text key={s.key} x={n === 0 ? plot.left - 8 : plot.right + 8} y={y + 4} textAnchor={n === 0 ? "end" : "start"} fill="#6B7280">
                        {s.tickLabel ? s.tickLabel(tick) : tickText(tick)}
                      </text>
                    );
                  })}
                </g>
              );
            })}
            {series[0] ? (
              <text transform={`translate(14 ${(plot.top + plot.bottom) / 2}) rotate(-90)`} textAnchor="middle" fill="#6B7280" fontWeight={600}>
                {sharedAxis ?? axisTitle(series[0])}
              </text>
            ) : null}
            {series[1] && !sharedAxis ? (
              <text transform={`translate(${width - 10} ${(plot.top + plot.bottom) / 2}) rotate(90)`} textAnchor="middle" fill="#6B7280" fontWeight={600}>
                {axisTitle(series[1])}
              </text>
            ) : null}

            {reference && scales[0] && reference.value >= scales[0].min && reference.value <= scales[0].max ? (
              <g data-testid="chart-reference" data-value={reference.value}>
                {reference.band ? (
                  <rect
                    x={plot.left}
                    width={plot.right - plot.left}
                    y={Math.max(plot.top, yOf(reference.value + reference.band, scales[0]))}
                    height={Math.max(0, Math.min(plot.bottom, yOf(reference.value - reference.band, scales[0])) - Math.max(plot.top, yOf(reference.value + reference.band, scales[0])))}
                    fill={reference.color}
                    opacity={0.07}
                  />
                ) : null}
                <line x1={plot.left} x2={plot.right} y1={yOf(reference.value, scales[0])} y2={yOf(reference.value, scales[0])} stroke={reference.color} strokeWidth={1.5} strokeDasharray="8 6" />
                <text x={plot.right - 4} y={yOf(reference.value, scales[0]) - 6} textAnchor="end" fill={reference.color}>{reference.label}</text>
              </g>
            ) : null}

            {/* Time axis */}
            {points.map((p, i) =>
              i % labelEvery === 0 ? (
                <text key={p.time} x={xOf(i)} y={plot.bottom + 22} textAnchor="middle" fill="#6B7280">
                  {axisLabel(p.time, periodicity)}
                </text>
              ) : null,
            )}

            {hover !== null && hasData ? (
              <line x1={xOf(hover)} x2={xOf(hover)} y1={plot.top} y2={plot.bottom} stroke="#8D95A0" strokeWidth={1} />
            ) : null}

            {/* The series; the first one is drawn last, on top */}
            {series
              .map((s, n) => ({ s, n }))
              .reverse()
              .map(({ s, n }) => {
                const scale = scales[n];
                if (!scale) return null;
                const other = n === 0 ? 1 : 0;
                return (
                  <g key={s.key} data-testid={`zone-series-${s.key}`}>
                    {gradient ? (
                      <>
                        <defs>
                          <linearGradient id={`trend-fill-${s.key}`} x1="0" x2="0" y1="0" y2="1">
                            <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
                            <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <path data-testid={`zone-area-fill-${s.key}`} d={areaOf(s, scale)} fill={`url(#trend-fill-${s.key})`} stroke="none" />
                      </>
                    ) : null}
                    <path d={pathOf(s, scale)} fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
                    {points.map((p, i) => {
                      const value = valueAt(p, s);
                      if (value === null) return null;
                      const x = xOf(i);
                      const y = yOf(value, scale);
                      // Where two lines run close, the lower point carries its value underneath.
                      const otherValue = series[other] ? valueAt(p, series[other]) : null;
                      const otherScale = scales[other];
                      const otherY = otherValue !== null && otherScale ? yOf(otherValue, otherScale) : null;
                      const below = otherY !== null && (y > otherY || (y === otherY && n === 1)) && y - otherY < 34;
                      return (
                        <g key={p.time}>
                          {showPoints || hover === i ? <Marker series={s} x={x} y={y} large={hover === i} /> : null}
                          {/* A stepped state line is read off its axis; naming every point would only repeat it. */}
                          {showValues && !s.step ? (
                            <text x={x} y={below ? y + 19 : y - 10} textAnchor="middle" fontSize={11} fontWeight={600} fill="#1F2937" stroke="white" strokeWidth={3} paintOrder="stroke">
                              {textOf(s, value, 1)}
                            </text>
                          ) : null}
                        </g>
                      );
                    })}
                  </g>
                );
              })}
          </svg>
        ) : null}

        {loading || !hasData ? (
          <p data-testid="zone-chart-note" className="pointer-events-none absolute inset-0 flex items-center justify-center text-[14px] text-[#8D95A0]">
            {loading ? "Loading…" : "No readings in this period"}
          </p>
        ) : null}

        {hovered && hover !== null && hasData && !loading ? (
          <div
            role="tooltip"
            data-testid="zone-tooltip"
            className="pointer-events-none absolute top-2 z-10 min-w-[170px] whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white text-[12px] text-[#2B2B2B] shadow-[0_8px_24px_rgba(16,24,40,0.16)]"
            style={xOf(hover) > width / 2 ? { right: width - xOf(hover) + 14 } : { left: xOf(hover) + 14 }}
          >
            <p className="border-b border-[#EEF0F2] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              {fullLabel(hovered.time, periodicity)}
            </p>
            <div className="flex flex-col gap-1 px-3 py-2">
              {series.map((s) => {
                const value = valueAt(hovered, s);
                return (
                  <p key={s.key} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
                    <span className="text-[#646465]">{s.label}:</span>
                    <span className="ml-auto pl-3 font-semibold">{value === null ? "No reading" : textOf(s, value, 2)}</span>
                  </p>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {showLegend ? (
        <ul data-testid="zone-chart-legend" className="mt-2 flex flex-wrap items-center justify-center gap-2 text-[12px] text-[#2B2B2B]">
        {(legendSeries ?? series).map((s) => {
          const hidden = !series.some((shown) => shown.key === s.key);
          const mark = (
            <>
              <svg width="24" height="12" aria-hidden="true">
                <line x1="0" x2="24" y1="6" y2="6" stroke={hidden ? "#98A2B3" : s.color} strokeWidth="2.2" strokeLinecap="round" />
                {hidden ? null : <Marker series={s} x={12} y={6} />}
              </svg>
              <span className={hidden ? "text-[#98A2B3] line-through" : undefined}>{axisTitle(s)}</span>
            </>
          );
          return onLegendToggle ? (
            <li key={s.key}>
              <button
                type="button"
                aria-pressed={!hidden}
                title={hidden ? `Show ${s.label}` : `Hide ${s.label}`}
                data-testid={`zone-legend-${s.key}`}
                data-hidden={hidden}
                onClick={() => onLegendToggle(s.key)}
                className="flex cursor-pointer items-center gap-2 rounded-full border border-[#E6E9ED] bg-[#F8F9FB] px-3 py-1 outline-none hover:bg-[#EEF0F3] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
              >
                {mark}
              </button>
            </li>
          ) : (
            <li key={s.key} className="flex items-center gap-2 rounded-full border border-[#E6E9ED] bg-[#F8F9FB] px-3 py-1">
              {mark}
            </li>
          );
        })}
      </ul>
      ) : null}
    </div>
  );
}
