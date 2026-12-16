"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { EditClose, useEditPanel } from "@/components/editing/EditPanel";
import { SIZES } from "@/components/editing/MappingWindow";
import { sameDraft } from "@/components/editing/sameDraft";
import { DEFAULT_ICON, DEFAULT_LOOK, findIcons, ICON_CATEGORIES, iconColorOf, iconLabel, isHexColor, isIconPx, NO_ICON, type AreaIcon, type IconCategory, type IconLook, type IconName } from "@/services/dashboard/areaIcon";
import { IconLookFields } from "./IconLookFields";
import { ICONS } from "./icons";

/** How much two colours differ in light, as WCAG counts it: 1 is not at all. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const plain = "cursor-pointer rounded-md border border-[#CFD3D8] bg-white px-3.5 py-[7px] text-[13px] font-semibold hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-50";

/**
 * The icon selector of one card of a pop-up: the library by category with a search, how the icon looks, and the card as
 * it will be. Nothing is changed until Apply, and then only this card's icon; it is saved with the pop-up. An edit panel
 * like the others (EditPanel.tsx): its ✕, Cancel and Escape ask first when something was changed.
 */
export function IconPicker({ name, icon: saved, preview, onApply, onClose }: {
  /** The card's name. */
  name: string;
  icon: AreaIcon;
  /** The card drawn with an icon, and what to say about it. */
  preview: (icon: AreaIcon) => { card: ReactNode; note: string };
  onApply: (icon: AreaIcon) => void;
  onClose: () => void;
}) {
  const before: AreaIcon = saved.icon ? { icon: saved.icon, iconSize: saved.iconSize, iconColor: saved.iconColor, iconBackground: saved.iconBackground, iconPosition: saved.iconPosition, iconEnabled: saved.iconEnabled } : NO_ICON;
  const [picked, setPicked] = useState<IconName | null>(saved.icon ?? null);
  const [look, setLook] = useState<IconLook>(() => ({ ...DEFAULT_LOOK, ...(saved.icon ? (Object.fromEntries(Object.entries(before).filter(([key, v]) => key !== "icon" && v !== undefined)) as Partial<IconLook>) : {}) }));
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<IconCategory["id"] | "">("");
  const found = findIcons(search, category);
  const draft: AreaIcon = picked ? { icon: picked, ...look } : NO_ICON;
  const ready = !picked || typeof look.iconSize !== "number" || isIconPx(look.iconSize);

  const apply = () => {
    if (!ready) return;
    onApply(draft);
    onClose();
  };
  const { close, question } = useEditPanel({ dirty: !sameDraft(draft, before), onSave: apply, onClose });
  const searchBox = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Ready to type in; on a touch screen that would bring up the keyboard over the icons.
    if (window.matchMedia("(pointer: fine)").matches) searchBox.current?.focus({ preventScroll: true });
    // The icon the card has is in view.
    const on = grid.current?.querySelector<HTMLElement>("[data-picked=true]");
    if (on && grid.current) grid.current.scrollTop = on.offsetTop - grid.current.clientHeight / 2;
  }, []);

  const { card, note } = preview(draft);
  const faint = picked && look.iconEnabled && contrast(iconColorOf(look.iconColor), isHexColor(look.iconBackground) ? look.iconBackground : "#FFFFFF") < 1.3;
  const chip = (on: boolean) => `cursor-pointer whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[12px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#2F55D4]/40 ${on ? "border-[#2F55D4] bg-[#2F55D4] text-white" : "border-[#CFD3D8] bg-white text-[#40566D] hover:bg-[#F3F4F5]"}`;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#141C26]/45 p-[16px] max-sm:p-[8px]" data-testid="ip-overlay">
      <section role="dialog" aria-modal="true" aria-labelledby="ip-title" data-testid="ip-panel" data-icon={picked ?? ""} className={`${SIZES} flex max-h-full w-full max-w-[900px] flex-col overflow-hidden rounded-[10px] bg-white text-[13px] leading-[1.35] text-[#1F2933] shadow-2xl`}>
        <header className="flex shrink-0 items-center gap-3 border-b border-[#DFE4EA] px-5 py-3 max-sm:px-3">
          <div className="min-w-0 flex-1">
            <h2 id="ip-title" className="truncate text-[17px] font-semibold leading-tight text-[#192839]">Icon · {name}</h2>
            <p className="text-[12.5px] text-[#5B6673]">Only this card gets it. Its data and how it is worked out stay as they are.</p>
          </div>
          <EditClose testId="ip-close" onClose={close} />
        </header>
        <div data-testid="ip-body" className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
          <div className="flex min-w-0 flex-1 flex-col gap-2.5 p-5 pb-3 max-sm:p-3 md:min-h-0">
            <input ref={searchBox} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search Icon…" aria-label="Search Icon" data-testid="ip-search" className="h-[34px] w-full shrink-0 rounded-md border border-[#CBD2DA] bg-white px-3 text-[13px] outline-none placeholder:text-[#66717E] focus:border-[#2F55D4]" />
            <div role="group" aria-label="Category" data-testid="ip-categories" className="flex shrink-0 gap-1.5 max-md:overflow-x-auto max-md:pb-1 md:flex-wrap">
              <button type="button" aria-pressed={!category} data-testid="ip-category-all" onClick={() => setCategory("")} className={chip(!category)}>All</button>
              {ICON_CATEGORIES.map((c) => (
                <button key={c.id} type="button" title={c.name} aria-pressed={category === c.id} data-testid={`ip-category-${c.id}`} onClick={() => setCategory(c.id)} className={chip(category === c.id)}>{c.label}</button>
              ))}
            </div>
            <div ref={grid} role="radiogroup" aria-label="Icon" data-testid="ip-grid" data-count={found.length} className="relative grid h-[240px] shrink-0 grid-cols-[repeat(auto-fill,minmax(78px,1fr))] content-start gap-1.5 overflow-y-auto rounded-md border border-[#DFE4EA] bg-[#FAFBFC] p-1.5 md:h-[390px] md:min-h-[120px] md:shrink">
              {found.map((n) => {
                const Drawing = ICONS[n];
                const on = picked === n;
                return (
                  <label key={n} title={`${iconLabel(n)} (${n})`} data-picked={on} className={`relative flex flex-col items-center gap-1 rounded-[6px] border px-1 pb-1.5 pt-2 focus-within:has-[:focus-visible]:ring-2 focus-within:has-[:focus-visible]:ring-[#2F55D4]/40 ${on ? "border-[#2F55D4] bg-[#E4EAFD] text-[#2F55D4]" : "border-transparent text-[#40566D] hover:border-[#CBD2DA] hover:bg-white"}`}>
                    <input type="radio" name="ip-icon" value={n} aria-label={iconLabel(n)} checked={on} onChange={() => setPicked(n)} data-testid={`ip-icon-${n}`} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
                    <Drawing aria-hidden="true" size={22} strokeWidth={2} />
                    <span className="line-clamp-2 w-full text-center text-[10.5px] leading-[1.2]">{iconLabel(n)}</span>
                  </label>
                );
              })}
              {found.length ? null : <p data-testid="ip-none" className="col-span-full px-2 py-6 text-center text-[12.5px] text-[#5B6673]">No icon is called that{category ? " in this category" : ""}. Try another word, such as “power” or “water”.</p>}
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-3 border-[#DFE4EA] p-5 max-md:border-t max-sm:p-3 md:w-[320px] md:overflow-y-auto md:border-l">
            <div>
              <p className="mb-1 text-[12px] font-semibold text-[#40566D]">Preview</p>
              <div data-testid="ip-preview" className="flex min-h-[112px] items-center justify-center overflow-hidden rounded-md bg-[#E9EDF3] p-2.5">{card}</div>
              <p data-testid="ip-note" className="mt-1 text-[11.5px] leading-snug text-[#5B6673]">{faint ? "This colour can hardly be seen on this background. " : ""}{note}</p>
            </div>
            <fieldset disabled={!picked} data-testid="ip-look" className={`min-w-0 ${picked ? "" : "opacity-50"}`}>
              <IconLookFields look={look} onChange={(change) => setLook((old) => ({ ...old, ...change }))} />
            </fieldset>
          </div>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[#DFE4EA] px-5 py-3 max-sm:px-3">
          <button type="button" data-testid="ip-remove" disabled={!picked} onClick={() => setPicked(null)} className={`${plain} text-[#B42318]`}>Remove icon</button>
          <button type="button" data-testid="ip-default" title={`The ${iconLabel(DEFAULT_ICON).toLowerCase()}, medium, before the title`} onClick={() => { setPicked(DEFAULT_ICON); setLook(DEFAULT_LOOK); }} className={plain}>Default icon</button>
          <span className="ml-auto flex gap-2">
            <button type="button" data-testid="ip-cancel" onClick={close} className={plain}>Cancel</button>
            <button type="button" data-testid="ip-apply" disabled={!ready} onClick={apply} className="cursor-pointer rounded-md border border-[#1F2933] bg-[#1F2933] px-4 py-[7px] text-[13px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">Apply</button>
          </span>
        </footer>
      </section>
      {question}
    </div>
  );
}
