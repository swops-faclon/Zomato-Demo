import { expect, test } from "@playwright/test";
import { BUILT_IN, floor5Units } from "../services/dashboard/floor5Config";

// The 5th floor's EDIT table: the built-in configuration with an organisation's saved changes over it.
// The test server keeps the changes in its own file (FLOOR5_MAPPING_FILE), never the live one.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;

test("5th floor mapping API: signed out, nothing is read or saved", async ({ request }) => {
  expect((await request.get("/api/floor5/mapping")).status()).toBe(401);
  expect((await request.put("/api/floor5/mapping", { data: { mapping: { units: {}, clusters: {} } } })).status()).toBe(401);
});

test("5th floor, signed out: no EDIT button", async ({ page }) => {
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toBeVisible();
  await expect(page.getByTestId("f5-edit")).toHaveCount(0);
});

test("5th floor, signed in: a saved mapping change is read by the main dashboard and the 3D page at once, and can be put back", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const put = (mapping: unknown) => page.request.put("/api/floor5/mapping", { data: { mapping } });
  type View = { units: { id: string; devID: string; builtInDevID: string; fields: { key: string; sensor: string; builtIn: string }[] }[]; clusters: { key: string; id: string; builtIn: { id: string } }[]; changed: number };
  const view = async () => (await (await page.request.get("/api/floor5/mapping")).json()).data as View;
  const zoneA = async () => (await (await page.request.get("/api/dashboard")).json()).data.callouts.zoneA as { temperature: { value: number | null }; humidity: { value: number | null } };

  // Nothing saved: the floor is the built-in configuration, unit for unit.
  expect((await put({ units: {}, clusters: {} })).ok()).toBe(true);
  const start = await view();
  expect(start.changed).toBe(0);
  const builtIn = floor5Units(BUILT_IN, BUILT_IN);
  expect(start.units.map((u) => [u.id, u.devID, ...u.fields.map((f) => f.sensor)])).toEqual(builtIn.map((u) => [u.id, u.builtInDevID, ...u.fields.map((f) => f.builtIn)]));
  expect(start.clusters.every((c) => c.id === c.builtIn.id)).toBe(true);
  const before = await zoneA();
  expect(before.temperature.value).not.toBeNull();
  expect(before.humidity.value).not.toBeNull();
  expect(before.temperature.value).not.toBe(before.humidity.value);

  // What is not in the user's own IOsense account is refused, and nothing is kept.
  expect((await put({ units: { "zone-zoneA": { devID: "NOT_A_DEVICE" } } })).status()).toBe(400);
  expect((await put({ units: { "zone-zoneA": { sensors: { temperature: "NOT_A_SENSOR" } } } })).status()).toBe(400);
  expect((await put({ units: { "zone-zoneA": { sensors: { temperature: "<script>" } } } })).status()).toBe(400);
  expect((await put({ clusters: { total: "not-a-cluster" } })).status()).toBe(400);
  expect((await put([])).status()).toBe(400);
  expect((await view()).changed).toBe(0);
  // A unit that is not on the floor is left out.
  expect((await put({ units: { "no-such-unit": { devID: "X" } } })).ok()).toBe(true);
  expect((await view()).changed).toBe(0);

  // The 3D page is open in another tab.
  const three = await page.context().newPage();
  three.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  three.on("pageerror", (e) => errors.push(String(e)));
  await three.goto("/test");
  await expect(three.getByTestId("t3-page")).toHaveAttribute("data-live", "true", { timeout: 90_000 });
  const threeReads: string[] = [];
  three.on("request", (r) => { if (new URL(r.url()).pathname === "/api/dashboard") threeReads.push(r.url()); });

  // The EDIT table opens with the floor as it is now.
  await page.goto("/gurgaon");
  const root = page.getByTestId("dashboard");
  await expect(root).toHaveAttribute("data-live", "true");
  await page.getByTestId("f5-edit").click();
  const panel = page.getByTestId("f5-edit-panel");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 90_000 });
  await expect(panel).toHaveAttribute("data-units", String(builtIn.length));
  await expect(panel).toHaveAttribute("data-changed", "0");
  await expect(page.getByTestId("f5-unit-zone-zoneA")).toHaveAttribute("data-device", "BMSINT_PP6");
  await expect(page.getByTestId("f5-row-zone-zoneA-temperature")).toHaveAttribute("data-sensor", "TEMP");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor5-edit.png` });

  // Zone-A's temperature box is pointed at the humidity sensor of the same device (a real sensor of the account).
  await page.getByTestId("f5-edit-filter").fill("Zone-A");
  await page.getByTestId("f5-sen-zone-zoneA-temperature").click();
  await page.getByTestId("f5-sen-zone-zoneA-temperature-list").locator('[data-value="HMD"]').click();
  await expect(page.getByTestId("f5-row-zone-zoneA-temperature")).toHaveAttribute("data-changed", "true");
  await expect(panel).toHaveAttribute("data-changed", "1");
  threeReads.length = 0;
  const generated = await root.getAttribute("data-generated-at");
  await page.getByTestId("f5-save").click();
  await expect(page.getByTestId("f5-edit-error")).toHaveCount(0);
  await expect(page.getByTestId("f5-unit-zone-zoneA")).toHaveAttribute("data-changed", "true");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor5-edit-changed.png` });
  // Both pages read the floor again at once (well inside their one-minute timed refresh).
  await expect.poll(() => threeReads.length, { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => root.getAttribute("data-generated-at"), { timeout: 30_000 }).not.toBe(generated);
  const saved = await view();
  expect(saved.changed).toBe(1);
  expect(saved.units.find((u) => u.id === "zone-zoneA")!.fields.find((f) => f.key === "temperature")!.sensor).toBe("HMD");
  // The dashboard's data and the zone's pop-up read the changed sensor; every other unit is as before.
  const changed = await zoneA();
  expect(changed.temperature.value).toBe(changed.humidity.value);
  const now = Date.now();
  const trend = (await (await page.request.get(`/api/zone-trend?zone=zoneA&start=${now - 3_600_000}&end=${now}`)).json()).data as { latest: Record<string, { value: number | null }> };
  expect(trend.latest.temperature.value).toBe(trend.latest.humidity.value);
  expect(saved.units.filter((u) => u.id !== "zone-zoneA").every((u) => u.devID === u.builtInDevID && u.fields.every((f) => f.sensor === f.builtIn))).toBe(true);

  // Put back: the unit is the built-in one again and nothing stays saved.
  threeReads.length = 0;
  await page.getByTestId("f5-reset-zone-zoneA").click();
  await expect(panel).toHaveAttribute("data-changed", "0");
  await page.getByTestId("f5-save").click();
  await expect(page.getByTestId("f5-unit-zone-zoneA")).toHaveAttribute("data-changed", "false");
  await expect.poll(() => threeReads.length, { timeout: 15_000 }).toBeGreaterThan(0);
  expect((await view()).changed).toBe(0);
  const after = await zoneA();
  expect(after.temperature.value).not.toBe(after.humidity.value);
  await page.getByTestId("f5-edit-close").click();
  await expect(panel).toHaveCount(0);
  await three.close();
  expect(errors).toEqual([]);
});
