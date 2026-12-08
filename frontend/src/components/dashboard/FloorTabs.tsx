import Link from "next/link";

/** The pages of the main dashboard, one tab each. A floor added later gets one line here. */
export const FLOOR_PAGES = [
  { floor: 4, label: "4th Floor", href: "/?floor=4" },
  { floor: 5, label: "5th Floor", href: "/" },
];

/** The tab strip over the main dashboard: a white bar with one tab for each floor's page. */
export function FloorTabs({ floor }: { floor: number }) {
  return (
    <nav aria-label="Floor" data-testid="floor-tabs" className="flex shrink-0 gap-[4px] overflow-x-auto rounded-[8px] bg-white px-[12px]">
      {FLOOR_PAGES.map((page) => {
        const on = page.floor === floor;
        return (
          <Link
            key={page.floor}
            href={page.href}
            prefetch={false}
            aria-current={on ? "page" : undefined}
            data-testid={`floor-tab-${page.floor}`}
            className={`-mb-px whitespace-nowrap border-b-2 px-[18px] py-[14px] text-[15px] outline-none focus-visible:bg-[#F3F4F6] ${on ? "border-[#1F2933] font-semibold text-[#1F2933]" : "border-transparent text-[#98A2B3] hover:text-[#475467]"}`}
          >
            {page.label}
          </Link>
        );
      })}
    </nav>
  );
}
