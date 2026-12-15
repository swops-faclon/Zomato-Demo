import { expect, test, type Page } from "@playwright/test";
import type { ElementPopup, ElementSettingsView } from "../services/dashboard/elementConfig";
import type { Floor4Values } from "../services/dashboard/floor4";
import type { FloorRecord } from "../services/dashboard/floors";
import { describePeriod, presetPeriod, type Period } from "../services/dashboard/period";

// The settings of a floor's elements, in EDIT: Connect to Global Time Picker, Cluster Operator with its Operations, and
// Configure Pop-up (a dashboard layout image with areas mapped to data). Run on an added floor that starts from the
// standard dashboard layout, with real IOsense sensors (the 4th floor's own temperature sensors and energy meters).
// Nothing is recorded: no screenshot and no video.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const FLOOR_NAME = "Element Settings Test";
const TEMP_A = { devID: "BMSINT_H6", sensor: "TEMP" };
const TEMP_B = { devID: "ZMGBMS_H1", sensor: "TEMP" };
const ENERGY_1 = { devID: "ZMGBMS_C1", sensor: "D30" };
const ENERGY_2 = { devID: "ZMGBMS_C2", sensor: "D30" };
const sensor = (x: { devID: string; sensor: string }) => ({ mode: "sensor", ...x });

/** A small dashboard layout image for a pop-up: two cards with coloured header bands and outlined tiles. */
function layoutSvg(): Buffer {
  const t = (x: number, y: number, s: number, text: string, fill = "#2B2B2B") => `<text x="${x}" y="${y}" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="${s}" fill="${fill}">${text}</text>`;
  const band = (x: number, y: number, w: number, h: number, fill: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
  const tile = (x: number, y: number, w: number, h: number) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w}" height="${h}" rx="4" fill="#FFFFFF" stroke="#E2E2E2"/>`;
  const parts = [
    `<rect width="1200" height="600" fill="#FFFFFF"/>`,
    band(20, 20, 560, 60, "#FFF3DF"), t(36, 58, 18, "Energy Meters"),
    tile(36, 100, 250, 110), tile(310, 100, 250, 110), t(52, 130, 16, "Meter One", "#646465"), t(326, 130, 16, "Meter Two", "#646465"),
    band(620, 20, 560, 60, "#E7F6FE"), t(636, 58, 18, "Zone Climate"),
    tile(636, 100, 250, 110), tile(910, 100, 250, 110), t(652, 130, 16, "Lobby", "#646465"), t(926, 130, 16, "Office", "#646465"),
  ];
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600" viewBox="0 0 1200 600">${parts.join("")}</svg>`);
}

test("element settings API: signed out, nothing is read or changed", async ({ request }) => {
  for (const base of ["/api/floor4", "/api/floors/fl0123456789"]) {
    expect((await request.get(`${base}/elements`)).status()).toBe(401);
    expect((await request.put(`${base}/elements`, { data: { elements: {} } })).status()).toBe(401);
    expect((await request.get(`${base}/element-popup?element=kpi-consumption&start=1&end=2`)).status()).toBe(401);
    expect((await request.get(`${base}/element-popup?element=kpi-consumption&image=1`)).status()).toBe(401);
    expect((await request.post(`${base}/element-popup?element=kpi-consumption`, { multipart: { file: { name: "layout.svg", mimeType: "image/svg+xml", buffer: layoutSvg() } } })).status()).toBe(401);
    expect((await request.put(`${base}/element-popup`, { data: { element: "kpi-consumption", areas: [] } })).status()).toBe(401);
    expect((await request.delete(`${base}/element-popup?element=kpi-consumption`)).status()).toBe(401);
  }
});

const near = (a: number | null | undefined, b: number, tolerance: number) => {
  expect(a).not.toBeNull();
  expect(Math.abs((a as number) - b), `${a} ≈ ${b}`).toBeLessThanOrEqual(tolerance);
};

test("Global Time Picker, Cluster Operator, Operations and Configure Pop-up on an added floor", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const json = async <T,>(url: string) => {
    const res = await page.request.get(url);
    expect(res.ok(), `${url}: ${res.status()}`).toBe(true);
    return (await res.json()).data as T;
  };
  const floors = async () => (await json<{ floors: FloorRecord[] }>("/api/floors")).floors;
  for (const f of (await floors()).filter((f) => f.name === FLOOR_NAME)) expect((await page.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  const used = new Set([4, 5, ...(await floors()).map((f) => f.number)]);
  const number = Array.from({ length: 40 }, (_, i) => i + 9).find((n) => !used.has(n))!;
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="500" viewBox="0 0 1200 500"><rect width="1200" height="500" fill="#EAF0FF"/></svg>');
  const added = await page.request.post("/api/floors", { multipart: { name: FLOOR_NAME, number: String(number), image: { name: "plan.svg", mimeType: "image/svg+xml", buffer: svg } } });
  expect(added.ok()).toBe(true);
  const floor = ((await added.json()).data as { floor: FloorRecord }).floor;
  const api = `/api/floors/${floor.id}`;
  try {
    expect((await page.request.post(`${api}/template`)).ok()).toBe(true);
    const values = (period: Period) => json<Floor4Values>(`${api}/values?start=${period.startTime}&end=${period.endTime}`);
    const putElements = (elements: unknown) => page.request.put(`${api}/elements`, { data: { elements } });
    const now = Date.now();
    const today = presetPeriod("today", now);
    const yesterday = presetPeriod("yesterday", now);
    const lastMonth = presetPeriod("previousMonth", now);

    // Nothing is set: every element works as before.
    const start = await json<ElementSettingsView>(`${api}/elements`);
    expect(start.settings).toEqual({});
    expect(start.floorPreset).toMatch(/^[a-zA-Z0-9]+$/);

    // The mapping as before: each element its own device and sensor.
    const mapping = {
      "zone-zoneA-temperature": sensor(TEMP_A),
      "zone-zoneB-temperature": sensor(TEMP_B),
      "zone-zoneC-temperature": sensor(TEMP_A),
      "zone-zoneD-temperature": sensor(TEMP_A),
      "zone-zoneE-temperature": sensor(TEMP_A),
      "zone-zoneF-temperature": sensor(TEMP_A),
      "energy-row-sdb-s1-eb": sensor(ENERGY_1),
      "energy-row-sdb-s2-eb": sensor(ENERGY_2),
      "energy-row-sdb-s1-dg": sensor(ENERGY_1),
      "kpi-temperature": sensor(TEMP_A),
    };
    expect((await page.request.put(`${api}/mapping`, { data: { mapping } })).ok()).toBe(true);

    // What cannot be saved is refused, and nothing is kept.
    expect((await putElements({ "not-on-the-page": { global: true } })).status()).toBe(400);
    expect((await putElements({ "zone-zoneC-temperature": { operator: { operation: "median", inputs: [TEMP_A] } } })).status()).toBe(400);
    expect((await putElements({ "zone-zoneC-temperature": { global: false, period: "nextYear" } })).status()).toBe(400);
    expect((await putElements({ "zone-zoneC-temperature": { operator: { operation: "instant", inputs: Array.from({ length: 21 }, () => TEMP_A) } } })).status()).toBe(400);
    // Temperature and energy are not combined.
    const mixed = await putElements({ "zone-zoneC-temperature": { operator: { operation: "instant", inputs: [TEMP_A, ENERGY_1] } } });
    expect(mixed.status()).toBe(400);
    expect((await mixed.json()).error).toContain("different units");
    expect((await json<ElementSettingsView>(`${api}/elements`)).settings).toEqual({});

    // Cluster Operator on elements, worked out on IOsense from their inputs.
    const saved = await putElements({
      // Instantaneous of two temperatures: their average.
      "zone-zoneC-temperature": { operator: { operation: "instant", inputs: [TEMP_A, TEMP_B] } },
      // Its own period (Yesterday), apart from the page's: MAX, MIN and Average of one sensor.
      "zone-zoneD-temperature": { global: false, period: "yesterday", operator: { operation: "max", inputs: [TEMP_A] } },
      "zone-zoneE-temperature": { global: false, period: "yesterday", operator: { operation: "min", inputs: [TEMP_A] } },
      "zone-zoneF-temperature": { global: false, period: "yesterday", operator: { operation: "average", inputs: [TEMP_A] } },
      // Today's consumption of two meters: added up.
      "energy-row-sdb-s1-dg": { operator: { operation: "consumption", inputs: [ENERGY_1, ENERGY_2] } },
      // A card not connected to the Global Time Picker: it reads over its own period.
      "kpi-temperature": { global: false, period: "yesterday" },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
    const view = await json<ElementSettingsView>(`${api}/elements`);
    expect(view.settings["zone-zoneC-temperature"].operator).toEqual({ operation: "instant", inputs: [TEMP_A, TEMP_B] });
    expect(view.settings["zone-zoneD-temperature"]).toMatchObject({ global: false, period: "yesterday" });
    // The mapping is not touched.
    expect(await json(`${api}/mapping`)).toEqual(mapping);

    const v = await values(today);
    near(v["zone-zoneC-temperature"].value, ((v["zone-zoneA-temperature"].value as number) + (v["zone-zoneB-temperature"].value as number)) / 2, 0.05);
    const s1 = v["energy-row-sdb-s1-eb"].value as number;
    const s2 = v["energy-row-sdb-s2-eb"].value as number;
    near(v["energy-row-sdb-s1-dg"].value, s1 + s2, Math.max(0.5, (s1 + s2) * 0.02));
    expect(v["energy-row-sdb-s1-dg"].unit).toBe(v["energy-row-sdb-s1-eb"].unit);
    const max = v["zone-zoneD-temperature"];
    const min = v["zone-zoneE-temperature"];
    const average = v["zone-zoneF-temperature"].value as number;
    expect(max.value).not.toBeNull();
    expect(min.value).not.toBeNull();
    expect(min.value as number).toBeLessThanOrEqual(average + 1e-9);
    expect(max.value as number).toBeGreaterThanOrEqual(average - 1e-9);
    // MIN and MAX say when.
    for (const x of [max, min]) {
      const at = Date.parse(x.time ?? "");
      expect(at).toBeGreaterThanOrEqual(yesterday.startTime - 60_000);
      expect(at).toBeLessThanOrEqual(yesterday.endTime + 60_000);
    }
    // Not connected: the same figure whatever period the page picks.
    const other = await values(lastMonth);
    expect(other["zone-zoneD-temperature"].value).toBe(max.value);
    expect(other["zone-zoneF-temperature"].value).toBe(average);

    // Configure Pop-up: a dashboard layout image for the Total Consumption card, its areas read on it.
    const upload = await page.request.post(`${api}/element-popup?element=kpi-consumption`, { multipart: { file: { name: "layout.svg", mimeType: "image/svg+xml", buffer: layoutSvg() } }, timeout: 180_000 });
    expect(upload.ok(), await upload.text()).toBe(true);
    const uploaded = (await upload.json()).data as { popup: ElementPopup; notes: string[] };
    expect(uploaded.popup.size).toEqual({ w: 1200, h: 600 });
    expect(uploaded.popup.areas.length).toBeGreaterThanOrEqual(1);
    // Saved, but not on until the areas are saved.
    expect(uploaded.popup.on).toBe(false);
    const image = await page.request.get(uploaded.popup.image!);
    expect(image.headers()["content-type"]).toBe("image/svg+xml");
    expect(image.headers()["content-security-policy"]).toContain("sandbox");
    const areas = [
      { id: "pa0000000001", label: "Lobby temperature", box: { x: 636, y: 100, w: 250, h: 110 }, operator: { operation: "instant", inputs: [TEMP_A] } },
      { id: "pa0000000002", label: "Two zones", box: { x: 910, y: 100, w: 250, h: 110 }, operator: { operation: "instant", inputs: [TEMP_A, TEMP_B] } },
      { id: "pa0000000003", label: "Meter One", box: { x: 36, y: 100, w: 250, h: 110 }, operator: null },
    ];
    expect((await page.request.put(`${api}/element-popup`, { data: { element: "kpi-consumption", areas: [{ ...areas[0], box: { x: 1100, y: 500, w: 400, h: 400 } }] } })).status()).toBe(400);
    expect((await page.request.put(`${api}/element-popup`, { data: { element: "kpi-consumption", areas: [{ ...areas[0], operator: { operation: "sum", inputs: [TEMP_A] } }] } })).status()).toBe(400);
    expect((await page.request.put(`${api}/element-popup`, { data: { element: "kpi-consumption", areas: [{ ...areas[0], operator: { operation: "instant", inputs: [TEMP_A, ENERGY_1] } }] } })).status()).toBe(400);
    const put = await page.request.put(`${api}/element-popup`, { data: { element: "kpi-consumption", areas } });
    expect(put.ok(), await put.text()).toBe(true);
    expect(((await put.json()).data as { popup: ElementPopup }).popup.on).toBe(true);
    const popupValues = await json<{ global: boolean; areas: Record<string, { value: number | null; note?: string }> }>(`${api}/element-popup?element=kpi-consumption&start=${today.startTime}&end=${today.endTime}`);
    expect(popupValues.global).toBe(true);
    const fresh = await values(today);
    near(popupValues.areas.pa0000000001.value, fresh["zone-zoneA-temperature"].value as number, 0.05);
    near(popupValues.areas.pa0000000002.value, fresh["zone-zoneC-temperature"].value as number, 0.05);
    expect(popupValues.areas.pa0000000003.value).toBeNull();

    // The page: the configured pop-up opens on a press on the card, with the figures of its areas.
    const root = page.getByTestId("dashboard-floor4");
    // The settings of the elements are read when the page opens.
    const settingsRead = () => page.waitForResponse((r) => r.url().endsWith(`${api}/elements`) && r.request().method() === "GET");
    const openFloor = async () => {
      const read = settingsRead();
      await page.goto(`/gurgaon?floor=${floor.id}`);
      await read;
      await expect(root).toHaveAttribute("data-floor", String(number), { timeout: 60_000 });
      await expect(root).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
    };
    const openPopup = async (p: Page) => {
      await p.getByTestId("kpi-consumption").click();
      const dialog = p.getByTestId("element-popup");
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
      return dialog;
    };
    await openFloor();
    let dialog = await openPopup(page);
    await expect(dialog).toHaveAttribute("data-element", "kpi-consumption");
    await expect(dialog).toHaveAttribute("data-global", "true");
    await expect(page.getByTestId("element-popup-title")).toHaveText("Total Consumption");
    const area1 = Number(await page.getByTestId("popup-area-pa0000000001").getAttribute("data-value"));
    near(area1, fresh["zone-zoneA-temperature"].value as number, 0.05);
    await expect(page.getByTestId("popup-area-pa0000000003")).toHaveAttribute("data-value", "");
    // The image keeps its proportions.
    const canvas = await page.getByTestId("element-popup-canvas").boundingBox();
    expect(Math.abs(canvas!.width / canvas!.height - 2)).toBeLessThan(0.01);
    await page.getByTestId("element-popup-close").click();
    await expect(dialog).toHaveCount(0);
    // Kept after a reload.
    const reread = settingsRead();
    await page.reload();
    await reread;
    await expect(root).toHaveAttribute("data-floor", String(number), { timeout: 60_000 });
    dialog = await openPopup(page);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // A card not connected to the Global Time Picker: its figure and its trend are for its own period.
    await expect(page.getByTestId("kpi-temperature-current")).toHaveAttribute("title", `Average Temperature, ${describePeriod(presetPeriod("yesterday", Date.now()))}`);
    await page.getByTestId("kpi-temperature").click();
    await expect(page.getByTestId("f4-trend-dialog")).toHaveAttribute("data-preset", "yesterday");
    await page.getByTestId("f4-trend-close").click();
    // A card connected to it opens Today, as before.
    await page.getByTestId("kpi-demand").click();
    await expect(page.getByTestId("f4-trend-dialog")).toHaveAttribute("data-preset", "today");
    await page.getByTestId("f4-trend-close").click();

    // EDIT: the toggles of each element, as saved.
    await page.getByTestId("f4-edit").click();
    const edit = page.getByTestId("f4-edit-panel");
    await expect(edit).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
    // An added floor's EDIT opens on its information; the elements are under Data mapping.
    await page.getByTestId("f4-edit-tab-mapping").click();
    await expect(page.getByTestId("f4-global-kpi-consumption")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("f4-global-kpi-temperature")).toHaveAttribute("aria-checked", "false");
    await expect(page.getByTestId("f4-period-kpi-temperature")).toHaveValue("yesterday");
    await expect(page.getByTestId("f4-row-zone-zoneC-temperature")).toHaveAttribute("data-operator", "true");
    await expect(page.getByTestId("f4-in-zone-zoneC-temperature-inputs")).toHaveAttribute("data-count", "2");
    await expect(page.getByTestId("f4-op-zone-zoneD-temperature")).toHaveAttribute("data-operation", "max");
    await expect(page.getByTestId("f4-element-popup-toggle-kpi-consumption")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("f4-element-popup-setup-kpi-consumption")).toContainText("3 areas");
    await expect(page.getByTestId("f4-element-popup-toggle-kpi-demand")).toHaveAttribute("aria-checked", "false");
    // The pop-up's setup: its image with its areas; an area drawn by hand; Escape closes it alone.
    await page.getByTestId("f4-element-popup-setup-kpi-consumption").click();
    const setup = page.getByTestId("pe-panel");
    await expect(setup).toHaveAttribute("data-areas", "3");
    const box = (await page.getByTestId("pe-canvas").boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.6);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.8, { steps: 5 });
    await page.mouse.up();
    await expect(setup).toHaveAttribute("data-areas", "4");
    await page.keyboard.press("Escape");
    // The new area is not saved: it is asked what to do with it.
    await page.getByTestId("unsaved-discard").click();
    await expect(setup).toHaveCount(0);
    await expect(edit).toBeVisible();
    // Cluster Operator in the table: Instantaneous of the row's own sensor and one more input.
    await page.getByTestId("f4-operator-zone-zoneB-temperature").click();
    await expect(page.getByTestId("f4-operator-panel-zone-zoneB-temperature")).toBeVisible();
    await page.getByTestId("f4-in-zone-zoneB-temperature-add").click();
    await page.getByTestId("f4-in-zone-zoneB-temperature-dev-0").click();
    await page.getByTestId("f4-in-zone-zoneB-temperature-dev-0-search").fill(TEMP_A.devID);
    await page.getByTestId("f4-in-zone-zoneB-temperature-dev-0-list").locator(`[data-value="${TEMP_A.devID}"]`).click();
    await page.getByTestId("f4-in-zone-zoneB-temperature-sen-0").click();
    await page.getByTestId("f4-in-zone-zoneB-temperature-sen-0-list").locator(`[data-value="${TEMP_A.sensor}"]`).click();
    await expect(page.getByTestId("f4-operator-summary-zone-zoneB-temperature")).toHaveText("2 inputs");
    // Connect to Global Time Picker off for the Peak Demand card, with its own period.
    await page.getByTestId("f4-global-kpi-demand").click();
    await page.getByTestId("f4-period-kpi-demand").selectOption("previousMonth");
    await page.getByTestId("f4-save").click();
    await expect(edit).toHaveCount(0, { timeout: 60_000 });
    const after = await json<ElementSettingsView>(`${api}/elements`);
    expect(after.settings["zone-zoneB-temperature"].operator).toEqual({ operation: "instant", inputs: [TEMP_B, TEMP_A] });
    expect(after.settings["kpi-demand"]).toMatchObject({ global: false, period: "previousMonth" });
    // What was not changed is kept as it was.
    // (A zone's sensor is not connected by default: EDIT keeps only what differs from an element's defaults.)
    const zoneD = after.settings["zone-zoneD-temperature"];
    expect(zoneD.global ?? false).toBe(false);
    expect(zoneD.period).toBe("yesterday");
    expect(zoneD.operator).toEqual(view.settings["zone-zoneD-temperature"].operator);
    expect(after.settings["kpi-consumption"].popup?.areas.map((a) => a.id)).toEqual(areas.map((a) => a.id));
    expect(await json(`${api}/mapping`)).toEqual(mapping);

    // Remove pop-up: the card opens its trend as before.
    expect((await page.request.delete(`${api}/element-popup?element=kpi-consumption`)).ok()).toBe(true);
    await openFloor();
    await page.getByTestId("kpi-consumption").click();
    await expect(page.getByTestId("f4-trend-dialog")).toBeVisible();
    await expect(page.getByTestId("element-popup")).toHaveCount(0);
    await page.getByTestId("f4-trend-close").click();
    // An element sent with no setting has none kept.
    expect((await putElements({ "kpi-demand": {} })).ok()).toBe(true);
    expect((await json<ElementSettingsView>(`${api}/elements`)).settings["kpi-demand"]).toBeUndefined();

    // The 4th floor's own settings are apart from this floor's.
    expect((await json<ElementSettingsView>("/api/floor4/elements")).settings["zone-zoneC-temperature"]).toBeUndefined();
    expect(errors).toEqual([]);
  } finally {
    expect((await page.request.delete(`/api/floors/${floor.id}`)).ok()).toBe(true);
  }
});
