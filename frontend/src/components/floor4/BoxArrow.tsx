import type { BoxLook } from "./boxLook";

/** The arrow of a box that opens a list. */
export function BoxArrow({ look }: { look: BoxLook }) {
  if (look === "form") return <span aria-hidden="true" className="shrink-0 text-[#646465]">▾</span>;
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" className="h-[9px] w-[9px] shrink-0 text-[#55606C] group-disabled/box:text-[#C3CAD3]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.5 3.2 5 6.8l3.5-3.6" />
    </svg>
  );
}
