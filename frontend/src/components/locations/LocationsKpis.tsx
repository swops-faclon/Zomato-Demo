"use client";

import type { ReactNode } from "react";
import { sumKinds } from "@/services/dashboard/equipmentKinds";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { BUILDING, CHIP, CLOSE, Icon, LAYERS, WRENCH, Warn } from "./locationIcons";
import { floorLabel, kindShares, levelsOf, locationStatus, plural, selected, STATE_COLOR, stateWords, type Selection } from "./locationsModel";

const TONES = {
  blue: { background: "linear-gradient(135deg,#6D8BFF,#4F6BF5)", boxShadow: "0 6px 16px rgba(79,107,245,.35)" },
  green: { background: "linear-gradient(135deg,#22C55E,#0A9A2A)", boxShadow: "0 6px 16px rgba(10,172,35,.30)" },
  violet: { background: "linear-gradient(135deg,#A78BFA,#7C5CE6)", boxShadow: "0 6px 16px rgba(124,92,230,.32)" },
  orange: { background: "linear-gradient(135deg,#F59E5B,#E76624)", boxShadow: "0 6px 16px rgba(231,102,36,.30)" },
};

function Kpi({ icon, tone, label, tag, testid, scope, children }: { icon: ReactNode; tone: keyof typeof TONES; label: string; tag?: ReactNode; testid?: string; scope?: "all" | "floor"; children: ReactNode }) {
  return (
    <div data-testid={testid} data-scope={scope} className={`loc-box flex min-w-0 flex-col gap-3 px-5 pb-[18px] pt-5 sm:px-[22px] ${scope === "floor" ? "ring-1 ring-[#6D8BFF]/70" : ""}`}>
      <div className="flex min-w-0 items-center gap-2.5 text-[13px] font-semibold text-[#95A3BB]">
        <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] text-white" style={TONES[tone]}>
          <Icon size={17} width={2.1}>{icon}</Icon>
        </span>
        <span className="truncate">{label}</span>
        {tag}
      </div>
      {children}
    </div>
  );
}

const Tag = ({ children }: { children: ReactNode }) => <span className="ml-auto shrink-0 whitespace-nowrap text-[11.5px] font-semibold text-[#66758F]">{children}</span>;
const Value = ({ children, testid }: { children: ReactNode; testid?: string }) => (
  <p data-testid={testid} className="text-[38px] font-bold leading-none tracking-[-0.02em]">
    {children}
  </p>
);
const Note = ({ children }: { children: ReactNode }) => <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[#95A3BB]">{children}</p>;

/** A row of a small bar chart: name, bar, value. */
function Row({ label, share, color, value }: { label: string; share: number; color: string; value: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,96px)_minmax(40px,1fr)_auto] items-center gap-2.5 text-[12px] text-[#95A3BB]">
      <span className="truncate" title={label}>{label}</span>
      <span className="h-1.5 overflow-hidden rounded-[4px] bg-[#1A2540]">
        <span className="block h-full rounded-[4px]" style={{ width: `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%`, background: color }} />
      </span>
      <b className="min-w-[24px] text-right text-[12.5px] text-[#E8EDF7]">{value}</b>
    </div>
  );
}

/** The selected floor's name, under the card's title, with a cross that shows every floor again. */
function Scope({ label, onClear, testid }: { label: string; onClear: () => void; testid: string }) {
  return (
    <button type="button" data-testid={testid} onClick={onClear} aria-label={`${label}: show all floors again`} title="Show all floors again" className="-mb-1 inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 self-start rounded-full bg-[rgba(109,139,255,.16)] px-2.5 py-1 text-[11.5px] font-semibold text-[#C7D3FF] hover:bg-[rgba(109,139,255,.26)]">
      <span className="truncate">{label}</span>
      <Icon size={12}>{CLOSE}</Icon>
    </button>
  );
}

/**
 * The four totals of what this login may see: locations, floors active (one block for each floor of each
 * building), devices mapped and equipment. A floor picked in the Portfolio drawing or on a card turns the
 * Devices mapped and Equipment cards to that floor: its devices, and its equipment by type.
 */
export function LocationsKpis({ locations, signedIn, selection, onSelect, onClear }: { locations: LocationOverview[]; signedIn: boolean; selection: Selection | null; onSelect: (location: string, floor: string) => void; onClear: () => void }) {
  const floors = locations.reduce((n, l) => n + l.floors.length, 0);
  const storeys = locations.reduce((n, l) => n + levelsOf(l, signedIn).length, 0);
  const devices = locations.reduce((n, l) => n + l.devices, 0);
  const equipment = locations.reduce((n, l) => n + l.equipment, 0);
  const zones = locations.reduce((n, l) => n + l.zones, 0);
  const status = { live: 0, nodevice: 0, empty: 0 };
  for (const l of locations) status[locationStatus(l)] += 1;
  const floorsWithDevices = locations.reduce((n, l) => n + l.floors.filter((f) => f.devices > 0).length, 0);
  const pick = selected(locations, selection);
  const label = pick ? floorLabel(pick.location, pick.floor) : "";
  const blockGap = storeys > 40 ? "gap-px" : "gap-[3px]";

  return (
    <section aria-label="Totals" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.15fr)]">
      <p aria-live="polite" className="sr-only">{pick ? `Devices mapped and Equipment show ${label}.` : ""}</p>

      <Kpi icon={BUILDING} tone="blue" label="Locations">
        <Value testid="locations-total-locations">{locations.length}</Value>
        <div aria-hidden className="flex h-2.5 gap-[2px]">
          {signedIn ? (
            <>
              {status.live ? <span className="rounded-[4px]" style={{ flex: status.live, background: STATE_COLOR.live }} /> : null}
              {status.nodevice ? <span className="rounded-[4px]" style={{ flex: status.nodevice, background: STATE_COLOR.warn }} /> : null}
              {status.empty ? <span className="rounded-[4px]" style={{ flex: status.empty, background: STATE_COLOR.none, boxShadow: "inset 0 0 0 1px #2A3858" }} /> : null}
            </>
          ) : (
            <span className="flex-1 rounded-[4px] bg-[#1C2843]" />
          )}
        </div>
        <Note>
          {signedIn ? (
            <>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: STATE_COLOR.live }} />{status.live} live</span>
              {status.nodevice ? <span className="inline-flex items-center gap-1.5 text-[#95A3BB]"><span className="text-[#fbb315]"><Warn size={10} /></span>{status.nodevice} no device</span> : null}
              {status.empty ? <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full border border-[#66758F]" />{status.empty} no floor</span> : null}
            </>
          ) : (
            "Status shows once signed in to IOsense"
          )}
        </Note>
      </Kpi>

      <Kpi icon={LAYERS} tone="green" label="Floors active" tag={<Tag>{storeys ? `${Math.round((floors / storeys) * 100)}% of floors` : null}</Tag>}>
        <Value>
          <span data-testid="locations-total-floors">{floors}</span>
          <small className="ml-1 text-[18px] font-semibold tracking-normal text-[#66758F]">
            / <span data-testid="locations-total-storeys">{storeys}</span>
          </small>
        </Value>
        {/* One block for each floor of each building, grouped by location: wider groups for taller buildings; many locations wrap. */}
        <div data-testid="locations-floor-blocks" className="flex min-w-0 flex-wrap gap-x-3 gap-y-2">
          {locations.map((l) => {
            const levels = levelsOf(l, signedIn);
            return (
              <div key={l.id} className="flex min-w-[56px] flex-col gap-1.5" style={{ flexGrow: levels.length, flexBasis: 0 }}>
                <div className={`flex ${blockGap}`}>
                  {levels.map((lv) => {
                    const style = { background: STATE_COLOR[lv.state], boxShadow: lv.state === "none" ? "inset 0 0 0 1px #2A3858" : undefined };
                    if (!lv.floor) return <span key={lv.level} data-cell={lv.level} title={`${l.name} · Floor ${lv.level}: no dashboard`} className="h-3.5 min-w-[2px] flex-1 rounded-[4px]" style={style} />;
                    const on = selection?.location === l.id && selection.floor === lv.floor.key;
                    const floorKey = lv.floor.key;
                    return (
                      <button
                        key={lv.level}
                        type="button"
                        data-cell={lv.level}
                        aria-pressed={on}
                        aria-label={`${l.name} · ${lv.floor.name}, ${stateWords(lv)}. Show it in Devices mapped and Equipment.`}
                        title={`${l.name} · ${lv.floor.name} · ${stateWords(lv)}`}
                        onClick={() => onSelect(l.id, floorKey)}
                        className={`h-3.5 min-w-[2px] flex-1 cursor-pointer rounded-[4px] hover:brightness-125 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white ${on ? "outline-2 outline-offset-1 outline-white" : ""}`}
                        style={style}
                      />
                    );
                  })}
                </div>
                <span className="truncate text-[11px] font-semibold text-[#66758F]" title={l.name}>{l.name}</span>
              </div>
            );
          })}
        </div>
        <Note>{signedIn ? `${plural(zones, "zone")} on active floors` : "Counts show once signed in to IOsense"}</Note>
      </Kpi>

      {pick ? (
        <Kpi icon={CHIP} tone="violet" label="Devices mapped" testid="kpi-devices" scope="floor" tag={<Tag>this floor</Tag>}>
          <Scope label={label} onClear={onClear} testid="kpi-devices-scope" />
          <Value testid="locations-total-devices">{signedIn ? pick.floor.devices : "--"}</Value>
          {signedIn ? (
            <div className="flex flex-col gap-[7px]">
              <Row label={`Of ${pick.location.name}`} share={pick.location.devices ? pick.floor.devices / pick.location.devices : 0} color="#6d8bff" value={`${pick.floor.devices} / ${pick.location.devices}`} />
              <Row label="Of all locations" share={devices ? pick.floor.devices / devices : 0} color="#6d8bff" value={`${pick.floor.devices} / ${devices}`} />
              <Note>{`${plural(pick.floor.zones, "zone")} on this floor`}</Note>
            </div>
          ) : null}
        </Kpi>
      ) : (
        <Kpi icon={CHIP} tone="violet" label="Devices mapped" testid="kpi-devices" scope="all" tag={signedIn ? <Tag>{`on ${plural(floorsWithDevices, "floor")}`}</Tag> : undefined}>
          <Value testid="locations-total-devices">{signedIn ? devices : "--"}</Value>
          {signedIn ? (
            <div className="flex flex-col gap-[7px]">
              {[...locations]
                .sort((a, b) => b.devices - a.devices)
                .slice(0, 4)
                .map((l, _, top) => (
                  <Row key={l.id} label={l.name} share={top[0].devices ? l.devices / top[0].devices : 0} color="#6d8bff" value={l.devices} />
                ))}
              {locations.length > 4 ? <Note>{`+ ${plural(locations.length - 4, "more location")}`}</Note> : null}
            </div>
          ) : null}
        </Kpi>
      )}

      {pick ? (
        <Kpi icon={WRENCH} tone="orange" label="Equipment" testid="kpi-equipment" scope="floor" tag={<Tag>this floor</Tag>}>
          <Scope label={label} onClear={onClear} testid="kpi-equipment-scope" />
          <Value testid="locations-total-equipment">{signedIn ? pick.floor.equipment : "--"}</Value>
          {signedIn ? <FloorKinds kinds={pick.floor.kinds} total={pick.floor.equipment} /> : null}
        </Kpi>
      ) : (
        <Kpi icon={WRENCH} tone="orange" label="Equipment" testid="kpi-equipment" scope="all" tag={signedIn ? <Tag>{plural(kindShares(sumKinds(locations.map((l) => l.kinds))).length, "type")}</Tag> : undefined}>
          <Value testid="locations-total-equipment">{signedIn ? equipment : "--"}</Value>
          {signedIn ? <TopKinds locations={locations} /> : null}
        </Kpi>
      )}
    </section>
  );
}

/** The three most numerous types of equipment, with how many more there are. */
function TopKinds({ locations }: { locations: LocationOverview[] }) {
  const shares = kindShares(sumKinds(locations.map((l) => l.kinds)));
  const top = [...shares].sort((a, b) => b.count - a.count).slice(0, 3);
  if (!top.length) return <Note>No equipment yet</Note>;
  return (
    <div className="flex flex-col gap-[7px]">
      {top.map((s) => (
        <Row key={s.kind} label={s.kind} share={s.count / top[0].count} color={s.color} value={s.count} />
      ))}
      {shares.length > 3 ? <Note>{`+ ${plural(shares.length - 3, "more type")} in Equipment by type`}</Note> : null}
    </div>
  );
}

/** The equipment of one floor by type: one bar split by type, and every type with its count. */
function FloorKinds({ kinds, total }: { kinds: Record<string, number>; total: number }) {
  const shares = kindShares(kinds);
  if (!total) return <Note>No equipment on this floor yet</Note>;
  return (
    <div className="flex flex-col gap-2.5">
      <div aria-hidden className="flex h-2.5 gap-[2px]">
        {shares.map((s) => (
          <span key={s.kind} className="rounded-[4px]" style={{ flexGrow: s.count, flexBasis: 0, background: s.color }} />
        ))}
      </div>
      <ul aria-label="Equipment of this floor by type" className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[12px] text-[#95A3BB]">
        {shares.map((s) => (
          <li key={s.kind} data-testid="kpi-floor-kind" data-kind={s.kind} data-count={s.count} title={s.parts?.map(([k, n]) => `${k} ${n}`).join(", ")} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <i className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} />
            {s.kind} <b className="text-[#E8EDF7]">{s.count}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
