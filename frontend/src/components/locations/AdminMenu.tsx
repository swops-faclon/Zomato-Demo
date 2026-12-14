"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/* Small line icons (24 × 24 view box, drawn with the text colour). */
const icon = (paths: ReactNode, size = 18) => (
  <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    {paths}
  </svg>
);
const SHIELD = icon(<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z" />, 16);
const GRID = icon(<><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>);
const USERS = icon(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><path d="M16 4.7a3.5 3.5 0 0 1 0 6.6M18.5 14.8c1.7.8 2.8 2.5 3 5.2" /></>);

const ITEMS = [
  { href: "/admin", id: "overview", text: "Overview", note: "IOsense account and locations", icon: GRID },
  { href: "/admin?tab=users", id: "users", text: "User management", note: "Roles and sub-user access", icon: USERS },
] as const;

/**
 * The master user's Administration button in the header: a drop-down (the chevron turns when it is open) with
 * its two parts, Overview and User management, each opening that tab of the Administration page.
 * Keyboard: Enter, Space or ↓ open it on the first item, ↑ on the last; ↑ ↓ Home End move; Escape closes it and
 * gives the focus back to the button; Tab or a press outside closes it.
 */
const LOOK = {
  light: {
    open: "bg-[#F1F5FA]",
    menu: "border-[#CBD5E2] bg-white shadow-[0_8px_24px_rgba(25,40,57,0.14)]",
    item: "hover:bg-[#F1F5FA] focus-visible:bg-[#F1F5FA] focus-visible:ring-[#2F55D4]",
    icon: "bg-[#EEF2FC] text-[#2F55D4]",
    text: "text-[#192839]",
    note: "text-[#5B6B7F]",
  },
  dark: {
    open: "border-[#2A3858] text-white",
    menu: "border-[#2A3858] bg-[#0E1628] shadow-[0_14px_34px_rgba(0,0,0,0.5)]",
    item: "hover:bg-[#16213A] focus-visible:bg-[#16213A] focus-visible:ring-[#6D8BFF]",
    icon: "bg-[rgba(109,139,255,.16)] text-[#A9BAFF]",
    text: "text-[#E8EDF7]",
    note: "text-[#95A3BB]",
  },
};

export function AdminMenu({ className, tone = "light" }: { className: string; /** dark: on the dark locations page. */ tone?: keyof typeof LOOK }) {
  const look = LOOK[tone];
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLAnchorElement | null)[]>([]);
  // The item to focus once the menu is drawn (opened with the keyboard), or null (opened with a press).
  const focusOnOpen = useRef<number | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    if (focusOnOpen.current !== null) items.current[focusOnOpen.current]?.focus();
    focusOnOpen.current = null;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const openAt = (index: number) => {
    focusOnOpen.current = index;
    if (open) items.current[index]?.focus();
    else setOpen(true);
  };
  const close = (focusButton: boolean) => {
    setOpen(false);
    if (focusButton) button.current?.focus();
  };
  const onButtonKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openAt(0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      openAt(ITEMS.length - 1);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      close(true);
    }
  };
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = items.current.findIndex((el) => el === document.activeElement);
    const move = (to: number) => {
      e.preventDefault();
      items.current[(to + ITEMS.length) % ITEMS.length]?.focus();
    };
    if (e.key === "ArrowDown") move(at + 1);
    else if (e.key === "ArrowUp") move(at - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(ITEMS.length - 1);
    else if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "Tab") close(false);
  };

  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        data-testid="admin-link"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onButtonKey}
        className={`${className} gap-2 ${open ? look.open : ""}`}
      >
        {SHIELD}
        Administration
        <svg aria-hidden data-testid="admin-chevron" viewBox="0 0 20 20" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={`-mr-0.5 transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}>
          <path d="m5 7.5 5 5 5-5" />
        </svg>
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Administration"
          data-testid="admin-menu"
          onKeyDown={onMenuKey}
          className={`absolute right-0 top-full z-50 mt-1.5 w-[264px] rounded-md border p-1.5 ${look.menu}`}
        >
          {ITEMS.map((item, i) => (
            <Link
              key={item.id}
              ref={(el) => { items.current[i] = el; }}
              href={item.href}
              prefetch={false}
              role="menuitem"
              tabIndex={-1}
              data-testid={`admin-menu-${item.id}`}
              onClick={() => setOpen(false)}
              className={`flex items-center gap-3 rounded px-2.5 py-2 text-left outline-none focus-visible:ring-2 ${look.item}`}
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${look.icon}`}>{item.icon}</span>
              <span className="min-w-0">
                <span className={`block text-[14px] font-semibold ${look.text}`}>{item.text}</span>
                <span className={`block text-[12px] ${look.note}`}>{item.note}</span>
              </span>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
