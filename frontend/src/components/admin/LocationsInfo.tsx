import Link from "next/link";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { chip, good, quiet } from "./styles";

/** Locations and floors: what each has, and who may see it. Information only: nothing is added or deleted here. */
export function LocationsInfo({ locations }: { locations: LocationOverview[] }) {
  const stat = (value: number, text: string, id: string) => (
    <div className="min-w-[110px] flex-1">
      <div data-testid={id} className="text-[22px] font-bold leading-tight text-[#192839]">{value}</div>
      <div className="text-[12px] text-[#40566D]">{text}</div>
    </div>
  );
  const th = "whitespace-nowrap px-4 py-2.5 text-[12px] font-bold";
  const td = "border-t border-[#CBD5E2] px-4 py-3";
  return (
    <div data-testid="admin-locations" className="flex flex-col gap-4">
      <div>
        <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">Locations and floors</p>
        <p className="mt-1 max-w-[820px] text-[15px] leading-relaxed text-[#40566D]">Information only: the floors, the devices mapped on them and who has access, for each location. Nothing is added or deleted from this page.</p>
      </div>
      {locations.map((location) => (
        <section key={location.id} data-testid={`admin-location-${location.id}`} className="overflow-hidden rounded-lg border border-[#CBD5E2] bg-white">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4">
            <div className="flex min-w-0 flex-[2_1_300px] flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[22px] font-bold text-[#2F55D4]">{location.name}</span>
              <span className={`${chip} ${location.devices ? good : quiet}`}>{location.devices ? "Live" : location.floors.length ? "No device mapped yet" : "Setup pending"}</span>
            </div>
            {stat(location.floors.length, "Floors", `admin-floors-${location.id}`)}
            {stat(location.devices, "Total devices mapped", `admin-devices-${location.id}`)}
            {stat(location.equipment, "Equipment", `admin-equipment-${location.id}`)}
            {stat(location.subUsers ?? 0, "Sub-users with access", `admin-subusers-${location.id}`)}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-[14px] text-[#192839]">
              <thead>
                <tr className="bg-[#E6EBFA] text-left">
                  <th className={th}>Floor</th>
                  <th className={th}>Status</th>
                  <th className={`${th} text-right`}>Devices mapped</th>
                  <th className={`${th} text-right`}>Equipment</th>
                  <th className={`${th} text-right`}>Zones</th>
                  <th className={`${th} text-right`}>Sub-users</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody>
                {location.floors.length ? (
                  location.floors.map((floor) => (
                    <tr key={floor.key} data-testid={`admin-floor-${floor.key}`}>
                      <td className={`${td} font-semibold`}>{floor.name}</td>
                      <td className={td}><span className={`${chip} ${floor.devices ? good : quiet}`}>{floor.devices ? "Live" : "No device mapped"}</span></td>
                      <td className={`${td} text-right`}>{floor.devices}</td>
                      <td className={`${td} text-right`}>{floor.equipment}</td>
                      <td className={`${td} text-right`}>{floor.zones}</td>
                      <td className={`${td} text-right`}>{floor.subUsers ?? 0}</td>
                      <td className={`${td} text-right`}><Link href={floor.href} prefetch={false} className="whitespace-nowrap text-[13px] font-semibold text-[#2F55D4]">Open →</Link></td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className={`${td} text-[13px] text-[#40566D]`}>No floor yet. Open the location to set it up.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
