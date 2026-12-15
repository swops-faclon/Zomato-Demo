"use client";

import { ElementPicture } from "@/components/dashboard/ElementPicture";
import { TONE_COLOR, type Item, type SystemId } from "./model";
import { cardSystem } from "./designItems";
import type { FloorTree } from "@/services/dashboard/floorTree";

type Values = Record<string, { value: number | null; unit: string; /** Image mode: the image shown in place of the value. */ image?: string | null }>;

const total = (items: Item[], values: Values, mapping: Record<string, unknown>) => {
  const read = items.flatMap((i) => (i.elements ?? []).filter((id) => mapping[id]).flatMap((id) => (typeof values[id]?.value === "number" ? [values[id].value as number] : [])));
  return read.length ? read.reduce((a, b) => a + b, 0) : null;
};
const STATUS = new Set(["ahu", "csu", "ups", "vrv", "yoga"]);

/**
 * The right panel of a floor drawn from its design: one card for each card of the floor's main dashboard, with that
 * card's own title, equipment and live readings. Nothing is listed that the dashboard does not have; equipment that is
 * not mapped yet is listed as such, with no value.
 */
export function DesignCards({ tree, items, values, mapping, loading, live, onSystem, onItem, selected }: { tree: FloorTree; items: Item[]; values: Values; mapping: Record<string, unknown>; loading: boolean; live: boolean; onSystem: (id: SystemId) => void; onItem: (item: Item) => void; selected: string | null }) {
  return (
    <>
      {tree.cards.map((card) => {
        const mine = items.filter((i) => i.system === cardSystem(card.id));
        if (!mine.length) return null;
        const mapped = mine.filter((i) => i.mapped);
        const sum = card.kind === "energy" && !card.noTotal ? total(mine, values, mapping) : null;
        const counted = mine.filter((i) => i.equip && STATUS.has(i.equip) && i.mapped);
        const fault = counted.filter((i) => i.tone === "bad").length;
        const note = !mapped.length ? "Not mapped" : loading ? "Loading" : live ? "Live" : "No data";
        return (
          <section key={card.id} className="t3-card t3-dcard" data-testid={`t3-dcard-${card.id}`} data-title={card.title} data-mapped={mapped.length}>
            <button type="button" className="t3-dcard-top" onClick={() => onSystem(cardSystem(card.id))} title={`Show ${card.title} on the floor`}>
              <span>{card.title}</span>
              <span className="t3-card-status" data-state={note}>{note}</span>
            </button>
            {sum !== null ? <div className="t3-card-value">{loading ? "--" : sum.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <small>kWh</small></div> : null}
            {counted.length ? (
              <div className="t3-sub" data-testid={`t3-dcard-counts-${card.id}`}>
                {counted.filter((i) => i.state === "ON").length} ON · {counted.filter((i) => i.state === "OFF").length} OFF{fault ? ` · ${fault} fault` : ""}
              </div>
            ) : null}
            <div className="t3-dcard-rows">
              {mine.flatMap((i) => {
                // A card of readings is one piece of equipment with a row for each of its readings; with more than one
                // in the card (FM 1, FM 2, the rows of a table), each row says whose reading it is.
                const of = mine.length > 1 ? `${i.name} · ` : "";
                const rows: [string, string, string][] = (i.elements?.length ?? 0) > 1 && i.equip !== "vrv" ? tree.equipment.find((e) => e.id === i.ref)!.parameters.map((p) => [p.id, `${of}${p.name}`, i.info?.find(([name]) => name === p.name)?.[1] ?? ""]) : [[i.key, i.name, [i.value, i.state].filter(Boolean).join(" · ")]];
                // An element in Image mode (EDIT) shows its image in place of a value, as on the dashboard.
                const picture = (key: string) => values[key === i.key ? (i.elements?.[0] ?? "") : key]?.image;
                return rows.map(([key, name, text]) => (
                  <button key={key} type="button" className="t3-drow" aria-pressed={selected === i.key} data-testid={`t3-drow-${key}`} data-mapped={key === i.key ? !!i.mapped : !!mapping[key]} onClick={() => onItem(i)} title={name}>
                    <i className="t3-dot" style={{ background: TONE_COLOR[i.tone] }} />
                    <span>{name}</span>
                    <b>{picture(key) !== undefined ? <ElementPicture image={picture(key)} label={name} style={{ height: 20, maxWidth: 80 }}>{null}</ElementPicture> : loading ? "--" : text || ((key === i.key ? i.mapped : mapping[key]) ? "No data" : "Not mapped")}</b>
                  </button>
                ));
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}

/** The card of a selected zone: its mapped readings and the equipment that stands in it. Nothing is drawn when it has neither. */
export function ZoneCard({ zone, equipment, onItem, onOpen, onClose }: { zone: Item; equipment: Item[]; onItem: (item: Item) => void; onOpen?: () => void; onClose: () => void }) {
  const readings = zone.mapped ? (zone.info ?? []) : [];
  if (!readings.length && !equipment.length) return null;
  return (
    <section className="t3-info t3-zone-card" data-testid="t3-zone-card" data-key={zone.key} style={{ borderColor: zone.color }}>
      <div className="t3-info-top">
        <h3>{zone.name}</h3>
        <button type="button" className="t3-btn" onClick={onClose} aria-label="Close">✕</button>
      </div>
      {readings.map(([name, value]) => (
        <div key={name} className="t3-row"><span>{name}</span><b>{value}</b></div>
      ))}
      {equipment.length ? <div className="t3-h" style={{ marginTop: 10 }}><span>Equipment in this zone</span><span>{equipment.length}</span></div> : null}
      {equipment.map((i) => (
        <button key={i.key} type="button" className="t3-drow" data-testid={`t3-zone-eq-${i.key}`} onClick={() => onItem(i)} title={i.name}>
          <i className="t3-dot" style={{ background: TONE_COLOR[i.tone] }} />
          <span>{i.name}</span>
          <b>{[i.value, i.state].filter(Boolean).join(" · ") || (i.mapped ? "No data" : "Not mapped")}</b>
        </button>
      ))}
      {onOpen ? <button type="button" className="t3-open" data-testid="t3-zone-open" onClick={onOpen}>Open details and charts</button> : null}
    </section>
  );
}
