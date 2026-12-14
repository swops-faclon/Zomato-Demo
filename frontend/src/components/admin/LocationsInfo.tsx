import Link from "next/link";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { chip, eyebrow, good, quiet } from "./styles";

const dim = (value: number) => (value === 0 ? "font-medium text-[#66758F]" : "font-semibold");

/** A location's total, in the column of the floors' figures it adds up, with its own name under it. */
function Total({ value, text, id }: { value: number; text: string; id: string }) {
  return (
    <td className="px-4 py-3 text-right align-middle">
      <span data-testid={id} className={`block text-[19px] leading-tight ${value === 0 ? "font-bold text-[#66758F]" : "font-bold"}`}>{value}</span>
      <span className="block whitespace-nowrap text-[11.5px] text-[#95A3BB]">{text}</span>
    </td>
  );
}

/**
 * Locations and floors: what each has, and who may see it, in one table. Each location is a heading row
 * with its totals in the columns of its floors' figures, and its floors under it.
 * Information only: nothing is added or deleted here.
 */
export function LocationsInfo({ locations }: { locations: LocationOverview[] }) {
  const th = "whitespace-nowrap px-4 py-3 text-left text-[11.5px] font-bold uppercase tracking-[0.07em] text-[#66758F]";
  const td = "border-t border-[#18223A] px-4 py-3";
  const dot = <span aria-hidden className="h-[7px] w-[7px] rounded-full bg-current" />;
  return (
    <div data-testid="admin-locations" className="flex flex-col gap-4">
      <div>
        <p className={eyebrow}>Locations and floors</p>
        <p className="mt-1.5 text-[14px] leading-relaxed text-[#95A3BB]">Information only: the floors, the devices mapped on them and who has access, for each location. Nothing is added or deleted from this page.</p>
      </div>
      <div className="loc-box relative overflow-x-auto !rounded-2xl">
        <table className="w-full min-w-[880px] border-collapse text-[14px]">
          <thead>
            <tr className="bg-[#0C1426]">
              <th className={`${th} pl-6`}>Location · Floor</th>
              <th className={`${th} w-[210px]`}>Status</th>
              <th className={`${th} w-[150px] text-right`}>Devices mapped</th>
              <th className={`${th} w-[130px] text-right`}>Equipment</th>
              <th className={`${th} w-[100px] text-right`}>Zones</th>
              <th className={`${th} w-[170px] text-right`}>Sub-users</th>
              <th className={`${th} w-[110px]`}>
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          {locations.map((location) => (
            <tbody key={location.id} data-testid={`admin-location-${location.id}`}>
              <tr className="border-t border-[#1D2942] bg-[rgba(109,139,255,0.06)]">
                <th scope="rowgroup" className="py-3 pl-6 pr-4 text-left align-middle font-normal">
                  <span className="text-[19px] font-bold text-[#C7D3FF]">{location.name}</span>{" "}
                  <span className="ml-1.5 whitespace-nowrap text-[13px] text-[#95A3BB]">
                    <span data-testid={`admin-floors-${location.id}`}>{location.floors.length}</span> {location.floors.length === 1 ? "floor" : "floors"}
                  </span>
                </th>
                <td className="px-4 py-3 align-middle">
                  <span className={`${chip} ${location.devices ? good : quiet}`}>
                    {location.devices ? dot : null}
                    {location.devices ? "Live" : location.floors.length ? "No device mapped yet" : "Setup pending"}
                  </span>
                </td>
                <Total value={location.devices} text="Total devices mapped" id={`admin-devices-${location.id}`} />
                <Total value={location.equipment} text="Equipment" id={`admin-equipment-${location.id}`} />
                <td />
                <Total value={location.subUsers ?? 0} text="Sub-users with access" id={`admin-subusers-${location.id}`} />
                <td />
              </tr>
              {location.floors.length ? (
                location.floors.map((floor) => (
                  <tr key={floor.key} data-testid={`admin-floor-${floor.key}`}>
                    <td className={`${td} pl-6`}>
                      {/* The floor hangs from its location. */}
                      <span className="relative block pl-[22px] font-semibold text-[#D5DDEC] before:absolute before:-top-3.5 before:left-1 before:h-6 before:w-2.5 before:rounded-bl-md before:border-b-[1.5px] before:border-l-[1.5px] before:border-[#2A3858]">{floor.name}</span>
                    </td>
                    <td className={td}>
                      <span className={`${chip} ${floor.devices ? good : quiet}`}>
                        {floor.devices ? dot : null}
                        {floor.devices ? "Live" : "No device mapped"}
                      </span>
                    </td>
                    <td className={`${td} text-right ${dim(floor.devices)}`}>{floor.devices}</td>
                    <td className={`${td} text-right ${dim(floor.equipment)}`}>{floor.equipment}</td>
                    <td className={`${td} text-right ${dim(floor.zones)}`}>{floor.zones}</td>
                    <td className={`${td} text-right ${dim(floor.subUsers ?? 0)}`}>{floor.subUsers ?? 0}</td>
                    <td className={`${td} text-right`}>
                      <Link href={floor.href} prefetch={false} className="whitespace-nowrap text-[13.5px] font-semibold text-[#A9BAFF] hover:text-white">
                        Open →
                      </Link>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className={`${td} pl-6 text-[13px] text-[#95A3BB]`}>No floor yet. Open the location to set it up.</td>
                </tr>
              )}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}
