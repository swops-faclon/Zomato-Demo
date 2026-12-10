"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FloorTabs } from "@/components/dashboard/FloorTabs";
import { announceFloorChange } from "@/components/floorSync";
import { forgetSelection } from "@/components/dashboard/useFloorSelection";
import type { TimePickerSettings } from "@/services/dashboard/floorSettings";
import { MAX_PERIOD_DAYS, PERIOD_PRESETS, type PeriodPreset } from "@/services/dashboard/period";
import { useLocation, useMay } from "@/components/locations/LocationContext";
import { locationHref } from "@/services/dashboard/locations";
import { goneSeen, keepGone } from "./GoneDashboards";
import { FLOOR_LIST } from "./useFloors";
import { FLOOR_SETTINGS } from "./useFloorSettings";

/** The floor a tool works on: the name its settings are kept under ("4", "5" or an added floor's id), its level and its name. */
export interface ToolFloor {
  key: string;
  level: number;
  name: string;
}

const optionLabel = (id: PeriodPreset) => (id === "custom" ? "Custom Date Range" : (PERIOD_PRESETS.find((p) => p.id === id)?.label ?? id));
const OVERLAY = "fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(25,40,57,0.45)] p-4";
const PLAIN = "cursor-pointer rounded border border-[#CBD5E2] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#192839] hover:bg-[#F1F5FA] disabled:cursor-not-allowed disabled:opacity-50";

function useEscape(onClose: () => void, busy: boolean) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, busy]);
}

/** The window that sets how one floor's global time picker opens. Nothing changes until Save. */
function TimePickerSettingsDialog({ floor, settings, onSaved, onClose }: { floor: ToolFloor; settings: TimePickerSettings; onSaved: (next: TimePickerSettings) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(settings);
  const [days, setDays] = useState(String(settings.customDays));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEscape(onClose, busy);

  const toggle = (id: PeriodPreset) => {
    setError("");
    setDraft((old) => ({ ...old, enabled: old.enabled.includes(id) ? old.enabled.filter((e) => e !== id) : PERIOD_PRESETS.map((p) => p.id).filter((e) => e === id || old.enabled.includes(e)) }));
  };
  const save = async () => {
    const customDays = Number(days);
    if (draft.defaultPreset === "custom" && (!Number.isInteger(customDays) || customDays < 1 || customDays > MAX_PERIOD_DAYS)) return setError(`The default date range can be 1 to ${MAX_PERIOD_DAYS} days.`);
    const timePicker: TimePickerSettings = { ...draft, customDays: draft.defaultPreset === "custom" ? customDays : settings.customDays };
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/floor-settings/${floor.key}`, { method: "PUT", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timePicker }) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "The time picker settings could not be saved.");
      onSaved(json.data.timePicker as TimePickerSettings);
    } catch (e) {
      setError((e as Error)?.message || "The time picker settings could not be saved.");
      setBusy(false);
    }
  };

  return (
    <div data-testid="time-settings-overlay" className={OVERLAY} onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="time-settings-title" data-testid="time-settings-panel" className="flex max-h-[calc(100dvh-32px)] w-full max-w-[560px] flex-col overflow-hidden rounded-lg bg-white text-[#192839] shadow-[0_12px_40px_rgba(25,40,57,0.25)]">
        <header className="flex items-center gap-3 border-b border-[#CBD5E2] px-5 py-3.5">
          <div className="min-w-0">
            <h2 id="time-settings-title" className="text-[17px] font-semibold leading-tight">Edit Global Time Picker · {floor.name}</h2>
            <p className="text-[12.5px] text-[#40566D]">These settings are for this floor only, on the main dashboard and on the 3D page.</p>
          </div>
          <button type="button" aria-label="Close" data-testid="time-settings-close" onClick={onClose} disabled={busy} className="ml-auto shrink-0 cursor-pointer rounded px-2 py-1 text-[16px] text-[#40566D] hover:bg-[#F1F5FA]">✕</button>
        </header>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-5">
          <label className="block text-[12.5px] font-semibold text-[#40566D]">
            DEFAULT DURATION
            <select value={draft.defaultPreset} data-testid="time-settings-default" onChange={(e) => { setError(""); setDraft((old) => ({ ...old, defaultPreset: e.target.value as PeriodPreset })); }} className="mt-1.5 w-full cursor-pointer rounded border border-[#CBD5E2] bg-white px-3 py-2 text-[14px] font-normal text-[#192839] outline-none focus-visible:border-[#2F55D4]">
              {PERIOD_PRESETS.filter((p) => draft.enabled.includes(p.id)).map((p) => (
                <option key={p.id} value={p.id}>{optionLabel(p.id)}</option>
              ))}
            </select>
            <span className="mt-1 block text-[12px] font-normal">The duration that is selected when this floor’s dashboard opens.</span>
          </label>
          {draft.defaultPreset === "custom" ? (
            <label className="block text-[12.5px] font-semibold text-[#40566D]">
              DEFAULT DATE RANGE
              <span className="mt-1.5 flex items-center gap-2 text-[14px] font-normal text-[#192839]">
                The last
                <input type="number" min={1} max={MAX_PERIOD_DAYS} step={1} value={days} data-testid="time-settings-days" onChange={(e) => { setError(""); setDays(e.target.value); }} className="w-[88px] rounded border border-[#CBD5E2] bg-white px-2.5 py-1.5 text-[14px] outline-none focus-visible:border-[#2F55D4]" />
                days, up to the time the dashboard opens.
              </span>
            </label>
          ) : null}
          <fieldset>
            <legend className="text-[12.5px] font-semibold text-[#40566D]">DURATIONS OFFERED IN THE PICKER</legend>
            <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
              {PERIOD_PRESETS.map((p) => {
                const isDefault = draft.defaultPreset === p.id;
                return (
                  <label key={p.id} className={`flex items-center gap-2 text-[13.5px] ${isDefault ? "text-[#40566D]" : "cursor-pointer"}`} title={isDefault ? "The default duration is always offered." : undefined}>
                    <input type="checkbox" checked={draft.enabled.includes(p.id)} disabled={isDefault} data-testid={`time-settings-option-${p.id}`} onChange={() => toggle(p.id)} className="h-[15px] w-[15px] accent-[#2F55D4]" />
                    {optionLabel(p.id)}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <label className="flex cursor-pointer items-start gap-2 rounded border border-[#CBD5E2] bg-[#F1F5FA] px-3.5 py-3 text-[13.5px]">
            <input type="checkbox" checked={draft.remember} data-testid="time-settings-remember" onChange={(e) => setDraft((old) => ({ ...old, remember: e.target.checked }))} className="mt-[2px] h-[15px] w-[15px] accent-[#2F55D4]" />
            <span>
              <b>Remember the selected duration after switching floors.</b>
              <span className="block text-[12.5px] text-[#40566D]">Off: after a visit to another floor, this floor opens with its default duration again.</span>
            </span>
          </label>
        </div>
        <footer className="flex flex-wrap items-center gap-3 border-t border-[#CBD5E2] px-5 py-3 text-[12.5px] text-[#40566D]">
          {error ? <p role="alert" data-testid="time-settings-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <p className="min-w-0 flex-1">Saved on the server for your organisation.</p>}
          <button type="button" data-testid="time-settings-cancel" onClick={onClose} disabled={busy} className={PLAIN}>Cancel</button>
          <button type="button" data-testid="time-settings-save" disabled={busy} onClick={() => void save()} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Saving…" : "Save"}
          </button>
        </footer>
      </section>
    </div>
  );
}

/** The Edit button beside a floor's global time picker, with its settings window. */
export function TimePickerEdit({ floor, settings, onSaved }: { floor: ToolFloor; settings: TimePickerSettings; onSaved: (next: TimePickerSettings) => void }) {
  const [open, setOpen] = useState(false);
  // A sub-user without Edit on this floor has no such button; the server refuses the change in any case.
  const { edit } = useMay(floor.key);
  if (!edit) return null;
  return (
    <>
      <button type="button" data-testid="time-settings" aria-haspopup="dialog" title="Edit the Global Time Picker of this floor" onClick={() => setOpen(true)} className="shrink-0 cursor-pointer rounded border border-[#CFD3D8] bg-white px-2.5 py-1.5 text-[13px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">
        Edit
      </button>
      {open ? (
        <TimePickerSettingsDialog
          floor={floor}
          settings={settings}
          onClose={() => setOpen(false)}
          onSaved={(next) => {
            setOpen(false);
            onSaved(next);
            // The 3D page, and this floor's page in another tab, read the settings again.
            announceFloorChange(FLOOR_SETTINGS);
          }}
        />
      ) : null}
    </>
  );
}

/** The Delete Dashboard button of a floor's page, with its confirmation window. Nothing is deleted before Confirm Delete. */
export function DeleteDashboard({ floor }: { floor: ToolFloor }) {
  const router = useRouter();
  const location = useLocation();
  const { remove } = useMay(floor.key);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => {
    setOpen(false);
    setError("");
  };
  useEscape(close, busy || !open);

  const confirm = async () => {
    // One request only: the button is shut while it is on its way.
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/floor-settings/${floor.key}/dashboard`, { method: "DELETE", cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "The dashboard could not be deleted.");
      forgetSelection(floor.level);
      if (floor.key === "4" || floor.key === "5") keepGone([...new Set([...goneSeen(), floor.key])]);
      // Every open page of this browser (the tabs, the 3D page) takes this dashboard away at once.
      announceFloorChange(FLOOR_SETTINGS);
      announceFloorChange(FLOOR_LIST);
      announceFloorChange(floor.level);
      // The deleted dashboard's page is left: the first dashboard that remains opens.
      router.replace(locationHref(location.id));
      router.refresh();
    } catch (e) {
      // Nothing is taken off the screen: the dashboard stays as it is.
      setError((e as Error)?.message || "The dashboard could not be deleted.");
      setBusy(false);
    }
  };

  // A sub-user without Delete on this floor has no such button; the server refuses the deletion in any case.
  if (!remove) return null;
  return (
    <>
      <button type="button" data-testid="dashboard-delete" aria-haspopup="dialog" onClick={() => setOpen(true)} className="shrink-0 cursor-pointer rounded border border-[#B42318] bg-white px-3 py-1.5 text-[14px] font-semibold text-[#B42318] hover:bg-[#FDF5F4]">
        Delete Dashboard
      </button>
      {open ? (
        <div data-testid="dashboard-delete-overlay" className={OVERLAY} onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) close(); }}>
          <section role="alertdialog" aria-modal="true" aria-labelledby="dashboard-delete-title" data-testid="dashboard-delete-panel" className="flex w-full max-w-[520px] flex-col overflow-hidden rounded-lg bg-white text-[#192839] shadow-[0_12px_40px_rgba(25,40,57,0.25)]">
            <header className="border-b border-[#CBD5E2] px-5 py-3.5">
              <h2 id="dashboard-delete-title" className="text-[17px] font-semibold leading-tight">Delete Dashboard</h2>
            </header>
            <div className="flex flex-col gap-3 p-5 text-[14px] leading-relaxed">
              <p>
                Delete the dashboard of <b data-testid="dashboard-delete-name">{floor.name}</b>?
              </p>
              <ul className="list-disc space-y-1 pl-5 text-[13.5px] text-[#40566D]">
                <li>It is removed from the whole application: its tab, its page, every list of dashboards and its 3D dashboard view.</li>
                <li>Its cards, layout, data mapping, equipment pop-up settings and time picker settings are deleted from the server.</li>
                <li>No other dashboard is changed, and no device, sensor or cluster is changed in IOsense.</li>
                <li>This cannot be undone.</li>
              </ul>
            </div>
            <footer className="flex flex-wrap items-center gap-3 border-t border-[#CBD5E2] px-5 py-3 text-[12.5px]">
              {error ? <p role="alert" data-testid="dashboard-delete-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <span className="min-w-0 flex-1" />}
              <button type="button" data-testid="dashboard-delete-cancel" onClick={close} disabled={busy} className={PLAIN}>Cancel</button>
              <button type="button" data-testid="dashboard-delete-confirm" disabled={busy} onClick={() => void confirm()} className="cursor-pointer rounded border border-[#B42318] bg-[#B42318] px-3.5 py-1.5 text-[14px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
                {busy ? "Deleting…" : "Confirm Delete"}
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}

/**
 * A location's page when it has no dashboard: the tab strip (with the + button that adds a floor) and one line that
 * says so. Gurgaon: every dashboard was deleted. Another location: no floor was added yet, and the master user can
 * set the location up in one step (a floor on each level, with the standard dashboard layout and nothing mapped).
 * Nothing is read.
 */
export function NoDashboards() {
  const router = useRouter();
  const location = useLocation();
  const { manage } = useMay(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const count = location.levels.length;
  const setUp = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/locations/${location.id}/setup`, { method: "POST", cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then set the location up.");
      if (!res.ok || !json?.success) throw new Error(json?.error || "The location could not be set up.");
      announceFloorChange(FLOOR_LIST);
      router.replace(locationHref(location.id));
      router.refresh();
    } catch (e) {
      setError((e as Error)?.message || "The location could not be set up.");
      setBusy(false);
    }
  };
  return (
    <div data-testid="no-dashboards" data-location={location.id} className="flex min-h-dvh flex-col gap-3">
      <FloorTabs floor={0} />
      <div className="flex min-h-0 flex-1 items-center justify-center rounded bg-white p-6">
        {location.builtIn ? (
          <div className="max-w-[520px] text-center text-[#192839]">
            <h1 className="text-[20px] font-semibold">No dashboard</h1>
            <p className="mt-2 text-[14px] leading-relaxed text-[#40566D]">Every dashboard was deleted. Add a floor with the + button above to start a new one.</p>
          </div>
        ) : (
          <div className="max-w-[560px] text-center text-[#192839]">
            <h1 className="text-[20px] font-semibold">{location.name}: no floor yet</h1>
            <p className="mt-2 text-[14px] leading-relaxed text-[#40566D]">
              This location has {count === 1 ? "one level" : `${count} levels`} in its building and no dashboard yet. Nothing of another location is used here: each floor starts with no device mapped.
            </p>
            {manage ? (
              <>
                <button type="button" data-testid="location-setup" disabled={busy} onClick={() => void setUp()} className="mt-4 cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">
                  {busy ? "Setting up…" : count === 1 ? "Create the floor with the standard dashboard layout" : `Create the ${count} floors with the standard dashboard layout`}
                </button>
                <p className="mt-3 text-[12.5px] leading-relaxed text-[#40566D]">Or add a floor with your own layout image with the + button above.</p>
              </>
            ) : (
              <p className="mt-3 text-[13px] text-[#40566D]">The master user (Admin) sets this location up.</p>
            )}
            {error ? <p role="alert" data-testid="location-setup-error" className="mt-3 text-[13px] text-[#B42318]">{error}</p> : null}
          </div>
        )}
      </div>
    </div>
  );
}
