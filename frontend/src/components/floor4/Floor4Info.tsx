"use client";

import { useFloor } from "@/components/floors/FloorContext";
import type { Floor4Layout } from "@/services/dashboard/floor4";
import { equipmentSummary } from "./planEquipment";

/**
 * The floor's information, as EDIT shows it: the floor, the picture of its layout, its zones and
 * the equipment installed on it by kind. It is layout information only: no device ID, sensor ID,
 * tag or mapping is shown here.
 */
export function Floor4Info({ layout, image }: { layout: Floor4Layout; image: string | null }) {
  const { name, number, record } = useFloor();
  const { total, categories } = equipmentSummary(layout);
  const cell = "border-t border-[#EEF0F2] px-3 py-2 align-top";
  return (
    <div data-testid="f4-info" data-zones={layout.zones.length} data-equipment={total} className="min-h-0 flex-1 overflow-auto px-5 py-4 text-[13.5px]">
      <dl className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Floor name", name],
          ["Level of the building", String(number)],
          ["Layout picture", image ? "Uploaded picture" : record ? "None yet" : "Built-in drawing"],
          layout.design ? ["Cards · Names on the plan", `${layout.design.sections.length} · ${layout.design.areas.length}`] : ["Zones · Equipment", `${layout.zones.length} · ${total}`],
        ].map(([title, value]) => (
          <div key={title} className="rounded border border-[#CBD5E2] bg-[#F1F5FA] px-3 py-2">
            <dt className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#40566D]">{title}</dt>
            <dd className="mt-0.5 truncate text-[15px] font-semibold text-[#192839]">{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mb-2 text-[14px] font-semibold text-[#2F55D4]">Zones</h3>
      {layout.zones.length === 0 ? (
        <p data-testid="f4-info-no-zones" className="mb-5 text-[#646465]">No zone is on this floor’s layout yet.</p>
      ) : (
        <ul data-testid="f4-info-zones" className="mb-5 flex flex-wrap gap-2">
          {layout.zones.map((z) => (
            <li key={z.id} className="flex items-center gap-1.5 rounded border border-[#CBD5E2] px-2.5 py-1">
              <span className="h-[10px] w-[10px] rounded-full" style={{ background: z.color }} />
              {z.title}
              <small className="text-[#98A2B3]">{z.area.length >= 3 ? "boundary set" : "no boundary"}</small>
            </li>
          ))}
        </ul>
      )}
      <h3 className="mb-2 text-[14px] font-semibold text-[#2F55D4]">Equipment</h3>
      {total === 0 ? (
        <p data-testid="f4-info-no-equipment" className="text-[#646465]">No equipment is on this floor yet.</p>
      ) : (
        <table data-testid="f4-info-equipment" className="w-full border-collapse overflow-hidden rounded-lg text-[13px]">
          <thead className="bg-[#E6EBFA] text-left text-[12px] text-[#40566D]">
            <tr>
              <th className="px-3 py-2 font-semibold">Kind</th>
              <th className="px-3 py-2 text-right font-semibold">Count</th>
              <th className="px-3 py-2 font-semibold">Names</th>
              <th className="px-3 py-2 font-semibold">Zone</th>
              <th className="px-3 py-2 font-semibold">On the plan</th>
            </tr>
          </thead>
          <tbody>
            {categories.flatMap((c) =>
              c.items.map((item, i) => (
                <tr key={`${c.category}-${item.label}-${i}`} data-testid="f4-info-row">
                  {i === 0 ? <td rowSpan={c.items.length} className={`${cell} font-semibold`}>{c.category}</td> : null}
                  {i === 0 ? <td rowSpan={c.items.length} className={`${cell} text-right font-semibold`}>{c.items.length}</td> : null}
                  <td className={cell}>{item.label}</td>
                  <td className={cell}>{item.zone || <span className="text-[#98A2B3]">Not assigned</span>}</td>
                  <td className={cell}>{item.placed ? "Placed" : <span className="text-[#98A2B3]">Not placed</span>}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
