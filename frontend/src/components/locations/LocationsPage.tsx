"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DENIED_MESSAGE, type ViewerInfo } from "@/security/grants";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { AccessButtons } from "./AccessButtons";
import { EquipmentByType } from "./EquipmentByType";
import { LocationCard } from "./LocationCard";
import { AddLocationButton } from "./LocationEditor";
import { BUILDING, Icon, SEARCH } from "./locationIcons";
import { LocationsKpis } from "./LocationsKpis";
import { attentionItems, levelsOf, plural, selected, visibleLocations, type Selection, type StatusFilter } from "./locationsModel";
import { NeedsAttention } from "./NeedsAttention";
import { PortfolioView } from "./PortfolioView";

const NOTICE = {
  warn: "rounded-xl border border-[#fbb315]/35 bg-[rgba(251,179,21,.08)] px-4 py-3 text-[14px] text-[#F5D58A]",
  info: "rounded-xl border border-[#1D2942] bg-[#0E1628] px-4 py-3 text-[14px] text-[#95A3BB]",
  error: "rounded-xl border border-[#eb6263]/50 bg-[rgba(235,98,99,.1)] px-4 py-3 text-[14px] font-semibold text-[#FF9C9D]",
};

const FILTERS: [StatusFilter, string][] = [["all", "All"], ["live", "Live"], ["nodevice", "No device"]];

/**
 * The locations page: the first screen of the application, dark. The totals of what this login may see, the
 * Portfolio drawing of every floor of every building with what needs attention beside it, one card for each
 * location, and the equipment by type. Everything is drawn from the locations as they are: more floors, more
 * locations or more types of equipment and every part grows with them. Picking a floor (in the drawing or on a
 * card) shows its devices and its equipment in the top cards. It reads this application's own settings only: no
 * reading is asked of IOsense here.
 */
export function LocationsPage({ locations, viewer, signedIn, anonymous = false, denied = false }: { locations: LocationOverview[]; viewer: ViewerInfo; signedIn: boolean; /** Nobody is signed in to the application: a press on a card asks for the sign-in first. */ anonymous?: boolean; /** The server has just refused a page this person asked for. */ denied?: boolean }) {
  // Adding, changing and deleting a location: the master user, signed in to IOsense (the organisation the locations are kept for).
  const edit = viewer.kind === "master" && signedIn;
  const [selection, setSelection] = useState<Selection | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const totals = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const shown = useMemo(() => visibleLocations(locations, query, filter), [locations, query, filter]);
  const attention = useMemo(() => attentionItems(locations, signedIn, edit), [locations, signedIn, edit]);
  // A floor that is no longer listed (deleted, or the access changed) is not selected any more.
  const current = selected(locations, selection) ? selection : null;
  const floors = locations.reduce((n, l) => n + l.floors.length, 0);
  const storeys = locations.reduce((n, l) => n + levelsOf(l, signedIn).length, 0);
  const devices = locations.reduce((n, l) => n + l.devices, 0);
  const counts: Record<StatusFilter, number> = { all: locations.length, live: locations.filter((l) => l.devices > 0).length, nodevice: locations.filter((l) => l.devices === 0).length };

  /** Picks a floor (the same floor again: every floor again). From a card, the top cards come into view if they are not. */
  const select = useCallback((location: string, floor: string, scroll = false) => {
    setSelection((s) => (s?.location === location && s.floor === floor ? null : { location, floor }));
    const box = totals.current?.getBoundingClientRect();
    if (scroll && box && box.top < 0) totals.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);
  const fromCard = useCallback((location: string, floor: string) => select(location, floor, true), [select]);
  const clear = useCallback(() => setSelection(null), []);

  // "/" goes to the search; Escape lets the picked floor go.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest("input, textarea, select, [contenteditable='true']") || document.querySelector("[aria-modal='true']")) return;
      if (e.key === "/") {
        e.preventDefault();
        search.current?.focus();
      } else if (e.key === "Escape") setSelection(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div data-testid="locations-page" data-viewer={viewer.kind} data-signed-in={signedIn} className="loc-page flex min-h-dvh flex-col">
      <header className="flex min-h-16 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/[.08] bg-[rgba(7,11,21,.55)] px-4 py-3 sm:px-8">
        <div className="flex items-center gap-2.5">
          <span className="loc-primary grid h-[34px] w-[34px] place-items-center rounded-[10px] text-white">
            <Icon size={18}>{BUILDING}</Icon>
          </span>
          <p className="text-[15px] font-bold">Building Management System</p>
        </div>
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2.5">
          {anonymous ? null : (
            <span data-testid="iosense-status" data-state={signedIn ? "on" : "off"} className={`inline-flex h-[30px] items-center gap-2 rounded-full px-3 text-[12.5px] font-semibold ${signedIn ? "bg-[rgba(10,172,35,.15)] text-[#53c556]" : "bg-[rgba(251,179,21,.12)] text-[#fbb315]"}`}>
              <span className={`h-2 w-2 rounded-full ${signedIn ? "bg-[#0aac23] shadow-[0_0_0_4px_rgba(10,172,35,.22)]" : "bg-[#fbb315]"}`} />
              {signedIn ? "IOsense connected" : "IOsense signed out"}
            </span>
          )}
          <AccessButtons viewer={viewer} tone="dark" />
        </div>
      </header>

      {/* The whole width of the screen: the cards share it. */}
      <main data-testid="locations-main" className="flex w-full flex-1 flex-col gap-5 px-3 pb-10 pt-7 sm:px-8">
        {viewer.kind === "blocked" ? (
          <p role="status" data-testid="locations-blocked" className={NOTICE.warn}>Your access is suspended. Ask your IOsense master account.</p>
        ) : null}
        {denied && viewer.kind !== "blocked" ? (
          <p role="alert" data-testid="locations-denied" className={NOTICE.error}>{DENIED_MESSAGE}</p>
        ) : null}
        {anonymous ? (
          <p role="status" data-testid="locations-sign-in" className={NOTICE.info}>Sign in with the SSO token of your IOsense login. The locations and floors you were given then open here.</p>
        ) : !signedIn ? (
          <p role="status" data-testid="locations-signed-out" className={NOTICE.warn}>Not signed in to IOsense, so no values are shown. Open this dashboard with your SSO token to see live data.</p>
        ) : null}
        {viewer.kind === "sub" && locations.length === 0 ? (
          <p role="status" data-testid="locations-none" className={NOTICE.info}>No location was given to you yet. Ask your IOsense master account.</p>
        ) : null}

        {edit && locations.length === 0 ? (
          <p role="status" data-testid="locations-empty" className={NOTICE.info}>There is no location. Add one with Add location.</p>
        ) : null}

        {locations.length || edit ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="mr-auto min-w-0">
              <h1 className="text-[30px] font-bold leading-tight tracking-[-0.015em]">Locations</h1>
              <p data-testid="locations-lead" className="mt-1 text-[13.5px] text-[#95A3BB]">
                {[plural(locations.length, "location"), plural(storeys, "floor"), `${floors} with a dashboard`, signedIn ? plural(devices, "device") : null].filter(Boolean).join(" · ")}
              </p>
            </div>
            {locations.length ? (
              <label className="flex h-[42px] w-full items-center gap-2.5 rounded-[11px] border border-[#1D2942] bg-[#0C1323] px-3 text-[#66758F] focus-within:border-[#6D8BFF] sm:w-[300px]">
                <Icon size={16}>{SEARCH}</Icon>
                <span className="sr-only">Search locations or floors</span>
                <input ref={search} type="search" data-testid="locations-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search locations or floors" className="min-w-0 flex-1 bg-transparent text-[13.5px] text-[#E8EDF7] outline-none placeholder:text-[#66758F]" />
                <kbd aria-hidden className="rounded-md border border-[#1D2942] px-1.5 font-sans text-[11px] font-bold text-[#95A3BB]">/</kbd>
              </label>
            ) : null}
            {locations.length > 0 && signedIn ? (
              <div role="group" aria-label="Show locations" className="flex gap-1 rounded-[11px] border border-[#1D2942] bg-[#0C1323] p-1">
                {FILTERS.map(([key, text]) => (
                  <button key={key} type="button" data-testid={`locations-filter-${key}`} aria-pressed={filter === key} onClick={() => setFilter(key)} className={`flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold ${filter === key ? "bg-[rgba(109,139,255,.14)] text-[#C7D3FF] shadow-[inset_0_0_0_1px_rgba(109,139,255,.35)]" : "text-[#95A3BB] hover:text-[#E8EDF7]"}`}>
                    {text} <span className="text-[11.5px] text-[#66758F]">{counts[key]}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {edit ? <AddLocationButton className="loc-primary inline-flex h-[42px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-[11px] px-4 text-[14px] font-semibold text-white hover:brightness-110" /> : null}
          </div>
        ) : null}

        {locations.length ? (
          <>
            {/* The totals of what this login may see: a sub-user's count only the locations and floors they were given. */}
            <div ref={totals} className="scroll-mt-4">
              <LocationsKpis locations={locations} signedIn={signedIn} selection={current} onSelect={select} onClear={clear} />
            </div>
            <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
              <PortfolioView locations={shown} all={locations} signedIn={signedIn} selection={current} onSelect={select} onClear={clear} />
              <NeedsAttention items={attention} />
            </div>
            {shown.length ? (
              <div data-testid="locations-grid" className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] items-stretch gap-4">
                {shown.map((location) => (
                  <LocationCard key={location.id} location={location} signedIn={signedIn} edit={edit} selection={current} onSelect={fromCard} />
                ))}
              </div>
            ) : (
              <p data-testid="locations-no-match" className={`${NOTICE.info} text-center`}>
                No location matches{query.trim() ? ` “${query.trim()}”` : ""}.{" "}
                <button type="button" onClick={() => { setQuery(""); setFilter("all"); }} className="cursor-pointer font-semibold text-[#A9BAFF] hover:underline">
                  Show all
                </button>
              </p>
            )}
            <EquipmentByType locations={locations} signedIn={signedIn} />
          </>
        ) : null}
      </main>
    </div>
  );
}
