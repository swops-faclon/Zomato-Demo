import { expect, test } from "@playwright/test";
import { applyFloor4Custom, floor4Custom, FLOOR4_LAYOUT, floor4Widgets } from "../services/dashboard/floor4";

// The 4th floor: a second page of the main dashboard and a floor of the 3D page.
// It is a layout only: no cluster or device is mapped to it, so it shows no value and reads nothing.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;
/** Every unit of the first-drawn layout that can have pop-up settings. */
const POPUP_UNITS = [...FLOOR4_LAYOUT.ahuCsu, ...FLOOR4_LAYOUT.vrv, ...FLOOR4_LAYOUT.yoga].map((u) => u.id);

test("main dashboard: the 4th-floor page shows its layout with no values and asks IOsense for nothing", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  const api: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/api/")) api.push(r.url()); });
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.goto("/gurgaon?floor=4");
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toHaveAttribute("data-mapped", "false");
  // Two pages, one tab each.
  await expect(page.getByTestId("floor-tab-4")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("floor-tab-5")).toHaveAttribute("href", "/gurgaon");
  await expect(page.getByTestId("floor4-note")).toContainText("mapping is pending");
  // The plan of the 4th floor: its own picture and one box for each of its six zones, with no reading.
  await expect(page.getByTestId("floor-plan").locator("image").first()).toHaveAttribute("href", "/dashboard/floorplan-4.svg");
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(6);
  for (const id of ["zoneA", "zoneB", "zoneC", "zoneD", "zoneE", "zoneF"]) await expect(page.getByTestId(`callout-${id}`)).toHaveText(new RegExp(`^Zone ${id.slice(-1)}$`));
  // Each zone has its boundary to press, as on the 5th floor; the first-drawn boundaries are in the picture, so none is drawn over it.
  await expect(page.locator('[data-testid^="zone-area-"]')).toHaveCount(6);
  await expect(page.locator('[data-testid^="zone-outline-"]')).toHaveCount(0);
  // A zone's pop-up opens with its name; signed out and unmapped, it shows no value and reads nothing.
  await page.getByTestId("callout-zoneA").click();
  await expect(page.getByTestId("zone-title")).toHaveText("Zone A");
  await expect(page.getByTestId("zone-dialog")).not.toContainText(/\d\s?(°C|%)/);
  await page.getByTestId("zone-close").click();
  await expect(page.getByTestId("zone-dialog")).toHaveCount(0);
  // The cards of the drawing, with their names and no value.
  await expect(page.getByTestId("kpi-consumption")).toHaveAttribute("data-current", "");
  await expect(page.getByTestId("energy-total")).toHaveText("");
  await expect(page.getByTestId("energy-card")).toContainText("SDB S-1 (Incomer No.1)");
  await expect(page.getByTestId("hvac-card")).toContainText("BTU 3");
  await expect(page.getByTestId("f4-ahu-card")).toContainText("Cafeteria Csu");
  await expect(page.getByTestId("f4-vrv-card")).toContainText("Board Room Unit 3");
  await expect(page.getByTestId("f4-yoga-card")).toContainText("ST3 Location");
  // No reading is shown. The VRV card's Set Point Temperature is not a reading: it is the 5th floor's on-screen
  // set point, which starts at 20 °C, so it is left out of the check.
  const shown = await root.evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[data-testid^="vrv-setpoint-"]').forEach((n) => n.remove());
    return copy.textContent ?? "";
  });
  expect(shown).not.toMatch(/\d\s?(kWh|kW|°C|%)/);
  await expect(page.getByTestId("f4-vrv-card").locator('[data-testid^="vrv-setpoint-"][data-testid$="-edit"]')).toHaveCount(4);
  // A set point edited on a tile is the one its pop-up shows; another unit keeps the starting 20 °C.
  await page.getByTestId("vrv-setpoint-board-room-unit-1-edit").click();
  await page.getByTestId("vrv-setpoint-board-room-unit-1-input").fill("30");
  await page.getByTestId("vrv-setpoint-board-room-unit-1-save").click();
  await expect(page.getByTestId("vrv-setpoint-board-room-unit-1")).toHaveAttribute("data-value", "30");
  await page.getByTestId("setpoint-toast-close").click();
  await page.getByTestId("vrv-info-board-room-unit-1").click();
  await expect(page.getByTestId("unit-title")).toHaveText("Board Room Unit 1");
  await expect(page.getByTestId("unit-automation")).toHaveAttribute("data-set-point", "30");
  await expect(page.getByTestId("unit-automation")).toContainText("Set temperature to 30 °C");
  await page.getByTestId("unit-close").click();
  await page.getByTestId("vrv-info-board-room-unit-2").click();
  await expect(page.getByTestId("unit-automation")).toContainText("Set temperature to 20 °C");
  await page.getByTestId("unit-close").click();
  await page.getByTestId("vrv-setpoint-board-room-unit-1-edit").click();
  await page.getByTestId("vrv-setpoint-board-room-unit-1-input").fill("20");
  await page.getByTestId("vrv-setpoint-board-room-unit-1-save").click();
  await page.getByTestId("setpoint-toast-close").click();
  await page.waitForLoadState("networkidle");
  expect(api).toEqual([]);
  // The tabs are a strip of their own over the top bar, in floor order.
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor", "5th Floor"]);
  // The 4th floor has a time picker of its own.
  await expect(root).toHaveAttribute("data-preset", "currentMonth");
  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-option-yesterday").click();
  await page.getByTestId("time-apply").click();
  await expect(root).toHaveAttribute("data-preset", "yesterday");
  await page.waitForLoadState("networkidle");
  expect(api).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-main.png` });
  // The other tab is the 5th floor, as it was: its own range, not changed by the 4th floor's.
  await page.getByTestId("floor-tab-5").click();
  await expect(page.getByTestId("dashboard")).toBeVisible();
  await expect(page.getByTestId("floor-tab-5")).toHaveAttribute("aria-current", "page");
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(11);
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-preset", "currentMonth");
  // Back on the 4th floor, its own range is still the one picked there.
  await page.getByTestId("floor-tab-4").click();
  await expect(page.getByTestId("dashboard-floor4")).toHaveAttribute("data-preset", "yesterday");
  expect(errors).toEqual([]);
});

test("3D page, signed in: Floor 4 opens its layout with no values; Floor 5 stays live", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // The first-drawn layout with nothing mapped.
  expect((await page.request.put("/api/floor4/layout", { data: { layout: floor4Custom() } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/plan", { data: { zones: FLOOR4_LAYOUT.zones } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: {} } })).ok()).toBe(true);
  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await expect(page.getByTestId("t3-floor-4")).toContainText("Live BMS");
  await page.getByTestId("t3-floor-4").click();
  await expect(root).toHaveAttribute("data-floor", "4");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  // Not a floor under development: the same panels as Floor 5, with no value in them.
  await expect(page.getByTestId("t3-banner")).toHaveCount(0);
  await expect(page.getByTestId("t3-live")).toHaveText("Floor 4: no data mapped yet");
  await expect(root).toHaveAttribute("data-items", "17");
  await expect(page.getByTestId("t3-zones").locator("button")).toHaveText(["Zone F", "Zone E", "Zone D", "Zone C", "Zone B", "Zone A"]);
  for (const card of ["energy", "electrical", "hvac"]) {
    await expect(page.getByTestId(`t3-card-${card}`).locator(".t3-card-status")).toHaveText("No data");
    // No number in front of a unit ("BTU 1" is a name).
    await expect(page.getByTestId(`t3-card-${card}`)).not.toContainText(/\d\s?(kWh|kW|°C|%)/);
    await expect(page.getByTestId(`t3-card-${card}`).locator(".t3-card-value")).toContainText("--");
  }
  await expect(page.getByTestId("t3-health-vrv")).toHaveText("VRV System (4)--");
  await expect(page.getByTestId("t3-bottom")).toContainText("Board Room Unit 3");
  // A zone: its pop-up over the floor, with no reading and nothing to open.
  await page.getByTestId("t3-item-zone:f4-zoneE").click();
  await expect(page.locator(".t3-tag")).toHaveText("Zone E-- °C-- %");
  await expect(page.getByTestId("t3-zone-popup")).toHaveCount(0);
  await expect(page.getByTestId("t3-info")).toHaveCount(0);
  // A piece of equipment: its card says it is not mapped, with no details to open.
  await page.getByTestId("t3-system-vrv").click();
  await page.getByTestId("t3-item-vrv:f4-Meeting Room-12").click();
  await expect(page.getByTestId("t3-info")).toContainText("No data mapped");
  await expect(page.getByTestId("t3-open")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-3d.png` });
  // Floor 5 is as it was: live values.
  await page.getByTestId("t3-floor").selectOption("5");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  await expect(root).toHaveAttribute("data-items", "43");
  await expect(page.getByTestId("t3-card-energy").locator(".t3-card-status")).toHaveText("Live");
  await expect(page.getByTestId("t3-card-energy")).toContainText(/\d/);
  expect(errors).toEqual([]);
});

test("main dashboard, signed in: EDIT lists every element of the 4th-floor layout and a saved mapping shows live IOsense values", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // Start from the first-drawn layout with nothing mapped.
  expect((await page.request.put("/api/floor4/layout", { data: { layout: floor4Custom() } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/plan", { data: { zones: FLOOR4_LAYOUT.zones } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: {} } })).ok()).toBe(true);
  await page.goto("/gurgaon?floor=4");
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toHaveAttribute("data-mapped-count", "0");

  // The table: one row for every element of the layout, with the layout's own names and ids.
  await page.getByTestId("f4-edit").click();
  const panel = page.getByTestId("f4-edit-panel");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  const widgets = floor4Widgets();
  await expect(panel.locator("tbody tr")).toHaveCount(widgets.length);
  for (const w of widgets) {
    await expect(page.getByTestId(`f4-row-${w.id}`).locator("b")).toHaveText(w.name);
    await expect(page.getByTestId(`f4-row-${w.id}`)).toHaveAttribute("data-type", w.type);
    // Every row has Enable Cluster / Image Mapping, off until it is turned on.
    await expect(page.getByTestId(`f4-cluster-${w.id}`)).toHaveAttribute("aria-checked", "false");
  }
  await expect(page.getByTestId("f4-edit-count")).toHaveText(`${widgets.length} elements · 0 mapped`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-edit-empty.png` });

  // A device and one of its sensors, picked from the lists IOsense gave (search works on the list).
  const options = (await (await page.request.get("/api/floor4/options")).json()).data as { devices: { devID: string; devName: string; sensors: { sensorId: string }[] }[]; clusters: { id: string; name: string }[] };
  expect(options.devices.length).toBeGreaterThan(0);
  expect(options.clusters.length).toBeGreaterThan(0);
  const device = options.devices.find((d) => d.sensors.length > 0)!;
  await expect(page.getByTestId("f4-sen-zone-zoneA-temperature")).toBeDisabled();
  await page.getByTestId("f4-dev-zone-zoneA-temperature").click();
  await page.getByTestId("f4-dev-zone-zoneA-temperature-search").fill(device.devID);
  await page.getByTestId("f4-dev-zone-zoneA-temperature-list").locator(`[data-value="${device.devID}"]`).click();
  await expect(page.getByTestId("f4-row-zone-zoneA-temperature")).toContainText("Select a sensor");
  await page.getByTestId("f4-sen-zone-zoneA-temperature").click();
  // Only that device's sensors are listed.
  await expect(page.getByTestId("f4-sen-zone-zoneA-temperature-list").locator("[data-value]")).toHaveCount(Math.min(device.sensors.length, 200));
  await page.getByTestId("f4-sen-zone-zoneA-temperature-list").locator(`[data-value="${device.sensors[0].sensorId}"]`).click();
  await expect(page.getByTestId("f4-row-zone-zoneA-temperature")).toHaveAttribute("data-mapped", "true");

  // Enable Cluster / Image Mapping ON: one list with the entire name of every cluster, then its operator and parameter.
  const cluster = options.clusters[0];
  await page.getByTestId("f4-cluster-kpi-consumption").click();
  await expect(page.getByTestId("f4-dev-kpi-consumption")).toHaveCount(0);
  await page.getByTestId("f4-clu-kpi-consumption").click();
  await expect(page.getByTestId("f4-clu-kpi-consumption-list").locator(`[data-value="${cluster.id}"]`)).toHaveText(cluster.name);
  await page.getByTestId("f4-clu-kpi-consumption-list").locator(`[data-value="${cluster.id}"]`).click();
  await expect(page.getByTestId("f4-clu-kpi-consumption")).toHaveText(new RegExp(cluster.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await page.getByTestId("f4-cluop-kpi-consumption").click();
  await page.getByTestId("f4-cluop-kpi-consumption-list").locator('[data-value="average"]').click();
  await expect(page.getByTestId("f4-clupar-kpi-consumption")).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId("f4-clupar-kpi-consumption").click();
  await page.getByTestId("f4-clupar-kpi-consumption-list").locator("[data-value]").first().click();
  await expect(page.getByTestId("f4-row-kpi-consumption")).toHaveAttribute("data-mapped", "true");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-edit-picked.png` });
  await page.getByTestId("f4-save").click();
  await expect(panel).toHaveCount(0, { timeout: 60_000 });

  // The page: the two mapped elements read IOsense; the rest stay empty.
  await expect(root).toHaveAttribute("data-mapped-count", "2");
  await expect(root).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  await expect(page.getByTestId("floor4-note")).toHaveCount(0);
  await expect(page.getByTestId("kpi-consumption")).toHaveAttribute("data-state", "ready", { timeout: 60_000 });
  const period = (await root.getAttribute("data-period"))!.split("/");
  const values = (await (await page.request.get(`/api/floor4/values?start=${period[0]}&end=${period[1]}`)).json()).data as Record<string, { value: number | null; unit: string }>;
  expect(Object.keys(values).sort()).toEqual(["kpi-consumption", "zone-zoneA-temperature"]);
  // The same figures as IOsense gives for that cluster and that sensor.
  const shownKpi = await page.getByTestId("kpi-consumption").getAttribute("data-current");
  if (values["kpi-consumption"].value === null) await expect(page.getByTestId("kpi-consumption-current")).toHaveText("No data");
  else expect(Math.abs(Number(shownKpi) - values["kpi-consumption"].value)).toBeLessThan(Math.max(1, Math.abs(values["kpi-consumption"].value) * 0.01));
  await expect(page.getByTestId("kpi-demand")).toHaveAttribute("data-state", "signedOut");
  await expect(page.getByTestId("energy-total")).toHaveText("");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-mapped.png` });

  // The mapping is kept: after a reload the page and the table show it.
  await page.reload();
  await expect(root).toHaveAttribute("data-mapped-count", "2");
  await page.getByTestId("f4-edit").click();
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  await expect(page.getByTestId("f4-dev-zone-zoneA-temperature")).toHaveAttribute("data-value", device.devID);
  await expect(page.getByTestId("f4-sen-zone-zoneA-temperature")).toHaveAttribute("data-value", device.sensors[0].sensorId);
  await expect(page.getByTestId("f4-cluster-kpi-consumption")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("f4-clu-kpi-consumption")).toHaveAttribute("data-value", cluster.id);
  await expect(page.getByTestId("f4-edit-count")).toHaveText(`${widgets.length} elements · 2 mapped`);
  // Clearing both unmaps them without touching any other row.
  await page.getByTestId("f4-dev-zone-zoneA-temperature").click();
  await page.getByTestId("f4-dev-zone-zoneA-temperature-clear").click();
  await page.getByTestId("f4-clu-kpi-consumption").click();
  await page.getByTestId("f4-clu-kpi-consumption-clear").click();
  await page.getByTestId("f4-save").click();
  await expect(panel).toHaveCount(0, { timeout: 60_000 });
  await expect(root).toHaveAttribute("data-mapped-count", "0");
  await expect(page.getByTestId("floor4-note")).toBeVisible();
  await expect(page.getByTestId("kpi-consumption")).toHaveAttribute("data-current", "");
  expect(errors).toEqual([]);
});

test("the 4th floor's mapping API refuses signed-out callers and anything that is not in the caller's own account", async ({ request, baseURL }) => {
  expect((await request.get("/api/floor4/mapping")).status()).toBe(401);
  expect((await request.get("/api/floor4/options")).status()).toBe(401);
  expect((await request.get("/api/floor4/values?start=1&end=2")).status()).toBe(401);
  expect((await request.put("/api/floor4/mapping", { data: { mapping: {} } })).status()).toBe(401);
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  const headers = { Cookie: `iosense_session=${sessionCookie}; bms_access=${process.env.E2E_MASTER_COOKIE}` };
  void baseURL;
  const unknownDevice = await request.put("/api/floor4/mapping", { headers, data: { mapping: { "kpi-demand": { mode: "sensor", devID: "NOT_A_DEVICE", sensor: "D0" } } } });
  expect(unknownDevice.status()).toBe(400);
  // A cluster on an element that is not a data card is refused.
  const notACard = await request.put("/api/floor4/mapping", { headers, data: { mapping: { "ahu-st1": { mode: "cluster", clusterID: "x" } } } });
  expect(notACard.status()).toBe(400);
  // An id that is not on the layout is not saved.
  const stray = await request.put("/api/floor4/mapping", { headers, data: { mapping: { "not-on-the-layout": { mode: "sensor", devID: "A", sensor: "B" } } } });
  expect((await stray.json()).data).toEqual({});
});

test("main dashboard, signed in: EDIT LAYOUT adds, renames and removes elements, and the page and the EDIT table follow", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  expect((await page.request.put("/api/floor4/layout", { data: { layout: floor4Custom() } })).ok()).toBe(true);
  // One element is mapped (to a real device and sensor of the account), to see that it keeps its mapping.
  const options = (await (await page.request.get("/api/floor4/options")).json()).data as { devices: { devID: string; sensors: { sensorId: string }[] }[] };
  const device = options.devices.find((d) => d.sensors.length > 0)!;
  const source = { mode: "sensor", devID: device.devID, sensor: device.sensors[0].sensorId };
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: { "energy-row-sdb-s1-eb": source, "ahu-st3": source } } })).ok()).toBe(true);
  await page.goto("/gurgaon?floor=4");
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toHaveAttribute("data-mapped-count", "2");

  await page.getByTestId("f4-layout").click();
  const panel = page.getByTestId("f4-layout-panel");
  // The lists are the layout as it is now.
  await expect(page.getByTestId("f4-layout-group-energyRows")).toHaveAttribute("data-count", "2");
  await expect(page.getByTestId("f4-layout-name-energyRows-1")).toHaveValue("SDB S-2 (Incomer No.2)");
  await expect(page.getByTestId("f4-layout-group-vrv")).toHaveAttribute("data-count", "4");
  // A third energy meter, a renamed one, a fourth BTU meter, a removed AHU, and the YOGA locations in the other order.
  await page.getByTestId("f4-layout-add-energyRows").click();
  await expect(page.getByTestId("f4-layout-name-energyRows-2")).toBeFocused();
  // An element with no name is not saved.
  await page.getByTestId("f4-layout-save").click();
  await expect(page.getByTestId("f4-layout-error")).toContainText("give every element a name");
  await page.getByTestId("f4-layout-name-energyRows-2").fill("SDB S-3 (Test meter)");
  await expect(page.getByTestId("f4-layout-error")).toHaveCount(0);
  await page.getByTestId("f4-layout-name-energyRows-0").fill("Incomer One");
  await page.getByTestId("f4-layout-add-btuMeters").click();
  await page.getByTestId("f4-layout-name-btuMeters-3").fill("BTU 4");
  await page.getByTestId("f4-layout-remove-ahuCsu-1").click();
  await page.getByTestId("f4-layout-down-yoga-0").click();
  await page.getByTestId("f4-layout-add-kpis").click();
  await page.getByTestId("f4-layout-name-kpis-3").fill("Extra Reading");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-layout-edit.png` });
  await page.getByTestId("f4-layout-save").click();
  await expect(panel).toHaveCount(0, { timeout: 30_000 });

  // The page follows at once.
  await expect(page.getByTestId("energy-card")).toContainText("Incomer One");
  await expect(page.getByTestId("energy-card")).toContainText("SDB S-3 (Test meter)");
  await expect(page.getByTestId("energy-card")).not.toContainText("SDB S-1 (Incomer No.1)");
  await expect(page.getByTestId("hvac-card")).toContainText("BTU 4");
  await expect(page.getByTestId("f4-ahu-card")).not.toContainText("AHU(ST3)");
  await expect(page.getByTestId("f4-yoga-card").locator("p")).toHaveText(["ST3 Location", "ST1 Location"]);
  await expect(page.locator('[data-testid^="kpi-"][data-state]')).toHaveCount(4);
  // The renamed row kept its mapping; the removed unit's mapping went with it.
  await expect(root).toHaveAttribute("data-mapped-count", "1");
  expect(Object.keys((await (await page.request.get("/api/floor4/mapping")).json()).data)).toEqual(["energy-row-sdb-s1-eb"]);
  // Nothing of the page is pushed out of the window.
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-layout-page.png` });

  // The EDIT table lists the new layout: the new rows are there to map, the removed one is not.
  const saved = (await (await page.request.get("/api/floor4/layout")).json()).data.layout;
  const widgets = floor4Widgets(saved);
  expect(widgets.length).toBe(floor4Widgets().length + 2 + 1 - 1 + 1);
  await page.getByTestId("f4-edit").click();
  const table = page.getByTestId("f4-edit-panel");
  await expect(table).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  await expect(table.locator("tbody tr")).toHaveCount(widgets.length);
  await expect(page.getByTestId("f4-row-energy-row-sdb-s1-eb").locator("b")).toHaveText("Incomer One · EB (kWh)");
  await expect(page.getByTestId("f4-row-energy-row-sdb-s1-eb")).toHaveAttribute("data-mapped", "true");
  const added = saved.energy.rows[2];
  expect(added.id).toMatch(/^energy-row-x[a-f0-9]{10}$/);
  await expect(page.getByTestId(`f4-row-${added.id}-dg`).locator("b")).toHaveText("SDB S-3 (Test meter) · DG (kWh)");
  await expect(page.getByTestId("f4-row-ahu-st3")).toHaveCount(0);
  // The new row can be mapped like any other, and shows the sensor's live value.
  await page.getByTestId(`f4-row-${added.id}-eb`).scrollIntoViewIfNeeded();
  await page.getByTestId(`f4-dev-${added.id}-eb`).click();
  await page.getByTestId(`f4-dev-${added.id}-eb-search`).fill(device.devID);
  await page.getByTestId(`f4-dev-${added.id}-eb-list`).locator(`[data-value="${device.devID}"]`).click();
  await page.getByTestId(`f4-sen-${added.id}-eb`).click();
  await page.getByTestId(`f4-sen-${added.id}-eb-list`).locator(`[data-value="${device.sensors[0].sensorId}"]`).click();
  await page.getByTestId("f4-save").click();
  await expect(table).toHaveCount(0, { timeout: 60_000 });
  await expect(root).toHaveAttribute("data-mapped-count", "2");
  await expect(root).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  // After a reload the layout is the saved one.
  await page.reload();
  await expect(page.getByTestId("energy-card")).toContainText("SDB S-3 (Test meter)");
  await expect(page.getByTestId("hvac-card")).toContainText("BTU 4");
  // The 5th floor and the first-drawn layout of the app are as they were.
  expect(applyFloor4Custom(floor4Custom()).energy.rows.length).toBe(2);
  expect(errors).toEqual([]);
  // Back to the first-drawn layout, with nothing mapped.
  expect((await page.request.put("/api/floor4/layout", { data: { layout: floor4Custom() } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: {} } })).ok()).toBe(true);
});

test("main dashboard, signed in: LAYOUT in the EDIT table saves a new picture of the plan, and Reset brings the first one back", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  expect((await page.request.delete("/api/floor4/image")).ok()).toBe(true);
  await page.goto("/gurgaon?floor=4");
  const root = page.getByTestId("dashboard-floor4");
  const plan = page.getByTestId("floor-plan").locator("image").first();
  await expect(plan).toHaveAttribute("href", "/dashboard/floorplan-4.svg");
  await page.getByTestId("f4-edit").click();
  await expect(page.getByTestId("f4-edit-panel")).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  await page.getByTestId("f4-image-open").click();
  const window_ = page.getByTestId("f4-image-panel");
  await expect(window_).toHaveAttribute("data-own", "false");
  await expect(page.getByTestId("f4-image-shown")).toHaveAttribute("src", "/dashboard/floorplan-4.svg");
  await expect(page.getByTestId("f4-image-save")).toBeDisabled();
  await expect(page.getByTestId("f4-image-reset")).toBeDisabled();
  // A file that is not an image is refused before anything is sent.
  await page.getByTestId("f4-image-file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not an image") });
  await expect(page.getByTestId("f4-image-error")).toHaveText("Use a PNG, JPG or SVG image.");
  // An SVG drawn for this test: shown as a preview first.
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1226 502"><rect width="1226" height="502" fill="#EAF2FF"/><rect x="40" y="40" width="1146" height="422" fill="none" stroke="#2F55D4" stroke-width="6"/><script>window.__ran = 1</script></svg>';
  await page.getByTestId("f4-image-file").setInputFiles({ name: "plan.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) });
  await expect(page.getByTestId("f4-image-shown")).toHaveAttribute("data-new", "true");
  await expect(page.getByTestId("f4-image-shown")).toHaveAttribute("src", /^blob:/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-image-preview.png` });
  await page.getByTestId("f4-image-save").click();
  await expect(window_).toHaveCount(0, { timeout: 30_000 });
  // The EDIT table is still open under it; the plan now draws the organisation's own picture.
  await expect(page.getByTestId("f4-edit-panel")).toBeVisible();
  await page.getByTestId("f4-edit-cancel").click();
  await expect(root).toHaveAttribute("data-own-image", "true");
  await expect(plan).toHaveAttribute("href", /^\/api\/floor4\/image\?v=\d+$/);
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(6);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-image-saved.png` });
  // It is served as an image only, to its own organisation, with nothing in it able to run.
  const served = await page.request.get("/api/floor4/image");
  expect(served.headers()["content-type"]).toBe("image/svg+xml");
  expect(served.headers()["content-security-policy"]).toContain("sandbox");
  expect(served.headers()["x-content-type-options"]).toBe("nosniff");
  expect(await page.evaluate(() => (window as unknown as { __ran?: number }).__ran)).toBeUndefined();
  // Kept after a reload.
  await page.reload();
  await expect(plan).toHaveAttribute("href", /^\/api\/floor4\/image\?v=\d+$/);
  // Bytes that are not a PNG, JPG or SVG are refused by the server whatever the file is called.
  const fake = await page.request.post("/api/floor4/image", { multipart: { file: { name: "plan.png", mimeType: "image/png", buffer: Buffer.from("<html><script>1</script></html>") } } });
  expect(fake.status()).toBe(400);
  const big = await page.request.post("/api/floor4/image", { multipart: { file: { name: "big.png", mimeType: "image/png", buffer: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(5 * 1024 * 1024)]) } } });
  expect(big.status()).toBe(400);
  // Reset: the first picture is back.
  await page.getByTestId("f4-edit").click();
  await page.getByTestId("f4-image-open").click();
  await expect(window_).toHaveAttribute("data-own", "true");
  await page.getByTestId("f4-image-reset").click();
  await expect(window_).toHaveCount(0, { timeout: 30_000 });
  await page.getByTestId("f4-edit-cancel").click();
  await expect(plan).toHaveAttribute("href", "/dashboard/floorplan-4.svg");
  expect((await page.request.get("/api/floor4/image")).status()).toBe(404);
  expect(errors.filter((e) => !/404/.test(e))).toEqual([]);
});

test("the 4th floor's layout and image API refuse signed-out callers and lists that cannot be used", async ({ request }) => {
  expect((await request.get("/api/floor4/layout")).status()).toBe(401);
  expect((await request.put("/api/floor4/layout", { data: { layout: floor4Custom() } })).status()).toBe(401);
  expect((await request.get("/api/floor4/image")).status()).toBe(401);
  expect((await request.delete("/api/floor4/image")).status()).toBe(401);
  expect((await request.post("/api/floor4/image", { multipart: { file: { name: "a.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") } } })).status()).toBe(401);
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  const headers = { Cookie: `iosense_session=${sessionCookie}; bms_access=${process.env.E2E_MASTER_COOKIE}` };
  const first = floor4Custom();
  const put = (layout: unknown) => request.put("/api/floor4/layout", { headers, data: { layout } });
  expect((await put({ ...first, yoga: [] })).status()).toBe(400);
  expect((await put({ ...first, energyRows: Array.from({ length: 7 }, (_, i) => ({ label: `Meter ${i}` })) })).status()).toBe(400);
  expect((await put({ ...first, vrv: [{ label: "Same" }, { label: "same" }] })).status()).toBe(400);
  expect((await put({ ...first, ahuCsu: [{ label: "x".repeat(61) }] })).status()).toBe(400);
  expect((await put("nothing")).status()).toBe(400);
  // An id of another list, or one that was made up, is not kept: the element gets a new id of its own list.
  const stray = await put({ ...first, yoga: [{ id: "kpi-consumption", label: "A" }, { id: "../../etc", label: "B" }] });
  expect(stray.status()).toBe(200);
  for (const l of (await stray.json()).data.layout.yoga) expect(l.id).toMatch(/^yoga-x[a-f0-9]{10}$/);
  expect((await put(first)).status()).toBe(200);
  expect((await (await request.get("/api/floor4/layout", { headers })).json()).data.layout.yoga.map((l: { id: string }) => l.id)).toEqual(["yoga-st1", "yoga-st3"]);
});

test("main dashboard, signed in: EDIT FLOOR LAYOUT moves, renames, adds and removes zones of the plan, and the page and the EDIT table follow", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const first = FLOOR4_LAYOUT.zones;
  expect((await page.request.put("/api/floor4/layout", { data: { layout: floor4Custom() } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/plan", { data: { zones: first } })).ok()).toBe(true);
  // Zone A's temperature and Zone F's humidity are mapped (a real device and sensor of the account).
  const options = (await (await page.request.get("/api/floor4/options")).json()).data as { devices: { devID: string; sensors: { sensorId: string }[] }[] };
  const device = options.devices.find((d) => d.sensors.length > 0)!;
  const source = { mode: "sensor", devID: device.devID, sensor: device.sensors[0].sensorId };
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: { "zone-zoneA-temperature": source, "zone-zoneF-humidity": source } } })).ok()).toBe(true);
  await page.goto("/gurgaon?floor=4");
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toHaveAttribute("data-mapped-count", "2");
  // With the first zones the plan is as first drawn.
  await expect(page.getByTestId("callout-zoneA").locator("rect")).toHaveAttribute("x", "132.5");
  await expect(page.getByTestId("floor-plan").locator("ul li")).toHaveText(["Zones:", "Zone F", "Zone E", "Zone D", "Zone C", "Zone B", "Zone A"]);

  await page.getByTestId("f4-plan-edit").click();
  const panel = page.getByTestId("f4-plan-panel");
  await expect(panel).toHaveAttribute("data-zones", "6");
  // Zone A's box is dragged up and to the right.
  const box = page.getByTestId("f4-plan-box-zoneA");
  await expect(box).toHaveAttribute("data-x", "132");
  const at = (await box.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + 150, at.y + at.height / 2 - 60, { steps: 8 });
  await page.mouse.up();
  const movedX = Number(await box.getAttribute("data-x"));
  const movedY = Number(await box.getAttribute("data-y"));
  expect(movedX).toBeGreaterThan(132 + 60);
  expect(movedY).toBeLessThan(671 - 20);
  // The arrow keys move a box too, and a box cannot leave the drawing.
  await page.getByTestId("f4-plan-box-zoneF").focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press("Shift+ArrowLeft");
  await expect(page.getByTestId("f4-plan-box-zoneF")).toHaveAttribute("data-x", "10");
  // Zone B is renamed, Zone C is removed, and a new zone is added with a name and a colour.
  await page.getByTestId("f4-plan-name-1").fill("Zone B (North)");
  await page.getByTestId("f4-plan-remove-2").click();
  await page.getByTestId("f4-plan-add").click();
  await page.getByTestId("f4-plan-save").click();
  await expect(page.getByTestId("f4-plan-error")).toContainText("Give every zone a name");
  await page.getByTestId("f4-plan-name-5").fill("Zone G");
  await expect(page.getByTestId("f4-plan-error")).toHaveCount(0);
  await page.getByTestId("f4-plan-color-5-0E8C9A").click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-plan-edit.png` });
  await page.getByTestId("f4-plan-save").click();
  await expect(panel).toHaveCount(0, { timeout: 30_000 });

  // The plan on the page follows at once: boxes, names and the zone names over the plan.
  await expect(page.getByTestId("callout-zoneA").locator("rect")).toHaveAttribute("x", String(movedX + 0.5));
  await expect(page.getByTestId("callout-zoneF").locator("rect")).toHaveAttribute("x", "10.5");
  await expect(page.getByTestId("callout-zoneB").locator("text").first()).toHaveText("Zone B (North)");
  await expect(page.getByTestId("callout-zoneC")).toHaveCount(0);
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(6);
  await expect(page.getByTestId("floor-plan").locator("ul li")).toHaveText(["Zones:", "Zone A", "Zone B (North)", "Zone D", "Zone E", "Zone F", "Zone G"]);
  const saved = (await (await page.request.get("/api/floor4/layout")).json()).data.layout.zones as { id: string; title: string; color: string }[];
  const added = saved[5];
  expect(added).toMatchObject({ title: "Zone G", color: "#0E8C9A" });
  expect(added.id).toMatch(/^zx[a-f0-9]{10}$/);
  // The zones that stay kept their mapping.
  await expect(root).toHaveAttribute("data-mapped-count", "2");
  await expect(root).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-plan-page.png` });
  // The EDIT table: the new zone has its two rows, the removed zone has none, the renamed one has its new name.
  await page.getByTestId("f4-edit").click();
  await expect(page.getByTestId("f4-edit-panel")).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  await expect(page.getByTestId(`f4-row-zone-${added.id}-temperature`).locator("b")).toHaveText("Zone G · Temperature");
  await expect(page.getByTestId(`f4-row-zone-${added.id}-humidity`)).toHaveCount(1);
  await expect(page.getByTestId("f4-row-zone-zoneC-temperature")).toHaveCount(0);
  await expect(page.getByTestId("f4-row-zone-zoneB-humidity").locator("b")).toHaveText("Zone B (North) · Humidity");
  await expect(page.getByTestId("f4-row-zone-zoneA-temperature")).toHaveAttribute("data-mapped", "true");
  await page.getByTestId("f4-edit-cancel").click();
  // Kept after a reload. The 5th floor's plan is as it was.
  await page.reload();
  await expect(page.getByTestId("callout-zoneA").locator("rect")).toHaveAttribute("x", String(movedX + 0.5));
  await page.getByTestId("floor-tab-5").click();
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(11);
  await expect(page.getByTestId("f4-plan-edit")).toHaveCount(0);
  // "Back to the first zones", saved: the plan is as first drawn again.
  await page.getByTestId("floor-tab-4").click();
  await page.getByTestId("f4-plan-edit").click();
  await page.getByTestId("f4-plan-reset").click();
  await expect(panel).toHaveAttribute("data-zones", "6");
  await page.getByTestId("f4-plan-save").click();
  await expect(panel).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId("callout-zoneA").locator("rect")).toHaveAttribute("x", "132.5");
  await expect(page.getByTestId("callout-zoneC")).toHaveCount(1);
  await expect(page.getByTestId("floor-plan").locator("ul li")).toHaveText(["Zones:", "Zone F", "Zone E", "Zone D", "Zone C", "Zone B", "Zone A"]);
  expect(errors).toEqual([]);
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: {} } })).ok()).toBe(true);
});

test("the 4th floor's plan API refuses signed-out callers and zones that cannot be used", async ({ request }) => {
  expect((await request.put("/api/floor4/plan", { data: { zones: FLOOR4_LAYOUT.zones } })).status()).toBe(401);
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  const headers = { Cookie: `iosense_session=${sessionCookie}; bms_access=${process.env.E2E_MASTER_COOKIE}` };
  const put = (zones: unknown) => request.put("/api/floor4/plan", { headers, data: { zones } });
  const zone = { title: "Z", color: "#D91200", x: 100, y: 400 };
  expect((await put([])).status()).toBe(400);
  expect((await put("zones")).status()).toBe(400);
  expect((await put(Array.from({ length: 13 }, (_, i) => ({ ...zone, title: `Z${i}` })))).status()).toBe(400);
  expect((await put([{ ...zone, title: "" }])).status()).toBe(400);
  expect((await put([zone, { ...zone, title: "z" }])).status()).toBe(400);
  expect((await put([{ ...zone, color: "red;background:url(x)" }])).status()).toBe(400);
  expect((await put([{ ...zone, x: "12" }])).status()).toBe(400);
  // A box sent outside the drawing is put inside it; a made-up id is not kept.
  const far = await put([{ ...zone, id: "../x", x: 99999, y: -5 }]);
  expect(far.status()).toBe(200);
  const [kept] = (await far.json()).data.layout.zones;
  expect(kept).toMatchObject({ x: 1116, y: 318 });
  expect(kept.id).toMatch(/^zx[a-f0-9]{10}$/);
  expect((await put(FLOOR4_LAYOUT.zones)).status()).toBe(200);
  expect((await (await request.get("/api/floor4/layout", { headers })).json()).data.layout.zones).toEqual(FLOOR4_LAYOUT.zones);
});

test("main dashboard, signed in: a zone's boundary is set by hand, and a mapped zone opens its pop-up with the trend chart", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  expect((await page.request.put("/api/floor4/layout", { data: { layout: floor4Custom() } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/plan", { data: { zones: FLOOR4_LAYOUT.zones } })).ok()).toBe(true);
  const options = (await (await page.request.get("/api/floor4/options")).json()).data as { devices: { devID: string; sensors: { sensorId: string }[] }[] };
  const device = options.devices.find((d) => d.sensors.length > 0)!;
  const source = { mode: "sensor", devID: device.devID, sensor: device.sensors[0].sensorId };
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: { "zone-zoneB-temperature": source } } })).ok()).toBe(true);
  await page.goto("/gurgaon?floor=4");
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toHaveAttribute("data-mapped-count", "1");

  await page.getByTestId("f4-plan-edit").click();
  const panel = page.getByTestId("f4-plan-panel");
  const canvas = page.getByTestId("f4-plan-canvas");
  const frame = (await canvas.boundingBox())!;
  /** A place of the drawing (its own units) on the screen. */
  const at = (x: number, y: number) => ({ x: frame.x + ((x - 10) / 1226) * frame.width, y: frame.y + ((y - 318) / 502) * frame.height });
  // Zone A is selected: its first-drawn boundary shows its corners.
  await page.getByTestId("f4-plan-name-0").focus();
  const cornersA = FLOOR4_LAYOUT.zones[0].area.length;
  await expect(page.getByTestId("f4-plan-area-zoneA")).toHaveAttribute("data-corners", String(cornersA));
  await expect(page.getByTestId("f4-plan-boundary-0")).toHaveText(`Boundary: ${cornersA} corners`);
  await expect(page.locator('[data-testid^="f4-plan-corner-"]')).toHaveCount(cornersA);
  // A corner is dragged, a corner is added on a side, and a corner is taken away.
  const first = FLOOR4_LAYOUT.zones[0].area[0];
  const from = at(first[0], first[1]);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y - 20, { steps: 6 });
  await page.mouse.up();
  const moved = (await page.getByTestId("f4-plan-corner-0").getAttribute("cx"))!;
  expect(Number(moved)).toBeGreaterThan(first[0] + 10);
  const mid = (await page.getByTestId("f4-plan-mid-1").boundingBox())!;
  await page.mouse.move(mid.x + mid.width / 2, mid.y + mid.height / 2);
  await page.mouse.down();
  await page.mouse.move(mid.x + mid.width / 2 + 12, mid.y + mid.height / 2 + 12, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByTestId("f4-plan-area-zoneA")).toHaveAttribute("data-corners", String(cornersA + 1));
  await page.getByTestId(`f4-plan-corner-${cornersA}`).dblclick();
  await expect(page.getByTestId("f4-plan-area-zoneA")).toHaveAttribute("data-corners", String(cornersA));
  // Zone B's boundary is drawn again, corner by corner.
  await page.getByTestId("f4-plan-draw-1").click();
  await expect(canvas).toHaveAttribute("data-drawing", "zoneB");
  await expect(page.getByTestId("f4-plan-hint")).toContainText("Drawing a boundary");
  // It cannot be saved half drawn.
  await page.getByTestId("f4-plan-save").click();
  await expect(page.getByTestId("f4-plan-error")).toHaveText("Finish the boundary you are drawing first.");
  const drawn = [[400, 600], [740, 600], [740, 770], [400, 770]];
  for (const [x, y] of drawn) await page.mouse.click(at(x, y).x, at(x, y).y);
  await expect(page.getByTestId("f4-plan-boundary-1")).toHaveText("Boundary: 4 corners so far");
  await page.getByTestId("f4-plan-finish").click();
  await expect(canvas).toHaveAttribute("data-drawing", "");
  await expect(page.getByTestId("f4-plan-area-zoneB")).toHaveAttribute("data-corners", "4");
  // Zone F's boundary is removed.
  await page.getByTestId("f4-plan-clear-5").click();
  await expect(page.getByTestId("f4-plan-boundary-5")).toHaveText("No boundary");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-boundary-edit.png` });
  await page.getByTestId("f4-plan-save").click();
  await expect(panel).toHaveCount(0, { timeout: 30_000 });

  // Saved as drawn (to the nearest unit), and the changed boundaries are drawn on the plan; the untouched ones are not.
  const zones = (await (await page.request.get("/api/floor4/layout")).json()).data.layout.zones as { id: string; area: [number, number][] }[];
  const areaOf = (id: string) => zones.find((z) => z.id === id)!.area;
  expect(areaOf("zoneB").length).toBe(4);
  areaOf("zoneB").forEach((p, i) => { expect(Math.abs(p[0] - drawn[i][0])).toBeLessThan(3); expect(Math.abs(p[1] - drawn[i][1])).toBeLessThan(3); });
  expect(areaOf("zoneA")[0][0]).toBe(Number(moved));
  expect(areaOf("zoneF")).toEqual([]);
  expect(areaOf("zoneC")).toEqual(FLOOR4_LAYOUT.zones[2].area);
  await expect(page.getByTestId("zone-outline-zoneA")).toHaveCount(1);
  await expect(page.getByTestId("zone-outline-zoneB")).toHaveCount(1);
  await expect(page.getByTestId("zone-outline-zoneC")).toHaveCount(0);
  await expect(page.getByTestId("zone-area-zoneF")).toHaveCount(0);
  await expect(root).toHaveAttribute("data-mapped-count", "1");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-boundary-page.png` });

  // A press inside Zone B's new boundary opens its pop-up: the mapped sensor's latest reading and its trend, as on the 5th floor.
  await page.getByTestId("zone-area-zoneB").click({ position: { x: 20, y: 20 } });
  const dialog = page.getByTestId("zone-dialog");
  await expect(dialog).toHaveAttribute("data-zone", "zoneB");
  await expect(page.getByTestId("zone-title")).toHaveText("Zone B");
  await expect(dialog).toHaveAttribute("data-device", device.devID);
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  await expect(dialog).toHaveAttribute("data-preset", "today");
  // Only the mapped reading has a card; the figures are IOsense's own.
  await expect(page.getByTestId("zone-temperature")).toHaveCount(1);
  await expect(page.getByTestId("zone-humidity")).toHaveCount(0);
  const period = (await dialog.getAttribute("data-period"))!.split("/");
  const trend = (await (await page.request.get(`/api/floor4/zone-trend?zone=zoneB&start=${period[0]}&end=${period[1]}`)).json()).data as { latest: Record<string, { value: number | null }>; points: unknown[]; periodicity: string };
  expect(Object.keys(trend.latest)).toEqual(["temperature"]);
  expect(trend.periodicity).toBe("hour");
  const latest = trend.latest.temperature.value;
  if (latest !== null) await expect(page.getByTestId("zone-temperature")).toContainText(latest.toFixed(2));
  await expect(page.getByTestId("zone-trend")).toContainText("Temperature & Humidity Trend");
  await expect(page.getByTestId("zone-periodicity")).toContainText("Hourly");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-zone-popup.png` });
  await page.getByTestId("zone-close").click();
  await expect(dialog).toHaveCount(0);
  // A zone with nothing mapped opens with no value and reads nothing.
  const asked: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/floor4/zone-trend")) asked.push(r.url()); });
  await page.getByTestId("callout-zoneD").click();
  await expect(page.getByTestId("zone-title")).toHaveText("Zone D");
  await expect(dialog).toHaveAttribute("data-loading", "false");
  expect(asked).toEqual([]);
  await page.getByTestId("zone-close").click();
  expect(errors).toEqual([]);

  // The API: unmapped and unknown zones are refused.
  expect((await page.request.get(`/api/floor4/zone-trend?zone=zoneD&start=${period[0]}&end=${period[1]}`)).status()).toBe(400);
  expect((await page.request.get(`/api/floor4/zone-trend?zone=serverRoom&start=${period[0]}&end=${period[1]}`)).status()).toBe(400);
  expect((await page.request.get("/api/floor4/zone-trend?zone=zoneB")).status()).toBe(400);
  // A boundary of two corners, or with a corner that is not a place, is refused.
  const z = FLOOR4_LAYOUT.zones[0];
  expect((await page.request.put("/api/floor4/plan", { data: { zones: [{ ...z, area: [[1, 2], [3, 4]] }] } })).status()).toBe(400);
  expect((await page.request.put("/api/floor4/plan", { data: { zones: [{ ...z, area: [[1, 2], [3, "4"], [5, 6]] }] } })).status()).toBe(400);
  expect((await page.request.put("/api/floor4/plan", { data: { zones: FLOOR4_LAYOUT.zones } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: {} } })).ok()).toBe(true);
});

test("3D page, signed in: Floor 4 follows the main dashboard's 4th-floor layout and shows the values mapped there", async ({ page, baseURL, request }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(300_000);
  expect((await request.get("/api/floor4/zone-trend?zone=zoneA&start=1&end=2")).status()).toBe(401);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // On the main dashboard's side: a third energy meter, a renamed zone with a boundary of its own, a new zone, and three mapped elements.
  const custom = floor4Custom();
  expect((await page.request.put("/api/floor4/layout", { data: { layout: { ...custom, energyRows: [...custom.energyRows, { label: "SDB S-3 (Test meter)" }] } } })).ok()).toBe(true);
  const zones = FLOOR4_LAYOUT.zones.map((z) => (z.id === "zoneB" ? { ...z, title: "Zone B (North)", area: [[400, 600], [740, 600], [740, 770], [400, 770]] } : z));
  const plan = await page.request.put("/api/floor4/plan", { data: { zones: [...zones, { title: "Zone G", color: "#0E8C9A", x: 560, y: 480, area: [] }] } });
  expect(plan.ok()).toBe(true);
  const layout = (await plan.json()).data.layout as { zones: { id: string }[]; energy: { rows: { id: string }[] } };
  const options = (await (await page.request.get("/api/floor4/options")).json()).data as { devices: { devID: string; sensors: { sensorId: string }[] }[] };
  const device = options.devices.find((d) => d.sensors.length > 0)!;
  const source = { mode: "sensor", devID: device.devID, sensor: device.sensors[0].sensorId };
  const mapped = { "zone-zoneB-temperature": source, [`${layout.energy.rows[2].id}-eb`]: source, "ahu-st1": source };
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: mapped } })).ok()).toBe(true);

  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await page.getByTestId("t3-floor-4").click();
  await expect(root).toHaveAttribute("data-floor", "4");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  // The layout arrives by itself: 7 zones, 3 AHU / CSU, 4 VRV, 2 YOGA and 3 energy meters.
  await expect(root).toHaveAttribute("data-items", "19", { timeout: 60_000 });
  await expect(page.getByTestId("t3-zones").locator("button")).toHaveText(["Zone G", "Zone F", "Zone E", "Zone D", "Zone C", "Zone B (North)", "Zone A"]);
  await expect(page.getByTestId("t3-live")).toContainText("Live ·");
  await expect(page.getByTestId("t3-card-energy").locator(".t3-card-status")).toHaveText("Live");
  await expect(page.getByTestId("t3-bottom")).toContainText("SDB S-3");
  // The mapped values are the ones IOsense gives for the same elements on the main dashboard.
  const [start, end] = [Date.now() - 3_600_000, Date.now()];
  const values = (await (await page.request.get(`/api/floor4/values?start=${start}&end=${end}`)).json()).data as Record<string, { value: number | null; unit: string }>;
  expect(Object.keys(values).sort()).toEqual(Object.keys(mapped).sort());
  // The mapped zone: its reading in its tag and its card, and its pop-up with the trend chart.
  await page.getByTestId("t3-item-zone:f4-zoneB").click();
  const reading = values["zone-zoneB-temperature"];
  if (reading.value !== null) await expect(page.locator(".t3-tag")).toContainText(reading.value.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  await expect(page.locator(".t3-tag")).toContainText("Zone B (North)");
  await expect(page.locator(".t3-tag")).toContainText("-- %");
  await page.getByTestId("t3-zone-popup").click();
  const dialog = page.getByTestId("zone-dialog");
  await expect(page.getByTestId("zone-title")).toHaveText("Zone B (North)");
  await expect(dialog).toHaveAttribute("data-device", device.devID);
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  await expect(page.getByTestId("zone-trend")).toContainText("Temperature & Humidity Trend");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-3d-popup.png` });
  await page.getByTestId("zone-close").click();
  // A zone with nothing mapped has nothing to open.
  await page.getByTestId("t3-item-zone:f4-zoneE").click();
  await expect(page.locator(".t3-tag")).toHaveText("Zone E-- °C-- %");
  await expect(page.getByTestId("t3-zone-popup")).toHaveCount(0);
  // The mapped AHU and the new energy meter show their readings; an unmapped unit says so.
  await page.getByTestId("t3-system-hvac").click();
  await page.getByTestId("t3-item-ahu:f4-AHU(ST1)").click();
  await expect(page.getByTestId("t3-info")).toContainText("Run status");
  await expect(page.getByTestId("t3-info")).not.toContainText("No data mapped");
  await page.getByTestId("t3-item-ahu:f4-AHU(ST3)").click();
  await expect(page.getByTestId("t3-info")).toContainText("No data mapped");
  await page.getByTestId("t3-system-energy").click();
  await page.getByTestId("t3-item-meter:f4-SDB S-3 (Test meter)").click();
  await expect(page.getByTestId("t3-info").locator(".t3-row").first()).toContainText("EB");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-3d-mapped.png` });
  // Floor 5 is as it was.
  await page.getByTestId("t3-floor").selectOption("5");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  await expect(root).toHaveAttribute("data-items", "43");
  expect(errors).toEqual([]);
  expect((await page.request.put("/api/floor4/layout", { data: { layout: floor4Custom() } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/plan", { data: { zones: FLOOR4_LAYOUT.zones } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: {} } })).ok()).toBe(true);
});

test("main dashboard, signed in: cluster cards are compared with the earlier period, and every data card and element opens its trend chart", async ({ page, baseURL, request }) => {
  expect((await request.get("/api/floor4/trend?ids=kpi-consumption&start=1&end=2")).status()).toBe(401);
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  expect((await page.request.put("/api/floor4/layout", { data: { layout: floor4Custom() } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/plan", { data: { zones: FLOOR4_LAYOUT.zones } })).ok()).toBe(true);
  // Real sources of the account: a cluster for two data cards, a device and sensor for a table row and a VRV unit.
  const options = (await (await page.request.get("/api/floor4/options")).json()).data as { devices: { devID: string; sensors: { sensorId: string }[] }[]; clusters: { id: string; name: string }[] };
  const device = options.devices.find((d) => d.sensors.length > 0)!;
  const sensor = { mode: "sensor", devID: device.devID, sensor: device.sensors[0].sensorId };
  const cluster = { mode: "cluster", clusterID: options.clusters[0].id };
  const mapped = { "kpi-consumption": cluster, "energy-eb-today": cluster, "kpi-demand": sensor, "energy-row-sdb-s1-eb": sensor, "vrv-board-room-1-temperature": sensor, "energy-dg-today": sensor, "hvac-btu-1": sensor, "hvac-btu-2": sensor, "ahu-st3": sensor };
  // The two Totals are calculated, so they cannot be mapped.
  expect((await (await page.request.get("/api/floor4/mapping")).json()).data).not.toHaveProperty("energy-total");
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: mapped } })).ok()).toBe(true);
  await page.goto("/gurgaon?floor=4");
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toHaveAttribute("data-mapped-count", "9");
  await expect(root).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(page.getByTestId("kpi-consumption")).toHaveAttribute("data-state", "ready", { timeout: 90_000 });

  // The comparison: the cluster card has the figure of the earlier period, the same one IOsense gives; so has a card mapped
  // to one sensor, which is read over the range (its average) as the 5th floor's cards are, not as its latest reading.
  const period = (await root.getAttribute("data-period"))!.split("/");
  const values = (await (await page.request.get(`/api/floor4/values?start=${period[0]}&end=${period[1]}`)).json()).data as Record<string, { value: number | null; previous?: number | null; unit: string; time: string | null }>;
  expect("previous" in values["kpi-consumption"]).toBe(true);
  expect("previous" in values["energy-eb-today"]).toBe(true);
  expect("previous" in values["kpi-demand"]).toBe(true);
  expect(values["kpi-demand"].time).toBeNull();
  // A row of the energy table is the energy the meter used today, as on the 5th floor, not the meter's running reading.
  expect(values["energy-row-sdb-s1-eb"]).toMatchObject({ unit: "kWh", time: null });
  const rowTrend = (await (await page.request.get(`/api/floor4/trend?ids=energy-row-sdb-s1-eb&start=${period[0]}&end=${period[1]}`)).json()).data as { series: { kind: string }[] };
  expect(rowTrend.series[0].kind).toBe("consumption");
  // So is an energy card mapped to a device and sensor: today's consumption, with yesterday's beside it.
  for (const id of ["energy-dg-today", "hvac-btu-1", "hvac-btu-2"]) {
    expect(values[id]).toMatchObject({ unit: "kWh", time: null });
    expect("previous" in values[id]).toBe(true);
  }
  // Total Energy = Today's EB + Today's DG; Total HVAC = the BTU meters added up. Neither is read on its own.
  expect(values).not.toHaveProperty("energy-total");
  expect(values).not.toHaveProperty("hvac-total");
  const sum = (ids: string[]) => { const known = ids.map((id) => values[id]?.value ?? null).filter((n): n is number => n !== null); return known.length ? known.reduce((a, b) => a + b, 0) : null; };
  const shown = async (testId: string) => { const text = ((await page.getByTestId(testId).textContent()) ?? "").replace(/[^\d.-]/g, ""); return text === "" ? null : Number(text); };
  for (const [testId, ids] of [["energy-total", ["energy-eb-today", "energy-dg-today"]], ["hvac-total", ["hvac-btu-1", "hvac-btu-2", "hvac-btu-3"]]] as const) {
    const want = sum([...ids]);
    const got = await shown(testId);
    if (want === null) expect(got).toBeNull();
    else expect(Math.abs((got ?? NaN) - want)).toBeLessThan(0.06);
  }
  const before = values["kpi-consumption"].previous ?? null;
  await expect(page.getByTestId("kpi-consumption-previous")).toContainText(before === null ? "Last Month (no data)" : "Last Month (");
  if (before !== null) expect(Math.abs(Number(await page.getByTestId("kpi-consumption").getAttribute("data-previous")) - before)).toBeLessThan(Math.max(1, Math.abs(before) * 0.01));
  if (before !== null && values["kpi-consumption"].value !== null && before !== values["kpi-consumption"].value) await expect(page.getByTestId("kpi-consumption")).toHaveAttribute("data-change", /up|down/);
  await expect(page.getByTestId("kpi-demand-previous")).toContainText("Last Month (");
  // The AHU / CSU card counts the mapped units that are ON, and an OFF unit is lit amber, as on the 5th floor.
  const st3 = values["ahu-st3"].value;
  await expect(page.getByTestId("f4-ahu-st3")).toHaveAttribute("data-status", st3 === 1 ? "on" : st3 === 0 ? "off" : "unavailable");
  await expect(page.getByTestId("f4-ahu-st1")).toHaveAttribute("data-status", "");
  await expect(page.getByTestId("f4-ahu-summary")).toHaveAttribute("data-total", "1");
  await expect(page.getByTestId("f4-ahu-summary")).toHaveAttribute("data-on", st3 === 1 ? "1" : "0");
  // Today's EB against the whole of yesterday, as on the 5th floor.
  const ebBefore = values["energy-eb-today"].previous ?? null;
  await expect(page.getByTestId("energy-eb-today")).toHaveAttribute("data-previous", ebBefore === null ? "" : String(ebBefore));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-comparison.png` });

  // A data card: its pop-up with the trend chart, on its own time picker (Today).
  const dialog = page.getByTestId("f4-trend-dialog");
  await page.getByTestId("kpi-consumption").click();
  await expect(page.getByTestId("f4-trend-title")).toHaveText("Total Consumption");
  await expect(dialog).toHaveAttribute("data-preset", "today");
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(page.getByTestId("f4-trend-error")).toHaveCount(0);
  await expect(page.getByTestId("f4-trend-periodicity")).toContainText("Hourly");
  const asked = (await dialog.getAttribute("data-period"))!.split("/");
  const trend = (await (await page.request.get(`/api/floor4/trend?ids=kpi-consumption&start=${asked[0]}&end=${asked[1]}`)).json()).data as { series: { id: string; kind: string }[]; points: { time: number; values: Record<string, number | null> }[]; periodicity: string };
  expect(trend.series).toMatchObject([{ id: "kpi-consumption", kind: "consumption" }]);
  expect(trend.periodicity).toBe("hour");
  await expect(page.getByTestId("zone-chart")).toHaveAttribute("data-points", String(trend.points.length));
  // Another range of the pop-up does not move the page's range.
  await page.getByTestId("f4-trend-time-preset").click();
  await page.getByTestId("f4-trend-time-option-previous7Days").click();
  await page.getByTestId("f4-trend-time-apply").click();
  await expect(dialog).toHaveAttribute("data-preset", "previous7Days");
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(page.getByTestId("f4-trend-periodicity")).toContainText("Daily");
  await expect(root).toHaveAttribute("data-preset", "currentMonth");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-trend-card.png` });
  await page.getByTestId("f4-trend-close").click();
  await expect(dialog).toHaveCount(0);

  // A table row: its info button opens the same pop-up as the 5th floor's source table (Source, Parameter, own time picker, settings).
  const energy = page.getByTestId("energy-dialog");
  await page.getByTestId("energy-info-energy-row-sdb-s1").click();
  await expect(page.getByTestId("energy-title")).toHaveText("SDB S-1 (Incomer No.1)");
  await expect(page.getByTestId("energy-chart-title")).toHaveText("EB Consumption Trend");
  await expect(page.getByTestId("energy-source").locator("option")).toHaveText(["EB", "DG"]);
  await expect(page.getByTestId("energy-parameter")).toHaveValue("consumption");
  await expect(energy).toHaveAttribute("data-preset", "today");
  await expect(energy).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(page.getByTestId("energy-error")).toHaveCount(0);
  // The mapped device's own sensor is read, and the chart holds what the API gives.
  await expect(energy).toHaveAttribute("data-sensor", sensor.sensor);
  const shownPeriod = (await energy.getAttribute("data-period"))!.split("/");
  const rowQuery = `meter=energy-row-sdb-s1&start=${shownPeriod[0]}&end=${shownPeriod[1]}`;
  const ebTrend = (await (await page.request.get(`/api/floor4/energy-trend?${rowQuery}&source=eb`)).json()).data as { devID: string; sensor: string; points: unknown[] };
  expect(ebTrend).toMatchObject({ devID: device.devID, sensor: sensor.sensor });
  await expect(page.getByTestId("zone-chart")).toHaveAttribute("data-points", String(ebTrend.points.length));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-energy-popup.png` });
  // DG of this row is not mapped: nothing is read for it, and the API refuses it.
  const dgReads: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/floor4/energy-trend") && r.url().includes("source=dg")) dgReads.push(r.url()); });
  await page.getByTestId("energy-source").selectOption("dg");
  await expect(page.getByTestId("energy-chart-title")).toHaveText("DG Consumption Trend");
  await expect(energy).toHaveAttribute("data-loading", "false");
  expect(dgReads).toEqual([]);
  expect((await page.request.get(`/api/floor4/energy-trend?${rowQuery}&source=dg`)).status()).toBe(400);
  expect((await page.request.get(`/api/floor4/energy-trend?meter=ZMGBMS_T1&start=${shownPeriod[0]}&end=${shownPeriod[1]}&source=eb`)).status()).toBe(400);
  expect((await request.get(`/api/floor4/energy-trend?${rowQuery}&source=eb`)).status()).toBe(401);
  await page.keyboard.press("Escape");
  await expect(energy).toHaveCount(0);
  // A unit of the floor's own cards, and a today's box.
  await page.getByTestId("f4-ahu-st3").click();
  await expect(page.getByTestId("f4-trend-title")).toHaveText("AHU(ST3)");
  await expect(dialog).toHaveAttribute("data-elements", "ahu-st3");
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-trend-vrv.png` });
  await page.getByTestId("f4-trend-close").click();
  await page.getByTestId("energy-eb-today").click();
  await expect(page.getByTestId("f4-trend-title")).toHaveText("Today’s EB (Grid)");
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await page.getByTestId("f4-trend-close").click();
  // An element with nothing mapped says so and reads nothing.
  const reads: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/floor4/trend")) reads.push(r.url()); });
  await page.getByTestId("f4-ahu-st1").click();
  await expect(page.getByTestId("f4-trend-title")).toHaveText("AHU(ST1)");
  await expect(page.getByTestId("f4-trend-unmapped")).toBeVisible();
  await expect(dialog).toHaveAttribute("data-loading", "false");
  await page.getByTestId("f4-trend-close").click();
  expect(reads).toEqual([]);
  await page.getByTestId("hvac-total-box").press("Enter");
  // The Total HVAC box opens every BTU meter of the card; the mapped ones have a line.
  await expect(page.getByTestId("f4-trend-title")).toHaveText("Total HVAC Consumption · Total");
  await expect(dialog).toHaveAttribute("data-elements", "hvac-btu-1,hvac-btu-2");
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(page.getByTestId("f4-trend-error")).toHaveCount(0);
  await page.getByTestId("f4-trend-close").click();
  // The Total Energy box opens Today's EB and Today's DG.
  await page.getByTestId("energy-total-box").click();
  await expect(dialog).toHaveAttribute("data-elements", "energy-eb-today,energy-dg-today");
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(page.getByTestId("f4-trend-error")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-trend-total.png` });
  await page.getByTestId("f4-trend-close").click();
  expect(errors).toEqual([]);

  // The API: an id that is not on the layout, more than two ids, and an unmapped element are refused.
  const q = `start=${asked[0]}&end=${asked[1]}`;
  expect((await page.request.get(`/api/floor4/trend?ids=not-on-the-layout&${q}`)).status()).toBe(400);
  expect((await page.request.get(`/api/floor4/trend?ids=kpi-consumption,energy-total&${q}`)).status()).toBe(400);
  expect((await page.request.get(`/api/floor4/trend?ids=${Array.from({ length: 9 }, (_, i) => `kpi-${i}`).join(",")}&${q}`)).status()).toBe(400);
  expect((await page.request.get(`/api/floor4/trend?ids=ahu-st1&${q}`)).status()).toBe(400);
  expect((await page.request.get("/api/floor4/trend?ids=kpi-consumption")).status()).toBe(400);
  // The 5th floor's cards open nothing new.
  await page.getByTestId("floor-tab-5").click();
  await expect(page.getByTestId("dashboard")).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('[data-opens="true"]')).toHaveCount(0);
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: {} } })).ok()).toBe(true);
});

test("main dashboard, signed in: an AHU's pop-up is set in EDIT (one device, its own sensors) and opens the 5th floor's AHU pop-up", async ({ page, baseURL, request }) => {
  expect((await request.get("/api/floor4/equipment")).status()).toBe(401);
  expect((await request.put("/api/floor4/equipment", { data: { unit: "ahu-st1", config: null } })).status()).toBe(401);
  expect((await request.get("/api/floor4/ahu-trend?unit=ahu-st1&start=1&end=2")).status()).toBe(401);
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  expect((await page.request.put("/api/floor4/layout", { data: { layout: floor4Custom() } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: {} } })).ok()).toBe(true);
  for (const unit of POPUP_UNITS) expect((await page.request.put("/api/floor4/equipment", { data: { unit, config: null } })).ok()).toBe(true);
  // A real device of the account that carries two blocks of sensors, as an AHU device does.
  const options = (await (await page.request.get("/api/floor4/options")).json()).data as { devices: { devID: string; sensors: { sensorId: string }[] }[] };
  const device = options.devices.find((d) => ["D32", "D44", "D48", "D60"].every((id) => d.sensors.some((s) => s.sensorId === id)))!;
  expect(device).toBeTruthy();

  // What the API refuses: a unit that is not on the layout, readings of another kind of unit, a device or sensor that is not the account's.
  const good = { devID: device.devID, sensors: { returnAir: "D32" } };
  expect((await page.request.put("/api/floor4/equipment", { data: { unit: "csu-cafeteria", config: good } })).status()).toBe(400);
  expect((await page.request.put("/api/floor4/equipment", { data: { unit: "ahu-none", config: good } })).status()).toBe(400);
  expect((await page.request.put("/api/floor4/equipment", { data: { unit: "ahu-st1", config: { devID: "NOT_A_DEVICE", sensors: { returnAir: "D32" } } } })).status()).toBe(400);
  expect((await page.request.put("/api/floor4/equipment", { data: { unit: "ahu-st1", config: { devID: device.devID, sensors: { returnAir: "NOT_A_SENSOR" } } } })).status()).toBe(400);
  expect((await page.request.put("/api/floor4/equipment", { data: { unit: "vrv-board-room-1", config: { kind: "ahu", devID: device.devID, sensors: { returnAir: "D32" } } } })).status()).toBe(400);
  expect((await (await page.request.get("/api/floor4/equipment")).json()).data).toEqual({ equipment: {}, runs: {}, vrv: {}, yoga: {} });

  await page.goto("/gurgaon?floor=4");
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toBeVisible();
  // With no pop-up settings, the tile opens the plain pop-up as before.
  await page.getByTestId("f4-ahu-st1").click();
  await expect(page.getByTestId("f4-trend-dialog")).toBeVisible();
  await page.getByTestId("f4-trend-close").click();

  // EDIT: only the AHUs have "Configure pop-up"; the form takes one device and fills the unit's block from its first sensor.
  await page.getByTestId("f4-edit").click();
  const panel = page.getByTestId("f4-edit-panel");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  // Every unit that can have a pop-up has the button, once: 3 of the AHU / CSU card, 4 VRV units, 2 Yoga locations.
  await expect(page.locator('[data-testid^="f4-popup-"]')).toHaveCount(9);
  const form = page.getByTestId("f4-popup-form");
  const pick = async (testId: string, value: string) => {
    await page.getByTestId(testId).click();
    await page.getByTestId(`${testId}-search`).fill(value);
    await page.getByTestId(`${testId}-list`).locator(`[data-value="${value}"]`).click();
  };
  await page.getByTestId("f4-popup-ahu-st1").scrollIntoViewIfNeeded();
  await page.getByTestId("f4-popup-ahu-st1").click();
  await expect(form).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  await expect(form).toHaveAttribute("data-mapped", "0");
  await page.getByTestId("f4-popup-form-save").click();
  await expect(page.getByTestId("f4-popup-form-error")).toContainText("Select the unit");
  await pick("f4-popup-form-device", device.devID);
  await pick("f4-popup-form-first", "D32");
  await page.getByTestId("f4-popup-form-fill").click();
  await expect(form).toHaveAttribute("data-mapped", "12");
  const block = { returnAir: "D32", supplyAir: "D33", co2: "D34", chilledWater: "D35", freshAirDamper: "D36", returnSetpoint: "D37", co2Setpoint: "D38", mode: "D40", filter1: "D41", filter2: "D42", damper1: "D43", damper2: "D44" };
  for (const [key, sensor] of Object.entries(block)) await expect(page.getByTestId(`f4-popup-form-row-${key}`)).toHaveAttribute("data-sensor", sensor);
  // A row can be corrected by hand, and the value now of a picked sensor is shown (read only).
  await pick("f4-popup-form-sen-damper2", "D45");
  await expect(page.getByTestId("f4-popup-form-row-damper2")).toHaveAttribute("data-sensor", "D45");
  await pick("f4-popup-form-sen-damper2", "D44");
  await expect(page.getByTestId("f4-popup-form-now-returnAir")).not.toHaveText("", { timeout: 30_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-ahu-form.png` });
  await page.getByTestId("f4-popup-form-save").click();
  await expect(form).toHaveCount(0, { timeout: 30_000 });

  // The second AHU: the same device, its own sensors, copied from the first and moved by 16 places.
  await page.getByTestId("f4-popup-ahu-st3").click();
  await expect(form).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  await page.getByTestId("f4-popup-form-from").selectOption("ahu-st1");
  await expect(page.getByTestId("f4-popup-form-by")).toHaveValue("16");
  await page.getByTestId("f4-popup-form-copy").click();
  await expect(form).toHaveAttribute("data-mapped", "12");
  await expect(page.getByTestId("f4-popup-form-device")).toHaveAttribute("data-value", device.devID);
  await expect(page.getByTestId("f4-popup-form-row-returnAir")).toHaveAttribute("data-sensor", "D48");
  await expect(page.getByTestId("f4-popup-form-row-damper2")).toHaveAttribute("data-sensor", "D60");
  await page.getByTestId("f4-popup-form-save").click();
  await expect(form).toHaveCount(0, { timeout: 30_000 });
  // The EDIT table itself is as it was: no row was mapped by the form.
  await expect(page.getByTestId("f4-edit-count")).toContainText("0 mapped");
  await page.getByTestId("f4-edit-cancel").click();
  await expect(panel).toHaveCount(0);
  await expect(root).toHaveAttribute("data-mapped-count", "0");

  // Saved: one device, two units, different sensors; and the readings come in the 5th floor's shape.
  const saved = (await (await page.request.get("/api/floor4/equipment")).json()).data as { equipment: Record<string, { devID: string; sensors: Record<string, string> }>; runs: Record<string, { card: { sensors: Record<string, string>; returnAirC: number | null; supplyAirC: number | null; deltaT: number | null }; parameters: Record<string, { sensor: string }> }> };
  expect(saved.equipment["ahu-st1"]).toEqual({ kind: "ahu", devID: device.devID, sensors: block });
  expect(saved.equipment["ahu-st3"].devID).toBe(device.devID);
  expect(saved.equipment["ahu-st3"].sensors).toMatchObject({ returnAir: "D48", supplyAir: "D49", mode: "D56", damper2: "D60" });
  const run = saved.runs["ahu-st1"];
  expect(run.card.sensors).toEqual({ mode: "D40", returnAir: "D32", supplyAir: "D33" });
  expect(run.parameters.co2.sensor).toBe("D34");
  if (run.card.returnAirC !== null && run.card.supplyAirC !== null) expect(run.card.deltaT).toBeCloseTo(run.card.returnAirC - run.card.supplyAirC, 6);

  // The tile now opens the same pop-up dashboard as the 5th floor's AHUs, with its own chart.
  await page.getByTestId("f4-ahu-st1").click();
  const dialog = page.getByTestId("ahu-dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("ahu-title")).toHaveText("AHU(ST1)");
  await expect(page.getByTestId("ahu-place")).toHaveText("4th Floor");
  await expect(page.getByTestId("f4-trend-dialog")).toHaveCount(0);
  const trend = page.getByTestId("ahu-trend");
  await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(page.getByTestId("ahu-trend-error")).toHaveCount(0);
  await expect(trend).toHaveAttribute("data-sensors", `${device.devID}/D33,${device.devID}/D32`);
  const shown = (await trend.getAttribute("data-period"))!.split("/");
  const api = (await (await page.request.get(`/api/floor4/ahu-trend?unit=ahu-st1&start=${shown[0]}&end=${shown[1]}`)).json()).data as { devID: string; sensors: Record<string, string>; points: unknown[] };
  expect(api).toMatchObject({ devID: device.devID, sensors: { supply: "D33", return: "D32" } });
  await expect(trend).toHaveAttribute("data-points", String(api.points.length));
  await page.getByTestId("ahu-tab-co2").click();
  await expect(trend).toHaveAttribute("data-metric", "co2");
  await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(trend).toHaveAttribute("data-sensors", `${device.devID}/D34`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-ahu-popup.png` });
  await page.getByTestId("ahu-close").click();
  await expect(dialog).toHaveCount(0);
  // The other AHU has its own sensors on the same device.
  await page.getByTestId("f4-ahu-st3").click();
  await expect(page.getByTestId("ahu-title")).toHaveText("AHU(ST3)");
  await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(trend).toHaveAttribute("data-sensors", `${device.devID}/D49,${device.devID}/D48`);
  await page.getByTestId("ahu-close").click();
  // The CSU tile is as before.
  await page.getByTestId("f4-csu-cafeteria").click();
  await expect(page.getByTestId("f4-trend-dialog")).toBeVisible();
  await page.getByTestId("f4-trend-close").click();
  expect(errors).toEqual([]);

  // A unit with no settings, or a chart with no mapped sensor, is refused; settings can be taken away.
  expect((await page.request.get(`/api/floor4/ahu-trend?unit=csu-cafeteria&start=${shown[0]}&end=${shown[1]}`)).status()).toBe(400);
  expect((await page.request.put("/api/floor4/equipment", { data: { unit: "ahu-st3", config: { devID: device.devID, sensors: { mode: "D56" } } } })).ok()).toBe(true);
  expect((await page.request.get(`/api/floor4/ahu-trend?unit=ahu-st3&start=${shown[0]}&end=${shown[1]}`)).status()).toBe(400);
  for (const unit of POPUP_UNITS) expect((await page.request.put("/api/floor4/equipment", { data: { unit, config: null } })).ok()).toBe(true);
  expect((await (await page.request.get("/api/floor4/equipment")).json()).data.equipment).toEqual({});
});

test("main dashboard, signed in: the CSU, a VRV unit and a Yoga location get their pop-ups in EDIT and work as on the 5th floor", async ({ page, baseURL, request }) => {
  expect((await request.get("/api/floor4/yoga-off-history?location=st1-location&start=1&end=2")).status()).toBe(401);
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  expect((await page.request.put("/api/floor4/layout", { data: { layout: floor4Custom() } })).ok()).toBe(true);
  expect((await page.request.put("/api/floor4/mapping", { data: { mapping: {} } })).ok()).toBe(true);
  for (const unit of POPUP_UNITS) expect((await page.request.put("/api/floor4/equipment", { data: { unit, config: null } })).ok()).toBe(true);
  const options = (await (await page.request.get("/api/floor4/options")).json()).data as { devices: { devID: string; sensors: { sensorId: string }[] }[] };
  const device = options.devices.find((d) => ["D0", "D10", "D32", "D60"].every((id) => d.sensors.some((s) => s.sensorId === id)))!;
  expect(device).toBeTruthy();

  await page.goto("/gurgaon?floor=4");
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toBeVisible();
  await expect(page.getByTestId("f4-yoga-card")).toBeVisible();
  await page.getByTestId("f4-edit").click();
  const panel = page.getByTestId("f4-edit-panel");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  const form = page.getByTestId("f4-popup-form");
  const pick = async (testId: string, value: string) => {
    await page.getByTestId(testId).click();
    await page.getByTestId(`${testId}-search`).fill(value);
    await page.getByTestId(`${testId}-list`).locator(`[data-value="${value}"]`).click();
  };
  const open = async (unit: string) => {
    await page.getByTestId(`f4-popup-${unit}`).scrollIntoViewIfNeeded();
    await page.getByTestId(`f4-popup-${unit}`).click();
    await expect(form).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  };
  const save = async () => {
    await page.getByTestId("f4-popup-form-save").click();
    await expect(form).toHaveCount(0, { timeout: 30_000 });
  };

  // The CSU: its panel's sensors and its BTU meter's (a device of its own; here the same real device).
  await open("csu-cafeteria");
  await expect(form).toHaveAttribute("data-kind", "csu");
  await expect(page.getByTestId("f4-popup-form-kind").locator("option")).toHaveText(["CSU", "AHU"]);
  await pick("f4-popup-form-device", device.devID);
  await pick("f4-popup-form-sen-trip", "D4");
  await pick("f4-popup-form-sen-auto", "D7");
  await pick("f4-popup-form-sen-manual", "D8");
  await pick("f4-popup-form-btu-device", device.devID);
  await pick("f4-popup-form-sen-flow", "D1");
  await pick("f4-popup-form-sen-temp1", "D2");
  await pick("f4-popup-form-sen-temp2", "D3");
  await expect(form).toHaveAttribute("data-mapped", "6");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-csu-form.png` });
  await save();

  // A VRV unit: its on / off sensor and how its error reading is taken.
  await open("vrv-board-room-1");
  await expect(form).toHaveAttribute("data-kind", "vrv");
  await expect(page.getByTestId("f4-popup-form-kind")).toHaveCount(0);
  await pick("f4-popup-form-device", device.devID);
  await pick("f4-popup-form-sen-power", "D0");
  await page.getByTestId("f4-popup-form-rule").selectOption("nonZero");
  await save();

  // A Yoga location: six purifiers from the first sensor, two places apart, as on the 5th floor; a row can be renamed, removed and added.
  await open("yoga-st1");
  await expect(form).toHaveAttribute("data-kind", "yoga");
  await page.getByTestId("f4-popup-form-save").click();
  await expect(page.getByTestId("f4-popup-form-error")).toContainText("Select the unit");
  await pick("f4-popup-form-device", device.devID);
  await pick("f4-popup-form-first", "D0");
  await page.getByTestId("f4-popup-form-fill").click();
  await expect(form).toHaveAttribute("data-mapped", "6");
  for (const [i, sensor] of ["D0", "D2", "D4", "D6", "D8", "D10"].entries()) await expect(page.getByTestId(`f4-popup-form-purifier-${i}`)).toHaveAttribute("data-sensor", sensor);
  await expect(page.getByTestId("f4-popup-form-name-0")).toHaveValue("ST1 Location Air Purifier-1");
  await page.getByTestId("f4-popup-form-name-0").fill("Purifier A");
  await page.getByTestId("f4-popup-form-drop-5").click();
  await page.getByTestId("f4-popup-form-add").click();
  await page.getByTestId("f4-popup-form-save").click();
  await expect(page.getByTestId("f4-popup-form-error")).toContainText("name and a sensor");
  await pick("f4-popup-form-psen-5", "D2");
  await page.getByTestId("f4-popup-form-save").click();
  await expect(page.getByTestId("f4-popup-form-error")).toContainText("same sensor");
  await pick("f4-popup-form-psen-5", "D12");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-yoga-form.png` });
  await save();
  await expect(page.getByTestId("f4-edit-count")).toContainText("0 mapped");
  await page.getByTestId("f4-edit-cancel").click();
  await expect(panel).toHaveCount(0);

  // Saved, and read in the 5th floor's shapes.
  type Read = { equipment: Record<string, unknown>; runs: Record<string, { csu: { devID: string; trip: { sensor: string }; auto: { sensor: string }; btu: { devID: string; flow: { sensor: string }; temp1: { sensor: string; value: number | null }; temp2: { sensor: string; value: number | null }; deltaT: number | null } } }>; vrv: Record<string, { power: number | null; devID: string; faultRule: string }>; yoga: Record<string, { total: number; on: number | null; off: number | null; missing: number; purifiers: { name: string; sensor: string; status: string | null }[] }> };
  const read = (await (await page.request.get("/api/floor4/equipment")).json()).data as Read;
  expect(read.equipment["csu-cafeteria"]).toEqual({ kind: "csu", devID: device.devID, sensors: { trip: "D4", auto: "D7", manual: "D8" }, btu: { devID: device.devID, sensors: { flow: "D1", temp1: "D2", temp2: "D3" } } });
  expect(read.equipment["vrv-board-room-1"]).toEqual({ kind: "vrv", devID: device.devID, sensors: { power: "D0" }, faultRule: "nonZero" });
  const csu = read.runs["csu-cafeteria"].csu;
  expect(csu.trip.sensor).toBe("D4");
  expect(csu.btu.flow.sensor).toBe("D1");
  if (csu.btu.temp1.value !== null && csu.btu.temp2.value !== null) expect(csu.btu.deltaT).toBeCloseTo(csu.btu.temp2.value - csu.btu.temp1.value, 6);
  expect(read.vrv["vrv-board-room-1"]).toMatchObject({ devID: device.devID, faultRule: "nonZero" });
  const yoga = read.yoga["yoga-st1"];
  expect(yoga.purifiers.map((p) => [p.name, p.sensor])).toEqual([["Purifier A", "D0"], ["ST1 Location Air Purifier-2", "D2"], ["ST1 Location Air Purifier-3", "D4"], ["ST1 Location Air Purifier-4", "D6"], ["ST1 Location Air Purifier-5", "D8"], ["ST1 Location Air Purifier-6", "D12"]]);
  expect(yoga.total).toBe(6);
  // The counts follow the 5th floor's rule: given only when every purifier has a reading of the last 5 minutes.
  expect(yoga.missing).toBe(yoga.purifiers.filter((p) => p.status === null).length);
  if (yoga.missing === 0) expect((yoga.on ?? 0) + (yoga.off ?? 0)).toBe(6);
  else expect(yoga.on).toBeNull();

  // The CSU tile opens the 5th floor's CSU pop-up, with the chart of its two BTU temperatures and its flow.
  await page.getByTestId("f4-csu-cafeteria").click();
  await expect(page.getByTestId("ahu-dialog")).toBeVisible();
  await expect(page.getByTestId("ahu-title")).toHaveText("Cafeteria Csu");
  await expect(page.getByTestId("csu-diagram")).toBeVisible();
  const trend = page.getByTestId("ahu-trend");
  await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(page.getByTestId("ahu-trend-error")).toHaveCount(0);
  await expect(trend).toHaveAttribute("data-sensors", new RegExp(`${device.devID}/D2`));
  await page.getByTestId("ahu-tab-flow").click();
  await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(trend).toHaveAttribute("data-sensors", `${device.devID}/D1`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-csu-popup.png` });
  await page.getByTestId("ahu-close").click();

  // The VRV card is the 5th floor's: each unit has the info icon and the set point that is edited on screen.
  await expect(page.locator('[data-testid^="vrv-info-"]')).toHaveCount(4);
  await expect(page.getByTestId("f4-vrv-card").locator('[data-testid^="vrv-setpoint-"][data-testid$="-edit"]')).toHaveCount(4);
  // The VRV unit opens the 5th floor's VRV pop-up, with its sample Automation widget.
  await page.getByTestId("f4-vrv-board-room-1").click();
  await expect(page.getByTestId("unit-dialog")).toHaveAttribute("data-device", device.devID);
  await expect(page.getByTestId("unit-title")).toHaveText("Board Room Unit 1");
  const power = read.vrv["vrv-board-room-1"].power;
  await expect(page.getByTestId("unit-power")).toHaveAttribute("data-status", /^(on|off|unknown)$/);
  if (power === 1 || power === 0) await expect(page.getByTestId("unit-power")).toHaveAttribute("data-status", power === 1 ? "on" : "off");
  await expect(page.getByTestId("unit-automation")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-vrv-popup.png` });
  await page.getByTestId("unit-close").click();
  // A VRV unit without settings opens the same pop-up; its on / off is not known, and no device is named.
  await page.getByTestId("f4-vrv-board-room-2").click();
  await expect(page.getByTestId("unit-title")).toHaveText("Board Room Unit 2");
  await expect(page.getByTestId("unit-dialog")).toHaveAttribute("data-device", "");
  await expect(page.getByTestId("unit-power")).toHaveAttribute("data-status", "unknown");
  await expect(page.getByTestId("unit-automation")).toBeVisible();
  await page.getByTestId("unit-close").click();

  // The Yoga card is now the 5th floor's: ST1 with its six purifiers; ST3, without settings, has no counts.
  await expect(page.getByTestId("f4-yoga-card")).toHaveCount(0);
  await expect(page.getByTestId("yoga-card")).toBeVisible();
  await expect(page.getByTestId("yoga-st1-location-total")).toHaveAttribute("data-value", "6");
  await expect(page.getByTestId("yoga-st3-location-total")).toHaveAttribute("data-value", "");
  await expect(page.getByTestId("yoga-st3-location-on")).toHaveAttribute("data-value", "");
  await page.getByTestId("yoga-st1-location-off-info").click();
  const history = page.getByTestId("yoga-off-dialog");
  await expect(history).toBeVisible();
  await expect(history).toHaveAttribute("data-device", device.devID);
  await expect(history).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
  await expect(page.getByTestId("yoga-off-error")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-yoga-history.png` });
  await page.getByTestId("yoga-off-close").click();
  expect(errors).toEqual([]);

  // The history API: a location with no settings, and a sensor that is not one of the location's purifiers, are refused.
  const day = `start=${Date.now() - 3_600_000}&end=${Date.now()}`;
  const one = (await (await page.request.get(`/api/floor4/yoga-off-history?location=st1-location&${day}`)).json()).data as { devID: string; purifiers: { sensor: string }[] };
  expect(one.devID).toBe(device.devID);
  expect(one.purifiers.map((p) => p.sensor)).toEqual(["D0", "D2", "D4", "D6", "D8", "D12"]);
  expect((await page.request.get(`/api/floor4/yoga-off-history?location=st3-location&${day}`)).status()).toBe(400);
  expect((await page.request.get(`/api/floor4/yoga-off-history?location=st1-location&sensor=D10&${day}`)).status()).toBe(400);
  // The 5th floor is as it was.
  await page.getByTestId("floor-tab-5").click();
  await expect(page.getByTestId("dashboard")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("yoga-card")).toBeVisible();
  for (const unit of POPUP_UNITS) expect((await page.request.put("/api/floor4/equipment", { data: { unit, config: null } })).ok()).toBe(true);
  expect((await (await page.request.get("/api/floor4/equipment")).json()).data.equipment).toEqual({});
});
