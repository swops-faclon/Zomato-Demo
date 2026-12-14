import { expect, test } from "@playwright/test";
import type { FloorDesign } from "../services/dashboard/design";
import type { Floor4Layout } from "../services/dashboard/floor4";
import type { FloorRecord } from "../services/dashboard/floors";

// A floor added with the picture of its dashboard design: the picture is read on the server (designReader.ts) and
// the floor's page is drawn from it, in the design's places, with nothing of the standard layout. The test server
// keeps its floors in its own files (FLOORS_FILE and the 4th floor's test files).

const sessionCookie = process.env.E2E_SESSION_COOKIE;

/**
 * A dashboard design drawn for the test, as a designer's export would be: cards with coloured header bands and
 * outlined tiles, a floor plan with the names of its areas, and the plan's legend.
 */
function designSvg(): Buffer {
  const t = (x: number, y: number, s: number, text: string, fill = "#2B2B2B", weight = 400) => `<text x="${x}" y="${y}" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="${s}" font-weight="${weight}" fill="${fill}">${text}</text>`;
  const band = (x: number, y: number, w: number, h: number, fill: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
  const tile = (x: number, y: number, w: number, h: number) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w}" height="${h}" rx="4" fill="#FFFFFF" stroke="#E2E2E2"/>`;
  const bolt = (x: number, y: number, c: string) => `<path d="M${x + 12} ${y} L${x} ${y + 16} H${x + 9} L${x + 6} ${y + 28} L${x + 20} ${y + 10} H${x + 11} Z" fill="${c}"/>`;
  const parts = [
    `<rect width="1600" height="900" fill="#FFFFFF"/>`,
    `<path d="M40 90 H700 L760 150 H960 V620 H40 Z" fill="none" stroke="#8A96A3" stroke-width="3"/>`,
    `<path d="M40 300 H500 M500 90 V620 M500 400 H960 M250 300 V620 M760 400 V620" stroke="#8A96A3" stroke-width="2"/>`,
    t(110, 200, 15, "Reception", "#454545", 700), t(600, 260, 15, "Board Room", "#454545", 700), t(330, 470, 15, "Open Office", "#454545", 700), t(800, 520, 15, "Pantry", "#454545", 700),
    `<rect x="20.5" y="20.5" width="330" height="34" rx="7" fill="#FFFFFF" stroke="#E3E3E3"/>`,
    t(34, 43, 15, "Temp Status:", "#333333"),
    `<circle cx="146" cy="38" r="6" fill="#00A251"/>`, t(158, 43, 15, "Normal", "#333333"),
    `<circle cx="234" cy="38" r="6" fill="#2950DA"/>`, t(246, 43, 15, "Cool", "#333333"),
    `<circle cx="298" cy="38" r="6" fill="#D92D20"/>`, t(310, 43, 15, "Hot", "#333333"),
    band(1020, 0, 580, 80, "#FFF3DF"), t(1034, 32, 17, "Total Consumption"), bolt(1560, 24, "#F5917A"),
    tile(1032, 92, 176, 90), tile(1220, 92, 176, 90), tile(1408, 92, 176, 90),
    t(1046, 120, 14, "Meter A", "#646465"), t(1234, 120, 14, "Meter B", "#646465"), t(1422, 120, 14, "Meter C", "#646465"),
    band(1020, 300, 580, 48, "#FFE5EE"), t(1034, 330, 15, "AHU"),
    tile(1032, 360, 276, 70), tile(1320, 360, 276, 70), t(1048, 401, 16, "AHU 1", "#646465"), t(1336, 401, 16, "AHU 2", "#646465"),
    band(0, 660, 300, 48, "#E7F6FE"), t(14, 690, 15, "Chiller Water"),
    tile(12, 720, 276, 42), tile(12, 774, 276, 42), t(26, 746, 14, "Flow Rate", "#646465"), t(26, 800, 14, "Totaliser", "#646465"),
    band(320, 660, 400, 48, "#F7E2FE"), t(334, 690, 15, "UPS"), bolt(690, 670, "#BD4AF6"),
    tile(332, 720, 180, 90), tile(524, 720, 180, 90), t(346, 746, 16, "UPS 1"), t(538, 746, 16, "UPS 2"),
  ];
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">${parts.join("")}</svg>`);
}

test("design API: signed out, nothing is read or changed", async ({ request }) => {
  expect((await request.get("/api/floors/fl0123456789/design")).status()).toBe(401);
  expect((await request.post("/api/floors/fl0123456789/design", { multipart: { file: { name: "design.svg", mimeType: "image/svg+xml", buffer: designSvg() } } })).status()).toBe(401);
  expect((await request.put("/api/floors/fl0123456789/design", { data: { sections: [], areas: [] } })).status()).toBe(401);
  expect((await request.delete("/api/floors/fl0123456789/design")).status()).toBe(401);
});

test("signed in: the uploaded dashboard design becomes the floor's page (its cards, tiles, plan, legend and names in their places), mapped to live IOsense data, and can be checked and read again", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const json = async <T,>(url: string) => (await (await page.request.get(url)).json()).data as T;
  const floors = async () => (await json<{ floors: FloorRecord[] }>("/api/floors")).floors;
  // A floor of an earlier run of this test goes first.
  for (const f of (await floors()).filter((f) => f.name === "7th Floor")) expect((await page.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);

  // Add New Floor with the design: it is read when the floor is saved.
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  await page.getByTestId("floor-add").click();
  await expect(page.getByTestId("floor-add-panel")).toContainText("DASHBOARD DESIGN OR FLOOR LAYOUT IMAGE");
  await page.getByTestId("floor-add-name").fill("7th Floor");
  await expect(page.getByTestId("floor-add-level")).toHaveValue("7");
  await page.getByTestId("floor-add-file").setInputFiles({ name: "7th-floor-design.svg", mimeType: "image/svg+xml", buffer: designSvg() });
  await page.getByTestId("floor-add-save").click();
  await expect(page.getByTestId("floor-add-save")).toHaveText("Reading the picture…");
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toHaveAttribute("data-floor", "7", { timeout: 90_000 });
  const seven = (await floors()).find((f) => f.name === "7th Floor")!;
  const api = `/api/floors/${seven.id}`;

  // What was read: every card with its tiles, the plan, its legend and the names on it. Nothing is mapped.
  const { design, image } = await json<{ design: FloorDesign; image: string }>(`${api}/design`);
  expect(design.sections.map((s) => [s.title, s.kind, s.items.map((i) => i.label)])).toEqual([
    ["Total Consumption", "energy", ["Meter A", "Meter B", "Meter C"]],
    ["AHU", "units", ["AHU 1", "AHU 2"]],
    ["Chiller Water", "fields", ["Flow Rate", "Totaliser"]],
    ["UPS", "units", ["UPS 1", "UPS 2"]],
  ]);
  expect(design.sections.map((s) => s.head.fill)).toEqual(["#FFF3DF", "#FFE5EE", "#E7F6FE", "#F7E2FE"]);
  expect(design.sections[0].head.icon?.src).toMatch(/^data:image\/png;base64,/);
  expect(design.legend?.title).toBe("Temp Status");
  expect(design.legend?.items.map((i) => [i.label, i.status])).toEqual([["Normal", "normal"], ["Cool", "cold"], ["Hot", "hot"]]);
  expect(design.areas.map((a) => a.name)).toEqual(["Reception", "Board Room", "Open Office", "Pantry"]);
  expect(design.plan).not.toBeNull();
  expect(design.notes).toEqual([]);
  expect(image).toMatch(new RegExp(`^${api}/image\\?v=\\d+$`));
  expect(await json(`${api}/mapping`)).toEqual({});
  // The standard layout is not used: no zone and no card list of it.
  const { layout } = await json<{ layout: Floor4Layout }>(`${api}/layout`);
  expect(layout.zones).toEqual([]);
  expect([layout.energy.rows, layout.hvac.meters, layout.ahuCsu, layout.vrv, layout.yoga]).toEqual([[], [], [], [], []]);

  // The page is the design: its cards in the design's places, and none of the standard cards.
  const drawn = page.getByTestId("designed-floor");
  await expect(drawn).toBeVisible();
  await expect(drawn).toHaveAttribute("data-cards", "4");
  await expect(drawn).toHaveAttribute("data-areas", "4");
  for (const id of ["kpi-consumption", "energy-card", "f4-side", "floor-plan", "f4-layout", "f4-plan-edit", "design-plan-only"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.getByTestId("f4-design")).toHaveText("EDIT DESIGN");
  const card = (title: string) => page.locator(`[data-testid^="design-card-"][data-title="${title}"]`);
  for (const s of design.sections) {
    await expect(card(s.title)).toBeVisible();
    await expect(card(s.title)).toHaveAttribute("data-kind", s.kind);
    for (const i of s.items) {
      await expect(page.getByTestId(`design-item-${i.id}`)).toHaveAttribute("data-label", i.label);
      await expect(page.getByTestId(`design-value-${i.id}`)).toHaveText("—");
    }
  }
  await expect(page.getByTestId("design-legend")).toContainText("Temp Status:");
  await expect(page.getByTestId("design-legend-item")).toHaveText(["Normal", "Cool", "Hot"]);
  for (const a of design.areas) await expect(page.getByTestId(`design-area-${a.id}`)).toHaveAttribute("data-status", "");
  const plan = page.getByTestId("design-plan").locator("img");
  await expect(plan).toHaveAttribute("src", image);
  const served = await page.request.get(image);
  expect(served.status()).toBe(200);
  expect(served.headers()["content-type"]).toBe("image/png");
  // The places of the design: the energy card right of the plan, the water card under it, the UPS card right of the water card.
  const box = async (title: string) => (await card(title).boundingBox())!;
  const planBox = (await page.getByTestId("design-plan").boundingBox())!;
  const [energy, water, ups, ahu] = [await box("Total Consumption"), await box("Chiller Water"), await box("UPS"), await box("AHU")];
  expect(energy.x).toBeGreaterThan(planBox.x + planBox.width - 2);
  expect(water.y).toBeGreaterThan(planBox.y + planBox.height - 2);
  expect(ups.x).toBeGreaterThan(water.x + water.width - 2);
  expect(ahu.y).toBeGreaterThan(energy.y + energy.height - 2);
  expect(Math.abs(energy.width / water.width - 580 / 300)).toBeLessThan(0.03);
  // The design fills the width of a wide screen.
  expect(Number(await drawn.getAttribute("data-scale"))).toBeGreaterThan(0.75);
  // On a wide screen it fills the whole space under the header, across and down, and the page does not scroll:
  // on this 1920 × 1080 window and on a laptop's 1366 × 768 one.
  const fills = async () => {
    const space = (await page.getByTestId("design-space").boundingBox())!;
    const shown = (await drawn.boundingBox())!;
    expect(Math.abs(shown.width - space.width)).toBeLessThan(1.5);
    expect(Math.abs(shown.height - space.height)).toBeLessThan(1.5);
    expect(Math.abs(shown.x - space.x) + Math.abs(shown.y - space.y)).toBeLessThan(1.5);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  };
  await fills();
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect.poll(async () => Math.round((await drawn.boundingBox())!.width)).toBe(Math.round((await page.getByTestId("design-space").boundingBox())!.width));
  await fills();
  // On a phone it keeps its proportions, as wide as the screen, and the page scrolls down to the rest.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => Number(await drawn.getAttribute("data-scale")).toFixed(4)).toBe((390 / design.frame.w).toFixed(4));
  expect(await drawn.getAttribute("data-scale-y")).toBe(await drawn.getAttribute("data-scale"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.setViewportSize({ width: 1920, height: 1080 });

  // EDIT lists the design's elements, and no element of the standard layout.
  await page.getByTestId("f4-edit").click();
  const edit = page.getByTestId("f4-edit-panel");
  await expect(edit).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  for (const name of ["Total Consumption · Meter A", "Chiller Water · Flow Rate", "UPS · UPS 2", "Reception · Temperature", "Reception · Humidity"]) await expect(edit).toContainText(name);
  // An AHU of a units card can have the 5th floor's pop-up settings, as an AHU of the standard layout.
  await expect(page.getByTestId(`f4-popup-${design.sections[1].items[0].id}`)).toBeVisible();
  await expect(page.getByTestId(`f4-popup-${design.sections[3].items[0].id}`)).toHaveCount(0);
  for (const name of ["Zone A", "Total Energy Consumption", "Peak Demand"]) await expect(edit).not.toContainText(name);
  await page.getByTestId("f4-edit-cancel").click();

  // Meters, readings, units and a name are mapped to a real device and sensor of the account: the page shows their live values.
  const options = await json<{ devices: { devID: string; devName: string; sensors: { sensorId: string }[] }[] }>(`${api}/options`);
  const device = options.devices.find((d) => d.sensors.length > 0)!;
  const source = { mode: "sensor", devID: device.devID, sensor: device.sensors[0].sensorId };
  const meterA = design.sections[0].items[0].id;
  const flow = design.sections[2].items[0].id;
  const reception = `${design.areas[0].id}-temperature`;
  const receptionHumidity = `${design.areas[0].id}-humidity`;
  const ahu1 = design.sections[1].items[0].id;
  const ups2 = design.sections[3].items[1].id;
  expect((await page.request.put(`${api}/mapping`, { data: { mapping: { [meterA]: source, [flow]: source, [reception]: source, [receptionHumidity]: source, [ahu1]: source, [ups2]: source } } })).ok()).toBe(true);
  const now = Date.now();
  const values = await json<Record<string, { value: number | null; unit: string; previous?: number | null }>>(`${api}/values?start=${now - 86_400_000}&end=${now}`);
  expect(Object.keys(values).sort()).toEqual([flow, meterA, reception, receptionHumidity, ahu1, ups2].sort());
  // A meter is compared with the earlier period, as the 5th floor's energy figures are.
  expect("previous" in values[meterA]).toBe(true);
  await page.reload();
  await expect(root).toHaveAttribute("data-mapped-count", "6");
  await expect(root).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  // An AHU and a UPS show ON / OFF by the 5th floor's rules (AHU: 1 ON, 0 OFF, else N/A; UPS: ON from 1), and their card counts them.
  const ahuWant = values[ahu1].value === 1 ? "on" : values[ahu1].value === 0 ? "off" : "unavailable";
  const upsWant = typeof values[ups2].value === "number" && values[ups2].value >= 1 ? "on" : "off";
  await expect(page.getByTestId(`design-item-${ahu1}`)).toHaveAttribute("data-status", ahuWant);
  await expect(page.getByTestId(`design-item-${ups2}`)).toHaveAttribute("data-status", upsWant);
  await expect(page.getByTestId(`design-item-${design.sections[3].items[0].id}`)).toHaveAttribute("data-status", "");
  await expect(page.getByTestId(`design-summary-${design.sections[1].id}`)).toHaveAttribute("data-total", "1");
  await expect(page.getByTestId(`design-summary-${design.sections[3].id}`)).toHaveAttribute("data-on", upsWant === "on" ? "1" : "0");
  await expect(page.getByTestId(`design-summary-${design.sections[2].id}`)).toHaveCount(0);
  await expect(page.getByTestId(`design-area-${design.areas[0].id}`)).toHaveAttribute("data-humidity-mapped", "true");
  await expect(page.getByTestId(`design-item-${flow}`)).toHaveAttribute("data-mapped", "true");
  await expect(page.getByTestId(`design-area-${design.areas[0].id}`)).toHaveAttribute("data-mapped", "true");
  await expect(page.getByTestId(`design-value-${design.sections[0].items[1].id}`)).toHaveText("—");
  // A press on a reading opens its trend.
  await page.getByTestId(`design-item-${flow}`).click();
  await expect(page.getByTestId("f4-trend-title")).toHaveText("Chiller Water · Flow Rate");
  await page.keyboard.press("Escape");
  // A name on the plan opens the 5th floor's zone pop-up with its Temperature and Humidity.
  await page.getByTestId(`design-area-${design.areas[0].id}`).click();
  const zone = page.getByTestId("zone-dialog");
  await expect(page.getByTestId("zone-title")).toHaveText("Reception");
  await expect(zone).toHaveAttribute("data-device", device.devID);
  await expect(zone).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  await expect(page.getByTestId("zone-error")).toHaveCount(0);
  await page.getByTestId("zone-close").click();
  await expect(zone).toHaveCount(0);
  // A meter opens the 5th floor's energy pop-up, with its one feed (no EB / DG choice), read from its own sensor.
  await page.getByTestId(`design-item-${meterA}`).click();
  const energyDialog = page.getByTestId("energy-dialog");
  await expect(page.getByTestId("energy-title")).toHaveText("Meter A");
  await expect(page.getByTestId("energy-chart-title")).toHaveText("Energy Consumption Trend");
  await expect(page.getByTestId("energy-source")).toHaveCount(0);
  await expect(energyDialog).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  await expect(page.getByTestId("energy-error")).toHaveCount(0);
  await expect(energyDialog).toHaveAttribute("data-sensor", source.sensor);
  await page.getByTestId("energy-close").click();
  await expect(energyDialog).toHaveCount(0);
  // An AHU with no pop-up settings opens its trend; with them, the 5th floor's AHU pop-up.
  await page.getByTestId(`design-item-${ahu1}`).click();
  await expect(page.getByTestId("f4-trend-title")).toHaveText("AHU 1");
  await page.keyboard.press("Escape");
  expect((await page.request.put(`${api}/equipment`, { data: { unit: ahu1, config: { kind: "ahu", devID: device.devID, sensors: { returnAir: device.sensors[0].sensorId } } } })).ok()).toBe(true);
  const equipment = page.waitForResponse((r) => r.url().includes(`${api}/equipment`) && r.ok());
  await page.reload();
  await equipment;
  await page.getByTestId(`design-item-${ahu1}`).click();
  await expect(page.getByTestId("ahu-dialog")).toBeVisible();
  await page.getByTestId("ahu-close").click();
  await expect(page.getByTestId("ahu-dialog")).toHaveCount(0);

  // EDIT DESIGN: a tile is renamed and a name on the plan is taken away; the mapping of the rest stays.
  await page.getByTestId("f4-design").click();
  const dialog = page.getByTestId("design-edit");
  await expect(dialog).toContainText("Cards (4)");
  const meterC = design.sections[0].items[2].id;
  await page.getByTestId(`design-edit-item-${meterC}`).fill("Meter C (Lab)");
  const pantry = design.areas[3];
  await dialog.getByRole("button", { name: `Remove ${pantry.name}` }).click();
  await page.getByTestId("design-edit-save").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId(`design-item-${meterC}`)).toHaveAttribute("data-label", "Meter C (Lab)");
  await expect(page.getByTestId(`design-area-${pantry.id}`)).toHaveCount(0);
  const edited = (await json<{ design: FloorDesign }>(`${api}/design`)).design;
  expect(edited.sections[0].items.map((i) => i.label)).toEqual(["Meter A", "Meter B", "Meter C (Lab)"]);
  expect(edited.areas.map((a) => a.name)).toEqual(["Reception", "Board Room", "Open Office"]);
  expect(Object.keys(await json<Record<string, unknown>>(`${api}/mapping`)).sort()).toEqual([flow, meterA, reception, receptionHumidity, ahu1, ups2].sort());
  // A design with cards is not changed with the editors of the standard layout.
  expect((await page.request.put(`${api}/plan`, { data: { zones: [] } })).status()).toBe(400);

  // The design is read again: what has the same name keeps its id, and so its mapping.
  await page.getByTestId("f4-design").click();
  await page.getByTestId("design-edit-file").setInputFiles({ name: "7th-floor-design.svg", mimeType: "image/svg+xml", buffer: designSvg() });
  await page.getByTestId("design-edit-read").click();
  await expect(page.getByTestId("design-edit-done")).toContainText("Read: 4 cards, 9 tiles, 4 names on the plan", { timeout: 90_000 });
  await page.getByTestId("design-edit-close").click();
  const again = (await json<{ design: FloorDesign }>(`${api}/design`)).design;
  expect(again.sections[0].items[0].id).toBe(meterA);
  expect(again.sections[2].items[0].id).toBe(flow);
  expect(again.areas[0].id).toBe(design.areas[0].id);
  expect(Object.keys(await json<Record<string, unknown>>(`${api}/mapping`)).sort()).toEqual([flow, meterA, reception, receptionHumidity, ahu1, ups2].sort());
  await expect(page.getByTestId("designed-floor")).toHaveAttribute("data-areas", "4");

  // A picture of a floor plan alone gives the plan, with no card; it can then be built by hand.
  const plainPlan = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="500" viewBox="0 0 1200 500"><rect width="1200" height="500" fill="#EAF0FF" stroke="#40566D" stroke-width="12"/><path d="M600 0V500M0 250H600" stroke="#40566D" stroke-width="12"/></svg>');
  const read = await page.request.post(`${api}/design`, { multipart: { file: { name: "plan.svg", mimeType: "image/svg+xml", buffer: plainPlan } } });
  expect(read.ok()).toBe(true);
  const planOnly = ((await read.json()).data as { layout: Floor4Layout }).layout.design!;
  expect([planOnly.sections, planOnly.areas, planOnly.legend]).toEqual([[], [], null]);
  expect(planOnly.plan).toMatchObject({ x: 0, y: 0, w: 1200, h: 500 });
  expect(await json(`${api}/mapping`)).toEqual({});
  await page.reload();
  await expect(page.getByTestId("design-plan-only")).toBeVisible();
  await expect(page.getByTestId("f4-design-off")).toBeVisible();
  await page.getByTestId("f4-design-off").click();
  await expect(page.getByTestId("floor-plan")).toBeVisible();
  await expect(page.getByTestId("f4-plan-edit")).toBeVisible();
  expect((await json<{ design: FloorDesign | null }>(`${api}/design`)).design).toBeNull();

  expect((await page.request.delete(`/api/floors/${seven.id}`)).ok()).toBe(true);
  expect(errors).toEqual([]);
});
