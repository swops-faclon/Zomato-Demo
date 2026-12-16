import { floor4EquipmentList, type Floor4Layout } from "./floor4";

/**
 * Edit does not delete. A save of a layout, a plan, a design or a 3D model sends the whole of it, so an element
 * that is left out is deleted by it, with its mapping. This compares what a floor has with what it would have after
 * the save, and refuses the save of a person without the Delete right when an element would be gone. Changing,
 * moving, renaming and adding are not touched by it.
 */

/** The elements of something that is saved whole: their names by id. */
export type Elements = Map<string, string>;

/** Who is saving. `mayDelete` left out: no limit (the application itself, or a person who is not a sub-user). */
export interface Saver {
  organisation?: string;
  mayDelete?: boolean;
}

const NAMED = 4;

/** Why the save is refused, or null when it may go on. */
export function refusedDeletion(saver: Saver, before: Elements, after: { has: (id: string) => boolean }): string | null {
  if (saver.mayDelete !== false) return null;
  const gone = [...before].filter(([id]) => !after.has(id)).map(([, name]) => name);
  if (!gone.length) return null;
  const names = gone.slice(0, NAMED).map((n) => `“${n}”`).join(", ");
  return `You do not have permission to delete. This would take away ${names}${gone.length > NAMED ? ` and ${gone.length - NAMED} more` : ""}. Nothing was saved.`;
}

/** A refusal where the request itself is a deletion. */
export const NO_DELETE = "You do not have permission to delete. Nothing was changed.";
/** The status of a refused deletion. */
export const NO_DELETE_STATUS = 403;

/** The elements of a floor of the 4th floor's kind: its headline cards, its cards' lists, its other equipment and its zones, or the cards, tiles, plan names and reading boxes of its design. */
export function layoutElements(layout: Floor4Layout): Elements {
  const { design } = layout;
  if (design) return new Map([...design.sections.flatMap((s): [string, string][] => [[s.id, s.title], ...s.items.map((i): [string, string] => [i.id, i.label])]), ...design.areas.flatMap((a): [string, string][] => [[a.id, a.name], ...Object.keys(a.slots ?? {}).map((reading): [string, string] => [`${a.id}:${reading}`, `${a.name}, ${reading}`])])]);
  return new Map([...layout.kpis.map((k): [string, string] => [k.id, k.title]), ...floor4EquipmentList(layout).map((e): [string, string] => [e.id, e.label]), ...layout.zones.map((z): [string, string] => [z.id, z.title])]);
}
