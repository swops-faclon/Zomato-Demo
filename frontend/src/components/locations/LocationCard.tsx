"use client";

import Link from "next/link";
import { orderedKinds } from "@/services/dashboard/equipmentKinds";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { CHEVRON, Icon, PLUS, Warn } from "./locationIcons";
import { EditLocationButton } from "./LocationEditor";
import { levelsOf, liveFloors, locationStatus, plural, STATE_COLOR, stateWords, storeysOf, type LocationStatus, type Selection } from "./locationsModel";

/** The banner of a location with no picture, in the colour of its state. */
const BANNER: Record<LocationStatus, { background: string; line: string }> = {
  live: { background: "radial-gradient(420px 160px at 85% 0%, rgba(109,139,255,.45), transparent 70%), linear-gradient(135deg, #18265A, #101A33)", line: "#C7D3FF" },
  nodevice: { background: "radial-gradient(420px 160px at 85% 0%, rgba(251,179,21,.30), transparent 70%), linear-gradient(135deg, #3A2B0C, #14182A)", line: "#FFE2A3" },
  empty: { background: "radial-gradient(420px 160px at 85% 0%, rgba(148,163,184,.22), transparent 70%), linear-gradient(135deg, #1A2338, #10172A)", line: "#C9D3E4" },
};

const STATUS: Record<LocationStatus, { text: string; className: string }> = {
  live: { text: "Live", className: "bg-[rgba(7,30,14,.72)] text-[#53c556] shadow-[inset_0_0_0_1px_rgba(83,197,86,.35)]" },
  nodevice: { text: "No device mapped yet", className: "bg-[rgba(40,28,4,.72)] text-[#fbb315] shadow-[inset_0_0_0_1px_rgba(251,179,21,.35)]" },
  empty: { text: "Setup pending", className: "bg-[rgba(10,17,32,.72)] text-[#C9D3E4] shadow-[inset_0_0_0_1px_rgba(148,163,184,.35)]" },
};

/** A line drawing of a few buildings, on a banner with no picture. */
function Skyline({ color }: { color: string }) {
  return (
    <svg aria-hidden width="170" height="92" viewBox="0 0 170 92" fill="none" stroke={color} strokeWidth="1.5" className="absolute bottom-0 right-[18px] opacity-35">
      <path d="M4 92V52h26v40M30 92V22h34v70M64 92V40h22v52M86 92V8h36v84M122 92V46h22v46M144 92V30h22v62" />
      <path d="M94 20h6M108 20h6M94 34h6M108 34h6M94 48h6M108 48h6M38 34h6M50 34h6M38 48h6M50 48h6" />
    </svg>
  );
}

function Stat({ value, label, testid, title }: { value: number | string; label: string; testid: string; title?: string }) {
  return (
    <div className="min-w-0 px-3.5 py-2.5" title={title}>
      <b data-testid={testid} className="block text-[20px] leading-tight">{value}</b>
      <span className="block truncate text-[11.5px] text-[#95A3BB]">{label}</span>
    </div>
  );
}

const ROW = "flex h-[42px] items-center gap-2.5 rounded-lg px-1.5 text-[13.5px]";

/**
 * One location: a banner (its picture, or its state's colour) with its status and name, the floor meter (one cell
 * for each floor of the building: green live, amber no device, dark no dashboard; a cell with a dashboard shows that
 * floor at the top of the page), its counts, the floors with a dashboard (they scroll past four) and the buttons.
 * Every card has the same layout, so the counts and the buttons stand at the same height on each.
 */
export function LocationCard({ location, signedIn, edit, selection, onSelect }: { location: LocationOverview; signedIn: boolean; edit: boolean; selection: Selection | null; onSelect: (location: string, floor: string) => void }) {
  const { id } = location;
  const status = locationStatus(location);
  const storeys = storeysOf(location);
  const active = location.floors.length;
  const levels = levelsOf(location, signedIn);
  const floors = [...location.floors].sort((a, b) => b.number - a.number);
  const mine = selection?.location === id;
  const open = status === "empty" ? "Set up location →" : status === "nodevice" && signedIn ? "Map devices →" : "Open dashboards →";

  return (
    <section
      data-testid={`location-card-${id}`}
      data-floors={active}
      data-devices={location.devices}
      data-equipment={location.equipment}
      data-zones={location.zones}
      data-storeys={location.storeys}
      className={`loc-box flex min-w-0 flex-col overflow-hidden ${mine ? "ring-1 ring-[#6D8BFF]/60" : ""}`}
    >
      <div className="relative h-[118px] shrink-0 overflow-hidden">
        {location.image ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- the location's own picture, served by the app with its version in the address */}
            <img data-testid={`location-image-${id}`} src={location.image} alt={location.name} className="h-full w-full object-cover" />
            <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgba(7,11,21,.10)_0%,rgba(7,11,21,.82)_100%)]" />
          </>
        ) : (
          <div data-testid={`location-image-none-${id}`} aria-hidden className="absolute inset-0" style={{ background: BANNER[status].background }}>
            <div className="loc-dots absolute inset-0" />
            <Skyline color={BANNER[status].line} />
          </div>
        )}
        <div className="absolute left-3.5 right-3 top-3 flex items-center justify-between gap-2">
          <span data-testid={`location-status-${id}`} className={`inline-flex h-[26px] items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-bold backdrop-blur ${STATUS[status].className}`}>
            {status === "live" ? <span className="h-2 w-2 rounded-full bg-[#0aac23]" /> : status === "nodevice" ? <Warn size={10} /> : null}
            {STATUS[status].text}
          </span>
          {edit ? (
            <EditLocationButton
              location={{ id, name: location.name, storeys: location.storeys, minStoreys: location.minStoreys, image: location.image, builtIn: location.builtIn, floors: floors.map((f) => f.name) }}
              className="grid h-[30px] w-[30px] shrink-0 cursor-pointer place-items-center rounded-full bg-[rgba(7,11,21,.6)] text-[#C9D3E4] backdrop-blur hover:bg-[rgba(7,11,21,.85)] hover:text-white"
            />
          ) : null}
        </div>
        <div className="absolute bottom-3 left-[18px] right-[18px] text-white">
          <h2 data-testid={`location-name-${id}`} title={location.name} className="truncate text-[22px] font-bold leading-tight">{location.name}</h2>
          <p className="truncate text-[12.5px] text-white/80">
            {plural(storeys, "floor")}
            {!location.image && edit ? " · add a cover photo with the pencil" : ""}
          </p>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 px-[18px] pb-[18px] pt-4">
        <div>
          <div className="mb-2 flex items-baseline justify-between gap-2 text-[12.5px] text-[#95A3BB]">
            <span>Floors active</span>
            <span data-testid={`location-floors-${id}`} data-active={active} data-total={storeys} title={`${active} of ${storeys} ${storeys === 1 ? "floor has" : "floors have"} a dashboard`} className="whitespace-nowrap text-[15px] font-bold text-[#E8EDF7]">
              <span aria-hidden>
                <span data-testid={`location-floors-active-${id}`}>{active}</span>{" "}
                <small className="text-[12.5px] font-semibold text-[#66758F]">
                  / <span data-testid={`location-storeys-${id}`}>{storeys}</span>
                </small>
              </span>
              <span className="sr-only">{`${active} of ${storeys} floors active`}</span>
            </span>
          </div>
          {/* One cell for each floor, the ground floor on the left. */}
          <div data-testid={`location-meter-${id}`} className={`flex ${levels.length > 30 ? "gap-px" : "gap-[3px]"}`}>
            {levels.map((lv) => {
              const style = { background: STATE_COLOR[lv.state], boxShadow: lv.state === "none" ? "inset 0 0 0 1px #2A3858" : undefined };
              if (!lv.floor) return <span key={lv.level} title={`Floor ${lv.level}: no dashboard`} className="h-3 min-w-[2px] flex-1 rounded-[4px]" style={style} />;
              const key = lv.floor.key;
              const on = mine && selection?.floor === key;
              return (
                <button
                  key={lv.level}
                  type="button"
                  data-testid={`location-cell-${id}-${key}`}
                  aria-pressed={on}
                  aria-label={`${lv.floor.name}, ${stateWords(lv)}. Show it in Devices mapped and Equipment.`}
                  title={`${lv.floor.name} · ${stateWords(lv)}`}
                  onClick={() => onSelect(id, key)}
                  className={`h-3 min-w-[2px] flex-1 cursor-pointer rounded-[4px] hover:brightness-125 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white ${on ? "outline-2 outline-offset-1 outline-white" : ""}`}
                  style={style}
                />
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-3 rounded-xl border border-[#18223A] bg-[#0B1221] [&>div+div]:border-l [&>div+div]:border-[#18223A]">
          <Stat value={signedIn ? location.devices : "--"} label="Devices" testid={`location-devices-${id}`} />
          <Stat value={signedIn ? location.equipment : "--"} label="Equipment" testid={`location-equipment-${id}`} title={signedIn ? orderedKinds(location.kinds).map(([k, n]) => `${k} ${n}`).join(" · ") || undefined : undefined} />
          <Stat value={signedIn ? liveFloors(location) : "--"} label="Live floors" testid={`location-live-${id}`} />
        </div>

        <div>
          <p className="mb-1 text-[11px] font-bold uppercase tracking-[.09em] text-[#66758F]">Floors with a dashboard</p>
          <ul data-testid={`location-floor-list-${id}`} className="h-[168px] overflow-y-auto pr-1 [scrollbar-width:thin]">
            {floors.map((f) => {
              const on = mine && selection?.floor === f.key;
              const inner = (
                <>
                  <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-lg bg-[#18233D] text-[12px] font-bold text-[#B9C6DD]">{f.number}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{f.name}</span>
                  {signedIn ? (
                    f.devices > 0 ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 text-[12.5px] text-[#95A3BB]">
                        <span className="h-2 w-2 rounded-full bg-[#0aac23]" />
                        {plural(f.devices, "device")}
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[rgba(251,179,21,.13)] px-2 py-0.5 text-[11.5px] font-bold text-[#fbb315]">
                        <Warn size={9} />
                        No device
                      </span>
                    )
                  ) : null}
                  {location.dashboard ? (
                    <span className="text-[#66758F]">
                      <Icon size={16}>{CHEVRON}</Icon>
                    </span>
                  ) : null}
                </>
              );
              return (
                <li key={f.key} className="border-t border-[#18223A] first:border-t-0">
                  {location.dashboard ? (
                    <Link href={f.href} prefetch={false} data-testid={`location-floor-${f.key}`} title={`Open ${f.name}`} className={`${ROW} hover:bg-white/[.04] focus-visible:outline-2 focus-visible:outline-[#6D8BFF] ${on ? "bg-[rgba(109,139,255,.12)]" : ""}`}>
                      {inner}
                    </Link>
                  ) : (
                    <div data-testid={`location-floor-${f.key}`} className={`${ROW} ${on ? "bg-[rgba(109,139,255,.12)]" : ""}`}>
                      {inner}
                    </div>
                  )}
                </li>
              );
            })}
            {edit && location.free > 0 ? (
              <li className={floors.length ? "border-t border-[#18223A]" : ""}>
                <Link href={location.href} prefetch={false} data-testid={`location-add-floor-${id}`} className={`${ROW} text-[#95A3BB] hover:bg-white/[.04] hover:text-[#E8EDF7]`}>
                  <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-lg border border-dashed border-[#2A3858]">
                    <Icon size={13} width={2.4}>{PLUS}</Icon>
                  </span>
                  <span className="min-w-0 flex-1 truncate">Add a floor dashboard</span>
                  <span className="shrink-0 text-[12.5px]">{plural(location.free, "floor")} free</span>
                </Link>
              </li>
            ) : null}
            {!floors.length && !(edit && location.free > 0) ? <li className={`${ROW} text-[#95A3BB]`}>No floor yet</li> : null}
          </ul>
        </div>

        {/* The counts stay with the buttons, at the foot of the card. Each button is there only when the person may open that view. */}
        <div className="mt-auto flex gap-2">
          {location.dashboard ? (
            <Link
              href={location.href}
              prefetch={false}
              data-testid={`location-open-${id}`}
              className={`inline-flex min-h-[42px] flex-1 items-center justify-center whitespace-nowrap rounded-[11px] px-4 text-[14px] font-semibold ${status === "empty" ? "border border-[#6D8BFF]/60 text-[#C7D3FF] hover:bg-[rgba(109,139,255,.12)]" : "loc-primary text-white hover:brightness-110"}`}
            >
              {open}
            </Link>
          ) : null}
          {status === "empty" || !location.threeD ? null : (
            <Link href={location.href3d} prefetch={false} data-testid={`location-3d-${id}`} className="inline-flex min-h-[42px] items-center justify-center whitespace-nowrap rounded-[11px] border border-[#1D2942] bg-[#0C1323] px-4 text-[14px] font-semibold text-[#C7D3FF] hover:border-[#6D8BFF]/50 hover:text-white">
              3D view
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
