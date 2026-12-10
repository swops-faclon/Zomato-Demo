import Link from "next/link";
import type { ReactNode } from "react";
import { DENIED_MESSAGE, type ViewerInfo } from "@/security/grants";
import type { LocationOverview } from "@/services/dashboard/locationOverview";
import { AccessButtons } from "./AccessButtons";

const chip = "whitespace-nowrap rounded-full border px-3 py-1 text-[12px] font-semibold";

/** A small drawing of the building: one slab for each level, the levels that have a dashboard marked with their number. */
function Building({ location }: { location: LocationOverview }) {
  const storeys = Math.max(location.storeys, 1);
  const slab = storeys > 6 ? 12 : 18;
  const gap = 3;
  const height = storeys * (slab + gap);
  const withDashboard = new Set(location.floors.map((f) => f.number));
  return (
    <svg width="96" height={height} viewBox={`0 0 96 ${height}`} className="shrink-0" role="img" aria-label={`Building of ${location.name}: ${location.floors.length} of ${storeys} levels have a dashboard`}>
      {Array.from({ length: storeys }, (_, i) => {
        const level = storeys - i;
        const on = withDashboard.has(level);
        const y = i * (slab + gap);
        return (
          <g key={level}>
            <rect x="8" y={y + 1} width="80" height={slab} rx="2" fill={on ? "#E6EBFA" : "#FFFFFF"} stroke={on ? "#2F55D4" : "#CBD5E2"} />
            {on ? (
              <text x="48" y={y + 1 + slab / 2 + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="#2F55D4">
                {level}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

function Stat({ value, label, testid }: { value: number | string; label: string; testid?: string }) {
  return (
    <div className="min-w-0">
      <div data-testid={testid} className="text-[20px] font-bold leading-tight text-[#192839]">{value}</div>
      <div className="text-[12px] text-[#40566D]">{label}</div>
    </div>
  );
}

function LocationCard({ location, signedIn, manage, anonymous }: { location: LocationOverview; signedIn: boolean; manage: boolean; anonymous: boolean }) {
  const empty = location.floors.length === 0;
  const live = location.devices > 0;
  return (
    <section data-testid={`location-card-${location.id}`} data-floors={location.floors.length} data-devices={location.devices} className={`flex min-w-0 flex-1 basis-[320px] flex-col gap-4 rounded-lg bg-white p-5 ${live ? "border-2 border-[#2F55D4]" : "border border-[#CBD5E2]"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-[24px] font-bold leading-tight text-[#2F55D4]">{location.name}</h2>
          <p className="text-[13px] text-[#40566D]">{empty ? "No floor yet" : `${location.floors.length} ${location.floors.length === 1 ? "floor" : "floors"} with a dashboard`}</p>
        </div>
        <span data-testid={`location-status-${location.id}`} className={`${chip} ${live ? "border-[#008542] bg-[#F3FBF4] text-[#008542]" : "border-[#CBD5E2] bg-[#F1F5FA] text-[#40566D]"}`}>{live ? "Live" : empty ? "Setup pending" : "No device mapped yet"}</span>
      </div>
      <div className="flex items-end gap-4">
        <Building location={location} />
        <div className="flex min-w-0 flex-wrap gap-2">
          {location.floors.map((floor) =>
            location.dashboard ? (
              <Link key={floor.key} href={floor.href} prefetch={false} data-testid={`location-floor-${floor.key}`} className="max-w-full truncate rounded-full bg-[#E6EBFA] px-3 py-1 text-[12px] font-medium text-[#192839] hover:bg-[#D0D6E7]">
                {floor.name}
              </Link>
            ) : (
              <span key={floor.key} data-testid={`location-floor-${floor.key}`} className="max-w-full truncate rounded-full bg-[#E6EBFA] px-3 py-1 text-[12px] font-medium text-[#192839]">{floor.name}</span>
            ),
          )}
        </div>
      </div>
      {empty ? (
        <p className="rounded border border-[#CBD5E2] bg-[#F1F5FA] p-3 text-[13px] leading-relaxed text-[#40566D]">
          <b className="text-[#192839]">No floor yet.</b> {signedIn ? (manage ? "Open the location to add its floors. No reading is shown until a real IOsense device is mapped." : "The master account sets this location up.") : anonymous ? "Sign in with IOsense to open this location." : "Sign in to IOsense to set this location up."}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2 border-t border-[#CBD5E2] pt-3">
          <Stat value={location.floors.length} label="Floors" />
          <Stat value={signedIn ? location.devices : "--"} label="Devices mapped" testid={`location-devices-${location.id}`} />
          <Stat value={signedIn ? location.equipment : "--"} label="Equipment" />
        </div>
      )}
      <div className="mt-auto flex flex-wrap gap-2">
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
    </section>
  );
}

/**
 * The locations page: the first screen of the application. One card for each location the person
 * may see, with its floors and what is saved for them (how many devices are mapped, how much
 * equipment is listed). It reads this application's own settings only: no reading is asked of IOsense here.
 */
export function LocationsPage({ locations, viewer, signedIn, anonymous = false, denied = false, account, management }: { locations: LocationOverview[]; viewer: ViewerInfo; signedIn: boolean; /** Nobody is signed in to the application: a press on a card asks for the sign-in first. */ anonymous?: boolean; /** The server has just refused a page this person asked for. */ denied?: boolean; /** Master user: the IOsense account the application is locked to. */ account?: ReactNode; /** Master user: the sub-users of the IOsense master account and their access. */ management?: ReactNode }) {
  const floors = locations.reduce((n, l) => n + l.floors.length, 0);
  const manage = viewer.kind === "master" || viewer.kind === "open";
  return (
    <div data-testid="locations-page" data-viewer={viewer.kind} data-signed-in={signedIn} className="flex min-h-dvh flex-col gap-3">
      <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 rounded bg-white px-5 py-3">
        <h1 className="text-[18px] font-bold text-[#192839]">Building Management System</h1>
        <AccessButtons viewer={viewer} />
      </header>
      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-5 px-1 py-4 sm:px-4">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">All locations</p>
          <h2 className="mt-1 text-[32px] font-bold leading-tight text-[#192839]">Choose a location</h2>
          <p className="mt-2 max-w-[760px] text-[15px] leading-relaxed text-[#40566D]">Open a city to see its floor dashboards and its 3D view. Each location keeps its own floors, devices and settings.</p>
        </div>
        {account}
        {viewer.kind === "blocked" ? (
          <p role="status" data-testid="locations-blocked" className="rounded border border-[#F2D58A] bg-[#FFF8E1] px-4 py-3 text-[14px] text-[#7A5600]">Your access is suspended. Ask your IOsense master account.</p>
        ) : null}
        {denied && viewer.kind !== "blocked" ? (
          <p role="alert" data-testid="locations-denied" className="rounded border border-[#B42318] bg-[#FDF5F4] px-4 py-3 text-[14px] font-semibold text-[#B42318]">{DENIED_MESSAGE}</p>
        ) : null}
        {anonymous ? (
          <p role="status" data-testid="locations-sign-in" className="rounded border border-[#CBD5E2] bg-white px-4 py-3 text-[14px] text-[#40566D]">Sign in with IOsense: open this application from the IOsense portal. The locations and floors you were given then open here.</p>
        ) : !signedIn ? (
          <p role="status" data-testid="locations-signed-out" className="rounded border border-[#F2D58A] bg-[#FFF8E1] px-4 py-3 text-[14px] text-[#7A5600]">Not signed in to IOsense, so no values are shown. Open this dashboard with your SSO token to see live data.</p>
        ) : null}
        {viewer.kind === "sub" && locations.length === 0 ? (
          <p role="status" data-testid="locations-none" className="rounded border border-[#CBD5E2] bg-white px-4 py-3 text-[14px] text-[#40566D]">No location was given to you yet. Ask your IOsense master account.</p>
        ) : null}
        {locations.length ? (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                { value: locations.length, label: "Locations", id: "locations" },
                { value: floors, label: "Floors with a dashboard", id: "floors" },
                { value: signedIn ? locations.reduce((n, l) => n + l.devices, 0) : "--", label: "Devices mapped", id: "devices" },
                { value: signedIn ? locations.reduce((n, l) => n + l.equipment, 0) : "--", label: "Equipment", id: "equipment" },
              ].map((total) => (
                <div key={total.id} className="rounded-lg border border-[#CBD5E2] bg-white px-5 py-4">
                  <div data-testid={`locations-total-${total.id}`} className="text-[30px] font-bold leading-tight text-[#192839]">{total.value}</div>
                  <div className="text-[13px] text-[#40566D]">{total.label}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-stretch gap-5">
              {locations.map((location) => (
                <LocationCard key={location.id} location={location} signedIn={signedIn} manage={manage} anonymous={anonymous} />
              ))}
            </div>
          </>
        ) : null}
        {management}
      </main>
    </div>
  );
}
