/**
 * How a box that opens a list is drawn. "form": in the pop-up and layout windows. "table": in the rows of the Edit data
 * mapping window, where a box that cannot be used yet stands back, so the one to fill next is seen.
 */
export type BoxLook = "form" | "table";

export function boxClass({ look, open, filled, bad, ask }: { look: BoxLook; open: boolean; filled: boolean; bad?: boolean; /** The box to fill next: the row is begun and waits for it. */ ask?: boolean }): string {
  const shared = "flex w-full min-w-0 cursor-pointer items-center justify-between border text-left outline-none focus-visible:ring-2 focus-visible:ring-[#2F55D4]/30 disabled:cursor-not-allowed";
  const size = look === "table" ? "group/box h-[30px] gap-[6px] rounded-[6px] px-[9px] text-[12.5px] disabled:border-[#EDF0F4] disabled:bg-[#F8F9FB]" : "gap-2 rounded px-2.5 py-1.5 text-[13px] disabled:bg-[#F7F8F9]";
  if (bad) return `${shared} ${size} border-[#B42318] bg-[#FFFBFA] text-[#B42318]`;
  const border = open ? "border-[#2F55D4]" : ask ? "border-[#D99A1B] ring-2 ring-[#D99A1B]/20" : look === "table" ? "border-[#CBD2DA]" : "border-[#CFD3D8]";
  const text = look === "table" ? (filled ? "text-[#1F2933] disabled:text-[#5B6673]" : "text-[#66717E] disabled:text-[#A3ACB7]") : filled ? "text-[#2B2B2B]" : "text-[#98A2B3]";
  return `${shared} ${size} ${border} bg-white ${text}`;
}
