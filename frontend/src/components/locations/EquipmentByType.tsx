"use client";

import { useState } from "react";
import { sumKinds } from "@/services/dashboard/equipmentKinds";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { Icon, KIND_ICON, OTHER_ICON } from "./locationIcons";
import { kindShares, plural } from "./locationsModel";

const percent = (count: number, total: number) => (total ? Math.round((count / total) * 100) : 0);

/**
 * The equipment of every floor this login may see, by type (AHU, CSU, VRV, …): one bar split by type, with the
 * count and share of each in a tile of its own; the zones and devices beside it. A sub-user's counts are only
 * of the floors they were given. Any new type gets a tile of its own colour, or joins Other.
 */
export function EquipmentByType({ locations, signedIn }: { locations: LocationOverview[]; signedIn: boolean }) {
  const [hover, setHover] = useState<string | null>(null);
  const total = locations.reduce((n, l) => n + l.equipment, 0);
  const zones = locations.reduce((n, l) => n + l.zones, 0);
  const devices = locations.reduce((n, l) => n + l.devices, 0);
  const shares = kindShares(sumKinds(locations.map((l) => l.kinds)));
  // Where the pointed type's segment is, for its label above the bar.
  let before = 0;
  const middle: Record<string, number> = {};
  for (const s of shares) {
    middle[s.kind] = total ? ((before + s.count / 2) / total) * 100 : 0;
    before += s.count;
  }
  const pointed = shares.find((s) => s.kind === hover);
  const chip = "inline-flex h-[30px] items-center gap-2 rounded-[10px] border border-[#18223A] bg-[#0B1221] px-3 text-[12.5px] text-[#95A3BB]";

  return (
    <section data-testid="locations-equipment" aria-labelledby="equipment-title" className="loc-box flex min-w-0 flex-col gap-4 px-5 pb-[22px] pt-5 sm:px-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto min-w-0">
          <h2 id="equipment-title" className="text-[17px] font-bold">Equipment by type</h2>
          <p className="mt-0.5 text-[12.5px] text-[#95A3BB]">{signedIn ? `${plural(total, "item")} from each floor's dashboard, for this login.` : "Counts show once signed in to IOsense."}</p>
        </div>
        {signedIn ? (
          <ul aria-label="Zones and devices" className="flex gap-2">
            <li data-testid="locations-kind-zones" data-count={zones} className={chip}>
              Zones <b className="text-[13.5px] text-[#E8EDF7]">{zones}</b>
            </li>
            <li data-testid="locations-kind-devices" data-count={devices} className={chip}>
              Devices <b className="text-[13.5px] text-[#E8EDF7]">{devices}</b>
            </li>
          </ul>
        ) : null}
      </div>
      {signedIn && total > 0 ? (
        <>
          <div className="relative pt-1">
            <div aria-hidden className="flex h-3.5 gap-[2px]">
              {shares.map((s) => (
                <span
                  key={s.kind}
                  onMouseEnter={() => setHover(s.kind)}
                  onMouseLeave={() => setHover(null)}
                  className="rounded-[4px] transition-opacity motion-reduce:transition-none"
                  style={{ flexGrow: s.count, flexBasis: 0, background: s.color, opacity: hover && hover !== s.kind ? 0.35 : 1 }}
                />
              ))}
            </div>
            {pointed ? (
              <div data-testid="equipment-tip" className="pointer-events-none absolute bottom-full z-10 mb-2 -translate-x-1/2 whitespace-nowrap rounded-[10px] border border-[#2A3858] bg-[#0A1120] px-3 py-2 text-[12px] text-[#95A3BB] shadow-[0_10px_24px_rgba(0,0,0,.45)]" style={{ left: `${Math.min(92, Math.max(8, middle[pointed.kind]))}%` }}>
                <b className="flex items-center gap-1.5 text-[13px] text-[#E8EDF7]">
                  <span className="h-2 w-2 rounded-full" style={{ background: pointed.color }} />
                  {pointed.kind} · {pointed.count}
                </b>
                {percent(pointed.count, total)}% of all equipment
              </div>
            ) : null}
          </div>
          <ul aria-label="Equipment by type" className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
            {shares.map((s) => (
              <li
                key={s.kind}
                data-testid="locations-kind"
                data-kind={s.kind}
                data-count={s.count}
                title={s.parts ? s.parts.map(([k, n]) => `${k} ${n}`).join(", ") : undefined}
                onMouseEnter={() => setHover(s.kind)}
                onMouseLeave={() => setHover(null)}
                className="flex min-w-0 flex-col gap-2.5 rounded-[14px] border bg-[#0B1221] px-3.5 pb-3 pt-3.5"
                style={{ borderColor: hover === s.kind ? "#2A3858" : "#18223A", boxShadow: hover === s.kind ? `0 0 0 1px ${s.color}59` : undefined }}
              >
                <span className="grid h-[34px] w-[34px] place-items-center rounded-[10px]" style={{ background: `${s.color}26`, color: s.color }}>
                  <Icon size={18}>{KIND_ICON[s.kind] ?? OTHER_ICON}</Icon>
                </span>
                <span className="truncate text-[12.5px] font-semibold text-[#95A3BB]">{s.kind}</span>
                <span className="flex items-baseline justify-between gap-2">
                  <b className="text-[24px] leading-none">{s.count}</b>
                  <span className="text-[12px] font-semibold text-[#66758F]">{percent(s.count, total)}%</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : signedIn ? (
        <p data-testid="locations-equipment-none" className="rounded-xl border border-dashed border-[#1D2942] px-4 py-6 text-center text-[13px] text-[#95A3BB]">
          No equipment yet: upload a floor&apos;s design or list its equipment on its dashboard.
        </p>
      ) : null}
    </section>
  );
}
