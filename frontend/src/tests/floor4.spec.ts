import { expect, test } from "@playwright/test";
import { floor4Widgets } from "../services/dashboard/floor4";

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
  // Start from nothing mapped.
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
