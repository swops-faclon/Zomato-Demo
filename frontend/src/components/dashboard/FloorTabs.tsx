"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState, useTransition, type MouseEvent } from "react";
import { goneSeen, keepGone, useGoneDashboards } from "@/components/floors/GoneDashboards";
import { useFloorSettings } from "@/components/floors/useFloorSettings";
import { announceFloorChange } from "@/components/floorSync";
import { AddFloorDialog } from "@/components/floors/AddFloorDialog";
import { FloorSettingsDialog } from "@/components/floors/FloorSettingsDialog";
import { FLOOR_LIST, useFloors } from "@/components/floors/useFloors";
import { LocationBar } from "@/components/locations/LocationBar";
import { useLocation, useViewer } from "@/components/locations/LocationContext";
import { mayManage, mayOn } from "@/security/grants";
import { floorHref } from "@/services/dashboard/floors";
import { floorsOf, locationHref } from "@/services/dashboard/locations";

/** The built-in pages of the main dashboard (Gurgaon). A floor added with the + button gets its tab from the saved list of floors. */
export const FLOOR_PAGES = [
  { floor: 4, label: "4th Floor", href: "/gurgaon?floor=4" },
  { floor: 5, label: "5th Floor", href: "/gurgaon" },
];

const tab = "flex items-center gap-2 whitespace-nowrap border-b-2 px-[18px] py-[14px] text-[15px] outline-none focus-visible:bg-[#F3F4F6]";

/**
 * The tab strip over the main dashboard: a white bar with one tab for each floor's page, from the
 * lowest level up, and (signed in) the + button that adds a floor. A pressed tab is marked at once
 * and the page under it stays until the floor is ready: no blank screen while a floor loads.
 */
export function FloorTabs({ floor, live = true }: { floor: number; /** False on a signed-out page. */ live?: boolean }) {
  const router = useRouter();
  // The location of this page: its own floors only are listed, and a new floor is added to it.
  const location = useLocation();
  const viewer = useViewer();
  const { floors: every, signedIn, set } = useFloors(live);
  const floors = floorsOf(every, location.id);
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  // The floor whose tab was pressed, while its page is on its way.
  const [target, setTarget] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  // A built-in floor whose dashboard was deleted has no tab: as the server read it for this page, then as the
  // settings read in this browser say (a deletion made in another tab takes the tab away here too).
  const served = useGoneDashboards();
  const { all: saved, read } = useFloorSettings(live);
  const [seen, setSeen] = useState<string[]>([]);
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this browser's storage, which the server cannot see
    if (served === null) setSeen(goneSeen());
  }, [served]);
  const gone = read ? ["4", "5"].filter((k) => saved[k]?.dashboardDeleted) : (served ?? seen);
  const goneKey = gone.join(",");
  useEffect(() => {
    if (read || served !== null) keepGone(goneKey ? goneKey.split(",") : []);
  }, [read, served, goneKey]);
  const pages = [...(location.builtIn ? FLOOR_PAGES : []).filter((p) => !gone.includes(String(p.floor)) && mayOn(viewer, location.id, String(p.floor), "view")).map((p) => ({ ...p, record: null as (typeof floors)[number] | null })), ...floors.map((f) => ({ floor: f.number, label: f.name, href: floorHref(f), record: f }))].sort((a, b) => a.floor - b.floor);
  const here = floors.find((f) => f.number === floor);
  // The name of an added floor is the Edit right's, and taking the floor away is the Delete right's: each by itself.
  const mayEdit = !!here && mayOn(viewer, location.id, here.id, "edit");
  const mayRemove = !!here && mayOn(viewer, location.id, here.id, "delete");
  const going = pending ? target : null;
  const open = (e: MouseEvent, page: { floor: number; href: string }) => {
    // A press with a modifier key (new tab, new window) is the browser's own.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (page.floor === floor) return;
    setTarget(page.floor);
    startTransition(() => router.push(page.href));
  };
  return (
    <>
      <LocationBar />
      <nav aria-label="Floor" data-testid="floor-tabs" data-loading={going ?? ""} className="relative flex shrink-0 items-center gap-[4px] overflow-x-auto overflow-y-hidden rounded-[8px] bg-white px-[12px]">
        {pages.map((page) => {
          const on = page.floor === floor;
          const next = page.floor === going;
          return (
            <Link
              key={page.record?.id ?? page.floor}
              href={page.href}
              prefetch={false}
              aria-current={on ? "page" : undefined}
              aria-busy={next || undefined}
              data-testid={`floor-tab-${page.floor}`}
              data-floor-id={page.record?.id}
              onClick={(e) => open(e, page)}
              className={`${tab} ${on && going === null ? "border-[#1F2933] font-semibold text-[#1F2933]" : next ? "border-[#2F55D4] font-semibold text-[#1F2933]" : "border-transparent text-[#98A2B3] hover:text-[#475467]"}`}
            >
              {page.label}
              {next ? <span aria-hidden data-testid="floor-tab-loading" className="h-[13px] w-[13px] animate-spin rounded-full border-2 border-[#D0D6E7] border-t-[#2F55D4]" /> : null}
            </Link>
          );
        })}
        {signedIn && mayManage(viewer) ? (
          <button type="button" data-testid="floor-add" aria-haspopup="dialog" aria-label="Add a new floor" title={floors.length >= location.levels.length ? "Every free level of the building has a floor" : "Add a new floor"} onClick={() => setAdding(true)} className="ml-1 flex h-[30px] w-[30px] shrink-0 cursor-pointer items-center justify-center rounded border border-[#CBD5E2] bg-white text-[18px] font-semibold leading-none text-[#2F55D4] hover:bg-[#E6EBFA]">
            +
          </button>
        ) : null}
        {signedIn && here && mayEdit ? (
          <button type="button" data-testid="floor-settings" aria-haspopup="dialog" onClick={() => setSettings(true)} className="ml-auto shrink-0 cursor-pointer rounded border border-[#CBD5E2] bg-white px-3 py-1 text-[13px] font-semibold text-[#40566D] hover:bg-[#F1F5FA]">
            Floor settings
          </button>
        ) : signedIn && here && mayRemove ? (
          <button type="button" data-testid="floor-delete" aria-haspopup="dialog" onClick={() => setSettings(true)} className="ml-auto shrink-0 cursor-pointer rounded border border-[#B42318] bg-white px-3 py-1 text-[13px] font-semibold text-[#B42318] hover:bg-[#FDF5F4]">
            Delete Floor
          </button>
        ) : null}
        {going !== null ? <span role="status" className="sr-only">Loading {pages.find((p) => p.floor === going)?.label}…</span> : null}
      </nav>
      {adding && mayManage(viewer) ? (
        <AddFloorDialog
          floors={floors}
          location={location}
          onClose={() => setAdding(false)}
          onAdded={(added, all) => {
            set(all);
            announceFloorChange(FLOOR_LIST);
            setAdding(false);
            setTarget(added.number);
            startTransition(() => router.push(floorHref(added)));
          }}
        />
      ) : null}
      {settings && here && (mayEdit || mayRemove) ? (
        <FloorSettingsDialog
          floor={here}
          mayEdit={mayEdit}
          mayRemove={mayRemove}
          taken={pages.filter((p) => p.floor !== here.number).map((p) => p.label.toLowerCase())}
          onClose={() => setSettings(false)}
          onRenamed={(_renamed, all) => {
            set(all);
            announceFloorChange(FLOOR_LIST);
            setSettings(false);
            router.refresh();
          }}
          onRemoved={(all) => {
            set(all);
            announceFloorChange(FLOOR_LIST);
            setSettings(false);
            router.push(locationHref(location.id));
          }}
        />
      ) : null}
    </>
  );
}
