import Link from "next/link";

const FLOOR_PAGES = [
  { floor: 5, label: "5th Floor", href: "/" },
  { floor: 4, label: "4th Floor", href: "/?floor=4" },
];

/** The two pages of the main dashboard, one tab each: the 5th floor and the 4th floor. */
export function FloorTabs({ floor }: { floor: number }) {
  return (
    <nav aria-label="Floor" data-testid="floor-tabs" className="flex shrink-0 gap-[2px] self-stretch max-lg:min-h-[2.25rem]">
      {FLOOR_PAGES.map((page) => {
        const on = page.floor === floor;
        return (
          <Link
            key={page.floor}
            href={page.href}
            prefetch={false}
            aria-current={on ? "page" : undefined}
            data-testid={`floor-tab-${page.floor}`}
            className={`flex items-center whitespace-nowrap border-b-2 px-3 text-[14px] outline-none focus-visible:bg-[#F3F4F6] ${on ? "border-[#1F2933] font-semibold text-[#1F2933]" : "border-transparent text-[#98A2B3] hover:text-[#475467]"}`}
          >
            {page.label}
          </Link>
        );
      })}
    </nav>
  );
}
