import { expect, test } from "@playwright/test";
import { BUILT_IN_LISTS } from "../services/dashboard/floor5Config";
import { BUILT_IN_ZONES } from "../services/dashboard/floor5Plan";
import type { DashboardData } from "../services/dashboard/types";

// EDIT FLOOR LAYOUT of the 5th floor: the zones and the picture of its plan as saved changes over the built-in plan.
// The test server keeps the changes in its own file (FLOOR5_MAPPING_FILE), never the live one.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;
const BUILT_IN_LEGEND = ["Zones:", "Zone F", "Zone E", "Zone D", "Zone C", "Zone B", "Zone A"];

test("5th floor plan API: signed out, nothing is read or saved", async ({ request }) => {
  expect((await request.get("/api/floor5/plan")).status()).toBe(401);
  expect((await request.put("/api/floor5/plan", { data: { zones: BUILT_IN_ZONES } })).status()).toBe(401);
  expect((await request.get("/api/floor5/image")).status()).toBe(401);
  expect((await request.post("/api/floor5/image", { multipart: { file: { name: "plan.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>") } } })).status()).toBe(401);
  expect((await request.delete("/api/floor5/image")).status()).toBe(401);
});

test("5th floor, signed in: EDIT FLOOR LAYOUT renames, removes and adds zones and changes the picture; the page, the EDIT table and the 3D page follow; and it can be put back", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  type Plan = { zones: typeof BUILT_IN_ZONES; own: boolean; image: string | null };
  type View = { units: { id: string; name: string; devID: string; fields: { key: string; sensor: string }[] }[] };
  const putZones = (zones: unknown) => page.request.put("/api/floor5/plan", { data: { zones } });
  const putMapping = (mapping: unknown) => page.request.put("/api/floor5/mapping", { data: { mapping } });
  const plan = async () => (await (await page.request.get("/api/floor5/plan")).json()).data as Plan;
  const dashboard = async () => (await (await page.request.get("/api/dashboard")).json()).data as DashboardData;
  const mapping = async () => (await (await page.request.get("/api/floor5/mapping")).json()).data as View;
  const now = Date.now();
  const trend = (zone: string) => page.request.get(`/api/zone-trend?zone=${zone}&start=${now - 3_600_000}&end=${now}`);

  // Nothing of its own: the built-in plan, and the page's data as it always was.
  expect((await putMapping({ units: {}, clusters: {} })).ok()).toBe(true);
  expect((await page.request.put("/api/floor5/layout", { data: { layout: BUILT_IN_LISTS } })).ok()).toBe(true);
  expect((await putZones(BUILT_IN_ZONES)).ok()).toBe(true);
  expect((await page.request.delete("/api/floor5/image")).ok()).toBe(true);
  expect(await plan()).toEqual({ zones: BUILT_IN_ZONES, own: false, image: null });
  const before = await dashboard();
  expect(before.plan).toBeUndefined();
  expect(before.zoneDetails).toBeUndefined();
  expect(Object.keys(before.callouts).sort()).toEqual(BUILT_IN_ZONES.map((z) => z.id).sort());
  expect((await page.request.get("/api/floor5/image")).status()).toBe(404);
  const unitCount = (await mapping()).units.length;

  // Zones that cannot be used are refused, and nothing is kept.
  expect((await putZones("zones")).status()).toBe(400);
  expect((await putZones([])).status()).toBe(400);
  expect((await putZones([{ ...BUILT_IN_ZONES[0], title: "" }])).status()).toBe(400);
  expect((await putZones([BUILT_IN_ZONES[0], { ...BUILT_IN_ZONES[1], title: BUILT_IN_ZONES[0].title.toUpperCase() }])).status()).toBe(400);
  expect((await putZones([{ ...BUILT_IN_ZONES[0], color: "red" }])).status()).toBe(400);
  expect((await putZones([{ ...BUILT_IN_ZONES[0], area: [[100, 400], [200, 400]] }])).status()).toBe(400);
  expect((await putZones(Array.from({ length: 17 }, (_, i) => ({ title: `Zone ${i}`, color: "#2F55D4", x: 100, y: 400, area: [] })))).status()).toBe(400);
  expect((await plan()).own).toBe(false);

  // The 3D page is open in another tab, on Floor 5.
  const three = await page.context().newPage();
  three.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  three.on("pageerror", (e) => errors.push(String(e)));
  await three.setViewportSize({ width: 1600, height: 900 });
  await three.goto("/test");
  const t3 = three.getByTestId("t3-page");
  await expect(t3).toHaveAttribute("data-live", "true", { timeout: 90_000 });
  await three.getByTestId("t3-floor-5").click();
  await expect(t3).toHaveAttribute("data-floor", "5");
  await expect(t3).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  const zoneBar = three.getByTestId("t3-zones").locator("button");
  await expect(zoneBar).toHaveCount(9, { timeout: 30_000 });
  const firstBar = await zoneBar.allTextContents();
  await expect(t3).toHaveAttribute("data-plan-image", "");
  const itemCount = Number(await t3.getAttribute("data-items"));

  // The page, as it always was.
  await page.goto("/gurgaon");
  const root = page.getByTestId("dashboard");
  await expect(root).toHaveAttribute("data-live", "true");
  const legend = page.getByTestId("floor-plan").locator("ul li");
  const picture = page.getByTestId("floor-plan").locator("image").first();
  await expect(legend).toHaveText(BUILT_IN_LEGEND);
  await expect(picture).toHaveAttribute("href", "/dashboard/floorplan-base.svg");
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(11);
  await expect(page.locator('[data-testid^="zone-outline-"]')).toHaveCount(0);

  // EDIT FLOOR LAYOUT: ZA is renamed, the UPS leak detector is removed, and a zone is added.
  await page.getByTestId("f5-plan-edit").click();
  const panel = page.getByTestId("f4-plan-panel");
  await expect(panel).toHaveAttribute("data-zones", "11");
  await expect(panel).toContainText("5th Floor");
  await expect(page.getByTestId("f4-plan-name-8")).toHaveValue("ZA");
  await page.getByTestId("f4-plan-name-8").fill("Sales Bay");
  await expect(page.getByTestId("f4-plan-name-6")).toHaveValue("UPS WLD");
  await page.getByTestId("f4-plan-remove-6").click();
  await page.getByTestId("f4-plan-add").click();
  await expect(panel).toHaveAttribute("data-zones", "11");
  await page.getByTestId("f4-plan-name-10").fill("Lab");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor5-plan-edit.png` });
  let generated = await root.getAttribute("data-generated-at");
  let generated3 = await t3.getAttribute("data-generated-at");
  await page.getByTestId("f4-plan-save").click();
  await expect(panel).toHaveCount(0, { timeout: 30_000 });
  // Both pages read the floor again at once.
  await expect.poll(() => root.getAttribute("data-generated-at"), { timeout: 30_000 }).not.toBe(generated);
  await expect.poll(() => t3.getAttribute("data-generated-at"), { timeout: 30_000 }).not.toBe(generated3);

  const saved = await plan();
  expect(saved.own).toBe(true);
  expect(saved.zones.map((z) => z.title)).toEqual(["Zone F", "Server Room", "ZE", "Server WLD", "UPS Room", "ZD", "Battery Room", "Sales Bay", "ZB", "ZC", "Lab"]);
  const lab = saved.zones[10];
  expect(lab.id).toMatch(/^zx[a-f0-9]{10}$/);
  // A zone that stays keeps its place, its boundary and what it reads.
  expect(saved.zones.find((z) => z.id === "zoneA")).toEqual({ ...BUILT_IN_ZONES.find((z) => z.id === "zoneA")!, title: "Sales Bay" });
  expect(saved.zones.find((z) => z.id === "zoneB")).toEqual(BUILT_IN_ZONES.find((z) => z.id === "zoneB"));
  const after = await dashboard();
  expect(after.plan?.zones?.map((z) => [z.id, z.mapped])).toEqual(saved.zones.map((z) => [z.id, z.id !== lab.id]));
  expect(after.callouts.zoneA.temperature?.value).not.toBeNull();
  expect(after.callouts.upsWld).toBeUndefined();
  expect(after.zoneDetails?.zoneA.title).toBe("Sales Bay");
  expect(after.zoneDetails?.[lab.id]).toMatchObject({ title: "Lab", kind: "climate" });
  // Every other card of the floor is as it was.
  expect(after.vrv.map((u) => u.label)).toEqual(before.vrv.map((u) => u.label));
  expect(after.energy.rows.map((r) => r.label)).toEqual(before.energy.rows.map((r) => r.label));
  expect(after.ahuCsu.map((u) => u.label)).toEqual(before.ahuCsu.map((u) => u.label));
  // The trend of a kept zone is read; a removed zone and a zone with nothing mapped have none.
  expect((await trend("zoneA")).status()).toBe(200);
  expect((await trend("upsWld")).status()).toBe(400);
  expect((await trend(lab.id)).status()).toBe(400);
  // The EDIT table has the new zone's row and not the removed detector's.
  const units = (await mapping()).units;
  expect(units.length).toBe(unitCount);
  expect(units.find((u) => u.id === `zone-${lab.id}`)).toMatchObject({ name: "Lab", devID: "" });
  expect(units.find((u) => u.id === "zone-zoneA")?.name).toBe("Sales Bay");
  expect(units.some((u) => u.id === "leak-upsWld")).toBe(false);

  // The page: the new name, no box of the removed detector, a box of the new zone with no values.
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(11);
  await expect(page.getByTestId("callout-upsWld")).toHaveCount(0);
  await expect(page.getByTestId("callout-zoneA")).toContainText("Sales Bay");
  await expect(page.getByTestId(`callout-${lab.id}`)).toContainText("Lab");
  await expect(legend).toHaveText(["Zones:", "Zone F", "Zone E", "Zone D", "Zone C", "Zone B", "Sales Bay"]);
  await expect(picture).toHaveAttribute("href", "/dashboard/floorplan-base.svg");
  // The picture still draws every kept boundary, so none is drawn over it.
  await expect(page.locator('[data-testid^="zone-outline-"]')).toHaveCount(0);
  // A zone with nothing mapped opens nothing; a renamed zone opens under its new name.
  await page.getByTestId(`callout-${lab.id}`).click();
  await expect(page.getByTestId("zone-dialog")).toHaveCount(0);
  await page.getByTestId("callout-zoneA").click();
  await expect(page.getByTestId("zone-title")).toHaveText("Sales Bay");
  await expect(page.getByTestId("zone-trend").locator("svg").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("zone-dialog")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor5-plan-saved.png` });

  // The 3D page, Floor 5: the same zones.
  await expect(zoneBar.filter({ hasText: "Sales Bay" })).toHaveCount(1);
  await expect(zoneBar.filter({ hasText: "Lab" })).toHaveCount(1);
  await expect(zoneBar).toHaveCount(10);
  // One zone more in the bar and the same number of things in all: the removed leak detector is not drawn.
  await expect(t3).toHaveAttribute("data-items", String(itemCount));
  // The new zone has nothing mapped: selected, it shows no values and opens nothing.
  await three.getByTestId(`t3-item-zone:${lab.id}`).click();
  await expect(three.locator(".t3-tag")).toContainText("Lab");
  await expect(three.getByTestId("zone-dialog")).toHaveCount(0);
  if (SHOTS) await three.screenshot({ path: `${SHOTS}/floor5-plan-3d.png` });

  // The new zone is mapped in the EDIT table's data (to Zone B's device and sensors): it reads at once, on both pages.
  const zoneB = units.find((u) => u.id === "zone-zoneB")!;
  const sensors = Object.fromEntries(zoneB.fields.map((f) => [f.key, f.sensor]));
  expect((await putMapping({ units: { [`zone-${lab.id}`]: { devID: zoneB.devID, sensors } }, clusters: {} })).ok()).toBe(true);
  const mapped = await dashboard();
  expect(mapped.plan?.zones?.find((z) => z.id === lab.id)?.mapped).toBe(true);
  const labData = (mapped.callouts as Record<string, DashboardData["callouts"]["zoneA"]>)[lab.id];
  expect(labData.temperature?.value).not.toBeNull();
  expect(labData.temperature?.value).toBe(mapped.callouts.zoneB.temperature?.value);
  expect((await trend(lab.id)).status()).toBe(200);
  await page.reload();
  await expect(root).toHaveAttribute("data-live", "true");
  await page.getByTestId(`callout-${lab.id}`).click();
  await expect(page.getByTestId("zone-title")).toHaveText("Lab");
  await expect(page.getByTestId("zone-dialog")).toHaveAttribute("data-device", zoneB.devID);
  await expect(page.getByTestId("zone-trend").locator("svg").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("zone-dialog")).toHaveCount(0);

  // The picture of the plan is changed from the same window.
  await page.getByTestId("f5-plan-edit").click();
  await expect(panel).toHaveAttribute("data-zones", "11");
  await page.getByTestId("f4-plan-image").click();
  const window_ = page.getByTestId("f4-image-panel");
  await expect(window_).toHaveAttribute("data-own", "false");
  await expect(page.getByTestId("f4-image-shown")).toHaveAttribute("src", "/dashboard/floorplan-base.svg");
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1226 502"><rect width="1226" height="502" fill="#EAF2FF"/><rect x="40" y="40" width="1146" height="422" fill="none" stroke="#2F55D4" stroke-width="6"/></svg>';
  await page.getByTestId("f4-image-file").setInputFiles({ name: "plan.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) });
  await expect(page.getByTestId("f4-image-shown")).toHaveAttribute("data-new", "true");
  generated = await root.getAttribute("data-generated-at");
  generated3 = await t3.getAttribute("data-generated-at");
  await page.getByTestId("f4-image-save").click();
  await expect(window_).toHaveCount(0, { timeout: 30_000 });
  // The window under it shows the new picture at once, and so does the page.
  await expect(page.getByTestId("f4-plan-canvas").locator("image").first()).toHaveAttribute("href", /^\/api\/floor5\/image\?v=\d+$/);
  await page.getByTestId("f4-plan-cancel").click();
  await expect(panel).toHaveCount(0);
  await expect(picture).toHaveAttribute("href", /^\/api\/floor5\/image\?v=\d+$/);
  await expect.poll(() => root.getAttribute("data-generated-at"), { timeout: 30_000 }).not.toBe(generated);
  await expect.poll(() => t3.getAttribute("data-generated-at"), { timeout: 30_000 }).not.toBe(generated3);
  const own = (await plan()).image!;
  expect(own).toMatch(/^\/api\/floor5\/image\?v=\d+$/);
  await expect(picture).toHaveAttribute("href", own);
  await expect(t3).toHaveAttribute("data-plan-image", own);
  // The user's picture does not draw the boundaries, so each kept one is drawn over it.
  await expect(page.locator('[data-testid^="zone-outline-"]')).toHaveCount(6);
  const served = await page.request.get(own);
  expect(served.status()).toBe(200);
  expect(served.headers()["content-type"]).toContain("image/svg+xml");
  expect(served.headers()["content-security-policy"]).toContain("sandbox");
  // A file that is not an image is refused.
  expect((await page.request.post("/api/floor5/image", { multipart: { file: { name: "notes.png", mimeType: "image/png", buffer: Buffer.from("not an image") } } })).status()).toBe(400);
  expect((await plan()).image).toBe(own);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor5-plan-picture.png` });
  if (SHOTS) await three.screenshot({ path: `${SHOTS}/floor5-plan-picture-3d.png` });

  // An open-office zone and a room are removed too: the floor is still read, without them.
  expect((await putZones(saved.zones.filter((z) => z.id !== "zoneC" && z.id !== "serverRoom"))).ok()).toBe(true);
  const fewer = await dashboard();
  expect(fewer.callouts.zoneC).toBeUndefined();
  expect(fewer.callouts.serverRoom).toBeUndefined();
  expect(fewer.callouts.zoneB.temperature?.value).not.toBeNull();
  expect(fewer.kpis.averageTemperature).not.toBeNull();
  expect(fewer.vrv.map((u) => u.label)).toEqual(before.vrv.map((u) => u.label));
  await page.reload();
  await expect(root).toHaveAttribute("data-live", "true");
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(9);
  await expect(legend).toHaveText(["Zones:", "Zone F", "Zone E", "Zone D", "Zone B", "Sales Bay"]);
  await three.reload();
  await expect(t3).toHaveAttribute("data-live", "true", { timeout: 90_000 });
  await three.getByTestId("t3-floor-5").click();
  await expect(zoneBar).toHaveCount(8, { timeout: 30_000 });

  // Put back: the built-in picture and zones, and the page's data as it was.
  expect((await page.request.delete("/api/floor5/image")).ok()).toBe(true);
  expect((await putZones(BUILT_IN_ZONES)).ok()).toBe(true);
  expect((await putMapping({ units: {}, clusters: {} })).ok()).toBe(true);
  expect(await plan()).toEqual({ zones: BUILT_IN_ZONES, own: false, image: null });
  const back = await dashboard();
  expect(back.plan).toBeUndefined();
  expect(Object.keys(back.callouts).sort()).toEqual(Object.keys(before.callouts).sort());
  expect((await mapping()).units.map((u) => u.id)).not.toContain(`zone-${lab.id}`);
  await page.reload();
  await expect(root).toHaveAttribute("data-live", "true");
  await expect(legend).toHaveText(BUILT_IN_LEGEND);
  await expect(picture).toHaveAttribute("href", "/dashboard/floorplan-base.svg");
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(11);
  await expect(page.locator('[data-testid^="zone-outline-"]')).toHaveCount(0);
  await three.reload();
  await expect(t3).toHaveAttribute("data-live", "true", { timeout: 90_000 });
  await three.getByTestId("t3-floor-5").click();
  await expect(zoneBar).toHaveText(firstBar, { timeout: 30_000 });
  await expect(t3).toHaveAttribute("data-plan-image", "");
  await three.close();
  expect(errors, errors.join("\n")).toEqual([]);
});
