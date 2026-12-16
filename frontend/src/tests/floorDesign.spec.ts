import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { designWidgets, itemName, type FloorDesign } from "../services/dashboard/design";
import type { Floor4Layout } from "../services/dashboard/floor4";
import type { FloorRecord } from "../services/dashboard/floors";
import { WHOLE_ELEMENTS, WHOLE_ZONES, wholeDesignSvg } from "./fixtures/wholeDesign";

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

/**
 * A dashboard design whose plan is painted in coloured zones, as the user's floors are: each zone has its name and
 * two white boxes, one with a drop (humidity) and one with a thermometer (temperature), for its values.
 */
function zonesSvg(): Buffer {
  const t = (x: number, y: number, s: number, text: string, fill = "#2B2B2B", weight = 400) => `<text x="${x}" y="${y}" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="${s}" font-weight="${weight}" fill="${fill}">${text}</text>`;
  const band = (x: number, y: number, w: number, h: number, fill: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
  const tile = (x: number, y: number, w: number, h: number) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w}" height="${h}" rx="4" fill="#FFFFFF" stroke="#E2E2E2"/>`;
  const bolt = (x: number, y: number, c: string) => `<path d="M${x + 12} ${y} L${x} ${y + 16} H${x + 9} L${x + 6} ${y + 28} L${x + 20} ${y + 10} H${x + 11} Z" fill="${c}"/>`;
  const drop = (x: number, y: number) => `<rect x="${x}" y="${y}" width="120" height="40" rx="6" fill="#FFFFFF"/><path d="M${x + 20} ${y + 8} C${x + 12} ${y + 20} ${x + 11} ${y + 24} ${x + 11} ${y + 26} A9 9 0 0 0 ${x + 29} ${y + 26} C${x + 29} ${y + 24} ${x + 28} ${y + 20} ${x + 20} ${y + 8} Z" fill="#1E88E5"/>`;
  const thermo = (x: number, y: number) => `<rect x="${x}" y="${y}" width="120" height="40" rx="6" fill="#FFFFFF"/><rect x="${x + 16}" y="${y + 7}" width="8" height="20" rx="4" fill="#E53935"/><circle cx="${x + 20}" cy="${y + 29}" r="6" fill="#E53935"/>`;
  const parts = [
    `<rect width="1600" height="900" fill="#FFFFFF"/>`,
    `<path d="M60 120 H480 V300 H320 V420 H60 Z" fill="#FDE4E4"/>`,
    `<rect x="500" y="120" width="440" height="300" fill="#E5F0FE"/>`,
    `<rect x="60" y="440" width="880" height="180" fill="#E5FEEB"/>`,
    `<path d="M40 100 H960 V640 H40 Z" fill="none" stroke="#8A96A3" stroke-width="3"/>`,
    `<path d="M490 100 V430 M40 430 H960 M320 310 H490" fill="none" stroke="#8A96A3" stroke-width="2"/>`,
    ...[300, 360].map((x) => `<rect x="${x}" y="190" width="40" height="70" fill="none" stroke="#B5BEC8" stroke-width="1.5"/>`),
    ...[800, 860].map((x) => `<rect x="${x}" y="300" width="40" height="70" fill="none" stroke="#B5BEC8" stroke-width="1.5"/>`),
    ...[160, 220, 760, 820].map((x) => `<rect x="${x}" y="540" width="40" height="50" fill="none" stroke="#B5BEC8" stroke-width="1.5"/>`),
    t(80, 160, 16, "Zone A", "#454545", 700), t(520, 150, 16, "Zone B", "#454545", 700), t(80, 470, 16, "Zone C", "#454545", 700),
    drop(120, 200), thermo(120, 250),
    drop(640, 220), thermo(640, 270),
    drop(400, 500), thermo(560, 500),
    band(1020, 0, 580, 80, "#FFF3DF"), t(1034, 32, 17, "Total Consumption"), bolt(1560, 24, "#F5917A"),
    tile(1032, 92, 176, 90), tile(1220, 92, 176, 90), tile(1408, 92, 176, 90),
    t(1046, 120, 14, "Meter A", "#646465"), t(1234, 120, 14, "Meter B", "#646465"), t(1422, 120, 14, "Meter C", "#646465"),
  ];
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">${parts.join("")}</svg>`);
}

test("design API: signed out, nothing is read or changed", async ({ request }) => {
  expect((await request.get("/api/floors/fl0123456789/design")).status()).toBe(401);
  expect((await request.post("/api/floors/fl0123456789/design", { multipart: { file: { name: "design.svg", mimeType: "image/svg+xml", buffer: designSvg() } } })).status()).toBe(401);
  expect((await request.put("/api/floors/fl0123456789/design", { data: { sections: [], areas: [] } })).status()).toBe(401);
  expect((await request.delete("/api/floors/fl0123456789/design")).status()).toBe(401);
  expect((await request.post("/api/floors/fl0123456789/design-zones")).status()).toBe(401);
  expect((await request.put("/api/floors/fl0123456789/design-zones", { data: { areas: [] } })).status()).toBe(401);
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
  // The design is large on a wide screen.
  expect(Number(await drawn.getAttribute("data-scale"))).toBeGreaterThan(0.75);
  // On a wide screen it fills the space under the header, width and height, with no scrolling, and nothing is
  // stretched: the plan picture and every text keep their proportions (the cards take the rest of the room), and no
  // card is over another or over the plan. On this 1920 × 1080 window and on a laptop's 1366 × 768 one.
  const fits = async () => {
    const space = (await page.getByTestId("design-space").boundingBox())!;
    const shown = (await drawn.boundingBox())!;
    const picture = (await plan.boundingBox())!;
    const page_ = await page.evaluate(() => {
      const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.012;
      // A text's drawn box against its own size: the same proportions when it is scaled as one.
      const texts = [...document.querySelectorAll<HTMLElement>('[data-testid="designed-floor"] h3, [data-testid^="design-value-"], [data-testid^="design-item-"] > span, [data-testid="design-legend"] > div')];
      const stretched = texts.filter((el) => {
        const r = el.getBoundingClientRect();
        // Its own size, before it is scaled (exact, not rounded to whole pixels as offsetWidth is).
        const [w, h] = [parseFloat(getComputedStyle(el).width), parseFloat(getComputedStyle(el).height)];
        return w > 0 && h > 0 && !near(r.width / w, r.height / h);
      }).map((el) => el.textContent);
      const boxes = [...document.querySelectorAll<HTMLElement>('[data-testid^="design-card-"]'), document.querySelector<HTMLElement>('[data-testid="design-plan"]')!].map((el) => el.getBoundingClientRect());
      const over = boxes.some((a, i) => boxes.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
      return { stretched, over, scroll: document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth };
    });
    return {
      fills: Math.abs(shown.width - space.width) < 1.5 && Math.abs(shown.height - space.height) < 1.5 && Math.abs(shown.x - space.x) < 1.5 && Math.abs(shown.y - space.y) < 1.5,
      plan: Math.abs(picture.width / picture.height - design.plan!.w / design.plan!.h) < 0.005 * (design.plan!.w / design.plan!.h),
      stretched: page_.stretched,
      over: page_.over,
      scroll: page_.scroll,
    };
  };
  const fitted = { fills: true, plan: true, stretched: [], over: false, scroll: true };
  await expect.poll(fits).toEqual(fitted);
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect.poll(fits).toEqual(fitted);
  // On a phone it keeps its proportions, as wide as its panel, and the page scrolls down to the rest.
  await page.setViewportSize({ width: 390, height: 844 });
  const spaceWidth = () => page.getByTestId("design-space").evaluate((el) => el.clientWidth);
  await expect.poll(async () => Number(await drawn.getAttribute("data-scale")).toFixed(4)).toBe(((await spaceWidth()) / design.frame.w).toFixed(4));
  expect(await spaceWidth()).toBeGreaterThan(330);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.setViewportSize({ width: 1920, height: 1080 });

  // EDIT lists the design's elements, and no element of the standard layout.
  await page.getByTestId("f4-edit").click();
  const edit = page.getByTestId("f4-edit-panel");
  await expect(edit).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  for (const name of ["Total Consumption · Meter A", "Chiller Water · Flow Rate", "UPS · UPS 2", "Reception · Temperature", "Reception · Humidity"]) await expect(edit.locator(`tr[data-name="${name}"]`)).toHaveCount(1);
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

test("signed in: a design whose plan is painted in zones gets its zones, their names and their temperature and humidity boxes from the picture; the values are written in the boxes, a press in a zone opens its pop-up, and EDIT FLOOR LAYOUT changes and reads them again", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const json = async <T,>(url: string) => (await (await page.request.get(url)).json()).data as T;
  const floors = async () => (await json<{ floors: FloorRecord[] }>("/api/floors")).floors;
  for (const f of (await floors()).filter((f) => f.name === "8th Floor")) expect((await page.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);

  // The floor is added with its design: the zones are read with the rest, nothing more is asked.
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  await page.getByTestId("floor-add").click();
  await page.getByTestId("floor-add-name").fill("8th Floor");
  await page.getByTestId("floor-add-file").setInputFiles({ name: "8th-floor-design.svg", mimeType: "image/svg+xml", buffer: zonesSvg() });
  await page.getByTestId("floor-add-save").click();
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toHaveAttribute("data-floor", "8", { timeout: 90_000 });
  const eight = (await floors()).find((f) => f.name === "8th Floor")!;
  const api = `/api/floors/${eight.id}`;

  const { design } = await json<{ design: FloorDesign }>(`${api}/design`);
  expect(design.sections.map((s) => s.title)).toEqual(["Total Consumption"]);
  expect(design.notes).toEqual([]);
  // Each coloured zone with its name, its boundary (Zone A is L-shaped) and its two boxes; no other name. A zone's
  // colour is the zone palette's colour of its tint (red, blue and green), as the 5th floor's zones have.
  expect(design.areas.map((a) => [a.name, a.zone?.color, Object.keys(a.slots ?? {}).sort(), !!a.showName])).toEqual([
    ["Zone A", "#D91200", ["humidity", "temperature"], false],
    ["Zone B", "#1A76F9", ["humidity", "temperature"], false],
    ["Zone C", "#0A8A26", ["humidity", "temperature"], false],
  ]);
  const [zoneA, zoneB, zoneC] = design.areas;
  expect(zoneA.zone!.outline.length).toBeGreaterThanOrEqual(6);
  expect([zoneB.zone!.outline.length, zoneC.zone!.outline.length]).toEqual([4, 4]);
  // A zone's boxes are inside it, the drop's above the thermometer's, as drawn; the value starts after the icon.
  for (const a of design.areas) {
    const b = a.zone!.outline;
    const [minX, maxX, minY, maxY] = [Math.min(...b.map((p) => p[0])), Math.max(...b.map((p) => p[0])), Math.min(...b.map((p) => p[1])), Math.max(...b.map((p) => p[1]))];
    for (const slot of [a.slots!.temperature!, a.slots!.humidity!]) {
      expect(slot.box.x).toBeGreaterThanOrEqual(minX);
      expect(slot.box.x + slot.box.w).toBeLessThanOrEqual(maxX);
      expect(slot.box.y).toBeGreaterThanOrEqual(minY);
      expect(slot.box.y + slot.box.h).toBeLessThanOrEqual(maxY);
      expect(Math.abs(slot.box.w - 120)).toBeLessThan(4);
      expect(slot.textX).toBeGreaterThan(20);
      expect(slot.textX).toBeLessThan(50);
    }
  }
  expect(zoneA.slots!.humidity!.box.y).toBeLessThan(zoneA.slots!.temperature!.box.y);
  expect(zoneC.slots!.humidity!.box.x).toBeLessThan(zoneC.slots!.temperature!.box.x);

  // The page: the zones over the plan, and a dash in each box while nothing is mapped. Design floors have EDIT FLOOR LAYOUT.
  await expect(page.getByTestId("designed-floor")).toHaveAttribute("data-areas", "3");
  await expect(page.locator('[data-testid^="design-zone-"]')).toHaveCount(3);
  for (const a of design.areas)
    for (const kind of ["temperature", "humidity"]) {
      await expect(page.getByTestId(`design-slot-${a.id}-${kind}`)).toHaveText("—");
      await expect(page.getByTestId(`design-slot-${a.id}-${kind}`)).toHaveAttribute("data-mapped", "false");
    }
  await expect(page.getByTestId("f4-layout")).toHaveCount(0);
  // As on the 5th floor: over the floor plan (not over the card beside it), "Zones:" and their names in their colours at
  // its top left, and EDIT FLOOR LAYOUT at its top right, in the same row.
  const panel = page.getByTestId("design-floor-panel");
  const legend = panel.getByTestId("design-zones-legend");
  await expect(legend).toHaveText(/^Zones:\s*Zone A\s*Zone B\s*Zone C$/);
  const zoneEdit = panel.getByTestId("f4-design-zones");
  await expect(zoneEdit).toHaveText("EDIT FLOOR LAYOUT");
  const planShown = page.getByTestId("design-plan");
  await expect
    .poll(async () => {
      const [l, e, p] = [(await legend.boundingBox())!, (await zoneEdit.boundingBox())!, (await planShown.boundingBox())!];
      return [Math.abs(l.x - p.x) < 2, Math.abs(e.x + e.width - (p.x + p.width)) < 2, e.x > l.x + l.width, Math.abs(e.y - l.y) < 6, e.y + e.height < p.y];
    })
    .toEqual([true, true, true, true, true]);
  const energyCard = (await page.locator('[data-testid^="design-card-"][data-title="Total Consumption"]').boundingBox())!;
  expect((await zoneEdit.boundingBox())!.x + (await zoneEdit.boundingBox())!.width).toBeLessThan(energyCard.x);
  // In its panel the design fills the space under the zones' row, and the plan keeps the picture's proportions.
  await expect
    .poll(async () => {
      const [space, shown, p] = [(await page.getByTestId("design-space").boundingBox())!, (await page.getByTestId("designed-floor").boundingBox())!, (await planShown.boundingBox())!];
      return [Math.abs(shown.width - space.width) < 1.5, Math.abs(shown.height - space.height) < 1.5, Math.abs(p.width / p.height - design.plan!.w / design.plan!.h) < 0.005 * (design.plan!.w / design.plan!.h)];
    })
    .toEqual([true, true, true]);

  // Zone A's temperature and humidity are mapped to a real sensor: their values are written in Zone A's boxes.
  const options = await json<{ devices: { devID: string; sensors: { sensorId: string }[] }[] }>(`${api}/options`);
  const device = options.devices.find((d) => d.sensors.length > 0)!;
  const source = { mode: "sensor", devID: device.devID, sensor: device.sensors[0].sensorId };
  const temperature = `${zoneA.id}-temperature`;
  const humidity = `${zoneA.id}-humidity`;
  expect((await page.request.put(`${api}/mapping`, { data: { mapping: { [temperature]: source, [humidity]: source } } })).ok()).toBe(true);
  const now = Date.now();
  const values = await json<Record<string, { value: number | null }>>(`${api}/values?start=${now - 86_400_000}&end=${now}`);
  await page.reload();
  await expect(root).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  for (const [id, kind] of [[temperature, "temperature"], [humidity, "humidity"]] as const) {
    const slot = page.getByTestId(`design-slot-${zoneA.id}-${kind}`);
    await expect(slot).toHaveAttribute("data-mapped", "true");
    const v = values[id]?.value;
    if (typeof v === "number") await expect(slot).toContainText(v.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
    else await expect(slot).toHaveText("—");
  }
  // The value is written inside its box, after the icon.
  const slotEl = page.getByTestId(`design-slot-${zoneA.id}-temperature`);
  await expect
    .poll(async () => {
      const [b, t] = [await slotEl.boundingBox(), await slotEl.locator("span").boundingBox()];
      return !!b && !!t && t.x > b.x + 10 && t.x + t.width <= b.x + b.width + 0.5 && t.y >= b.y - 0.5 && t.y + t.height <= b.y + b.height + 0.5;
    })
    .toBe(true);

  // The 5th floor's hover: a zone takes its own colour under the pointer (15 %), and on its name or boxes.
  const polygon = page.getByTestId(`design-zone-${zoneC.id}`);
  const opacity = (id: string) => page.getByTestId(`design-zone-${id}`).evaluate((el) => getComputedStyle(el).fillOpacity);
  await expect(polygon).toHaveAttribute("fill", "#0A8A26");
  expect(await opacity(zoneC.id)).toBe("0");
  const polyBox = (await polygon.boundingBox())!;
  await polygon.hover({ position: { x: polyBox.width * 0.9, y: polyBox.height * 0.8 } });
  await expect.poll(() => opacity(zoneC.id)).toBe("0.15");
  expect(await opacity(zoneA.id)).toBe("0");
  await page.getByTestId(`design-slot-${zoneA.id}-temperature`).hover();
  await expect.poll(() => opacity(zoneA.id)).toBe("0.15");
  await expect.poll(() => opacity(zoneC.id)).toBe("0");
  // A press anywhere in a zone (away from its name and boxes) opens the zone's pop-up.
  await polygon.click({ position: { x: polyBox.width * 0.9, y: polyBox.height * 0.8 } });
  await expect(page.getByTestId("zone-title")).toHaveText("Zone C");
  await page.getByTestId("zone-close").click();
  await expect(page.getByTestId("zone-dialog")).toHaveCount(0);
  // And a press on a box opens its zone's.
  await page.getByTestId(`design-slot-${zoneA.id}-humidity`).click();
  await expect(page.getByTestId("zone-title")).toHaveText("Zone A");
  await expect(page.getByTestId("zone-dialog")).toHaveAttribute("data-device", device.devID);
  await page.getByTestId("zone-close").click();

  // EDIT FLOOR LAYOUT, with the 5th floor's functions: a zone renamed, given another colour, a box taken away, a
  // corner moved, and a new zone added (its name and two boxes are placed by the page) with its boundary drawn.
  await zoneEdit.click();
  const editor = page.getByTestId("design-zones-edit");
  await expect(editor).toHaveAttribute("data-zones", "3");
  await expect(page.getByTestId(`design-zones-row-${zoneB.id}`)).toHaveAttribute("data-color", "#1A76F9");
  await page.getByTestId(`design-zones-name-${zoneC.id}`).fill("Zone C (Lab)");
  await page.getByTestId(`design-zones-slot-remove-${zoneB.id}-humidity`).click();
  await page.getByTestId(`design-zones-color-${zoneB.id}-8501EB`).click();
  await page.getByTestId(`design-zones-name-${zoneB.id}`).click();
  await expect(page.getByTestId(`design-zones-area-${zoneB.id}`)).toHaveAttribute("data-selected", "true");
  const corner = page.getByTestId(`design-zones-corner-${zoneB.id}-0`);
  const at = (await corner.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + 30, at.y + at.height / 2 + 20, { steps: 5 });
  await page.mouse.up();
  await page.getByTestId("design-zones-add").click();
  const fresh = page.getByTestId("design-zones-row-new-0");
  await expect(fresh).toHaveAttribute("data-slots", "temperature,humidity");
  await expect(page.getByTestId("design-zones-name-new-0")).toBeFocused();
  await page.getByTestId("design-zones-name-new-0").fill("Zone 4");
  await page.getByTestId("design-zones-draw-new-0").click();
  await expect(page.getByTestId("design-zones-canvas")).toHaveAttribute("data-drawing", "new-0");
  const canvas = (await page.getByTestId("design-zones-canvas").boundingBox())!;
  for (const [fx, fy] of [[0.6, 0.3], [0.8, 0.3], [0.8, 0.5], [0.6, 0.5]]) await page.mouse.click(canvas.x + canvas.width * fx, canvas.y + canvas.height * fy);
  await expect(page.getByTestId("design-zones-boundary-new-0")).toHaveText("Boundary: 4 corners so far");
  await page.getByTestId("design-zones-finish").click();
  await expect(page.getByTestId("design-zones-boundary-new-0")).toHaveText("Boundary: 4 corners");
  await expect(editor).toHaveAttribute("data-zones", "4");
  await page.getByTestId("design-zones-save").click();
  await expect(editor).toHaveCount(0);
  const saved = (await json<{ design: FloorDesign }>(`${api}/design`)).design;
  expect(saved.areas.map((a) => [a.name, a.zone?.color, Object.keys(a.slots ?? {}).sort(), !!a.showName])).toEqual([
    ["Zone A", "#D91200", ["humidity", "temperature"], false],
    ["Zone B", "#8501EB", ["temperature"], false],
    ["Zone C (Lab)", "#0A8A26", ["humidity", "temperature"], false],
    ["Zone 4", "#1A76F9", ["humidity", "temperature"], true],
  ]);
  expect(saved.areas.slice(0, 3).map((a) => a.id)).toEqual([zoneA.id, zoneB.id, zoneC.id]);
  const added = saved.areas[3];
  expect(added.id).toMatch(/^da[a-f0-9]{10}$/);
  expect(added.zone!.outline.length).toBe(4);
  expect([added.slots!.humidity!.drawn, added.slots!.temperature!.drawn, zoneA.slots!.temperature!.drawn]).toEqual([true, true, undefined]);
  expect(saved.areas[1].zone!.outline[0][0]).toBeGreaterThan(zoneB.zone!.outline[0][0] + 5);
  expect(saved.sections).toEqual(design.sections);
  // Zone A keeps its mapping.
  expect(Object.keys(await json<Record<string, unknown>>(`${api}/mapping`)).sort()).toEqual([humidity, temperature].sort());
  await expect(page.getByTestId("designed-floor")).toHaveAttribute("data-areas", "4");
  await expect(legend).toHaveText(/^Zones:\s*Zone A\s*Zone B\s*Zone C \(Lab\)\s*Zone 4$/);
  await expect(page.getByTestId(`design-zone-${zoneB.id}`)).toHaveAttribute("fill", "#8501EB");
  await expect(page.getByTestId(`design-area-name-${added.id}`)).toHaveText("Zone 4");
  for (const kind of ["temperature", "humidity"]) {
    await expect(page.getByTestId(`design-slot-${added.id}-${kind}`)).toHaveText("—");
    await expect(page.getByTestId(`design-slot-${added.id}-${kind}`)).toHaveAttribute("data-drawn", "true");
  }
  await expect(page.getByTestId(`design-slot-${zoneA.id}-temperature`)).toHaveAttribute("data-drawn", "false");
  await expect(page.getByTestId(`design-slot-${zoneB.id}-humidity`)).toHaveCount(0);

  // Read from the picture again: its three zones and six boxes; cancelled, nothing changes.
  await zoneEdit.click();
  await page.getByTestId("design-zones-read").click();
  await expect(page.getByTestId("design-zones-notice")).toContainText("3 zones and 6 reading boxes were found on the plan", { timeout: 90_000 });
  await expect(editor).toHaveAttribute("data-zones", "3");
  await expect(page.getByTestId(`design-zones-row-${zoneA.id}`)).toHaveAttribute("data-slots", "temperature,humidity");
  // A press outside does not close it; Cancel asks, as what was read is not saved.
  await page.mouse.click(4, 4);
  await expect(editor).toBeVisible();
  await page.getByTestId("design-zones-cancel").click();
  await page.getByTestId("unsaved-discard").click();
  await expect(editor).toHaveCount(0);
  expect((await json<{ design: FloorDesign }>(`${api}/design`)).design.areas.length).toBe(4);

  // Change image: the new picture of the plan is saved, and its zones are read at once, to be checked and saved.
  await zoneEdit.click();
  await page.getByTestId("design-zones-image").click();
  const planOnly = Buffer.from(zonesSvg().toString().replace('width="1600" height="900" viewBox="0 0 1600 900"', 'width="969" height="589" viewBox="16.4 76.4 969.2 589.2"'));
  await page.getByTestId("f4-image-file").setInputFiles({ name: "8th-floor-plan.svg", mimeType: "image/svg+xml", buffer: planOnly });
  await page.getByTestId("f4-image-save").click();
  await expect(page.getByTestId("f4-image-panel")).toHaveCount(0);
  await expect(page.getByTestId("design-zones-notice")).toContainText("3 zones and 6 reading boxes were found on the plan", { timeout: 90_000 });
  await expect(page.getByTestId(`design-zones-row-${zoneA.id}`)).toHaveAttribute("data-name", "Zone A");
  await page.getByTestId("design-zones-save").click();
  await expect(editor).toHaveCount(0);
  expect((await json<{ design: FloorDesign }>(`${api}/design`)).design.areas.map((a) => a.name)).toEqual(["Zone A", "Zone B", "Zone C"]);
  await expect(page.getByTestId("design-plan").locator("img")).toHaveAttribute("src", /\/image\?v=\d+$/);

  // What is not a zone is refused, and nothing is saved.
  const put = (areas: unknown) => page.request.put(`${api}/design-zones`, { data: { areas } });
  expect((await put([{ id: zoneA.id, name: "", box: zoneA.box }])).status()).toBe(400);
  expect((await put([{ id: zoneA.id, name: "Zone A", box: zoneA.box, zone: { color: "#FDE4E4", outline: [[1, 1], [2, 2]] } }])).status()).toBe(400);
  expect((await put([{ id: zoneA.id, name: "Zone A", box: zoneA.box, zone: { color: "red", outline: zoneA.zone!.outline } }])).status()).toBe(400);
  expect((await put("no")).status()).toBe(400);
  expect((await json<{ design: FloorDesign }>(`${api}/design`)).design.areas.length).toBe(3);

  expect((await page.request.delete(`/api/floors/${eight.id}`)).ok()).toBe(true);
  expect(errors).toEqual([]);
});

test("signed in: a whole dashboard design (headline cards, a table, units with their own lines, light tiles, a plan in its own card) is read and drawn as it is designed; every element has its own name, and the same is read from a PNG of it", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const json = async <T,>(url: string) => (await (await page.request.get(url)).json()).data as T;
  const floors = async () => (await json<{ floors: FloorRecord[] }>("/api/floors")).floors;
  for (const f of (await floors()).filter((f) => f.name === "9th Floor")) expect((await page.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  const svg = wholeDesignSvg();
  const added = await page.request.post("/api/floors", { multipart: { name: "9th Floor", number: "9", image: { name: "whole.svg", mimeType: "image/svg+xml", buffer: svg } } });
  expect(added.ok(), await added.text()).toBe(true);
  const floor = (await floors()).find((f) => f.name === "9th Floor")!;
  const api = `/api/floors/${floor.id}`;

  /** The names of the elements of the cards, and the zones with their legend, as they are read. */
  const said = (d: FloorDesign) => ({
    elements: designWidgets(d).map((w) => w.name).filter((n) => !/ · (Temperature|Humidity)$/.test(n)),
    zones: d.areas.map((a) => [a.name, a.zone?.color, a.zone?.outline.length, Object.keys(a.slots ?? {}).sort().join()]),
    legend: d.legend?.items.map((i) => [i.label, i.area === d.areas.find((a) => a.name === i.label)?.id]),
    notes: d.notes,
  });
  const readings = "humidity,temperature";
  const expected = {
    elements: WHOLE_ELEMENTS,
    // The legend's order; the Lab is whole, also where the box with its readings covers it.
    zones: [["Studio", "#1A76F9", 6, readings], ["Lab", "#EC6701", 4, readings], ["Gallery", "#A820D9", 4, readings], ["Dining", "#00A251", 6, readings]],
    legend: WHOLE_ZONES.map((z) => [z, true]),
    notes: [],
  };
  const { design } = await json<{ design: FloorDesign }>(`${api}/design`);
  expect(said(design)).toEqual(expected);
  const section = (title: string) => design.sections.find((s) => s.title === title)!;
  expect(design.sections.map((s) => [s.title, s.kind, !!s.wash, !!s.head.icon, !!s.noTotal])).toEqual([
    ["Site Consumption", "energy", true, true, true],
    ["Peak Load (Now)", "units", true, true, false],
    ["Mean Temperature", "units", true, true, false],
    ["Total Energy Use", "energy", false, false, true],
    ["AHU Status", "units", false, false, false],
    ["VRV Status", "units", false, false, false],
    ["Water Meter Status", "fields", false, false, false],
    ["Smoke Alarm", "units", false, false, false],
  ]);
  expect(section("AHU Status").tile.fill).toBe("#F3F4F5");
  expect(design.planCard?.box).toMatchObject({ x: 0, w: 1120 });
  const lab = design.areas.find((a) => a.name === "Lab")!.zone!.outline;
  expect([Math.min(...lab.map((p) => p[0])), Math.max(...lab.map((p) => p[0])), Math.min(...lab.map((p) => p[1])), Math.max(...lab.map((p) => p[1]))].map(Math.round)).toEqual([190, 270, 450, 510]);

  // The page: every box has its place and its share of the page, as designed; the plan and the texts are not stretched.
  await page.goto(`/gurgaon?floor=${floor.id}`);
  const drawn = page.getByTestId("designed-floor");
  await expect(drawn).toBeVisible({ timeout: 60_000 });
  for (const size of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(size);
    await expect
      .poll(() =>
        page.evaluate((d) => {
          const root = document.querySelector<HTMLElement>('[data-testid="designed-floor"]')!.getBoundingClientRect();
          const of = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.getBoundingClientRect();
          const [sx, sy] = [root.width / d.frame.w, root.height / d.frame.h];
          const off = [{ id: "design-plan-card", box: d.planCard!.box }, ...d.sections.map((s) => ({ id: `design-card-${s.id}`, box: s.box }))].filter(({ id, box }) => {
            const r = of(id);
            return Math.abs(r.left - root.left - box.x * sx) > 1.5 || Math.abs(r.top - root.top - box.y * sy) > 1.5 || Math.abs(r.width - box.w * sx) > 1.5 || Math.abs(r.height - box.h * sy) > 1.5;
          });
          const plan = of("design-plan");
          const card = of("design-plan-card");
          const legend = of("design-legend");
          // No text of a card over another, nor out of its card.
          const over: string[] = [];
          for (const s of d.sections) {
            const box = of(`design-card-${s.id}`);
            const texts = [...document.querySelectorAll<HTMLElement>(`[data-testid="design-card-${s.id}"] h3, [data-testid="design-card-${s.id}"] [data-testid="design-note"], [data-testid="design-card-${s.id}"] [data-testid^="design-item-"] span`)].filter((e) => e.textContent && !e.querySelector("span")).map((e) => ({ t: e.textContent, r: e.getBoundingClientRect() }));
            texts.forEach((a, i) => {
              if (a.r.left < box.left - 1 || a.r.right > box.right + 1 || a.r.top < box.top - 1 || a.r.bottom > box.bottom + 1) over.push(`${s.title}: ${a.t} is out of its card`);
              // The lines of two texts may touch, their letters not.
              for (const b of texts.slice(i + 1)) if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - a.r.height * 0.3 && b.r.top < a.r.bottom - b.r.height * 0.3) over.push(`${s.title}: ${a.t} / ${b.t}`);
            });
          }
          return {
            off: off.map((o) => o.id),
            plan: Math.abs(plan.width / plan.height - d.plan!.w / d.plan!.h) < 0.01,
            inCard: plan.left >= card.left && plan.right <= card.right && plan.top >= legend.bottom - 1 && plan.bottom <= card.bottom,
            over,
            scroll: document.documentElement.scrollWidth <= window.innerWidth,
          };
        }, design),
      )
      .toEqual({ off: [], plan: true, inCard: true, over: [], scroll: true });
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  // Every place of the design is on the page, with a dash while it is not mapped; the table's cells are named by their row and column.
  await expect(page.locator('[data-testid^="design-item-"]')).toHaveCount(WHOLE_ELEMENTS.length);
  for (const s of design.sections) for (const i of s.items) {
    await expect(page.getByTestId(`design-item-${i.id}`)).toHaveAttribute("data-label", itemName(i));
    await expect(page.getByTestId(`design-value-${i.id}`)).toHaveText("—");
  }
  // One legend (the design's own), no sum in a card that has its own totals, and EDIT FLOOR LAYOUT in the plan's card.
  await expect(page.getByTestId("design-zones-legend")).toHaveCount(0);
  await expect(page.getByTestId("design-legend-item")).toHaveText(WHOLE_ZONES);
  await expect(page.locator('[data-testid^="design-total-"]')).toHaveCount(0);
  await expect(page.getByTestId("design-plan-tool").getByTestId("f4-design-zones")).toHaveText("EDIT FLOOR LAYOUT");

  // EDIT lists every element by its whole name.
  await page.getByTestId("f4-edit").click();
  const edit = page.getByTestId("f4-edit-panel");
  await expect(edit).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  for (const name of [...WHOLE_ELEMENTS, "Lab · Temperature", "Dining · Humidity"]) await expect(edit.locator(`tr[data-name="${name}"]`)).toHaveCount(1);
  await page.getByTestId("f4-edit-close").click();

  // EDIT DESIGN: a row of the table and a unit are renamed: the places under them take the name and keep their ids.
  const energy = section("Total Energy Use");
  const row = energy.notes!.find((n) => n.text === "Feeder 2")!;
  const vrv = section("VRV Status").items.find((i) => i.label === "VRV 1")!;
  await page.getByTestId("f4-design").click();
  await page.getByTestId(`design-edit-note-${row.id}`).fill("Feeder 2 (Kitchen)");
  await page.getByTestId(`design-edit-item-${vrv.id}`).fill("VRV North");
  await page.getByTestId("design-edit-save").click();
  await expect(page.getByTestId("design-edit")).toHaveCount(0);
  const edited = (await json<{ design: FloorDesign }>(`${api}/design`)).design;
  const ids = (d: FloorDesign) => d.sections.flatMap((s) => s.items.map((i) => i.id));
  expect(ids(edited)).toEqual(ids(design));
  expect(said(edited).elements).toEqual(WHOLE_ELEMENTS.map((n) => n.replace("Feeder 2", "Feeder 2 (Kitchen)").replace("VRV 1", "VRV North")));

  // The same design read again: every element keeps its id, so its mapping. Then as a PNG: the same elements and zones.
  const again = async (name: string, mimeType: string, buffer: Buffer) => {
    const res = await page.request.post(`${api}/design`, { multipart: { file: { name, mimeType, buffer } }, timeout: 120_000 });
    expect(res.ok(), await res.text()).toBe(true);
    return (await json<{ design: FloorDesign }>(`${api}/design`)).design;
  };
  const back = await again("whole.svg", "image/svg+xml", svg);
  expect(said(back)).toEqual(expected);
  const kept = (d: FloorDesign, title: string) => Object.fromEntries(d.sections.find((s) => s.title === title)!.items.map((i) => [itemName(i), i.id]));
  for (const title of ["Water Meter Status", "AHU Status", "Smoke Alarm"]) expect(kept(back, title)).toEqual(kept(design, title));
  expect(back.areas.map((a) => a.id)).toEqual(design.areas.map((a) => a.id));
  const png = await again("whole.png", "image/png", await sharp(svg).flatten({ background: "#ffffff" }).png().toBuffer());
  expect(said(png)).toEqual(expected);
  expect(kept(png, "Water Meter Status")).toEqual(kept(design, "Water Meter Status"));

  expect((await page.request.delete(`/api/floors/${floor.id}`)).ok()).toBe(true);
  expect(errors).toEqual([]);
});
