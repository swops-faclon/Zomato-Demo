import { expect, test } from "@playwright/test";
import { applyFloor4Custom, floor4Custom, FLOOR4_LAYOUT, floor4Widgets } from "../services/dashboard/floor4";

// The 4th floor: a second page of the main dashboard and a floor of the 3D page.
// It is a layout only: no cluster or device is mapped to it, so it shows no value and reads nothing.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;

test("main dashboard: the 4th-floor page shows its layout with no values and asks IOsense for nothing", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  const api: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/api/")) api.push(r.url()); });
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.goto("/?floor=4");
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toHaveAttribute("data-mapped", "false");
  // Two pages, one tab each.
  await expect(page.getByTestId("floor-tab-4")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("floor-tab-5")).toHaveAttribute("href", "/");
  await expect(page.getByTestId("floor4-note")).toContainText("mapping is pending");
  // The plan of the 4th floor: its own picture and one box for each of its six zones, with no reading.
  await expect(page.getByTestId("floor-plan").locator("image").first()).toHaveAttribute("href", "/dashboard/floorplan-4.svg");
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(6);
  for (const id of ["zoneA", "zoneB", "zoneC", "zoneD", "zoneE", "zoneF"]) await expect(page.getByTestId(`callout-${id}`)).toHaveText(new RegExp(`^Zone ${id.slice(-1)}$`));
  // Nothing opens: no zone area to press.
  await expect(page.locator('[data-testid^="zone-area-"]')).toHaveCount(0);
  // The cards of the drawing, with their names and no value.
  await expect(page.getByTestId("kpi-consumption")).toHaveAttribute("data-current", "");
  await expect(page.getByTestId("energy-total")).toHaveText("");
  await expect(page.getByTestId("energy-card")).toContainText("SDB S-1 (Incomer No.1)");
  await expect(page.getByTestId("hvac-card")).toContainText("BTU 3");
  await expect(page.getByTestId("f4-ahu-card")).toContainText("Cafeteria Csu");
  await expect(page.getByTestId("f4-vrv-card")).toContainText("Board Room Unit 3");
  await expect(page.getByTestId("f4-yoga-card")).toContainText("ST3 Location");
  await expect(root).not.toContainText(/\d\s?(kWh|kW|°C|%)/);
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
  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await expect(page.getByTestId("t3-floor-4")).toContainText("BMS layout · no data");
  await page.getByTestId("t3-floor-4").click();
  await expect(root).toHaveAttribute("data-floor", "4");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  // Not a floor under development: the same panels as Floor 5, with no value in them.
  await expect(page.getByTestId("t3-banner")).toHaveCount(0);
  await expect(page.getByTestId("t3-live")).toHaveText("Floor 4: no data mapped yet");
  await expect(root).toHaveAttribute("data-items", "15");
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
  await page.goto("/?floor=4");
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
    // Only data cards have the Cluster toggle.
    await expect(page.getByTestId(`f4-cluster-${w.id}`)).toHaveCount(w.cluster ? 1 : 0);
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

  // A data card with the Cluster toggle ON: one list with the entire name of every cluster.
  const cluster = options.clusters[0];
  await page.getByTestId("f4-cluster-kpi-consumption").click();
  await expect(page.getByTestId("f4-dev-kpi-consumption")).toHaveCount(0);
  await page.getByTestId("f4-clu-kpi-consumption").click();
  await expect(page.getByTestId("f4-clu-kpi-consumption-list").locator(`[data-value="${cluster.id}"]`)).toHaveText(cluster.name);
  await page.getByTestId("f4-clu-kpi-consumption-list").locator(`[data-value="${cluster.id}"]`).click();
  await expect(page.getByTestId("f4-clu-kpi-consumption")).toHaveText(new RegExp(cluster.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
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
  const headers = { Cookie: `iosense_session=${sessionCookie}` };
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
  await page.goto("/?floor=4");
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
  await page.goto("/?floor=4");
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
  const headers = { Cookie: `iosense_session=${sessionCookie}` };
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
  await page.goto("/?floor=4");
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
  const headers = { Cookie: `iosense_session=${sessionCookie}` };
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
