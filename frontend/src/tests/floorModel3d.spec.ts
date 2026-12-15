import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import type { FloorDesign } from "../services/dashboard/design";
import { boundsOf, countModel, insidePoints, type FloorModel, type FloorModelView } from "../services/dashboard/floorModel";
import { squareFloor, wideFloor } from "./planDrawings";

/**
 * The 3D model of a floor, read from its own picture (2026-12-15): two floors of different shape, one in Mumbai and
 * one in a location made for the test, each get their own rooms, walls, doors, furniture and zones, with nothing set
 * by hand. The 3D page shows the cards, equipment and readings of that floor's own dashboard; an administrator changes
 * the model in "Edit 3D model" and publishes it; a sub-user sees what is published and changes nothing.
 * The pictures are drawn for the test (planDrawings.ts). The readings are real IOsense ones.
 */
const sessionCookie = process.env.E2E_SESSION_COOKIE;
const LOCATIONS = process.env.LOCATIONS_FILE!;
const SUB_ID = `e2e${randomBytes(10).toString("hex")}s`;
const MASTER_ID = `e2e${randomBytes(10).toString("hex")}m`;
const SUB_RECORD = `su${randomBytes(5).toString("hex")}`;
const organisation = (() => {
  try {
    return (JSON.parse(sessionCookie ?? "{}") as { organisation?: string }).organisation ?? "";
  } catch {
    return "";
  }
})();
const NOBODY = { cookies: [], origins: [] };

test.describe.configure({ mode: "serial" });
test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");

type Floor = { id: string; number: number; name: string; location?: string };
const signIn = (context: BrowserContext, baseURL: string) => context.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL, httpOnly: true }]);
const read = async <T,>(request: APIRequestContext, url: string) => (await (await request.get(url)).json()).data as T;
const floorsOf = async (request: APIRequestContext) => (await read<{ floors: Floor[] }>(request, "/api/floors")).floors;
/** The model as the server gives it, when the picture has been read. */
async function modelOf(request: APIRequestContext, api: string): Promise<FloorModelView> {
  let view!: FloorModelView;
  await expect.poll(async () => { view = await read<FloorModelView>(request, `${api}/model`); return view.state; }, { timeout: 120_000, intervals: [500, 1000] }).not.toBe("reading");
  return view;
}
async function addFloor(request: APIRequestContext, name: string, location: string, picture: Buffer): Promise<Floor> {
  const res = await request.post("/api/floors", { multipart: { name, number: "1", location, image: { name: "design.svg", mimeType: "image/svg+xml", buffer: picture } } });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await floorsOf(request)).find((f) => f.name === name && f.location === location)!;
}
/** The tests' own sub-user, in the tests' own file. */
function ownSubUser(record: Record<string, unknown> | null) {
  const file = process.env.SUBUSERS_FILE!;
  let store: { organisations: Record<string, { users?: { id?: string }[]; seen?: unknown[] }> } = { organisations: {} };
  try {
    if (existsSync(file)) store = { organisations: {}, ...JSON.parse(readFileSync(file, "utf8")) };
  } catch {
    // An unreadable file holds nothing of this test's.
  }
  for (const org of Object.values(store.organisations)) org.users = (org.users ?? []).filter((u) => u?.id !== SUB_RECORD);
  if (record) {
    const org = (store.organisations[organisation] ??= { users: [], seen: [] });
    org.users = [...(org.users ?? []), record];
  }
  writeFileSync(file, JSON.stringify(store));
}
function resetLocations() {
  mkdirSync(path.dirname(LOCATIONS), { recursive: true });
  writeFileSync(LOCATIONS, JSON.stringify({ organisations: {} }));
}
function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}
/** Opens a floor of a location on the 3D page, as a person does. */
async function open3d(page: Page, location: string, floor = 1) {
  await page.goto(`/test?location=${location}`);
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-location", location, { timeout: 90_000 });
  await expect(page.getByTestId("t3-floor")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("t3-floor").selectOption(String(floor));
  await expect(root).toHaveAttribute("data-floor", String(floor), { timeout: 60_000 });
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 60_000 });
  await expect(page.getByTestId("t3-loading")).toHaveCount(0, { timeout: 90_000 });
  return root;
}
const inOutline = (m: FloorModel, x: number, y: number) => insidePoints(m.outline, x, y);

let wide: Floor;
let square: Floor;
let tower = "";
const api = (f: Floor) => `/api/floors/${f.id}`;

async function clear(context: BrowserContext) {
  for (const f of await floorsOf(context.request)) if (/^Model (wide|square)$/.test(f.name) || f.location === tower) expect((await context.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
}
test.beforeAll(async ({ browser, baseURL }) => {
  ownSubUser(null);
  resetLocations();
  const context = await browser.newContext({ baseURL });
  await signIn(context, baseURL!);
  for (const f of await floorsOf(context.request)) if (f.location === "mumbai" || /^Model /.test(f.name)) expect((await context.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  await context.close();
});
test.afterAll(async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL });
  await signIn(context, baseURL!);
  await clear(context);
  await context.close();
  ownSubUser(null);
  resetLocations();
});

test("signed out, no model is read or changed", async ({ playwright, baseURL }) => {
  const nobody = await playwright.request.newContext({ baseURL, storageState: NOBODY });
  for (const url of ["/api/floor4/model", "/api/floors/fl0123456789/model"]) {
    expect((await nobody.get(url)).status()).toBe(401);
    expect((await nobody.post(url)).status()).toBe(401);
    expect((await nobody.put(url, { data: { action: "publish" } })).status()).toBe(401);
  }
  await nobody.dispose();
});

test("each picture gives its own floor: its zones, rooms, walls, doors and furniture, in its own proportions", async ({ context, baseURL }) => {
  test.setTimeout(300_000);
  await signIn(context, baseURL!);
  const { request } = context;
  // A location made for the test, with no code that knows it.
  const made = await request.post("/api/locations", { multipart: { name: `Model Tower ${randomBytes(2).toString("hex")}`, storeys: "2" } });
  expect(made.ok(), await made.text()).toBe(true);
  tower = ((await made.json()).data.location as { id: string }).id;
  wide = await addFloor(request, "Model wide", "mumbai", wideFloor());
  square = await addFloor(request, "Model square", tower, squareFloor());

  const [a, b] = [await modelOf(request, api(wide)), await modelOf(request, api(square))];
  // Both were read with certainty, so both are published with nobody doing anything.
  for (const view of [a, b]) {
    expect(view.state, view.error).toBe("ready");
    expect([view.version, view.waiting, view.mayEdit]).toEqual([1, false, true]);
    expect(view.report?.questions).toEqual([]);
    expect(view.history?.map((h) => [h.version, h.how])).toEqual([[1, "read"]]);
  }
  const [wideModel, squareModel] = [a.model!, b.model!];
  const zonesOf = async (f: Floor) => (await read<{ design: FloorDesign }>(request, `${api(f)}/design`)).design.areas;
  const [wideZones, squareZones] = [await zonesOf(wide), await zonesOf(square)];
  expect(wideZones.map((z) => z.name).sort()).toEqual(["Zone A", "Zone B", "Zone C", "Zone D"]);
  expect(squareZones.map((z) => z.name).sort()).toEqual(["North Wing", "South Wing"]);
  expect(new Set([...wideZones, ...squareZones].map((z) => z.id)).size).toBe(6);
  // The cards of each design, with the tiles under their header bands (both designs are drawn at twice their size).
  const cardsOf = async (f: Floor) => (await read<{ design: FloorDesign }>(request, `${api(f)}/design`)).design.sections.map((c) => [c.title, c.items.length]);
  expect(await cardsOf(wide)).toEqual([["Total Consumption", 3], ["VRV", 2], ["AHU CSU", 2]]);
  expect(await cardsOf(square)).toEqual([["Total Consumption", 3]]);

  // The wide floor: two meeting rooms, four doors, the walls between its zones, 73 chairs.
  const one = countModel(wideModel, wideZones.length);
  expect(wideModel.rooms.map((r) => r.kind)).toEqual(["meeting", "meeting"]);
  expect([one.doors, one.columns]).toEqual([4, 4]);
  expect(one.seats).toBeGreaterThanOrEqual(66);
  expect(one.seats).toBeLessThanOrEqual(73);
  expect(one.tables).toBe(10);
  // The square floor: no room at all, so none is made up. Its 65 chairs.
  const two = countModel(squareModel, squareZones.length);
  expect([two.rooms, two.doors, two.columns, two.stairs, two.lifts]).toEqual([0, 0, 0, 0, 0]);
  expect(two.seats).toBeGreaterThanOrEqual(60);
  expect(two.seats).toBeLessThanOrEqual(65);
  expect(two.walls).toBeGreaterThanOrEqual(6);

  // Each keeps the proportions its picture has (930 × 530 and 710 × 780 on the drawings).
  const ratio = (m: FloorModel) => { const r = boundsOf(m.outline); return (r.x1 - r.x0) / (r.y1 - r.y0); };
  expect(Math.abs(ratio(wideModel) / (930 / 530) - 1)).toBeLessThan(0.04);
  expect(Math.abs(ratio(squareModel) / (710 / 780) - 1)).toBeLessThan(0.04);
  // Everything stands on its floor, and nobody stands in the way: people sit at their chairs.
  for (const m of [wideModel, squareModel]) {
    for (const t of [...m.tables, ...m.seats]) expect(inOutline(m, t.x, t.y), `${t.id} on the floor`).toBe(true);
    expect(m.seats.some((s) => s.person)).toBe(true);
  }
  // The walls' own lines are served as a picture, to this floor only.
  const lines = await request.get(a.lines!.url);
  expect([lines.status(), lines.headers()["content-type"]]).toEqual([200, "image/png"]);
  // A poll with the last tag costs nothing.
  expect(await read(request, `${api(wide)}/model?tag=${encodeURIComponent(a.tag)}`)).toEqual({ unchanged: true });
  // The building's own floors have no model made for them: the 4th floor keeps its drawing until an administrator asks for one.
  const four = await read<FloorModelView>(request, "/api/floor4/model");
  expect([four.state, four.model, four.version]).toEqual(["none", null, 0]);
});

/** A real device and sensor that gives a number now, and the number's element to look at. */
async function liveSource(request: APIRequestContext, floor: Floor, ids: string[]) {
  const { devices } = await read<{ devices: { devID: string; sensors: { sensorId: string }[] }[] }>(request, `${api(floor)}/options`);
  const usable = devices.filter((d) => d.sensors.length > 0);
  const now = Date.now();
  for (let from = 0; from < Math.min(usable.length, 60); from += ids.length) {
    const tried = ids.flatMap((id, i) => (usable[from + i] ? [[id, { mode: "sensor", devID: usable[from + i].devID, sensor: usable[from + i].sensors[0].sensorId }] as const] : []));
    expect((await request.put(`${api(floor)}/mapping`, { data: { mapping: Object.fromEntries(tried) } })).ok()).toBe(true);
    const values = await read<Record<string, { value: number | null }>>(request, `${api(floor)}/values?start=${now - 86_400_000}&end=${now}`);
    const found = tried.find(([id]) => typeof values[id]?.value === "number" && values[id].value !== 0);
    if (found) return found[1];
  }
  throw new Error("No device of the account gives a number now.");
}
const numberIn = (text: string | null) => Number((text ?? "").replace(/,/g, "").match(/-?\d+(\.\d+)?/)?.[0] ?? NaN);

test("the 3D page shows that floor's own cards, zones, equipment and live readings, and follows its mapping", async ({ page, context, baseURL }) => {
  test.setTimeout(420_000);
  await signIn(context, baseURL!);
  const { request } = context;
  const errors = consoleErrors(page);
  const { design } = await read<{ design: FloorDesign }>(request, `${api(wide)}/design`);
  const [energy, vrv, ahu] = ["Total Consumption", "VRV", "AHU CSU"].map((t) => design.sections.find((s) => s.title === t)!);
  const zone = (name: string) => design.areas.find((z) => z.name === name)!;
  const source = await liveSource(request, wide, design.areas.map((z) => `${z.id}-temperature`));
  const [zoneA, zoneB] = [zone("Zone A"), zone("Zone B")];
  const meter = energy.items[0];
  const temperature = `${zoneA.id}-temperature`;
  expect((await request.put(`${api(wide)}/mapping`, { data: { mapping: { [meter.id]: source, [temperature]: source } } })).ok()).toBe(true);

  let root = await open3d(page, "mumbai");
  await expect(root).toHaveAttribute("data-model", "v1", { timeout: 60_000 });
  // Its zones, by their own names; its cards, by their own titles. None of the general cards.
  await expect.poll(async () => (await page.getByTestId("t3-zones").getByRole("button").allTextContents()).map((t) => t.match(/Zone [A-Z]/)?.[0]).sort()).toEqual(["Zone A", "Zone B", "Zone C", "Zone D"]);
  await expect(page.locator('[data-testid^="t3-dcard-"][data-title]')).toHaveCount(design.sections.length);
  expect(await page.locator('[data-testid^="t3-dcard-"][data-title]').evaluateAll((all) => all.map((e) => e.getAttribute("data-title")))).toEqual(design.sections.map((s) => s.title));
  for (const id of ["t3-card-energy", "t3-card-electrical", "t3-card-hvac"]) await expect(page.getByTestId(id)).toHaveCount(0);
  for (const s of design.sections) for (const i of s.items) await expect(page.getByTestId(`t3-dcard-${s.id}`)).toContainText(i.label);
  await expect(page.getByTestId(`t3-dcard-${energy.id}`)).toHaveAttribute("data-mapped", "1");
  await expect(page.getByTestId(`t3-dcard-${vrv.id}`)).toHaveAttribute("data-mapped", "0");
  await expect(page.getByTestId(`t3-drow-eq:${ahu.items[0].id}`)).toContainText("Not mapped");
  // Four zones and the seven pieces of equipment of the dashboard: nothing else is on this floor.
  await expect(root).toHaveAttribute("data-items", String(4 + design.sections.flatMap((s) => s.items).length));

  // The readings are the dashboard's own.
  const row = page.getByTestId(`t3-drow-eq:${meter.id}`);
  await expect(row).toHaveAttribute("data-mapped", "true");
  await expect(row).toContainText(/\d/, { timeout: 90_000 });
  const shown = numberIn((await row.textContent())!.slice(meter.label.length));
  const dashboard = await context.newPage();
  await dashboard.goto("/mumbai");
  await expect(dashboard.getByTestId("dashboard-floor4")).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  const there = numberIn(await dashboard.getByTestId(`design-value-${meter.id}`).textContent());
  expect(Math.abs(shown - there), `3D ${shown}, dashboard ${there}`).toBeLessThanOrEqual(Math.max(1, Math.abs(there) * 0.02));
  await dashboard.close();

  // A zone with a reading: its card, then the pop-up with its chart. A zone with neither reading nor equipment shows no empty card.
  await page.getByTestId("t3-zones").getByRole("button", { name: /Zone A/ }).click();
  await expect(root).toHaveAttribute("data-selected", `zone:f4-${zoneA.id}`);
  const card = page.getByTestId("t3-zone-card");
  await expect(card).toContainText("Zone A");
  await expect(card).toContainText(/Temperature\s*-?\d/);
  await expect(card).not.toContainText("Humidity");
  await page.getByTestId("t3-zone-open").click();
  await expect(page.getByTestId("zone-title")).toHaveText("Zone A");
  await expect(page.getByTestId("zone-dialog")).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  await expect(page.getByTestId("zone-error")).toHaveCount(0);
  await page.getByTestId("zone-close").click();
  await page.getByTestId("t3-zones").getByRole("button", { name: /Zone B/ }).click();
  await expect(root).toHaveAttribute("data-selected", `zone:f4-${zoneB.id}`);
  await expect(card).toHaveCount(0);

  // A meter opens the dashboard's own energy pop-up, of its own sensor.
  await row.click();
  await expect(root).toHaveAttribute("data-selected", `eq:${meter.id}`);
  await page.getByTestId("t3-open").click();
  await expect(page.getByTestId("energy-title")).toHaveText(meter.label);
  await expect(page.getByTestId("energy-dialog")).toHaveAttribute("data-sensor", source.sensor);
  await expect(page.getByTestId("energy-dialog")).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  await page.getByTestId("energy-close").click();

  // A mapping that is taken away takes its value away, and leaves the building as it was. Another one comes by itself.
  const before = (await modelOf(request, api(wide))).model;
  expect((await request.put(`${api(wide)}/mapping`, { data: { mapping: { [`${zoneB.id}-humidity`]: source } } })).ok()).toBe(true);
  root = await open3d(page, "mumbai");
  await expect(page.getByTestId(`t3-dcard-${energy.id}`)).toHaveAttribute("data-mapped", "0", { timeout: 60_000 });
  await expect(row).toContainText("Not mapped");
  await page.getByTestId("t3-zones").getByRole("button", { name: /Zone B/ }).click();
  await expect(card).toContainText(/Humidity\s*-?\d/, { timeout: 60_000 });
  await expect(card).not.toContainText("Temperature");
  expect((await modelOf(request, api(wide))).model).toEqual(before);

  // The floor of the new location, on the same page: its own two zones and its one card, and nothing of Mumbai's.
  root = await open3d(page, tower);
  await expect(root).toHaveAttribute("data-model", "v1", { timeout: 60_000 });
  await expect.poll(async () => (await page.getByTestId("t3-zones").getByRole("button").allTextContents()).map((t) => t.match(/\w+ Wing/)?.[0]).sort()).toEqual(["North Wing", "South Wing"]);
  expect(await page.locator('[data-testid^="t3-dcard-"][data-title]').evaluateAll((all) => all.map((e) => e.getAttribute("data-title")))).toEqual(["Total Consumption"]);
  for (const label of ["EB Meter", "DG Meter", "UPS Meter"]) await expect(page.getByTestId("t3-design-cards")).toContainText(label);
  await expect(page.getByTestId("t3-design-cards")).not.toContainText("VRV");
  expect(errors).toEqual([]);
});

test("Edit 3D model: rooms, walls and equipment are changed, kept as a draft, previewed, published and brought back", async ({ page, context, baseURL }) => {
  test.setTimeout(420_000);
  await signIn(context, baseURL!);
  const { request } = context;
  const errors = consoleErrors(page);
  const { design } = await read<{ design: FloorDesign }>(request, `${api(wide)}/design`);
  const zoneD = design.areas.find((z) => z.name === "Zone D")!;
  const unit = design.sections.find((s) => s.title === "AHU CSU")!.items[0];
  const first = (await modelOf(request, api(wide))).model!;
  const root = await open3d(page, "mumbai");
  const editor = page.getByTestId("model-editor");
  // On a laptop's screen the button, and every button of the editor's own bar, is on the screen: none is past its edge.
  for (const size of [{ width: 1366, height: 768 }, { width: 1600, height: 950 }]) {
    await page.setViewportSize(size);
    const button = (await page.getByTestId("t3-edit-model").boundingBox())!;
    expect([button.x > 0, button.x + button.width < size.width, button.y + button.height < size.height]).toEqual([true, true, true]);
    const cards = (await page.getByTestId("t3-design-cards").boundingBox())!;
    expect(cards.x + cards.width).toBeLessThanOrEqual(size.width);
    await page.getByTestId("t3-edit-model").click();
    await expect(editor).toBeVisible();
    const out = () => editor.evaluate((el) => [...el.querySelectorAll("header button, .me-tabs button, .me-tools button, [data-testid=me-canvas]")].filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > window.innerWidth + 1 || r.width < 8; }).map((b) => b.textContent));
    await expect.poll(out).toEqual([]);
    expect(await page.evaluate(() => document.querySelector(".t3")!.scrollLeft)).toBe(0);
    await page.getByTestId("me-close").click();
    await expect(editor).toHaveCount(0);
  }
  await page.getByTestId("t3-edit-model").click();
  await expect(editor).toHaveAttribute("data-version", "1");
  await expect(editor).toHaveAttribute("data-dirty", "false");
  await expect(page.getByTestId("me-publish")).toBeDisabled();

  /** A point of the plan, on the screen. */
  const spot = async (x: number, y: number) => page.getByTestId("me-canvas").evaluate((el, [px, py]) => {
    const p = new DOMPoint(px, py).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
    return { x: p.x, y: p.y };
  }, [x, y]);
  const press = async (x: number, y: number) => { const p = await spot(x, y); await page.mouse.click(p.x, p.y); };
  const drag = async (from: [number, number], to: [number, number]) => {
    const [a, b] = [await spot(...from), await spot(...to)];
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await page.mouse.up();
  };

  // A room: pressed on an empty place in it, named, and made wider.
  const room = first.rooms[0];
  const box = boundsOf(room.outline);
  const empty = (() => {
    for (let x = box.x0 + 4; x < box.x1 - 4; x += 3) for (let y = box.y0 + 4; y < box.y1 - 4; y += 3) {
      const free = insidePoints(room.outline, x, y) && ![...first.tables, ...first.seats.map((s) => ({ ...s, w: 14, d: 14 }))].some((t) => Math.abs(t.x - x) < t.w / 2 + 5 && Math.abs(t.y - y) < t.d / 2 + 5) && !first.walls.some((w) => Math.min(w.a[0], w.b[0]) - 8 < x && x < Math.max(w.a[0], w.b[0]) + 8 && Math.min(w.a[1], w.b[1]) - 8 < y && y < Math.max(w.a[1], w.b[1]) + 8);
      if (free) return [x, y] as const;
    }
    throw new Error("No empty place in the room.");
  })();
  await press(...empty);
  await expect(page.getByTestId("me-part")).toHaveAttribute("data-kind", "room");
  await page.getByTestId("me-room-name").fill("Ganga Meeting Room");
  await page.getByTestId("me-room-name").press("Enter");
  await expect(editor).toHaveAttribute("data-dirty", "true");
  const width = Number(await page.getByTestId("me-room-w").inputValue());
  await page.getByTestId("me-room-w").fill((width + 1).toFixed(1));
  await page.getByTestId("me-room-w").press("Enter");
  await expect(page.getByTestId("me-room-w")).toHaveValue((width + 1).toFixed(1));
  // Undo takes the width back, Redo gives it again, and Undo once more.
  await page.getByTestId("me-undo").click();
  await expect(page.getByTestId("me-room-w")).toHaveValue(width.toFixed(1));
  await page.getByTestId("me-redo").click();
  await expect(page.getByTestId("me-room-w")).toHaveValue((width + 1).toFixed(1));
  await page.getByTestId("me-undo").click();

  // A wall, a desk and a person more.
  await page.getByTestId("me-tab-check").click();
  const count = async (key: string) => Number(await page.getByTestId(`me-count-${key}`).textContent());
  const [walls, tables, people] = [await count("walls"), await count("tables"), await count("people")];
  const floorBox = boundsOf(first.outline);
  const at = (fx: number, fy: number): [number, number] => [floorBox.x0 + (floorBox.x1 - floorBox.x0) * fx, floorBox.y0 + (floorBox.y1 - floorBox.y0) * fy];
  await page.getByTestId("me-tool-wall").click();
  await drag(at(0.62, 0.78), at(0.74, 0.78));
  await expect(page.getByTestId("me-part")).toHaveAttribute("data-kind", "wall");
  await page.getByTestId("me-wall-kind").selectOption("glass");
  await page.getByTestId("me-tool-desk").click();
  await press(...at(0.9, 0.9));
  await page.getByTestId("me-tool-person").click();
  await press(...at(0.62, 0.35));
  await page.getByTestId("me-tab-check").click();
  expect(await count("walls")).toBe(walls + 1);
  expect(await count("tables")).toBe(tables + 1);
  expect(await count("people")).toBeGreaterThan(people);
  await page.getByTestId("me-tool-select").click();

  // Equipment of the dashboard is given its zone; its device and sensor stay the dashboard's business.
  await page.getByTestId("me-tab-equipment").click();
  await expect(page.locator('[data-testid^="me-eq-"][data-how]')).toHaveCount(design.sections.flatMap((s) => s.items).length);
  await page.getByTestId(`me-eq-zone-${unit.id}`).selectOption(zoneD.id);
  await expect(page.getByTestId(`me-eq-${unit.id}`)).toHaveAttribute("data-how", "given");
  await expect(page.getByTestId(`me-eq-${unit.id}`)).toHaveAttribute("data-zone", zoneD.id);

  // Kept as a draft: the published model is the same for everyone else.
  const mappingBefore = await read(request, `${api(wide)}/mapping`);
  await page.getByTestId("me-save").click();
  await expect(page.getByTestId("me-message")).toContainText("Draft saved");
  await expect(editor).toHaveAttribute("data-dirty", "false");
  await expect(editor).toHaveAttribute("data-waiting", "true");
  const drafted = await modelOf(request, api(wide));
  expect([drafted.version, drafted.waiting]).toEqual([1, true]);
  expect(drafted.model).toEqual(first);
  expect(drafted.draft!.rooms.find((r) => r.id === room.id)!.name).toBe("Ganga Meeting Room");

  // Preview, then publish from it.
  await page.getByTestId("me-preview").click();
  await expect(page.getByTestId("me-look")).toBeVisible();
  await expect(root).toHaveAttribute("data-model", "preview");
  await page.getByTestId("me-look-back").click();
  await page.getByTestId("me-publish").click();
  await expect(page.getByTestId("me-message")).toContainText("Published");
  await expect(editor).toHaveAttribute("data-version", "2");
  const second = await modelOf(request, api(wide));
  expect([second.version, second.waiting]).toEqual([2, false]);
  expect(second.model!.walls.length).toBe(first.walls.length + 1);
  expect(second.model!.equipment[unit.id].zone).toBe(zoneD.id);
  expect(await read(request, `${api(wide)}/mapping`)).toEqual(mappingBefore);

  // Someone who started from an older model does not write over this one.
  const late = await request.put(`${api(wide)}/model`, { data: { action: "publish", model: first, stamp: drafted.stamp } });
  expect(late.status()).toBe(409);
  // What is not a model is refused.
  expect((await request.put(`${api(wide)}/model`, { data: { action: "publish", model: { v: 1 }, stamp: second.stamp } })).status()).toBe(400);

  // The 3D page has it: the equipment is listed with its zone.
  await page.getByTestId("me-close").click();
  await expect(editor).toHaveCount(0);
  await expect(root).toHaveAttribute("data-model", "v2");
  await page.getByTestId("t3-zones").getByRole("button", { name: /Zone D/ }).click();
  await expect(page.getByTestId("t3-zone-card")).toContainText("Equipment in this zone");
  await expect(page.getByTestId(`t3-zone-eq-eq:${unit.id}`)).toContainText(unit.label);

  // The first version is brought back as a draft, and dropped again.
  await page.getByTestId("t3-edit-model").click();
  await page.getByTestId("me-tab-history").click();
  await page.getByTestId("me-restore-1").click();
  await expect(editor).toHaveAttribute("data-waiting", "true");
  expect((await modelOf(request, api(wide))).draft!.rooms).toEqual(first.rooms);
  await page.getByTestId("me-discard").click();
  await expect(editor).toHaveAttribute("data-waiting", "false");
  expect((await modelOf(request, api(wide))).model).toEqual(second.model);

  // Closing with a change that is not saved asks first.
  await page.getByTestId("me-tool-column").click();
  await press(...at(0.62, 0.35));
  await page.getByTestId("me-close").click();
  await expect(page.getByTestId("me-leave")).toBeVisible();
  await page.getByTestId("me-leave-drop").click();
  await expect(editor).toHaveCount(0);
  expect((await modelOf(request, api(wide))).stamp).toBeGreaterThanOrEqual(second.stamp);

  // Nothing of this reached the other floor.
  const other = await modelOf(request, api(square));
  expect([other.version, other.waiting, other.history!.length]).toEqual([1, false, 1]);
  // The server says 409 and 400 to the two calls above, outside the page: the page itself had no error.
  expect(errors).toEqual([]);
});

test("a person who may only view sees the published model, and neither the draft nor the editor", async ({ browser, context, baseURL }) => {
  test.setTimeout(240_000);
  await signIn(context, baseURL!);
  const master = await modelOf(context.request, api(wide));
  // A draft waits.
  const changed = { ...master.model!, rooms: master.model!.rooms.slice(1) };
  expect((await context.request.put(`${api(wide)}/model`, { data: { action: "draft", model: changed, stamp: master.stamp } })).ok()).toBe(true);

  const none = { view: false, edit: false, delete: false };
  const viewer = { email: `viewer-${randomBytes(3).toString("hex")}@example.com`, name: "Model Viewer" };
  ownSubUser({ id: SUB_RECORD, kind: "iosense", ...viewer, iosenseUserId: SUB_ID, masterUserId: MASTER_ID, suspended: false, createdAt: new Date().toISOString(), access: { mumbai: { all: { view: true, edit: false, delete: false }, floors: {}, dashboard: true, threeD: true }, [tower]: { all: none, floors: {} }, gurgaon: { all: none, floors: {} } } });
  const body = Buffer.from(JSON.stringify({ userId: SUB_ID, ...viewer, role: "sub", masters: [MASTER_ID], organisation, kind: "iouser", exp: Date.now() + 3_600_000 })).toString("base64url");
  const sub = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [{ origin: baseURL!, localStorage: [{ name: "bms-loader", value: "off" }] }] } });
  await signIn(sub, baseURL!);
  await sub.addCookies([{ name: "iosense_user", value: `${body}.${createHmac("sha256", Buffer.from(process.env.ACCESS_SECRET!)).update(body).digest("base64url")}`, url: baseURL!, httpOnly: true }]);

  const seen = await modelOf(sub.request, api(wide));
  expect([seen.mayEdit, seen.version, seen.waiting]).toEqual([false, 2, true]);
  expect(seen.model).toEqual(master.model);
  for (const key of ["draft", "report", "history"]) expect(seen).not.toHaveProperty(key);
  expect((await sub.request.put(`${api(wide)}/model`, { data: { action: "publish", model: changed, stamp: seen.stamp } })).status()).toBe(403);
  expect((await sub.request.post(`${api(wide)}/model`)).status()).toBe(403);
  // The floor of a location they may not see.
  expect((await sub.request.get(`${api(square)}/model`)).status()).toBe(403);

  const page = await sub.newPage();
  const errors = consoleErrors(page);
  const root = await open3d(page, "mumbai");
  await expect(root).toHaveAttribute("data-model", "v2", { timeout: 60_000 });
  await expect(page.getByTestId("t3-design-cards")).toBeVisible();
  await expect(page.getByTestId("t3-edit-model")).toHaveCount(0);
  await expect(page.getByTestId("t3-model-note")).toHaveCount(0);
  expect(errors).toEqual([]);
  await sub.close();
  const now = await modelOf(context.request, api(wide));
  expect((await context.request.put(`${api(wide)}/model`, { data: { action: "discard", stamp: now.stamp } })).ok()).toBe(true);
});

test("a new picture is read by itself, an unclear one waits for the administrator, and a deleted floor takes its model with it", async ({ page, context, baseURL }) => {
  test.setTimeout(300_000);
  await signIn(context, baseURL!);
  const { request } = context;
  // Another picture of the floor: its own model is made from it.
  const upload = await request.post(`${api(wide)}/design`, { multipart: { file: { name: "other.svg", mimeType: "image/svg+xml", buffer: squareFloor() } } });
  expect(upload.ok(), await upload.text()).toBe(true);
  await expect.poll(async () => (await modelOf(request, api(wide))).model?.rooms.length, { timeout: 120_000 }).toBe(0);
  const next = await modelOf(request, api(wide));
  expect(boundsOf(next.model!.outline).y1 - boundsOf(next.model!.outline).y0).toBeGreaterThan(900);
  expect(next.version).toBe(3);

  // A picture with nothing on it that can be told apart: no zone and no room is made up, and nothing is published for it.
  const blank = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="500" viewBox="0 0 1200 500"><rect width="1200" height="500" fill="#F4F6FA"/><circle cx="600" cy="250" r="60" fill="#DDE4EE"/></svg>');
  expect((await request.post(`${api(wide)}/design`, { multipart: { file: { name: "blank.svg", mimeType: "image/svg+xml", buffer: blank } } })).ok()).toBe(true);
  const unclear = await modelOf(request, api(wide));
  expect(unclear.model).toBeNull();
  expect(unclear.draft?.rooms ?? []).toEqual([]);
  const root = await open3d(page, "mumbai");
  await expect(root).toHaveAttribute("data-model", /^(draft|failed)$/, { timeout: 60_000 });
  await expect(page.getByTestId("t3-model-note")).toBeVisible();

  // The floor is deleted: its model is gone, and the other location's floor is as it was.
  const before = await modelOf(request, api(square));
  expect((await request.delete(`/api/floors/${wide.id}`)).ok()).toBe(true);
  expect((await request.get(`${api(wide)}/model`)).status()).toBe(404);
  expect((await modelOf(request, api(square))).model).toEqual(before.model);
});

test("the built-in 5th floor is as it was: no model, no editor, its own zones and cards", async ({ page, context, baseURL }) => {
  test.setTimeout(180_000);
  await signIn(context, baseURL!);
  const errors = consoleErrors(page);
  const root = await open3d(page, "gurgaon", 5);
  await expect(root).toHaveAttribute("data-model", "");
  await expect(page.getByTestId("t3-edit-model")).toHaveCount(0);
  await expect(page.getByTestId("t3-design-cards")).toHaveCount(0);
  for (const id of ["t3-card-energy", "t3-card-electrical", "t3-card-hvac"]) await expect(page.getByTestId(id)).toBeVisible();
  expect(errors).toEqual([]);
});
