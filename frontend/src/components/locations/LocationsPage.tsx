import Link from "next/link";
import { DENIED_MESSAGE, type ViewerInfo } from "@/security/grants";
import { orderedKinds, sumKinds } from "@/services/dashboard/equipmentKinds";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { CARD_STOREYS_SHOWN } from "@/services/dashboard/locations";
import { AccessButtons } from "./AccessButtons";
import { AddLocationCard, EditLocationButton, NoPicture } from "./LocationEditor";

const chip = "whitespace-nowrap rounded-full border px-2.5 py-1 text-[11.5px] font-semibold";
/** The height of the drawing and the picture on every card: ten floors of 16 px with 3 px between them. */
const VISUAL = "h-[187px]";

/**
 * A drawing of the building: one slab for each floor, the ground floor at the bottom. A floor with a
 * dashboard carries its number and opens that floor's dashboard. A building of more than ten floors
 * scrolls; it opens at the ground floor.
 */
function Building({ location }: { location: LocationOverview }) {
  const storeys = Math.max(location.storeys, 1);
  const byLevel = new Map(location.floors.map((f) => [f.number, f]));
  const scrolls = storeys > CARD_STOREYS_SHOWN;
  const slab = "flex h-[16px] shrink-0 items-center justify-center rounded-[2px] border text-[11px] font-semibold leading-none";
  return (
    <div
      role="group"
      aria-label={`Building of ${location.name}: ${storeys} ${storeys === 1 ? "floor" : "floors"}, ${location.floors.length} with a dashboard`}
      data-testid={`location-building-${location.id}`}
      data-storeys={storeys}
      data-scrolls={scrolls}
      // Column reversed: level 1 is the first slab and stands at the bottom, where a scroll starts too.
      className={`${VISUAL} flex w-[84px] shrink-0 flex-col-reverse gap-[3px] ${scrolls ? "overflow-y-scroll pr-1 [scrollbar-width:thin]" : "overflow-hidden"}`}
    >
      {Array.from({ length: storeys }, (_, i) => i + 1).map((level) => {
        const floor = byLevel.get(level);
        if (!floor) return <div key={level} title={`Floor ${level}: no dashboard`} className={`${slab} border-[#CBD5E2] bg-white`} />;
        return location.dashboard ? (
          <Link key={level} href={floor.href} prefetch={false} data-testid={`location-floor-${floor.key}`} title={`Open ${floor.name}`} aria-label={`Open ${floor.name}`} className={`${slab} border-[#2F55D4] bg-[#E6EBFA] text-[#2F55D4] hover:bg-[#2F55D4] hover:text-white focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_rgba(47,85,212,0.45)]`}>
            {level}
          </Link>
        ) : (
          <div key={level} data-testid={`location-floor-${floor.key}`} title={floor.name} className={`${slab} border-[#2F55D4] bg-[#E6EBFA] text-[#2F55D4]`}>
            {level}
          </div>
        );
      })}
    </div>
  );
}

/** The location's picture, or a blank one when it has none. */
function Picture({ location }: { location: LocationOverview }) {
  return (
    <div className={`${VISUAL} min-w-0 flex-1 overflow-hidden rounded-md border border-[#CBD5E2]`}>
      {location.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- the location's own picture, served by the app with its version in the address
        <img data-testid={`location-image-${location.id}`} src={location.image} alt={location.name} className="h-full w-full object-cover" />
      ) : (
        <div data-testid={`location-image-none-${location.id}`} className="h-full w-full">
          <NoPicture />
        </div>
      )}
    </div>
  );
}

/**
 * The building's floors: how many are active (have a dashboard, the floors lit in the drawing), in green with a
 * dot, out of all its floors, in grey: "● 3 / 9", "Floors active".
 */
function FloorsStat({ location }: { location: LocationOverview }) {
  const active = location.floors.length;
  const total = Math.max(location.storeys, 1);
  return (
    <div className="min-w-0" title={`${active} of ${total} ${total === 1 ? "floor has" : "floors have"} a dashboard`}>
      <div data-testid={`location-floors-${location.id}`} data-active={active} data-total={total} className="flex items-center gap-1.5 text-[20px] font-bold leading-tight">
        <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${active ? "bg-[#008542]" : "bg-[#9AA8B8]"}`} />
        <span aria-hidden className="flex items-baseline gap-1 whitespace-nowrap">
          <span data-testid={`location-floors-active-${location.id}`} className={active ? "text-[#008542]" : "text-[#40566D]"}>{active}</span>
          <span className="text-[16px] font-semibold text-[#6B7B8E]">
            / <span data-testid={`location-storeys-${location.id}`}>{total}</span>
          </span>
        </span>
        <span className="sr-only">{`${active} of ${total} floors active`}</span>
      </div>
      <div aria-hidden className="truncate text-[12px] text-[#40566D]">Floors active</div>
    </div>
  );
}

/**
 * The Equipment total of the locations this login may see, with what it is made of: the zones and devices
 * (in blue), then each type of equipment (AHU, CSU, VRV, …) with its count.
 */
function EquipmentTotal({ locations, devices, signedIn }: { locations: LocationOverview[]; devices: number; signedIn: boolean }) {
  const equipment = locations.reduce((n, l) => n + l.equipment, 0);
  const zones = locations.reduce((n, l) => n + l.zones, 0);
  const kinds = orderedKinds(sumKinds(locations.map((l) => l.kinds)));
  const chip = "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] leading-none";
  return (
    <div data-testid="locations-equipment" className="col-span-3 min-w-0 rounded-lg border border-[#CBD5E2] bg-white px-5 py-4 lg:col-span-1">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span data-testid="locations-total-equipment" className="text-[30px] font-bold leading-tight text-[#192839]">{signedIn ? equipment : "--"}</span>
        <span className="text-[13px] text-[#40566D]">Equipment</span>
      </div>
      {signedIn ? (
        <ul aria-label="Zones, devices and equipment by type" className="mt-2.5 flex flex-wrap gap-1.5">
          <li data-testid="locations-kind-zones" data-count={zones} className={`${chip} border-[#C9D5F5] bg-[#EEF2FC] text-[#2F55D4]`}>
            Zones <b className="font-bold">{zones}</b>
          </li>
          <li data-testid="locations-kind-devices" data-count={devices} className={`${chip} border-[#C9D5F5] bg-[#EEF2FC] text-[#2F55D4]`}>
            Devices <b className="font-bold">{devices}</b>
          </li>
          {kinds.map(([kind, count]) => (
            <li key={kind} data-testid="locations-kind" data-kind={kind} data-count={count} className={`${chip} border-[#D8E0EA] bg-[#F6F8FB] text-[#40566D]`}>
              {kind} <b className="font-bold text-[#192839]">{count}</b>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Stat({ value, label, testid, title }: { value: number | string; label: string; testid?: string; title?: string }) {
  return (
    <div className="min-w-0" title={title}>
      <div data-testid={testid} className="text-[20px] font-bold leading-tight text-[#192839]">{value}</div>
      <div className="truncate text-[12px] text-[#40566D]">{label}</div>
    </div>
  );
}

/**
 * One location: its name and status (with the pencil for the master user), the building with its
 * picture, then the counts right above Open dashboards and 3D view. Every card has the same layout,
 * so the counts and the buttons stand at the same height in each.
 */
function LocationCard({ location, signedIn, edit }: { location: LocationOverview; signedIn: boolean; edit: boolean }) {
  const empty = location.floors.length === 0;
  const live = location.devices > 0;
  return (
    <section data-testid={`location-card-${location.id}`} data-floors={location.floors.length} data-devices={location.devices} data-equipment={location.equipment} data-zones={location.zones} data-storeys={location.storeys} className={`flex min-w-0 flex-col gap-4 rounded-lg border bg-white p-4 ${live ? "border-[#2F55D4] shadow-[0_0_0_1px_#2F55D4]" : "border-[#CBD5E2]"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 data-testid={`location-name-${location.id}`} title={location.name} className="truncate text-[22px] font-bold leading-tight text-[#2F55D4]">{location.name}</h2>
          <p className="truncate text-[13px] text-[#40566D]">{empty ? "No floor yet" : `${location.floors.length} ${location.floors.length === 1 ? "floor" : "floors"} with a dashboard`}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span data-testid={`location-status-${location.id}`} className={`${chip} ${live ? "border-[#008542] bg-[#F3FBF4] text-[#008542]" : "border-[#CBD5E2] bg-[#F1F5FA] text-[#40566D]"}`}>{live ? "Live" : empty ? "Setup pending" : "No device mapped yet"}</span>
          {edit ? <EditLocationButton location={{ id: location.id, name: location.name, storeys: location.storeys, minStoreys: location.minStoreys, image: location.image, builtIn: location.builtIn }} /> : null}
        </div>
      </div>
      <div className="flex gap-3">
        <Building location={location} />
        <Picture location={location} />
      </div>
      {/* The counts stay with the buttons, at the foot of the card. */}
      <div className="mt-auto flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-2 border-t border-[#CBD5E2] pt-3">
          <FloorsStat location={location} />
          <Stat value={signedIn ? location.devices : "--"} label="Devices mapped" testid={`location-devices-${location.id}`} />
          <Stat value={signedIn ? location.equipment : "--"} label="Equipment" testid={`location-equipment-${location.id}`} title={signedIn ? orderedKinds(location.kinds).map(([k, n]) => `${k} ${n}`).join(" · ") || undefined : undefined} />
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Each button is there only when the person may open that view; the server checks the same when it is pressed. */}
          {location.dashboard ? (
            <Link href={location.href} prefetch={false} data-testid={`location-open-${location.id}`} className={`inline-flex min-h-[44px] items-center rounded px-4 text-[14px] font-semibold ${empty ? "border border-[#2F55D4] bg-white text-[#2F55D4] hover:bg-[#E6EBFA]" : "bg-[#2F55D4] text-white hover:bg-[#3E56F1]"}`}>
              {empty ? "Set up location →" : "Open dashboards →"}
            </Link>
          ) : null}
          {empty || !location.threeD ? null : (
            <Link href={location.href3d} prefetch={false} data-testid={`location-3d-${location.id}`} className="inline-flex min-h-[44px] items-center rounded border border-[#CBD5E2] bg-white px-4 text-[14px] font-semibold text-[#2F55D4] hover:bg-[#F1F5FA]">
              3D view
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * The locations page: the first screen of the application. One card for each location the person
 * may see, with its floors and what is saved for them (how many devices are mapped, how much
 * equipment is listed). It reads this application's own settings only: no reading is asked of IOsense here.
 */
export function LocationsPage({ locations, viewer, signedIn, anonymous = false, denied = false }: { locations: LocationOverview[]; viewer: ViewerInfo; signedIn: boolean; /** Nobody is signed in to the application: a press on a card asks for the sign-in first. */ anonymous?: boolean; /** The server has just refused a page this person asked for. */ denied?: boolean }) {
  const floors = locations.reduce((n, l) => n + l.floors.length, 0);
  const devices = locations.reduce((n, l) => n + l.devices, 0);
  // Adding and changing a location: the master user, signed in to IOsense (the organisation the locations are kept for).
  const edit = viewer.kind === "master" && signedIn;
  return (
    <div data-testid="locations-page" data-viewer={viewer.kind} data-signed-in={signedIn} className="flex min-h-dvh flex-col gap-3">
      <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 rounded bg-white px-5 py-3">
        <h1 className="text-[18px] font-bold text-[#192839]">Building Management System</h1>
        <AccessButtons viewer={viewer} />
      </header>
      {/* The whole width of the screen: the cards share it. */}
      <main data-testid="locations-main" className="flex w-full flex-1 flex-col gap-5 px-2 py-4 sm:px-6">
        {viewer.kind === "blocked" ? (
          <p role="status" data-testid="locations-blocked" className="rounded border border-[#F2D58A] bg-[#FFF8E1] px-4 py-3 text-[14px] text-[#7A5600]">Your access is suspended. Ask your IOsense master account.</p>
        ) : null}
        {denied && viewer.kind !== "blocked" ? (
          <p role="alert" data-testid="locations-denied" className="rounded border border-[#B42318] bg-[#FDF5F4] px-4 py-3 text-[14px] font-semibold text-[#B42318]">{DENIED_MESSAGE}</p>
        ) : null}
        {anonymous ? (
          <p role="status" data-testid="locations-sign-in" className="rounded border border-[#CBD5E2] bg-white px-4 py-3 text-[14px] text-[#40566D]">Sign in with the SSO token of your IOsense login. The locations and floors you were given then open here.</p>
        ) : !signedIn ? (
          <p role="status" data-testid="locations-signed-out" className="rounded border border-[#F2D58A] bg-[#FFF8E1] px-4 py-3 text-[14px] text-[#7A5600]">Not signed in to IOsense, so no values are shown. Open this dashboard with your SSO token to see live data.</p>
        ) : null}
        {viewer.kind === "sub" && locations.length === 0 ? (
          <p role="status" data-testid="locations-none" className="rounded border border-[#CBD5E2] bg-white px-4 py-3 text-[14px] text-[#40566D]">No location was given to you yet. Ask your IOsense master account.</p>
        ) : null}
        {locations.length ? (
          <>
            {/* The totals of what this login may see: a sub-user's count only the locations and floors they were given. */}
            <div className="grid grid-cols-3 gap-3 lg:grid-cols-[1fr_1fr_1fr_2fr]">
              {[
                { value: locations.length, label: "Locations", id: "locations" },
                { value: floors, label: "Floors with a dashboard", id: "floors" },
                { value: signedIn ? devices : "--", label: "Devices mapped", id: "devices" },
              ].map((total) => (
                <div key={total.id} className="min-w-0 rounded-lg border border-[#CBD5E2] bg-white px-3 py-4 sm:px-5">
                  <div data-testid={`locations-total-${total.id}`} className="text-[30px] font-bold leading-tight text-[#192839]">{total.value}</div>
                  <div className="text-[13px] text-[#40566D]">{total.label}</div>
                </div>
              ))}
              <EquipmentTotal locations={locations} devices={devices} signedIn={signedIn} />
            </div>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch">
              <div data-testid="locations-grid" className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fit,minmax(290px,1fr))] items-stretch gap-4">
                {locations.map((location) => (
                  <LocationCard key={location.id} location={location} signedIn={signedIn} edit={edit} />
                ))}
              </div>
              {/* Add location: a column on the right of the cards (under them on a phone). */}
              {edit ? <AddLocationCard /> : null}
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
