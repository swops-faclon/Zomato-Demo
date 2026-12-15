import "server-only";
import sharp from "sharp";
import { itemName } from "./design";
import { DesignReadError, readDesign } from "./designReader";
import { POPUP_AREAS_MAX, POPUP_LABEL_MAX, type PopupArea } from "./elementConfig";
import { newAreaId } from "./elementStore";

/**
 * Reads the dashboard layout image of an element's pop-up, as a floor's design is read (designReader.ts, on this server):
 * every tile of every card, a card with no tiles, and every name and reading box on a plan becomes an area of the
 * pop-up, in its place on the image, named by its words. Nothing is mapped yet: the person picks what each shows.
 */
export async function readPopupLayout(bytes: Buffer, svg: boolean): Promise<{ size: { w: number; h: number }; areas: PopupArea[]; notes: string[] }> {
  const meta = await sharp(bytes, svg ? { density: 72 } : {}).metadata();
  const fallback = { w: meta.width ?? 0, h: meta.height ?? 0 };
  try {
    const read = await readDesign(bytes, svg);
    const { design } = read;
    const ox = read.origin?.x ?? 0;
    const oy = read.origin?.y ?? 0;
    const size = read.size && read.size.w > 0 ? read.size : fallback;
    const areas: PopupArea[] = [];
    const add = (label: string, box: PopupArea["box"], fill?: string) => {
      if (box.w < 4 || box.h < 4) return;
      const x = Math.max(0, ox + box.x);
      const y = Math.max(0, oy + box.y);
      areas.push({ id: newAreaId(), label: label.slice(0, POPUP_LABEL_MAX) || "Area", box: { x, y, w: Math.min(box.w, size.w - x), h: Math.min(box.h, size.h - y) }, ...(fill && /^#[0-9A-F]{6}$/i.test(fill) ? { fill } : {}), operator: null });
    };
    for (const s of design.sections) {
      if (!s.items.length) {
        // A card with no tiles: its figure is under its header.
        const below = s.box.h - s.head.h;
        add(s.title, below >= 16 ? { x: s.box.x, y: s.box.y + s.head.h, w: s.box.w, h: below } : s.box, s.fill);
        continue;
      }
      for (const i of s.items) {
        const whole = i.box.x === 0 && i.box.y === 0 && i.box.w === s.box.w && i.box.h === s.box.h;
        add(whole ? s.title : itemName(i), { x: s.box.x + i.box.x, y: s.box.y + i.box.y, w: i.box.w, h: i.box.h }, whole ? s.fill : (i.look?.fill ?? s.tile.fill));
      }
    }
    for (const a of design.areas) {
      const slots = Object.entries(a.slots ?? {});
      if (slots.length) for (const [kind, slot] of slots) add(`${a.name} · ${kind === "humidity" ? "Humidity" : "Temperature"}`, slot!.box, "#FFFFFF");
      else add(a.name, { x: a.box.x - 6, y: a.box.y - 4, w: a.box.w + 12, h: a.box.h + 8 });
    }
    const notes = [...design.notes];
    if (areas.length > POPUP_AREAS_MAX) notes.push(`Only the first ${POPUP_AREAS_MAX} areas are kept.`);
    return { size, areas: areas.slice(0, POPUP_AREAS_MAX), notes };
  } catch (e) {
    if (!(e instanceof DesignReadError)) console.error("[elements] the pop-up image could not be read:", (e as Error)?.message);
    return { size: fallback, areas: [], notes: ["No card, tile or name could be read on the image: draw the areas on it by hand."] };
  }
}
