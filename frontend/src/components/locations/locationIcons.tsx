import type { ReactNode } from "react";

/** Small line icons of the locations page (24 × 24 view box, drawn with the text colour). */
export function Icon({ children, size = 18, width = 2 }: { children: ReactNode; size?: number; width?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      {children}
    </svg>
  );
}

export const BUILDING = <path d="M4 21V5l8-2v18M12 8l8 2v11M3 21h18M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2" />;
export const LAYERS = <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></>;
export const CHIP = <><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></>;
export const WRENCH = <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6Z" />;
export const PLUS = <path d="M12 5v14M5 12h14" />;
export const SEARCH = <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>;
export const CHEVRON = <path d="m9 6 6 6-6 6" />;
export const CLOSE = <path d="M6 6l12 12M18 6 6 18" />;

/** The warning triangle, filled. */
export function Warn({ size = 11 }: { size?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 12 12" width={size} height={size} className="shrink-0">
      <path d="M6 1 11 10.5H1Z" fill="currentColor" />
    </svg>
  );
}

/** One icon for each usual type of equipment; a box for any other. */
export const KIND_ICON: Record<string, ReactNode> = {
  AHU: <><circle cx="12" cy="12" r="8" /><path d="M12 12c0-3 1-5 3-5M12 12c3 0 5 1 5 3M12 12c0 3-1 5-3 5M12 12c-3 0-5-1-5-3" /></>,
  CSU: <path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6.5l2.5-2M9.5 19.5 12 17.5l2.5 2" />,
  VRV: <path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8" />,
  "BTU meter": <><path d="M4 15a8 8 0 1 1 16 0" /><path d="m12 15 4-4" /><circle cx="12" cy="15" r="1.4" /></>,
  "Energy meter": <path d="M13 3 5 13h6l-1 8 8-10h-6l1-8Z" />,
  UPS: <><rect x="3" y="7" width="16" height="10" rx="2" /><path d="M21 10.5v3M7 12h4M9 10v4" /></>,
  "Air purifier": <path d="M5 20c0-9 6-14 15-15-1 9-6 15-15 15ZM5 20l7-7" />,
};
export const OTHER_ICON = <><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></>;
