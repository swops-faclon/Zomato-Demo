import { expect, test, type Page } from "@playwright/test";
import type { FloorSettings, TimePickerSettings } from "../services/dashboard/floorSettings";
import type { FloorRecord } from "../services/dashboard/floors";
import { PERIOD_PRESETS } from "../services/dashboard/period";

// The tools every floor's page has: the settings of its global time picker, and Delete Dashboard.
// They run against the test server's own stores (playwright.config.ts), never the live ones.
const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;
const ALL = PERIOD_PRESETS.map((p) => p.id);
const FIRST: TimePickerSettings = { defaultPreset: "currentMonth", customDays: 7, enabled: ALL, remember: true };
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="500" viewBox="0 0 1200 500"><rect width="1200" height="500" fill="#EAF0FF" stroke="#40566D" stroke-width="12"/></svg>');

test("floor settings API: signed out, nothing is read, saved or deleted", async ({ request }) => {
  expect((await request.get("/api/floor-settings")).status()).toBe(401);
  expect((await request.get("/api/floor-settings/5")).status()).toBe(401);
  expect((await request.put("/api/floor-settings/5", { data: { timePicker: FIRST } })).status()).toBe(401);
  expect((await request.delete("/api/floor-settings/5/dashboard")).status()).toBe(401);
  expect((await request.post("/api/floor-settings/4/dashboard")).status()).toBe(401);
});

test("signed out: no time picker Edit and no Delete Dashboard button", async ({ page }) => {
  for (const url of ["/gurgaon", "/gurgaon?floor=4"]) {
    await page.goto(url);
    await expect(page.getByTestId("time-picker")).toBeVisible();
    await expect(page.getByTestId("time-settings")).toHaveCount(0);
    await expect(page.getByTestId("dashboard-delete")).toHaveCount(0);
  }
});

/** Picks a ready-made duration in the open page's time picker. */
async function pickPreset(page: Page, id: string, prefix = "time") {
  await page.getByTestId(`${prefix}-preset`).click();
  await page.getByTestId(`${prefix}-option-${id}`).click();
  await page.getByTestId(`${prefix}-apply`).click();
  await expect(page.getByTestId(`${prefix}-panel`)).toHaveCount(0);
}

test("signed in: each floor's time picker has its own saved settings, used by the main dashboard and the 3D page; Delete Dashboard asks first, deletes one floor's dashboard on both pages and keeps every other floor", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(480_000);
  page.setDefaultTimeout(45_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const json = async <T,>(url: string) => (await (await page.request.get(url)).json()).data as T;
  const settings = (floor: string) => json<FloorSettings>(`/api/floor-settings/${floor}`);
  const put = (floor: string, timePicker: unknown) => page.request.put(`/api/floor-settings/${floor}`, { data: { timePicker } });

  // Start: no added floor, every dashboard there, the first settings on both built-in floors.
  for (const f of (await json<{ floors: FloorRecord[] }>("/api/floors")).floors) expect((await page.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  for (const floor of ["4", "5"]) {
    expect((await page.request.post(`/api/floor-settings/${floor}/dashboard`)).ok()).toBe(true);
    expect((await put(floor, FIRST)).ok()).toBe(true);
  }
  const fourLayout = await json("/api/floor4/layout");
  const fourMapping = await json("/api/floor4/mapping");

  // What cannot be saved is refused, and nothing is kept of it.
  expect((await put("5", { ...FIRST, enabled: [] })).status()).toBe(400);
  expect((await put("5", { ...FIRST, defaultPreset: "today", enabled: ["currentMonth"] })).status()).toBe(400);
  expect((await put("5", { ...FIRST, defaultPreset: "custom", customDays: 0 })).status()).toBe(400);
  expect((await put("5", { ...FIRST, defaultPreset: "nextCentury" })).status()).toBe(400);
  expect((await put("7", FIRST)).status()).toBe(404);
  expect((await put("fl0123456789", FIRST)).status()).toBe(404);
  expect((await settings("5")).timePicker).toEqual(FIRST);

  /* 1. The 5th floor: the Edit button of the Global Time Picker. */
  await page.goto("/gurgaon");
  const five = page.getByTestId("dashboard");
  await expect(five).toHaveAttribute("data-live", "true");
  await expect(five).toHaveAttribute("data-preset", "currentMonth");
  // Every duration is offered at first, with the date range fields.
  await page.getByTestId("time-preset").click();
  for (const id of ALL) await expect(page.getByTestId(`time-option-${id}`)).toBeVisible();
  await expect(page.getByTestId("time-start-date")).toBeVisible();
  await page.getByTestId("time-cancel").click();

  await page.getByTestId("time-settings").click();
  const panel = page.getByTestId("time-settings-panel");
  await expect(panel).toContainText("5th Floor");
  await expect(page.getByTestId("time-settings-default")).toHaveValue("currentMonth");
  // The default duration is always offered: its box cannot be cleared.
  await expect(page.getByTestId("time-settings-option-currentMonth")).toBeDisabled();
  // Cancel keeps nothing.
  await page.getByTestId("time-settings-default").selectOption("today");
  await page.getByTestId("time-settings-cancel").click();
  await page.getByTestId("unsaved-discard").click();
  await expect(panel).toHaveCount(0);
  expect((await settings("5")).timePicker).toEqual(FIRST);
  await expect(five).toHaveAttribute("data-preset", "currentMonth");

  // Default: Previous 7 Days; Previous Year and the custom date range are not offered.
  await page.getByTestId("time-settings").click();
  await page.getByTestId("time-settings-default").selectOption("previous7Days");
  await page.getByTestId("time-settings-option-previousYear").uncheck();
  await page.getByTestId("time-settings-option-custom").uncheck();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tools-time-settings.png` });
  await page.getByTestId("time-settings-save").click();
  await expect(panel).toHaveCount(0);
  // The floor is on its new default at once, and its values are read for it.
  await expect(page.getByTestId("time-preset")).toHaveText("Previous 7 Days");
  await expect(five).toHaveAttribute("data-preset", "previous7Days");
  await expect(five).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  const week = (await five.getAttribute("data-period"))!.split("/").map(Number);
  expect(Math.round((week[1] - week[0]) / 3_600_000)).toBe(7 * 24);
  const saved = (await settings("5")).timePicker;
  expect(saved.defaultPreset).toBe("previous7Days");
  expect(saved.enabled).toEqual(ALL.filter((id) => id !== "previousYear" && id !== "custom"));
  // The picker offers what is enabled only.
  await page.getByTestId("time-preset").click();
  await expect(page.getByTestId("time-option-previous7Days")).toBeVisible();
  await expect(page.getByTestId("time-option-previousYear")).toHaveCount(0);
  await expect(page.getByTestId("time-option-custom")).toHaveCount(0);
  await expect(page.getByTestId("time-start-date")).toHaveCount(0);
  await page.getByTestId("time-cancel").click();
  // After a refresh the floor opens with the saved default, read by the server.
  await page.reload();
  await expect(five).toHaveAttribute("data-preset", "previous7Days");
  await expect(page.getByTestId("time-preset")).toHaveText("Previous 7 Days");
  const again = (await five.getAttribute("data-period"))!.split("/").map(Number);
  expect(Math.round((again[1] - again[0]) / 3_600_000)).toBe(7 * 24);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tools-five-default.png` });

  /* 2. The 4th floor has settings of its own. */
  expect((await settings("4")).timePicker).toEqual(FIRST);
  await page.goto("/gurgaon?floor=4");
  const four = page.getByTestId("dashboard-floor4");
  await expect(four).toHaveAttribute("data-preset", "currentMonth");
  await page.getByTestId("time-preset").click();
  await expect(page.getByTestId("time-option-previousYear")).toBeVisible();
  await expect(page.getByTestId("time-start-date")).toBeVisible();
  await page.getByTestId("time-cancel").click();
  await page.getByTestId("time-settings").click();
  await expect(panel).toContainText("4th Floor");
  await page.getByTestId("time-settings-default").selectOption("today");
  await page.getByTestId("time-settings-save").click();
  await expect(four).toHaveAttribute("data-preset", "today");
  await page.reload();
  await expect(four).toHaveAttribute("data-preset", "today");
  expect((await settings("4")).timePicker.defaultPreset).toBe("today");
  expect((await settings("5")).timePicker.defaultPreset).toBe("previous7Days");

  /* 3. Remembered after switching floors, or not. */
  await page.goto("/gurgaon");
  await pickPreset(page, "yesterday");
  await expect(five).toHaveAttribute("data-preset", "yesterday");
  await page.getByTestId("floor-tab-4").click();
  await expect(four).toHaveAttribute("data-preset", "today");
  await page.getByTestId("floor-tab-5").click();
  await expect(five).toHaveAttribute("data-preset", "yesterday");
  // Switched off for the 5th floor: after a visit to the 4th floor it opens with its default again.
  await page.getByTestId("time-settings").click();
  await page.getByTestId("time-settings-remember").uncheck();
  await page.getByTestId("time-settings-save").click();
  await expect(five).toHaveAttribute("data-preset", "previous7Days");
  await pickPreset(page, "yesterday");
  await expect(five).toHaveAttribute("data-preset", "yesterday");
  await page.getByTestId("floor-tab-4").click();
  await expect(four).toHaveAttribute("data-preset", "today");
  await page.getByTestId("floor-tab-5").click();
  await expect(five).toHaveAttribute("data-preset", "previous7Days");

  /* 4. The 3D page has the floor's range and the floor's durations. */
  await pickPreset(page, "yesterday");
  await page.goto("/test");
  const t3 = page.getByTestId("t3-page");
  await expect(t3).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await page.getByTestId("t3-floor-5").click();
  await expect(t3).toHaveAttribute("data-floor", "5");
  await expect(page.getByTestId("t3-time-preset")).toHaveText("Yesterday");
  await expect(t3).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  await page.getByTestId("t3-time-preset").click();
  await expect(page.getByTestId("t3-time-option-previous7Days")).toBeVisible();
  await expect(page.getByTestId("t3-time-option-previousYear")).toHaveCount(0);
  await expect(page.getByTestId("t3-time-start-date")).toHaveCount(0);
  await page.getByTestId("t3-time-option-currentWeek").click();
  await page.getByTestId("t3-time-apply").click();
  await expect(page.getByTestId("t3-time-preset")).toHaveText("Current Week");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tools-3d-range.png` });
  // The 4th floor on the 3D page: its own default and all durations.
  await expect(t3).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  await page.getByTestId("t3-floor").selectOption("4");
  await expect(t3).toHaveAttribute("data-floor", "4");
  await expect(page.getByTestId("t3-time-preset")).toHaveText("Today");
  // The range picked on the 3D page is the floor's range on the main dashboard too. (The 5th floor
  // does not remember after a visit to another floor, so the 4th floor's is checked.)
  await expect(t3).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  await pickPreset(page, "previousMonth", "t3-time");
  await page.goto("/gurgaon?floor=4");
  await expect(four).toHaveAttribute("data-preset", "previousMonth");

  /* 5. Delete Dashboard on an added floor. */
  const added = await page.request.post("/api/floors", { multipart: { name: "6th Floor", number: "6", image: { name: "plan.svg", mimeType: "image/svg+xml", buffer: SVG } } });
  expect(added.ok()).toBe(true);
  const six = ((await added.json()).data as { floor: FloorRecord }).floor;
  const api = `/api/floors/${six.id}`;
  // Its dashboard gets an AHU, and its time picker a default of its own.
  const start = await json<{ layout: { kpis: { id: string; title: string }[] } }>(`${api}/layout`);
  const lists = { energyRows: [], btuMeters: [], kpis: start.layout.kpis.map((k) => ({ id: k.id, label: k.title })), ahuCsu: [{ label: "AHU 6A" }], vrv: [], yoga: [] };
  expect((await page.request.put(`${api}/layout`, { data: { layout: lists } })).ok()).toBe(true);
  expect((await put(six.id, { ...FIRST, defaultPreset: "previousMonth" })).ok()).toBe(true);
  await page.goto(`/gurgaon?floor=${six.id}`);
  await expect(four).toHaveAttribute("data-floor", "6");
  await expect(four).toHaveAttribute("data-preset", "previousMonth");
  await expect(page.getByTestId("f4-ahu-card")).toContainText("AHU 6A");

  // The first click only asks: the name, what goes, Cancel.
  await page.getByTestId("dashboard-delete").click();
  const ask = page.getByTestId("dashboard-delete-panel");
  await expect(page.getByTestId("dashboard-delete-name")).toHaveText("6th Floor");
  await expect(ask).toContainText("its 3D dashboard view");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tools-delete-ask.png` });
  await page.getByTestId("dashboard-delete-cancel").click();
  await expect(ask).toHaveCount(0);
  expect((await settings(six.id)).dashboardDeleted).toBe(false);
  await expect(page.getByTestId("f4-ahu-card")).toContainText("AHU 6A");

  // Confirm Delete: one request, and the dashboard is gone from the whole application.
  const deletes: string[] = [];
  page.on("request", (r) => { if (r.method() === "DELETE") deletes.push(r.url()); });
  await page.getByTestId("dashboard-delete").click();
  await expect(ask).toContainText("removed from the whole application");
  await page.getByTestId("dashboard-delete-confirm").click();
  // The first dashboard that is left opens; the deleted one has no tab and no page.
  await expect(five).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await expect(page).toHaveURL(/\/gurgaon$/);
  await expect(page.getByTestId("floor-tab-6")).toHaveCount(0);
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor", "5th Floor"]);
  expect(deletes).toEqual([`${baseURL}/api/floor-settings/${six.id}/dashboard`]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tools-deleted.png` });
  // Nothing of it is left on the server: no floor record, no layout, picture, mapping or settings.
  expect((await json<{ floors: FloorRecord[] }>("/api/floors")).floors).toEqual([]);
  for (const what of ["layout", "image", "mapping", "values", "equipment"]) expect((await page.request.get(`${api}/${what}`)).status()).toBe(404);
  expect((await page.request.get(`/api/floor-settings/${six.id}`)).status()).toBe(404);
  expect(Object.keys((await json<{ floors: Record<string, unknown> }>("/api/floor-settings")).floors)).not.toContain(six.id);
  // A second request deletes nothing more.
  expect((await page.request.delete(`/api/floor-settings/${six.id}/dashboard`)).status()).toBe(404);
  // After a refresh, and at its own old address, it does not come back.
  await page.reload();
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor", "5th Floor"]);
  const asked: string[] = [];
  page.on("request", (r) => { if (r.url().includes(`/api/floors/${six.id}/`)) asked.push(r.url()); });
  await page.goto(`/gurgaon?floor=${six.id}`);
  await expect(five).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await expect(four).toHaveCount(0);
  expect(asked).toEqual([]);
  // No other dashboard is changed.
  expect(await json("/api/floor4/layout")).toEqual(fourLayout);
  expect(await json("/api/floor4/mapping")).toEqual(fourMapping);
  expect((await settings("4")).timePicker.defaultPreset).toBe("today");
  expect((await settings("5")).dashboardDeleted).toBe(false);

  // The 3D page: Floor 6 has no dashboard view any more; Floors 4 and 5 have theirs.
  await page.goto("/test");
  await expect(t3).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await expect(page.getByTestId("t3-floor-6")).not.toContainText("Live BMS");
  await expect(page.getByTestId("t3-floor-5")).toContainText("Live BMS");
  await expect(page.getByTestId("t3-floor-4")).toContainText("Live BMS");
  expect(asked).toEqual([]);

  /* 6. Delete Dashboard on a built-in floor (the 5th): gone from the tabs, the page and the 3D view. */
  await page.goto("/gurgaon");
  await page.getByTestId("dashboard-delete").click();
  await expect(page.getByTestId("dashboard-delete-name")).toHaveText("5th Floor");
  await page.getByTestId("dashboard-delete-confirm").click();
  await expect(four).toHaveAttribute("data-floor", "4", { timeout: 60_000 });
  await expect(page).toHaveURL(/\?floor=4$/);
  await expect(five).toHaveCount(0);
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor"]);
  expect(await settings("5")).toEqual({ timePicker: FIRST, dashboardDeleted: true });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tools-deleted-5.png` });
  // Its address opens the dashboard that is left, after a refresh too, and nothing of the 5th floor is read.
  const fifth: string[] = [];
  page.on("request", (r) => { if (/\/api\/(dashboard|floor5)/.test(r.url())) fifth.push(r.url()); });
  await page.goto("/gurgaon");
  await expect(four).toHaveAttribute("data-floor", "4", { timeout: 60_000 });
  await expect(page).toHaveURL(/\?floor=4$/);
  await page.reload();
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor"]);
  await expect(page.getByTestId("floor-tab-5")).toHaveCount(0);
  // The 3D page: Floor 5 is in no list of floors and does not open; the 4th floor is as it was.
  await page.goto("/test");
  await expect(t3).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await expect(page.getByTestId("t3-floor-4")).toContainText("Live BMS");
  await expect(page.getByTestId("t3-floor-5")).toHaveCount(0);
  await expect(page.getByTestId("t3-floor").locator("option")).not.toContainText(["Floor 5"]);
  await expect(t3).toHaveAttribute("data-floor", "overview");
  expect(fifth).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tools-3d-deleted-5.png` });
  expect(await json("/api/floor4/layout")).toEqual(fourLayout);
  // The test puts the 5th floor's dashboard back for the tests after it (the page has no button for this).
  expect((await page.request.post("/api/floor-settings/5/dashboard")).ok()).toBe(true);
  await page.goto("/gurgaon");
  await expect(five).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await expect(five).toHaveAttribute("data-preset", "currentMonth");
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor", "5th Floor"]);

  /* 7. The 4th floor has the same button; Cancel deletes nothing. */
  await page.goto("/gurgaon?floor=4");
  await page.getByTestId("dashboard-delete").click();
  await expect(page.getByTestId("dashboard-delete-name")).toHaveText("4th Floor");
  await page.getByTestId("dashboard-delete-cancel").click();
  expect((await settings("4")).dashboardDeleted).toBe(false);

  // Removing a floor takes its settings with it; the built-in floors go back to the first settings.
  expect((await page.request.delete(`/api/floors/${six.id}`)).status()).toBe(404);
  expect((await put(six.id, FIRST)).status()).toBe(404);
  for (const floor of ["4", "5"]) expect((await put(floor, FIRST)).ok()).toBe(true);
  expect(errors).toEqual([]);
});
