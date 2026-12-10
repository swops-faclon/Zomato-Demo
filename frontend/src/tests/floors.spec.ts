import { expect, test } from "@playwright/test";
import { deflateSync } from "node:zlib";
import { FLOOR4_LAYOUT as fourFirst, type Floor4Layout } from "../services/dashboard/floor4";
import type { FloorRecord } from "../services/dashboard/floors";

// Floors added with the + button: each has the 4th floor's whole dashboard, editors and 3D view, with a
// configuration of its own. The test server keeps them in its own files (FLOORS_FILE and the 4th floor's test files).

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;

/** A PNG drawn for the test: a light floor with dark walls. */
function planPng(width = 613, height = 251): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (bytes: Buffer) => { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const head = Buffer.alloc(4); head.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const tail = Buffer.alloc(4); tail.writeUInt32BE(crc(body)); return Buffer.concat([head, body, tail]); };
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const wall = x < 6 || y < 6 || x >= width - 6 || y >= height - 6 || Math.abs(x - width / 2) < 3 || (Math.abs(y - height / 2) < 3 && x < width / 2);
      rows.set(wall ? [64, 86, 109] : [234, 242, 255], y * (width * 3 + 1) + 1 + x * 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

test("floors API: signed out, nothing is read, added or changed", async ({ request }) => {
  expect((await request.get("/api/floors")).status()).toBe(401);
  expect((await request.post("/api/floors", { multipart: { name: "6th Floor", number: "6", image: { name: "plan.png", mimeType: "image/png", buffer: planPng(40, 20) } } })).status()).toBe(401);
  expect((await request.get("/api/floors/fl0123456789")).status()).toBe(401);
  expect((await request.patch("/api/floors/fl0123456789", { data: { name: "X" } })).status()).toBe(401);
  expect((await request.delete("/api/floors/fl0123456789")).status()).toBe(401);
  expect((await request.get("/api/floors/fl0123456789/layout")).status()).toBe(401);
  expect((await request.put("/api/floors/fl0123456789/mapping", { data: { mapping: {} } })).status()).toBe(401);
});

test("signed out: no + button and no added floor", async ({ page }) => {
  await page.goto("/gurgaon");
  await expect(page.getByTestId("floor-tab-5")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor", "5th Floor"]);
  await expect(page.getByTestId("floor-add")).toHaveCount(0);
});

test("signed in: the + button adds a floor with its picture; the new floor has the whole dashboard, its own configuration, its editors and its 3D view; and it can be renamed and removed", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const json = async <T,>(url: string) => (await (await page.request.get(url)).json()).data as T;
  const floors = async () => (await json<{ floors: FloorRecord[] }>("/api/floors")).floors;
  const png = planPng();
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="500" viewBox="0 0 1200 500"><rect width="1200" height="500" fill="#EAF0FF" stroke="#40566D" stroke-width="12"/><path d="M600 0V500M0 250H600" stroke="#40566D" stroke-width="12"/></svg>');
  const add = (name: string, number: number | string, image: Buffer | null = png, file = "plan.png") =>
    page.request.post("/api/floors", { multipart: { name, number: String(number), ...(image ? { image: { name: file, mimeType: "image/png", buffer: image } } : {}) } });

  // No added floor to start with; the 4th floor as it is.
  for (const f of await floors()) expect((await page.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  expect(await floors()).toEqual([]);
  const fourBefore = await json<{ layout: Floor4Layout; image: string | null }>("/api/floor4/layout");
  const fourMapping = await json<Record<string, unknown>>("/api/floor4/mapping");

  // What cannot be a floor is refused, and nothing is kept.
  expect((await add("", 6)).status()).toBe(400);
  expect((await add("4th Floor", 6)).status()).toBe(400);
  expect((await add("5TH FLOOR", 6)).status()).toBe(400);
  expect((await add("6th Floor", 4)).status()).toBe(400);
  expect((await add("6th Floor", 1)).status()).toBe(400);
  expect((await add("6th Floor", 6, null)).status()).toBe(400);
  expect((await add("6th Floor", 6, Buffer.from("not an image"))).status()).toBe(400);
  expect((await add("x".repeat(31), 6)).status()).toBe(400);
  expect(await floors()).toEqual([]);
  expect((await page.request.get("/api/floors/fl0123456789/layout")).status()).toBe(404);

  // The 3D page is open in another tab.
  const three = await page.context().newPage();
  three.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  three.on("pageerror", (e) => errors.push(String(e)));
  await three.setViewportSize({ width: 1600, height: 900 });
  await three.goto("/test");
  const t3 = three.getByTestId("t3-page");
  await expect(t3).toHaveAttribute("data-live", "true", { timeout: 90_000 });
  await expect(three.getByTestId("t3-floor-6")).toContainText("Under development");

  // The + button opens Add New Floor.
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor", "5th Floor"]);
  await page.getByTestId("floor-add").click();
  const panel = page.getByTestId("floor-add-panel");
  await expect(panel).toBeVisible();
  // Name and picture are checked before anything is sent.
  await page.getByTestId("floor-add-save").click();
  await expect(page.getByTestId("floor-add-error")).toHaveText("Give the floor a name.");
  await page.getByTestId("floor-add-name").fill("4th floor");
  await page.getByTestId("floor-add-save").click();
  await expect(page.getByTestId("floor-add-error")).toContainText("already");
  await page.getByTestId("floor-add-name").fill("6th Floor");
  // The level follows the number in the name.
  await expect(page.getByTestId("floor-add-level")).toHaveValue("6");
  await page.getByTestId("floor-add-save").click();
  await expect(page.getByTestId("floor-add-error")).toHaveText("Upload the picture of the floor’s layout.");
  await page.getByTestId("floor-add-file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not an image") });
  await expect(page.getByTestId("floor-add-error")).toHaveText("Use a PNG, JPG, JPEG or SVG image.");
  await expect(page.getByTestId("floor-add-preview")).toHaveCount(0);
  await page.getByTestId("floor-add-file").setInputFiles({ name: "sixth-floor.png", mimeType: "image/png", buffer: png });
  await expect(page.getByTestId("floor-add-preview")).toHaveAttribute("src", /^blob:/);
  await expect(page.getByTestId("floor-add-error")).toHaveCount(0);
  // An SVG picture is taken too.
  await page.getByTestId("floor-add-file").setInputFiles({ name: "sixth-floor.svg", mimeType: "image/svg+xml", buffer: svg });
  await expect(page.getByTestId("floor-add-preview")).toHaveAttribute("src", /^blob:/);
  await expect(page.getByTestId("floor-add-error")).toHaveCount(0);
  await expect(page.getByTestId("floor-add-drop")).toContainText("sixth-floor.svg");
  await page.getByTestId("floor-add-file").setInputFiles({ name: "sixth-floor.png", mimeType: "image/png", buffer: png });
  // Cancel keeps nothing.
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floors-add.png` });
  await page.getByTestId("floor-add-cancel").click();
  await expect(panel).toHaveCount(0);
  expect(await floors()).toEqual([]);
  await page.getByTestId("floor-add").click();
  await page.getByTestId("floor-add-name").fill("6th Floor");
  await page.getByTestId("floor-add-file").setInputFiles({ name: "sixth-floor.png", mimeType: "image/png", buffer: png });
  await page.getByTestId("floor-add-save").click();

  // The new floor opens: its tab, its dashboard, its own picture, and nothing of another floor.
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toHaveAttribute("data-floor", "6", { timeout: 30_000 });
  const [six] = await floors();
  expect(six).toMatchObject({ number: 6, name: "6th Floor" });
  expect(six.id).toMatch(/^fl[a-f0-9]{10}$/);
  await expect(page).toHaveURL(new RegExp(`\\?floor=${six.id}$`));
  await expect(root).toHaveAttribute("data-floor-id", six.id);
  await expect(root).toHaveAttribute("data-floor-name", "6th Floor");
  await expect(root).toHaveAttribute("data-live", "true");
  await expect(root).toHaveAttribute("data-mapped-count", "0");
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor", "5th Floor", "6th Floor"]);
  await expect(page.getByTestId("floor-tab-6")).toHaveAttribute("aria-current", "page");
  const api = `/api/floors/${six.id}`;
  // The picture is a floor plan with no card and no name on it: the page shows the plan alone (no standard card),
  // and the floor is built by hand from it, as below.
  await expect(page.getByTestId("design-plan-only")).toBeVisible();
  await expect(page.getByTestId("designed-floor")).toHaveAttribute("data-cards", "0");
  await expect(page.getByTestId("kpi-consumption")).toHaveCount(0);
  await expect(page.getByTestId("design-plan").locator("img")).toHaveAttribute("src", new RegExp(`^${api}/image\\?v=\\d+$`));
  await page.getByTestId("f4-design-off").click();
  await expect(page.getByTestId("floor-plan")).toBeVisible();
  const picture = page.getByTestId("floor-plan").locator("image").first();
  await expect(picture).toHaveAttribute("href", new RegExp(`^${api}/image\\?v=\\d+$`));
  const served = await page.request.get((await picture.getAttribute("href"))!);
  expect(served.status()).toBe(200);
  expect(served.headers()["content-type"]).toBe("image/png");
  expect(Buffer.compare(await served.body(), png)).toBe(0);
  await expect(page.getByTestId("floor4-note")).toContainText("6th Floor");
  // The common parts of every floor: time picker, headline cards, floor plan, energy card, the three editors.
  for (const id of ["kpi-consumption", "kpi-demand", "kpi-temperature", "energy-card", "f4-side", "f4-template"]) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page.getByTestId("floor-plan-title")).toHaveText("Floor Layout · 6th Floor");
  // The picture is not read by itself on a server with no key for it, and nothing is guessed.
  await expect(page.getByTestId("f4-plan-panel")).toHaveCount(0);
  expect(await json(`${api}/detect`)).toEqual({ configured: false, detected: null });
  expect((await page.request.post(`${api}/detect`)).status()).toBe(503);
  for (const id of ["f4-layout", "f4-edit", "f4-plan-edit", "test-page-link"]) await expect(page.getByTestId(id)).toBeVisible();
  // No zone and no equipment of another floor.
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(0);
  for (const id of ["hvac-card", "f4-ahu-card", "f4-vrv-card", "f4-yoga-card"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.getByTestId("floor-no-equipment")).toBeVisible();
  const start = await json<{ layout: Floor4Layout; image: string | null }>(`${api}/layout`);
  expect(start.layout.zones).toEqual([]);
  expect([start.layout.energy.rows, start.layout.hvac.meters, start.layout.ahuCsu, start.layout.vrv, start.layout.yoga]).toEqual([[], [], [], [], []]);
  expect(start.layout.kpis.map((k) => k.id)).toEqual(fourBefore.layout.kpis.length ? ["kpi-consumption", "kpi-demand", "kpi-temperature"] : []);
  expect(await json(`${api}/mapping`)).toEqual({});
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floors-new.png` });

  // The 3D page has the floor at once, at its own level, with its own picture.
  await expect(three.getByTestId("t3-floor-6")).toContainText("Live BMS", { timeout: 15_000 });
  await three.getByTestId("t3-floor-6").click();
  await expect(t3).toHaveAttribute("data-floor", "6");
  await expect(t3).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  await expect(t3).toHaveAttribute("data-plan-image", new RegExp(`^${api}/image\\?v=\\d+$`), { timeout: 30_000 });
  await expect(t3).toHaveAttribute("data-items", "0");

  // EDIT FLOOR LAYOUT: a zone is added on the new floor (the same window as the 4th floor's).
  await page.getByTestId("f4-plan-edit").click();
  const plan = page.getByTestId("f4-plan-panel");
  await expect(plan).toHaveAttribute("data-zones", "0");
  await expect(plan).toContainText("6th Floor");
  await expect(page.getByTestId("f4-plan-reset")).toHaveCount(0);
  await page.getByTestId("f4-plan-add").click();
  await page.getByTestId("f4-plan-name-0").fill("Open Office");
  await page.getByTestId("f4-plan-save").click();
  await expect(plan).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(1);
  await expect(page.getByTestId("floor-plan").locator("ul li")).toHaveText(["Zones:", "Open Office"]);
  const zone = (await json<{ layout: Floor4Layout }>(`${api}/layout`)).layout.zones[0];
  expect(zone.title).toBe("Open Office");
  // The 3D page follows the save at once.
  await expect(three.getByTestId("t3-zones").locator("button")).toHaveText(["Open Office"], { timeout: 15_000 });

  // EDIT LAYOUT: the equipment that is on this floor (the same window as the 4th floor's).
  await page.getByTestId("f4-layout").click();
  await expect(page.getByTestId("f4-layout-panel")).toContainText("6th Floor");
  await page.getByTestId("f4-layout-cancel").click();
  const lists = { energyRows: [{ label: "Main Incomer" }], btuMeters: [], kpis: start.layout.kpis.map((k) => ({ id: k.id, label: k.title })), ahuCsu: [{ label: "AHU 6A" }], vrv: [{ label: "Lab VRV" }], yoga: [] };
  const laid = await page.request.put(`${api}/layout`, { data: { layout: lists } });
  expect(laid.ok()).toBe(true);
  const layout = ((await laid.json()).data as { layout: Floor4Layout }).layout;
  expect(layout.vrv.map((u) => u.label)).toEqual(["Lab VRV"]);
  expect(layout.zones.map((z) => z.title)).toEqual(["Open Office"]);
  // A list of the 4th floor still needs an element; the same empty list is refused there.
  expect((await page.request.put("/api/floor4/layout", { data: { layout: lists } })).status()).toBe(400);

  // EDIT: the zone's temperature and the VRV unit's room temperature are mapped to a real device and sensor of the account.
  const options = await json<{ devices: { devID: string; sensors: { sensorId: string }[] }[] }>(`${api}/options`);
  const device = options.devices.find((d) => d.sensors.length > 0)!;
  const source = { mode: "sensor", devID: device.devID, sensor: device.sensors[0].sensorId };
  const zoneTemperature = `zone-${zone.id}-temperature`;
  const vrvTemperature = `${layout.vrv[0].id}-temperature`;
  expect((await page.request.put(`${api}/mapping`, { data: { mapping: { [zoneTemperature]: source, [vrvTemperature]: source } } })).ok()).toBe(true);
  expect(Object.keys(await json<Record<string, unknown>>(`${api}/mapping`)).sort()).toEqual([vrvTemperature, zoneTemperature].sort());
  // An id of the 4th floor's layout is not an element of this floor, and this floor's ids are not the 4th floor's.
  expect(Object.keys(await json<Record<string, unknown>>("/api/floor4/mapping")).sort()).toEqual(Object.keys(fourMapping).sort());
  const now = Date.now();
  const values = await json<Record<string, { value: number | null }>>(`${api}/values?start=${now - 3_600_000}&end=${now}`);
  expect(Object.keys(values).sort()).toEqual([vrvTemperature, zoneTemperature].sort());
  expect((await page.request.get(`${api}/zone-trend?zone=${zone.id}&start=${now - 3_600_000}&end=${now}`)).status()).toBe(200);
  await page.reload();
  await expect(root).toHaveAttribute("data-mapped-count", "2");
  await expect(root).toHaveAttribute("data-floor", "6");
  await expect(page.getByTestId("f4-vrv-card")).toBeVisible();
  await expect(page.getByTestId("f4-ahu-card")).toBeVisible();
  await expect(page.getByTestId("hvac-card")).toHaveCount(0);
  await expect(page.getByTestId("f4-yoga-card")).toHaveCount(0);
  await expect(page.getByTestId("floor-no-equipment")).toHaveCount(0);
  await expect(page.getByTestId("energy-card")).toContainText("Main Incomer");
  // EDIT lists this floor's own elements, and the zone's pop-up reads this floor's own trend.
  await page.getByTestId("f4-edit").click();
  const edit = page.getByTestId("f4-edit-panel");
  await expect(edit).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  await expect(edit).toContainText("6th Floor");
  await expect(edit).toContainText("Open Office · Temperature");
  await expect(edit).toContainText("Lab VRV · Room Temperature");
  await expect(edit).not.toContainText("Zone A · Temperature");
  await page.getByTestId("f4-edit-cancel").click();
  const trendRead = page.waitForRequest((r) => r.url().includes(`${api}/zone-trend`));
  await page.getByTestId(`callout-${zone.id}`).click();
  await expect(page.getByTestId("zone-title")).toHaveText("Open Office");
  await trendRead;
  await expect(page.getByTestId("zone-trend").locator("svg").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("zone-dialog")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floors-mapped.png` });

  // EDIT opens with the floor's information: the floor, its zones and its equipment by kind, and no device or sensor id.
  await page.getByTestId("f4-edit").click();
  const info = page.getByTestId("f4-info");
  await expect(info).toBeVisible();
  await expect(info).toHaveAttribute("data-zones", "1");
  await expect(info).toHaveAttribute("data-equipment", "3");
  for (const text of ["6th Floor", "Open Office", "Main Incomer", "AHU 6A", "Lab VRV", "Uploaded picture"]) await expect(info).toContainText(text);
  await expect(info).not.toContainText(device.devID);
  await expect(info).not.toContainText(layout.vrv[0].id);
  await expect(page.getByTestId("f4-save")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floors-info.png` });
  // The data mapping is the other tab of the same window, as it was.
  await page.getByTestId("f4-edit-tab-mapping").click();
  await expect(info).toHaveCount(0);
  await expect(page.getByTestId("f4-save")).toBeVisible();
  await page.getByTestId("f4-edit-cancel").click();

  // EDIT FLOOR LAYOUT · Equipment: a piece is given a zone and a place, a piece is added to a card's list, and a
  // piece with no card is added. The mapping is not touched.
  await page.getByTestId("f4-plan-edit").click();
  await page.getByTestId("f4-plan-detect").click();
  await expect(page.getByTestId("f4-detect-off")).toContainText("ANTHROPIC_API_KEY");
  await page.getByTestId("f4-detect-cancel").click();
  await page.getByTestId("f4-plan-tab-equipment").click();
  await expect(page.getByTestId("f4-plan-equipment")).toHaveAttribute("data-count", "3");
  const ahuId = layout.ahuCsu[0].id;
  await page.getByTestId(`f4-plan-equip-zone-${ahuId}`).selectOption(zone.id);
  await expect(page.getByTestId(`f4-plan-marker-${ahuId}`)).toHaveAttribute("data-zone", zone.id);
  await page.getByTestId("f4-plan-equip-add-vrv").click();
  await page.getByTestId("f4-plan-kind-vrv").locator('input[type="text"]').last().fill("Cabin VRV");
  await page.getByTestId("f4-plan-equip-add-extras").click();
  const others = page.getByTestId("f4-plan-kind-extras");
  await others.locator('input[type="text"]').nth(0).fill("Fire Pump");
  await others.locator('input[type="text"]').nth(1).fill("Pump");
  await others.getByRole("button", { name: "Place on plan" }).click();
  await expect(page.locator('[data-testid^="f4-plan-marker-"]')).toHaveCount(2);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floors-equipment.png` });
  await page.getByTestId("f4-plan-save").click();
  await expect(plan).toHaveCount(0, { timeout: 30_000 });
  const placed = (await json<{ layout: Floor4Layout }>(`${api}/layout`)).layout;
  expect(placed.vrv.map((u) => u.label)).toEqual(["Lab VRV", "Cabin VRV"]);
  expect(placed.vrv[0].id).toBe(layout.vrv[0].id);
  expect(placed.extras).toMatchObject([{ label: "Fire Pump", category: "Pump" }]);
  expect(placed.places[ahuId]).toMatchObject({ zone: zone.id });
  expect(Object.keys(placed.places).sort()).toEqual([ahuId, placed.extras[0].id].sort());
  expect(placed.zones.map((z) => z.id)).toEqual([zone.id]);
  expect(Object.keys(await json<Record<string, unknown>>(`${api}/mapping`)).sort()).toEqual([vrvTemperature, zoneTemperature].sort());
  // The main plan marks the placed equipment; the 4th floor has none of it.
  await expect(page.locator('[data-testid^="plan-marker-"]')).toHaveCount(2);
  await expect(page.getByTestId(`plan-marker-${ahuId}`)).toBeVisible();
  const fourNow = (await json<{ layout: Floor4Layout }>("/api/floor4/layout")).layout;
  expect([fourNow.places, fourNow.extras]).toEqual([{}, []]);
  // A place of something that is not on the floor is not kept.
  const stray = await page.request.put(`${api}/places`, { data: { places: { ...placed.places, "ahu-st1": { x: 500, y: 500 } } } });
  expect(Object.keys(((await stray.json()).data as { layout: Floor4Layout }).layout.places).sort()).toEqual([ahuId, placed.extras[0].id].sort());
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floors-placed.png` });

  // The floor's time picker is its own: another floor's range does not follow it.
  await expect(root).toHaveAttribute("data-preset", /.+/);

  // The 3D page: the floor's equipment and the mapped zone, read through the floor's own address.
  await three.reload();
  await expect(t3).toHaveAttribute("data-live", "true", { timeout: 90_000 });
  await three.getByTestId("t3-floor-6").click();
  await expect(t3).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  await expect(three.getByTestId("t3-zones").locator("button")).toHaveText(["Open Office"], { timeout: 30_000 });
  // The zone, the meter, the AHU, the two VRV units and the placed piece with no card.
  await expect(t3).toHaveAttribute("data-items", "6");
  await expect(three.locator('[data-testid^="t3-chip-vrv:"]')).toHaveText(["Lab VRV", "Cabin VRV"]);
  await expect(three.locator('[data-testid^="t3-chip-ahu:"]')).toHaveText(["AHU 6A"]);
  if (SHOTS) await three.screenshot({ path: `${SHOTS}/floors-3d.png` });
  // The building overview has the floor at its level.
  await three.getByTestId("t3-floor").selectOption("0");
  await expect(t3).toHaveAttribute("data-floor", "overview");
  await expect(t3).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  if (SHOTS) await three.screenshot({ path: `${SHOTS}/floors-3d-overview.png` });

  // A second floor has nothing of the first.
  const second = await add("Level 7 Labs", 7, svg, "plan.svg");
  expect(second.ok()).toBe(true);
  const seven = ((await second.json()).data as { floor: FloorRecord }).floor;
  expect((await floors()).map((f) => [f.number, f.name])).toEqual([[6, "6th Floor"], [7, "Level 7 Labs"]]);
  const sevenLayout = await json<{ layout: Floor4Layout }>(`/api/floors/${seven.id}/layout`);
  expect(sevenLayout.layout.zones).toEqual([]);
  // Its picture was given as an SVG, and is served as one that cannot run anything.
  const sevenImage = await page.request.get(`/api/floors/${seven.id}/image`);
  expect(sevenImage.headers()["content-type"]).toBe("image/svg+xml");
  expect(sevenImage.headers()["content-security-policy"]).toContain("sandbox");
  expect(sevenLayout.layout.vrv).toEqual([]);
  expect(await json(`/api/floors/${seven.id}/mapping`)).toEqual({});
  // The first floor's element ids are not elements of the second: nothing is kept there.
  expect((await page.request.put(`/api/floors/${seven.id}/mapping`, { data: { mapping: { [zoneTemperature]: source } } })).ok()).toBe(true);
  expect(await json(`/api/floors/${seven.id}/mapping`)).toEqual({});
  // The standard dashboard layout: an empty added floor gets the zones, the lists and the plan drawing, and no mapping.
  const eighth = ((await (await add("Level 8", 8)).json()).data as { floor: FloorRecord }).floor;
  expect((await page.request.post("/api/floor4/template")).status()).toBe(400);
  expect((await page.request.post(`${api}/template`)).status()).toBe(400);
  const standard = await page.request.post(`/api/floors/${eighth.id}/template`);
  expect(standard.ok()).toBe(true);
  const eight = (await json<{ layout: Floor4Layout; image: string }>(`/api/floors/${eighth.id}/layout`));
  expect(eight.layout.zones.map((z) => [z.id, z.title, z.area.length])).toEqual(fourFirst.zones.map((z) => [z.id, z.title, z.area.length]));
  expect([eight.layout.energy.rows, eight.layout.hvac.meters, eight.layout.ahuCsu, eight.layout.vrv, eight.layout.yoga].map((l) => l.map((i) => i.label))).toEqual([fourFirst.energy.rows, fourFirst.hvac.meters, fourFirst.ahuCsu, fourFirst.vrv, fourFirst.yoga].map((l) => l.map((i) => i.label)));
  expect((await page.request.get(`/api/floors/${eighth.id}/image`)).headers()["content-type"]).toBe("image/svg+xml");
  expect(await json(`/api/floors/${eighth.id}/mapping`)).toEqual({});
  expect((await page.request.post(`/api/floors/${eighth.id}/template`)).status()).toBe(400);
  await page.goto(`/gurgaon?floor=${eighth.id}`);
  await expect(root).toHaveAttribute("data-floor", "8", { timeout: 30_000 });
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(fourFirst.zones.length);
  for (const id of ["energy-card", "hvac-card", "f4-ahu-card", "f4-vrv-card", "f4-yoga-card"]) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page.getByTestId("f4-template")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floors-standard.png` });
  expect((await page.request.delete(`/api/floors/${eighth.id}`)).ok()).toBe(true);
  await page.goto(`/gurgaon?floor=${six.id}`);
  await expect(root).toHaveAttribute("data-floor", "6", { timeout: 30_000 });
  // A name or a level that is in use is refused.
  expect((await add("6th floor", 8)).status()).toBe(400);
  expect((await add("Another", 7)).status()).toBe(400);
  // Its tab is on the page (the list is read again when a floor is added).
  await page.reload();
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor", "5th Floor", "6th Floor", "Level 7 Labs"]);

  // Switching floors: the pressed tab is marked at once, and each floor shows its own page.
  await page.getByTestId("floor-tab-7").click();
  await expect(root).toHaveAttribute("data-floor", "7", { timeout: 30_000 });
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(0);
  await page.getByTestId("floor-tab-4").click();
  await expect(root).toHaveAttribute("data-floor", "4", { timeout: 30_000 });
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(fourBefore.layout.zones.length);
  await page.getByTestId("floor-tab-5").click();
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true", { timeout: 30_000 });
  await page.getByTestId("floor-tab-6").click();
  await expect(root).toHaveAttribute("data-floor", "6", { timeout: 30_000 });
  await expect(root).toHaveAttribute("data-mapped-count", "2");

  // Floor settings: the floor is renamed; its id, level and configuration stay.
  await page.getByTestId("floor-settings").click();
  await page.getByTestId("floor-settings-name").fill("Level 7 Labs");
  await page.getByTestId("floor-settings-save").click();
  await expect(page.getByTestId("floor-settings-error")).toContainText("already");
  await page.getByTestId("floor-settings-name").fill("Sixth Floor");
  await page.getByTestId("floor-settings-save").click();
  await expect(page.getByTestId("floor-settings-panel")).toHaveCount(0);
  await expect(page.getByTestId("floor-tab-6")).toHaveText("Sixth Floor");
  await expect(root).toHaveAttribute("data-floor-name", "Sixth Floor", { timeout: 15_000 });
  expect((await floors())[0]).toEqual({ ...six, name: "Sixth Floor" });
  expect(Object.keys(await json<Record<string, unknown>>(`${api}/mapping`)).length).toBe(2);

  // Removing a floor asks a second time, takes only that floor away, and opens the 5th floor.
  await page.getByTestId("floor-settings").click();
  await page.getByTestId("floor-settings-remove").click();
  await page.getByTestId("floor-settings-remove-no").click();
  expect((await floors()).length).toBe(2);
  await page.getByTestId("floor-settings-remove").click();
  await page.getByTestId("floor-settings-remove-yes").click();
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true", { timeout: 30_000 });
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor", "5th Floor", "Level 7 Labs"]);
  expect((await floors()).map((f) => f.id)).toEqual([seven.id]);
  expect((await page.request.get(`${api}/layout`)).status()).toBe(404);
  expect((await page.request.get(`${api}/image`)).status()).toBe(404);
  // An address of a floor that is not there shows the 5th floor.
  await page.goto(`/gurgaon?floor=${six.id}`);
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  expect((await page.request.delete(`/api/floors/${seven.id}`)).ok()).toBe(true);
  expect(await floors()).toEqual([]);

  // The 4th floor is as it was.
  expect(await json("/api/floor4/layout")).toEqual(fourBefore);
  expect(await json("/api/floor4/mapping")).toEqual(fourMapping);
  await three.close();
  expect(errors, errors.join("\n")).toEqual([]);
});
