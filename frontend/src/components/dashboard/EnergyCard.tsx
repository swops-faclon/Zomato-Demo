import type { DashboardData } from "@/services/dashboard/types";
import { formatNumber, formatWithUnit } from "./format";
import { Arrow, consumptionChange } from "./ConsumptionCard";
import { ElementPicture } from "./ElementPicture";
import { Panel } from "./Panel";
import { pressable } from "./pressable";

interface DayFigures {
  current: number | null;
  previous: number | null;
  /** Image mode (another floor's EDIT): the image shown in place of the figures. */
  image?: string | null;
}

/**
 * Today's consumption of a cluster with, under it, the change against the
 * whole previous day: an arrow, the difference in kWh and the percentage.
 * Red and up for more than yesterday, green and down for less.
 */
function TodayBox({ testId, label, figures, onOpen }: { testId: string; label: string; figures: DayFigures; onOpen?: () => void }) {
  const change = consumptionChange(figures.current, figures.previous);
  const color = change?.direction === "up" ? "#D92D20" : change?.direction === "down" ? "#00A251" : "#646465";
  const two = (value: number) => formatNumber(value, 2);
  return (
    <div
      data-testid={testId}
      data-current={figures.current ?? ""}
      data-previous={figures.previous ?? ""}
      data-change={change?.direction ?? ""}
      {...pressable(onOpen, `${label}: view trend`)}
      className="flex min-h-[60px] min-w-0 flex-wrap content-center items-start justify-between gap-x-2 gap-y-1.5 rounded border border-[#E5E5E5] px-2 py-2"
    >
      <span className="truncate text-[14px] leading-none text-[#646465]">{label}</span>
      <ElementPicture image={figures.image} label={label} className="h-[34px]">
      <span className="flex min-w-0 flex-col gap-1.5">
        <span className="truncate text-[14px] font-semibold leading-none text-[#2B2B2B]">
          {formatWithUnit(figures.current, "kWh")}
        </span>
        {change && (
          <span
            title={`Previous day: ${formatWithUnit(figures.previous, "kWh", 2)}`}
            className="flex items-center gap-1 whitespace-nowrap text-[14px] leading-none"
            style={{ color }}
          >
            {change.direction !== "same" && <Arrow direction={change.direction} />}
            {change.direction === "same"
              ? "0"
              : `${two(change.difference)}${change.percent === null ? "" : ` (${two(change.percent)} %)`}`}
          </span>
        )}
      </span>
      </ElementPicture>
    </div>
  );
}

/**
 * Energy use of the floor's incomer meters over the picked time range. The
 * "Total" box (Total Consumption cluster, today) and the two "Today's"
 * boxes (clusters, today against the previous day) do not follow the picked range.
 */
export function EnergyCard({
  energy,
  onSourceClick,
  onBoxClick,
}: {
  energy: DashboardData["energy"];
  onSourceClick?: (devID: string) => void;
  /** A press on the Total box or a Today's box opens something (another floor's trend pop-up); left out, they open nothing. */
  onBoxClick?: (box: "total" | "eb" | "dg") => void;
}) {
  return (
    <Panel title="Total Energy Consumption" testId="energy-card" className="lg:flex-[513]">
      <div data-testid="energy-total-box" {...pressable(onBoxClick && (() => onBoxClick("total")), "Total: view trend")} className="mb-3 flex shrink-0 items-center justify-center gap-2 rounded border border-[#E5E5E5] px-2 py-2.5">
        <span className="text-[14px] leading-none text-[#646465]">Total</span>
        <span data-testid="energy-total" className="text-[14px] font-semibold leading-none text-[#2B2B2B]">
          {formatWithUnit(energy.totalKwh, "kWh")}
        </span>
      </div>
      <div className="mb-3 grid shrink-0 grid-cols-2 gap-3">
        <TodayBox testId="energy-eb-today" label="Today’s EB (Grid)" figures={energy.today.ebKwh} onOpen={onBoxClick && (() => onBoxClick("eb"))} />
        <TodayBox testId="energy-dg-today" label="Today’s DG (Generator)" figures={energy.today.dgKwh} onOpen={onBoxClick && (() => onBoxClick("dg"))} />
      </div>
      <div
        role="table"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded border border-[#EBEBEB] text-[14px] text-[#646465]"
      >
        <div role="row" className="grid shrink-0 grid-cols-[1fr_76px_76px] items-center bg-[#F3F4F5] px-2 py-2.5">
          <span role="columnheader">Source</span>
          <span role="columnheader" className="whitespace-nowrap text-right">EB (kWh)</span>
          <span role="columnheader" className="whitespace-nowrap text-right">DG (kWh)</span>
        </div>
        {energy.rows.map((row) => (
          <div
            key={row.label}
            role="row"
            className="grid min-h-[1.75rem] flex-1 grid-cols-[1fr_76px_76px] items-center border-t border-[#E5E5E5] px-2"
          >
            <span role="cell" className="flex min-w-0 items-center gap-1.5">
              <span className="truncate" title={row.label}>{row.label}</span>
              {/* Opens the incomer's EB / DG trend. */}
              {onSourceClick ? (
                <button
                  type="button"
                  aria-label={`${row.label}: view EB and DG trend`}
                  title="View EB and DG trend"
                  aria-haspopup="dialog"
                  data-testid={`energy-info-${row.devID}`}
                  onClick={() => onSourceClick(row.devID)}
                  className="flex shrink-0 cursor-pointer items-center justify-center rounded-full outline-none hover:bg-[#ECEEF0] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied */}
                  <img src="/dashboard/info.svg" alt="" width={16} height={16} className="h-[1.1em] w-[1.1em]" />
                </button>
              ) : null}
            </span>
            <span role="cell" className="text-right font-semibold text-[#2B2B2B]"><ElementPicture image={row.ebImage} label={`${row.label}: EB`} className="ml-auto h-[1.25rem]">{formatNumber(row.ebKwh)}</ElementPicture></span>
            <span role="cell" className="text-right font-semibold text-[#2B2B2B]"><ElementPicture image={row.dgImage} label={`${row.label}: DG`} className="ml-auto h-[1.25rem]">{formatNumber(row.dgKwh)}</ElementPicture></span>
          </div>
        ))}
        <div
          role="row"
          className="grid min-h-[1.75rem] flex-1 grid-cols-[1fr_76px_76px] items-center border-t border-[#E5E5E5] px-2"
        >
          {/* Today's figures of the same two clusters as the "Today's" boxes, not the sum of the rows above. */}
          <span role="cell">Total Consumption</span>
          <span role="cell" data-testid="energy-table-total-eb" className="text-right font-semibold text-[#2B2B2B]"><ElementPicture image={energy.today.ebKwh.image} label="Total Consumption: EB" className="ml-auto h-[1.25rem]">{formatNumber(energy.today.ebKwh.current)}</ElementPicture></span>
          <span role="cell" data-testid="energy-table-total-dg" className="text-right font-semibold text-[#2B2B2B]"><ElementPicture image={energy.today.dgKwh.image} label="Total Consumption: DG" className="ml-auto h-[1.25rem]">{formatNumber(energy.today.dgKwh.current)}</ElementPicture></span>
        </div>
      </div>
    </Panel>
  );
}
