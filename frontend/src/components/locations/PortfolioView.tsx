"use client";

import Link from "next/link";
import { useId, type KeyboardEvent } from "react";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { CLOSE, Icon } from "./locationIcons";
import { floorHeightFor, floorLabel, levelsOf, plural, selected, stateWords, storeysOf, type FloorState, type Selection } from "./locationsModel";

/*
 * Isometric drawing: a point (x along the front, y along the side, z up) is drawn at
 * (x − y)·cos 30°, (x + y)·sin 30° − z. Each building is a W × D block of `storeys` slabs.
 */
const K = 0.866;
const W = 84;
const D = 52;
/** The dark line between two slabs. */
const GAP = 2;
/** The roof's depth on the screen. */
const ROOF = (W + D) / 2;
/** Wide enough for the building's pad. */
const SVG_W = Math.ceil((W + D + 56) * K) + 10;

/** The colours of a slab: its front face, its side, its text, its windows and the glow of a floor with a dashboard. */
const FACE: Record<FloorState, { a: string; b: string; t: string; w: string; glow?: string }> = {
  live: { a: "#14A33F", b: "#0D7C30", t: "#F1FFF4", w: "rgba(220,255,228,.55)", glow: "#0aac23" },
  warn: { a: "#E9A813", b: "#B88008", t: "#1E1600", w: "rgba(255,246,214,.6)", glow: "#fbb315" },
  dashboard: { a: "#4F6BF5", b: "#3B54CF", t: "#FFFFFF", w: "rgba(220,228,255,.5)", glow: "#6d8bff" },
  none: { a: "#1B2742", b: "#141E34", t: "#7787A3", w: "rgba(148,163,184,.10)" },
};

type Pt = [x: number, y: number, z: number];

function Building({ location, signedIn, fh, height, selection, onSelect }: { location: LocationOverview; signedIn: boolean; fh: number; height: number; selection: Selection | null; onSelect: (location: string, floor: string) => void }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const levels = levelsOf(location, signedIn);
  const ground = height - 18;
  const ox = SVG_W / 2 - ((W - D) * K) / 2;
  const oy = ground - ROOF;
  const P = (x: number, y: number, z: number) => [ox + (x - y) * K, oy + (x + y) / 2 - z];
  const pts = (...ps: Pt[]) => ps.map((p) => P(...p).map((n) => n.toFixed(1)).join(",")).join(" ");
  const top = levels.length * fh - GAP;
  // Numbers on the slabs once they are tall enough to read; windows once there is room for them.
  const fontSize = fh >= 20 ? 11.5 : 10;
  const active = location.floors.length;
  const roofUnit: [Pt, Pt] = [[W * 0.52, D * 0.22, top], [W * 0.82, D * 0.62, top]];
  const [[ux0, uy0], [ux1, uy1]] = roofUnit;
  const uh = Math.min(9, fh);

  return (
    <div data-testid={`location-building-${location.id}`} data-storeys={storeysOf(location)} data-floor-height={fh} className="flex w-[190px] shrink-0 flex-col items-center">
      <svg role="group" aria-label={`${location.name}: ${plural(storeysOf(location), "floor")}, ${active} with a dashboard`} width={SVG_W} height={height} viewBox={`0 0 ${SVG_W} ${height}`} className="block overflow-visible">
        <defs>
          <filter id={`glow${uid}`} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="8" />
          </filter>
          <filter id={`soft${uid}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        <polygon points={pts([-14, -14, 0], [W + 14, -14, 0], [W + 14, D + 14, 0], [-14, D + 14, 0])} fill="rgba(109,139,255,.07)" stroke="rgba(148,163,184,.2)" />
        <polygon points={pts([0, D, 0], [W, D, 0], [W + 22, D + 22, 0], [22, D + 22, 0])} fill="rgba(0,0,0,.28)" filter={`url(#soft${uid})`} />
        <g aria-hidden filter={`url(#glow${uid})`} opacity={0.45}>
          {levels.map(({ level, state }, i) => {
            const glow = FACE[state].glow;
            if (!glow) return null;
            const z0 = i * fh;
            const z1 = z0 + fh - GAP;
            return <polygon key={level} points={pts([0, D, z0], [W, D, z0], [W, 0, z0], [W, 0, z1], [W, D, z1], [0, D, z1])} fill={glow} />;
          })}
        </g>
        {levels.map((lv, i) => {
          const { level, floor, state } = lv;
          const c = FACE[state];
          const z0 = i * fh;
          const z1 = z0 + fh - GAP;
          const [tx, ty] = P(0, D, z0);
          const inset = fh >= 20 ? 6 : 4;
          const isSelected = !!floor && selection?.location === location.id && selection.floor === floor.key;
          const body = (
            <>
              <polygon className="loc-face" points={pts([0, D, z0], [W, D, z0], [W, D, z1], [0, D, z1])} fill={c.a} />
              <polygon className="loc-face" points={pts([W, 0, z0], [W, D, z0], [W, D, z1], [W, 0, z1])} fill={c.b} />
              {fh >= 12
                ? [7, 23, 39].map((y) => <polygon key={y} points={pts([W, y, z0 + inset], [W, y + 9, z0 + inset], [W, y + 9, z1 - inset], [W, y, z1 - inset])} fill={c.w} />)
                : null}
              {fh >= 16 ? (
                // The slab's own plane: the text leans with the front face.
                <g transform={`matrix(${K},0.5,0,1,${tx.toFixed(1)},${ty.toFixed(1)})`} fontSize={fontSize} fontWeight={700} fill={c.t} aria-hidden>
                  <text x={9} y={-(fh - GAP) / 2 + fontSize * 0.36}>{`${level}F`}</text>
                  {floor && signedIn ? (
                    <text x={W - 9} y={-(fh - GAP) / 2 + fontSize * 0.36} textAnchor="end">
                      {floor.devices}
                    </text>
                  ) : null}
                </g>
              ) : null}
              <polygon className="loc-outline" points={pts([0, D, z0], [W, D, z0], [W, 0, z0], [W, 0, z1], [W, D, z1], [0, D, z1])} fill="none" stroke={isSelected ? "#ffffff" : "transparent"} strokeWidth={isSelected ? 2.5 : 0} strokeLinejoin="round" />
            </>
          );
          if (!floor) {
            return (
              <g key={level} data-level={level} data-state={state}>
                <title>{`Floor ${level}: no dashboard`}</title>
                {body}
              </g>
            );
          }
          const pick = () => onSelect(location.id, floor.key);
          const onKey = (e: KeyboardEvent<SVGGElement>) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              pick();
            }
          };
          return (
            <g
              key={level}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              aria-label={`${floor.name}, ${stateWords(lv)}. Show it in Devices mapped and Equipment.`}
              data-testid={`portfolio-floor-${location.id}-${floor.key}`}
              data-level={level}
              data-state={state}
              className="loc-floor"
              onClick={pick}
              onKeyDown={onKey}
            >
              <title>{`${floor.name} · ${stateWords(lv)}`}</title>
              {body}
            </g>
          );
        })}
        <polygon points={pts([0, 0, top], [W, 0, top], [W, D, top], [0, D, top])} fill="#2A3753" stroke="#3A4868" />
        <polygon points={pts([ux0, uy1, top], [ux1, uy1, top], [ux1, uy1, top + uh], [ux0, uy1, top + uh])} fill="#3A4868" />
        <polygon points={pts([ux1, uy0, top], [ux1, uy1, top], [ux1, uy1, top + uh], [ux1, uy0, top + uh])} fill="#2E3A57" />
        <polygon points={pts([ux0, uy0, top + uh], [ux1, uy0, top + uh], [ux1, uy1, top + uh], [ux0, uy1, top + uh])} fill="#4A5A80" />
      </svg>
      <p className="mt-1 max-w-full truncate text-[14.5px] font-bold">{location.name}</p>
      <p className="max-w-full truncate text-[12px] text-[#95A3BB]">
        {`${active} / ${storeysOf(location)} active`}
        {signedIn ? ` · ${plural(location.devices, "device")}` : ""}
      </p>
    </div>
  );
}

/**
 * Every floor of every building the login may see, drawn as it stands: green floors are live, amber ones have a
 * dashboard and no device, dark ones no dashboard. Each building is as tall as its floors; with taller buildings
 * every floor gets thinner so the tallest still fits, and more buildings than the width holds scroll sideways.
 * Picking a floor shows it in the top cards (Devices mapped, Equipment).
 */
export function PortfolioView({ locations, all, signedIn, selection, onSelect, onClear }: { locations: LocationOverview[]; /** Every location: the scale stays the same while a search hides some. */ all: LocationOverview[]; signedIn: boolean; selection: Selection | null; onSelect: (location: string, floor: string) => void; onClear: () => void }) {
  const tallest = Math.max(1, ...all.map((l) => Math.max(storeysOf(l), ...l.floors.map((f) => f.number))));
  const fh = floorHeightFor(tallest);
  const height = Math.ceil(tallest * fh + ROOF + 40);
  const picked = selected(all, selection);
  const pickedLevel = picked ? levelsOf(picked.location, signedIn).find((l) => l.floor?.key === picked.floor.key) : undefined;
  const legend: [FloorState, string][] = signedIn ? [["live", "Live"], ["warn", "Dashboard, no device"], ["none", "No dashboard"]] : [["dashboard", "Dashboard"], ["none", "No dashboard"]];

  return (
    <section data-testid="locations-portfolio" data-floor-height={fh} aria-labelledby="portfolio-title" className="loc-box flex min-w-0 flex-col px-5 pb-4 pt-5 sm:px-6">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id="portfolio-title" className="text-[17px] font-bold">Portfolio</h2>
          <p className="mt-0.5 text-[12.5px] text-[#95A3BB]">Every floor of every building. Pick a floor to see its devices and equipment at the top.</p>
        </div>
        <ul aria-label="Colours" className="ml-auto flex flex-wrap gap-x-3.5 gap-y-1 text-[12px] text-[#95A3BB]">
          {legend.map(([state, text]) => (
            <li key={state} className="flex items-center gap-1.5 whitespace-nowrap">
              <i className="h-3 w-3 rounded-[3px]" style={{ background: FACE[state].a, boxShadow: state === "none" ? "inset 0 0 0 1px #2A3858" : undefined }} />
              {text}
            </li>
          ))}
        </ul>
      </div>
      {picked && pickedLevel ? (
        <div data-testid="portfolio-selected" data-location={picked.location.id} data-floor={picked.floor.key} className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-[#2A3858] bg-[#0A1120] px-3.5 py-2 text-[13px]">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: FACE[pickedLevel.state].glow }} />
          <b className="min-w-0 truncate">{floorLabel(picked.location, picked.floor)}</b>
          <span className="text-[#95A3BB]">{stateWords(pickedLevel)}</span>
          <span className="ml-auto flex items-center gap-2">
            {picked.location.dashboard ? (
              <Link href={picked.floor.href} prefetch={false} data-testid="portfolio-open" className="rounded-lg px-2 py-1 font-semibold text-[#A9BAFF] hover:bg-white/5">
                Open dashboard →
              </Link>
            ) : null}
            <button type="button" data-testid="portfolio-clear" onClick={onClear} aria-label="Show all floors again" className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-[#95A3BB] hover:bg-white/5 hover:text-white">
              <Icon size={14}>{CLOSE}</Icon>
            </button>
          </span>
        </div>
      ) : null}
      <div className="relative mt-2 min-w-0">
        <div aria-hidden className="loc-ground pointer-events-none absolute inset-x-0 bottom-10 h-1/2" />
        {locations.length ? (
          <div className="relative overflow-x-auto pb-1 [scrollbar-width:thin]">
            <div className="flex w-max min-w-full justify-around gap-2 px-1">
              {locations.map((l) => (
                <Building key={l.id} location={l} signedIn={signedIn} fh={fh} height={height} selection={selection} onSelect={onSelect} />
              ))}
            </div>
          </div>
        ) : (
          <p className="py-16 text-center text-[13.5px] text-[#95A3BB]">No building matches the search.</p>
        )}
      </div>
    </section>
  );
}
