import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import type { Access, Grant, LocationAccess } from "../security/grants";
import { floor4Custom, type Floor4Layout } from "../services/dashboard/floor4";
import type { FloorModelView } from "../services/dashboard/floorModel";
import { boundsOf, insidePoints } from "../services/dashboard/floorModel";
import type { TimePickerSettings } from "../services/dashboard/floorSettings";
import { wideFloor } from "./planDrawings";
import { planPng } from "./planPng";

/**
 * The rights of a sub-user (2026-12-16): View, Edit and Delete, each given by itself for each location and each floor.
 * Every rule is checked twice: what the pages show, and what the server answers to a request made without the pages.
 * The sub-user and the master user are the tests' own, with made-up names and addresses, signed in with the tests'
 * own key on the test server; their grants are in the tests' own file. The floors are made for the test and taken
 * away again. Nothing is recorded: no screenshot and no video.
 */
const sessionCookie = process.env.E2E_SESSION_COOKIE;
const MASTER_ID = `e2e${randomBytes(10).toString("hex")}m`;
const SUB_ID = `e2e${randomBytes(10).toString("hex")}s`;
const SUB_EMAIL = `rights-${randomBytes(3).toString("hex")}@example.com`;
const SUB_RECORD = `su${randomBytes(5).toString("hex")}`;
const session = (() => {
  try {
    return JSON.parse(sessionCookie ?? "{}") as { organisation?: string };
  } catch {
    return {};
  }
})();
const organisation = session.organisation ?? "";
const DENIED = "You do not have permission to access this section. Please contact your administrator.";

test.describe.configure({ mode: "serial" });
test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");

type Floor = { id: string; number: number; name: string; location?: string };
const none: Grant = { view: false, edit: false, delete: false };
/** A grant from its letters: V, E, D. */
const G = (letters: string): Grant => ({ view: letters.includes("V"), edit: letters.includes("E"), delete: letters.includes("D") });
/** A location where single floors are given. */
const floorsOnly = (floors: Record<string, Grant>, ways: Partial<LocationAccess> = { dashboard: true, threeD: false }): LocationAccess => ({ all: none, floors, ...ways });

function signedUser(data: object): string {
  const body = Buffer.from(JSON.stringify({ ...data, organisation, kind: "iouser", exp: Date.now() + 2 * 60 * 60 * 1000 })).toString("base64url");
  return `${body}.${createHmac("sha256", Buffer.from(process.env.ACCESS_SECRET!)).update(body).digest("base64url")}`;
}
/** The tests' own sub-user, in the tests' own file; nothing else in the file is touched. */
function give(access: Access | null, more: object = {}) {
  const file = process.env.SUBUSERS_FILE!;
  let store: { organisations: Record<string, { users?: { id?: string }[]; seen?: unknown[] }> } = { organisations: {} };
  try {
    if (existsSync(file)) store = { organisations: {}, ...JSON.parse(readFileSync(file, "utf8")) };
  } catch {
    // An unreadable file holds nothing of this test's.
  }
  for (const org of Object.values(store.organisations)) org.users = (org.users ?? []).filter((u) => u?.id !== SUB_RECORD);
  if (access) {
    const org = (store.organisations[organisation] ??= { users: [], seen: [] });
    org.users = [...(org.users ?? []), { id: SUB_RECORD, kind: "iosense", email: SUB_EMAIL, name: "Rights Tester", iosenseUserId: SUB_ID, masterUserId: MASTER_ID, suspended: false, accessFrom: "custom", access, createdAt: new Date().toISOString(), ...more } as { id: string }];
  }
  writeFileSync(file, JSON.stringify(store));
}
const NOBODY = (baseURL: string) => ({ cookies: [], origins: [{ origin: baseURL, localStorage: [{ name: "bms-loader", value: "off" }] }] });
async function signedIn(browser: Browser, baseURL: string, role: "master" | "sub"): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL, storageState: NOBODY(baseURL), viewport: { width: 1600, height: 1000 } });
  const who = role === "master" ? { userId: MASTER_ID, email: "rights-master@example.com", name: "Rights Master", role, masters: [] } : { userId: SUB_ID, email: SUB_EMAIL, name: "Rights Tester", role, masters: [MASTER_ID] };
  await context.addCookies([
    { name: "iosense_session", value: sessionCookie!, url: baseURL, httpOnly: true },
    { name: "iosense_user", value: signedUser(who), url: baseURL, httpOnly: true },
  ]);
  return context;
}
function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${m.text()} ${m.location().url}`); });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}
const read = async <T,>(request: APIRequestContext, url: string) => {
  const res = await request.get(url, { timeout: 60_000 });
  expect(res.ok(), `${url}: ${res.status()}`).toBe(true);
  return (await res.json()).data as T;
};
const floorsOf = async (request: APIRequestContext) => (await read<{ floors: Floor[] }>(request, "/api/floors")).floors;
const layoutOf = async (request: APIRequestContext, f: Floor) => (await read<{ layout: Floor4Layout }>(request, `/api/floors/${f.id}/layout`)).layout;
const zonesOf = (layout: Floor4Layout) => layout.zones.map((z) => ({ id: z.id, title: z.title, color: z.color, x: z.x, y: z.y, area: z.area }));
async function addFloor(request: APIRequestContext, name: string, number: number, location: string, picture?: Buffer): Promise<Floor> {
  const image = picture ? { name: "design.svg", mimeType: "image/svg+xml", buffer: picture } : { name: "plan.png", mimeType: "image/png", buffer: planPng() };
  const res = await request.post("/api/floors", { multipart: { name, number: String(number), location, image } });
  expect(res.ok(), await res.text()).toBe(true);
  return ((await res.json()).data as { floor: Floor }).floor;
}

let A: Floor;
let B: Floor;
let M: Floor;
let master: BrowserContext;
let sub: BrowserContext;
const mine = (f: Floor) => /^Rights (one|two|three)/.test(f.name) || f.location === "bangalore" || f.location === "mumbai";

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  mkdirSync(path.dirname(process.env.LOCATIONS_FILE!), { recursive: true });
  writeFileSync(process.env.LOCATIONS_FILE!, JSON.stringify({ organisations: {} }));
  give(null);
  master = await signedIn(browser, baseURL!, "master");
  sub = await signedIn(browser, baseURL!, "sub");
  for (const f of (await floorsOf(master.request)).filter(mine)) expect((await master.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  A = await addFloor(master.request, "Rights one", 1, "bangalore");
  B = await addFloor(master.request, "Rights two", 2, "bangalore");
  M = await addFloor(master.request, "Rights three", 1, "mumbai", wideFloor());
  for (const f of [A, B]) expect((await master.request.post(`/api/floors/${f.id}/template`)).ok()).toBe(true);
});
test.afterAll(async () => {
  for (const f of (await floorsOf(master.request)).filter(mine)) expect((await master.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  give(null);
  await sub.close();
  await master.close();
});

/** A floor's page, open and with its values read. */
async function openFloor(page: Page, f: Floor) {
  await page.goto(`/bangalore?floor=${f.id}`);
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toBeVisible({ timeout: 60_000 });
  await expect(root).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
  return root;
}
const EDITS = ["f4-edit", "f4-layout", "f4-design", "f4-plan-edit", "time-settings", "floor-settings"];

const COMBINATIONS: { name: string; grant: string; view: boolean; edit: boolean; remove: boolean }[] = [
  { name: "View", grant: "V", view: true, edit: false, remove: false },
  { name: "View + Edit", grant: "VE", view: true, edit: true, remove: false },
  { name: "View + Delete", grant: "VD", view: true, edit: false, remove: true },
  { name: "View + Edit + Delete", grant: "VED", view: true, edit: true, remove: true },
  // Nothing is edited or deleted unseen: without View the other two open nothing and do nothing.
  { name: "Edit only", grant: "E", view: false, edit: false, remove: false },
  { name: "Delete only", grant: "D", view: false, edit: false, remove: false },
  { name: "nothing", grant: "", view: false, edit: false, remove: false },
];
for (const c of COMBINATIONS)
  test(`${c.name}: the server and the page allow exactly this on the floor, and nothing on the next one`, async () => {
    test.setTimeout(240_000);
    give({ bangalore: floorsOnly({ [A.id]: G(c.grant) }) });
    const api = `/api/floors/${A.id}`;
    const { request } = sub;
    const picker = (await read<{ floors: Record<string, { timePicker: TimePickerSettings }> }>(master.request, "/api/floor-settings")).floors[A.id]?.timePicker;
    const timePicker = picker ?? { defaultPreset: "today", enabled: ["today", "yesterday"], customDays: 7, remember: false };
    const mapping = await read<{ mapping: unknown }>(master.request, `${api}/mapping`);

    // Requests made without the page: a right that was not given is refused, whatever is asked.
    const expects = async (allowed: boolean, what: string, answer: Promise<{ status: () => number }>) => {
      const status = (await answer).status();
      if (allowed) expect([200, 400, 404], `${c.name}: ${what} → ${status}`).toContain(status);
      else expect(status, `${c.name}: ${what}`).toBe(403);
    };
    await expects(c.view, "GET layout", request.get(`${api}/layout`));
    await expects(c.view, "GET mapping", request.get(`${api}/mapping`));
    await expects(c.view, "GET floor", request.get(api));
    await expects(c.edit, "GET options (the editor's lists)", request.get(`${api}/options`, { timeout: 60_000 }));
    await expects(c.edit, "GET detect", request.get(`${api}/detect`));
    await expects(c.edit, "PATCH the name", request.patch(api, { data: { name: A.name } }));
    await expects(c.edit, "PUT mapping", request.put(`${api}/mapping`, { data: { mapping: mapping.mapping ?? mapping } }));
    await expects(c.edit, "PUT equipment (pop-up settings)", request.put(`${api}/equipment`, { data: {} }));
    await expects(c.edit, "PUT elements", request.put(`${api}/elements`, { data: {} }));
    await expects(c.edit, "PUT model", request.put(`${api}/model`, { data: { action: "draft" } }));
    await expects(c.edit, "PUT time picker", request.put(`/api/floor-settings/${A.id}`, { data: { timePicker } }));
    await expects(c.remove, "DELETE a pop-up", request.delete(`${api}/element-popup?element=kpi-consumption`));
    if (!c.remove) {
      await expects(false, "DELETE the picture", request.delete(`${api}/image`));
      await expects(false, "DELETE the design", request.delete(`${api}/design`));
      await expects(false, "DELETE the dashboard", request.delete(`/api/floor-settings/${A.id}/dashboard`));
      await expects(false, "DELETE the floor", request.delete(api));
    }
    // Never a sub-user's, with any of the three: a new floor, a dashboard started again, locations, people and their rights.
    await expects(false, "POST floors", request.post("/api/floors", { multipart: { name: "Rights four", number: "3", location: "bangalore", image: { name: "plan.png", mimeType: "image/png", buffer: planPng() } } }));
    await expects(false, "POST dashboard", request.post(`/api/floor-settings/${A.id}/dashboard`));
    await expects(false, "PUT a location", request.put("/api/locations/bangalore", { data: { name: "Mine" } }));
    await expects(false, "PUT own rights", request.put(`/api/admin/sub-users/${SUB_RECORD}`, { data: { access: { bangalore: { all: G("VED"), floors: {} } } } }));
    // The floor beside it, the other location and the built-in floors.
    for (const url of [`/api/floors/${B.id}/layout`, `/api/floors/${M.id}/layout`, "/api/floor4/layout", "/api/floor5/layout", "/api/dashboard", "/api/ups"]) await expects(false, `GET ${url}`, request.get(url));
    for (const url of [`/api/floors/${B.id}`, `/api/floors/${M.id}`, "/api/floor-settings/5/dashboard", "/api/floor4/image"]) await expects(false, `DELETE ${url}`, request.delete(url));
    expect((await floorsOf(master.request)).filter(mine)).toHaveLength(3);

    const page = await sub.newPage();
    const errors = consoleErrors(page);
    await page.goto("/");
    await expect(page.getByTestId("locations-page")).toHaveAttribute("data-viewer", "sub");
    if (!c.view) {
      // Nothing to see: no location, and the floor's address leads back with the message.
      await expect(page.getByTestId("locations-none")).toBeVisible();
      await page.goto(`/bangalore?floor=${A.id}`);
      await expect(page).toHaveURL(/\/\?denied=1$/);
      await expect(page.getByTestId("locations-denied")).toHaveText(DENIED);
    } else {
      await expect(page.locator('[data-testid^="location-card-"]')).toHaveCount(1);
      await openFloor(page, A);
      // Hidden, not shut: a button without its right is not on the page at all.
      for (const id of EDITS) await expect(page.getByTestId(id), `${c.name}: ${id}`).toHaveCount(c.edit ? 1 : 0);
      await expect(page.getByTestId("dashboard-delete")).toHaveCount(c.remove ? 1 : 0);
      await expect(page.getByTestId("floor-delete")).toHaveCount(c.remove && !c.edit ? 1 : 0);
      await expect(page.getByTestId("floor-add")).toHaveCount(0);
      await expect(page.locator('[data-testid^="floor-tab-"]')).toHaveText([A.name]);
      if (!c.edit) await expect(page.getByRole("button", { name: /\bedit\b/i })).toHaveCount(0);
      if (c.edit) {
        // Floor settings: the name is Edit's, the removal Delete's.
        await page.getByTestId("floor-settings").click();
        await expect(page.getByTestId("floor-settings-name")).toBeVisible();
        await expect(page.getByTestId("floor-settings-remove")).toHaveCount(c.remove ? 1 : 0);
        await page.getByTestId("floor-settings-close").click();
      }
      if (c.remove) {
        await page.getByTestId("dashboard-delete").click();
        await expect(page.getByTestId("dashboard-delete-name")).toHaveText(A.name);
        await page.getByTestId("dashboard-delete-cancel").click();
      }
      // The floor beside it opens nothing: the address leads to their own floor.
      await page.goto(`/bangalore?floor=${B.id}`);
      await expect(page).toHaveURL(new RegExp(`/bangalore\\?floor=${A.id}$`));
    }
    // The pages asked for nothing that the server refuses.
    expect(errors).toEqual([]);
    await page.close();
  });

test("Edit does not delete: a save that leaves an element out is refused by name, and the windows offer no removal of a saved one", async () => {
  test.setTimeout(240_000);
  const api = `/api/floors/${A.id}`;
  const { request } = sub;
  // A pop-up with an area that shows a value, made by the master user.
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200"><rect width="400" height="200" fill="#EAF0FF"/></svg>');
  expect((await master.request.post(`${api}/element-popup?element=kpi-consumption`, { multipart: { file: { name: "a.svg", mimeType: "image/svg+xml", buffer: svg } } })).ok()).toBe(true);
  const area = { id: "pa0000000001", label: "Reading", box: { x: 20, y: 20, w: 120, h: 60 }, operator: { inputs: [{ devID: "BMSINT_H6", sensor: "TEMP" }], operation: "instant" } };
  const made = await master.request.put(`${api}/element-popup`, { data: { element: "kpi-consumption", areas: [area] } });
  expect(made.ok(), await made.text()).toBe(true);

  give({ bangalore: floorsOnly({ [A.id]: G("VE") }) });
  const before = await layoutOf(master.request, A);
  const lists = floor4Custom(before);
  const save = async (url: string, data: object) => {
    const res = await request.put(`${api}/${url}`, { data });
    return { status: res.status(), error: ((await res.json()) as { error?: string }).error ?? "" };
  };
  // Left out of the request: a list's element, a zone, and every one of them.
  const meter = lists.btuMeters[0];
  const dropped = await save("layout", { layout: { ...lists, btuMeters: lists.btuMeters.slice(1) } });
  expect(dropped.status).toBe(403);
  expect(dropped.error).toContain("You do not have permission to delete");
  expect(dropped.error).toContain(`“${meter.label}”`);
  expect((await save("layout", { layout: { ...lists, energyRows: [], btuMeters: [], ahuCsu: [], vrv: [], yoga: [] } })).status).toBe(403);
  expect((await save("plan", { zones: zonesOf(before).slice(1) })).status).toBe(403);
  expect((await save("plan", { zones: [] })).status).toBe(403);
  expect((await save("element-popup", { element: "kpi-consumption", areas: [] })).status).toBe(403);
  expect((await request.delete(`${api}/element-popup?element=kpi-consumption`)).status()).toBe(403);
  expect(await layoutOf(master.request, A)).toEqual(before);
  // Renaming, adding and moving are editing.
  const renamed = await save("layout", { layout: { ...lists, btuMeters: [{ ...meter, label: "Renamed meter" }, ...lists.btuMeters.slice(1), { label: "Added meter" }] } });
  expect(renamed).toEqual({ status: 200, error: "" });
  expect((await save("plan", { zones: zonesOf(before).map((z, i) => (i ? z : { ...z, title: "Renamed zone" })) })).status).toBe(200);
  const now = await layoutOf(request, A);
  expect(now.hvac.meters.map((m) => m.label)).toEqual(["Renamed meter", ...lists.btuMeters.slice(1).map((m) => m.label), "Added meter"]);
  expect(now.zones[0].title).toBe("Renamed zone");

  const page = await sub.newPage();
  const errors = consoleErrors(page);
  await openFloor(page, A);
  // EDIT LAYOUT: no saved row has Remove; a row added in the window has, until it is saved.
  await page.getByTestId("f4-layout").click();
  const panel = page.getByTestId("f4-layout-panel");
  await expect(panel.locator('[data-testid^="f4-layout-item-"]').first()).toBeVisible();
  const removals = panel.locator('[data-testid^="f4-layout-remove-"]');
  await expect(removals).toHaveCount(0);
  await panel.getByTestId("f4-layout-add-btuMeters").click();
  await expect(removals).toHaveCount(1);
  await removals.click();
  await expect(removals).toHaveCount(0);
  await panel.getByTestId("f4-layout-cancel").click();
  await expect(panel).toHaveCount(0);
  // EDIT FLOOR LAYOUT: the zones and the equipment on the plan, the same.
  await page.getByTestId("f4-plan-edit").click();
  await expect(page.locator('[data-testid^="f4-plan-name-"]').first()).toBeVisible();
  await expect(page.locator('[data-testid^="f4-plan-remove-"]')).toHaveCount(0);
  await expect(page.locator('[data-testid^="f4-plan-equip-remove-"]')).toHaveCount(0);
  await expect(page.getByTestId("f4-plan-reset")).toHaveCount(0);
  await page.getByTestId("f4-plan-cancel").click();
  expect(errors).toEqual([]);

  // Given Delete as well, the same requests are done and the same windows offer it.
  give({ bangalore: floorsOnly({ [A.id]: G("VED") }) });
  await openFloor(page, A);
  await page.getByTestId("f4-layout").click();
  await expect(removals.first()).toBeVisible();
  expect(await removals.count()).toBeGreaterThan(3);
  await panel.getByTestId("f4-layout-cancel").click();
  expect((await save("plan", { zones: zonesOf(now).slice(1) })).status).toBe(200);
  expect((await save("layout", { layout: lists })).status).toBe(200);
  expect((await request.delete(`${api}/element-popup?element=kpi-consumption`)).status()).toBe(200);
  const after = await layoutOf(request, A);
  expect(after.zones).toHaveLength(before.zones.length - 1);
  expect(after.hvac.meters.map((m) => m.label)).toEqual(lists.btuMeters.map((m) => m.label));
  expect(errors).toEqual([]);
  await page.close();
});

test("View + Delete: deletes the floor it was given for, edits nothing, and no other floor is touched", async () => {
  test.setTimeout(240_000);
  give({ bangalore: floorsOnly({ [A.id]: G("V"), [B.id]: G("VD") }) });
  const page = await sub.newPage();
  const errors = consoleErrors(page);
  // The floor with View only beside it has no Delete.
  await openFloor(page, A);
  await expect(page.locator('[data-testid^="floor-tab-"]')).toHaveText([A.name, B.name]);
  for (const id of ["dashboard-delete", "floor-delete", ...EDITS]) await expect(page.getByTestId(id), id).toHaveCount(0);
  await openFloor(page, B);
  for (const id of EDITS) await expect(page.getByTestId(id), id).toHaveCount(0);
  expect((await sub.request.patch(`/api/floors/${B.id}`, { data: { name: "Other" } })).status()).toBe(403);
  expect((await sub.request.delete(`/api/floors/${A.id}`)).status()).toBe(403);
  // Delete Floor asks first, and offers no name to change.
  await page.getByTestId("floor-delete").click();
  const panel = page.getByTestId("floor-settings-panel");
  await expect(panel).toContainText(`Remove ${B.name}`);
  await expect(panel.getByTestId("floor-settings-name")).toHaveCount(0);
  await expect(panel.getByTestId("floor-settings-save")).toHaveCount(0);
  await panel.getByTestId("floor-settings-remove-no").click();
  await expect(panel).toHaveCount(0);
  expect((await floorsOf(master.request)).map((f) => f.id)).toContain(B.id);
  await page.getByTestId("floor-delete").click();
  await panel.getByTestId("floor-settings-remove-yes").click();
  await expect(page).toHaveURL(new RegExp(`/bangalore(\\?floor=${A.id})?$`), { timeout: 60_000 });
  await expect(page.locator('[data-testid^="floor-tab-"]')).toHaveText([A.name], { timeout: 30_000 });
  const left = (await floorsOf(master.request)).filter(mine).map((f) => f.id);
  expect(left.sort()).toEqual([A.id, M.id].sort());
  // The page that is left may have asked once more for the floor that is gone (404); it was refused nothing.
  expect(errors.filter((e) => !/404/.test(e))).toEqual([]);
  await page.close();
});

test("a floor or a location that was not given: not named, not opened, not reached by another way of writing its address", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  give({ bangalore: floorsOnly({ [A.id]: G("VED") }) });
  const { request } = sub;
  expect((await floorsOf(request)).map((f) => f.id)).toEqual([A.id]);
  expect(Object.keys((await read<{ floors: Record<string, unknown> }>(request, "/api/floor-settings")).floors).filter((key) => key !== A.id)).toEqual([]);
  for (const url of ["/api/floors", "/api/floor-settings", "/api/locations"]) {
    const text = await (await request.get(url)).text();
    expect(text, url).not.toContain(M.id);
    expect(text, url).not.toContain(M.name);
  }
  // The address of another floor, written so that a check could take it for something else.
  for (const path of [`/api/floors/${A.id}/%2e%2e/${M.id}/layout`, `/api/floors/${A.id}%2f..%2f${M.id}/layout`, `/api//floors/${M.id}/layout`, `/api/floors/${M.id.replace("f", "%66")}/layout`, `/api/floor%34/layout`, `/api/FLOORS/${M.id}/layout`, `/api/floors/${M.id}/layout/`]) {
    const res = await request.get(`${baseURL}${path}`, { maxRedirects: 0 });
    expect([400, 403, 404, 308], `${path} → ${res.status()}`).toContain(res.status());
    expect(await res.text(), path).not.toContain('"layout":{');
  }
  // The same with the right method in another dress.
  for (const headers of [{ "X-HTTP-Method-Override": "DELETE" }, { "X-Middleware-Subrequest": "src/proxy:src/proxy:src/proxy:src/proxy:src/proxy" }] as Record<string, string>[])
    expect((await request.get(`/api/floors/${M.id}/layout`, { headers })).status()).toBe(403);
  // A session that says it is of another organisation is not this person's.
  const other = await browser.newContext({ baseURL, storageState: NOBODY(baseURL!) });
  await other.addCookies([
    { name: "iosense_session", value: JSON.stringify({ ...session, organisation: "0".repeat(24) }), url: baseURL!, httpOnly: true },
    { name: "iosense_user", value: signedUser({ userId: SUB_ID, email: SUB_EMAIL, name: "Rights Tester", role: "sub", masters: [MASTER_ID] }), url: baseURL!, httpOnly: true },
  ]);
  for (const url of [`/api/floors/${A.id}/layout`, "/api/floors"]) expect((await other.request.get(url)).ok(), url).toBe(false);
  await other.close();

  const page = await sub.newPage();
  for (const url of ["/mumbai", `/mumbai?floor=${M.id}`, "/gurgaon", "/gurgaon?floor=4", "/test", "/test?location=mumbai", "/test?location=bangalore", "/ups", "/admin"]) {
    await page.goto(url);
    await expect(page, url).toHaveURL(/\/\?denied=1$/);
  }
  await openFloor(page, A);
  // The box of locations holds their own one only.
  expect(await page.getByTestId("location-select").locator("option").evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))).toEqual(["bangalore"]);
  const html = await page.content();
  for (const text of [M.id, M.name, "Mumbai", "Gurgaon"]) expect(html, text).not.toContain(text);
  await page.close();
});

test("the built-in floors follow the same rights, and Dashboard and 3D View open one by one", async () => {
  test.setTimeout(300_000);
  const page = await sub.newPage();
  const errors = consoleErrors(page);
  const buttons = { five: ["f5-edit", "f5-layout", "f5-plan-edit", "time-settings"], four: ["f4-edit", "f4-layout", "f4-plan-edit", "time-settings"] };
  const open = async (url: string, id: string): Promise<Locator> => {
    await page.goto(url);
    await expect(page.getByTestId(id)).toBeVisible({ timeout: 90_000 });
    return page.getByTestId(id);
  };
  // The open page is left before the rights change: it would be refused its next reading, as it should be.
  const change = async (access: Access) => {
    await page.goto("about:blank");
    give(access);
  };
  // View on the 5th floor, Edit on the 4th.
  await change({ gurgaon: floorsOnly({ "5": G("V"), "4": G("VE") }) });
  await open("/gurgaon", "dashboard");
  for (const id of [...buttons.five, "dashboard-delete"]) await expect(page.getByTestId(id), id).toHaveCount(0);
  await expect(page.locator('[data-testid$="-edit"]')).toHaveCount(0);
  await open("/gurgaon?floor=4", "dashboard-floor4");
  for (const id of buttons.four) await expect(page.getByTestId(id), id).toHaveCount(1);
  await expect(page.getByTestId("dashboard-delete")).toHaveCount(0);
  for (const [url, status] of [["/api/floor5/layout", 403], ["/api/floor5/mapping", 403], ["/api/floor4/layout", 200], ["/api/floor4/options", 200]] as const) expect((await sub.request.get(url, { timeout: 60_000 })).status(), url).toBe(status);
  expect((await sub.request.put("/api/floor5/layout", { data: { layout: {} } })).status()).toBe(403);
  expect((await sub.request.delete("/api/floor5/image")).status()).toBe(403);
  expect((await sub.request.delete("/api/floor4/image")).status()).toBe(403);

  // The other way round: the 5th floor's lists with Edit keep every saved element.
  await change({ gurgaon: floorsOnly({ "5": G("VE"), "4": G("VD") }) });
  await open("/gurgaon", "dashboard");
  for (const id of buttons.five) await expect(page.getByTestId(id), id).toHaveCount(1);
  await expect(page.getByTestId("dashboard-delete")).toHaveCount(0);
  const { lists } = await read<{ lists: Record<string, { id: string; label: string }[]> }>(sub.request, "/api/floor5/layout");
  const [group, items] = Object.entries(lists).find(([, list]) => list.length > 1)!;
  const refused = await sub.request.put("/api/floor5/layout", { data: { layout: { ...lists, [group]: items.slice(1) } } });
  expect(refused.status(), await refused.text()).toBe(403);
  expect((await read<{ lists: typeof lists }>(sub.request, "/api/floor5/layout")).lists).toEqual(lists);
  await page.getByTestId("f5-layout").click();
  await expect(page.locator('[data-testid^="f5-layout-item-"]').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-testid^="f5-layout-remove-"]')).toHaveCount(0);
  await page.getByTestId("f5-layout-cancel").click();
  await open("/gurgaon?floor=4", "dashboard-floor4");
  for (const id of buttons.four) await expect(page.getByTestId(id), id).toHaveCount(0);
  await expect(page.getByTestId("dashboard-delete")).toHaveCount(1);

  // 3D View without Dashboard: the 3D page opens, the dashboards and the UPS pages do not. And the other way round.
  await change({ gurgaon: floorsOnly({ "5": G("V") }, { dashboard: false, threeD: true }) });
  for (const url of ["/gurgaon", "/ups"]) {
    await page.goto(url);
    await expect(page, url).toHaveURL(/\/\?denied=1$/);
  }
  await open("/test", "t3-page");
  await expect(page.locator('[data-testid^="t3-floor-"]')).toHaveCount(1, { timeout: 60_000 });
  await expect(page.getByTestId("t3-floor-5")).toBeVisible();
  await change({ gurgaon: floorsOnly({ "5": G("V") }) });
  await page.goto("/test");
  await expect(page).toHaveURL(/\/\?denied=1$/);
  await page.goto("/ups");
  await expect(page).toHaveURL(/\/ups$/);
  // Neither of the two: nothing of the location, whatever is ticked on its floors.
  await change({ gurgaon: floorsOnly({ "5": G("VED") }, { dashboard: false, threeD: false }) });
  expect((await sub.request.get("/api/dashboard")).status()).toBe(403);
  expect((await sub.request.delete("/api/floor-settings/5/dashboard")).status()).toBe(403);
  await page.goto("/");
  await expect(page.getByTestId("locations-none")).toBeVisible();
  // With its rights, every page above asked for nothing that is refused.
  expect(errors).toEqual([]);
  await page.close();
});

test("the 3D page: what is given for the floor, and Edit 3D model without Delete takes nothing saved away", async () => {
  test.setTimeout(420_000);
  const api = `/api/floors/${M.id}`;
  let model!: FloorModelView;
  await expect.poll(async () => { model = await read<FloorModelView>(master.request, `${api}/model`); return model.state; }, { timeout: 180_000, intervals: [1000] }).not.toBe("reading");
  expect(model.model, "the floor has a published model").toBeTruthy();
  const page = await sub.newPage();
  const errors = consoleErrors(page);
  const open3d = async () => {
    await page.goto("/test?location=mumbai");
    const root = page.getByTestId("t3-page");
    await expect(root).toHaveAttribute("data-location", "mumbai", { timeout: 90_000 });
    await expect(page.getByTestId("t3-floor")).toBeEnabled({ timeout: 30_000 });
    await page.getByTestId("t3-floor").selectOption("1");
    await expect(root).toHaveAttribute("data-floor", "1", { timeout: 60_000 });
    await expect(root).toHaveAttribute("data-moving", "false", { timeout: 60_000 });
    await expect(root).toHaveAttribute("data-model", "v1", { timeout: 60_000 });
  };
  const change = async (access: Access) => {
    await page.goto("about:blank");
    give(access);
  };
  // View: the model, and no editor.
  await change({ mumbai: { all: G("V"), floors: {}, dashboard: false, threeD: true } });
  await open3d();
  await expect(page.getByTestId("t3-edit-model")).toHaveCount(0);
  for (const key of ["draft", "report", "history"]) expect(await read<object>(sub.request, `${api}/model`)).not.toHaveProperty(key);
  expect((await sub.request.put(`${api}/model`, { data: { action: "publish", model: model.model, stamp: model.stamp } })).status()).toBe(403);

  // View + Edit: the editor, with nothing that takes a saved part away.
  await change({ mumbai: { all: G("VE"), floors: {}, dashboard: false, threeD: true } });
  await open3d();
  await page.getByTestId("t3-edit-model").click();
  const editor = page.getByTestId("model-editor");
  await expect(editor).toHaveAttribute("data-busy", "false", { timeout: 30_000 });
  const spot = (x: number, y: number) => page.getByTestId("me-canvas").evaluate((el, [px, py]) => {
    const p = new DOMPoint(px, py).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
    return { x: p.x, y: p.y };
  }, [x, y]);
  const first = model.model!;
  const empty = (() => {
    for (const room of first.rooms) {
      const box = boundsOf(room.outline);
      for (let x = box.x0 + 4; x < box.x1 - 4; x += 3) for (let y = box.y0 + 4; y < box.y1 - 4; y += 3) {
        const free = insidePoints(room.outline, x, y) && ![...first.tables, ...first.seats.map((s) => ({ ...s, w: 14, d: 14 }))].some((t) => Math.abs(t.x - x) < t.w / 2 + 5 && Math.abs(t.y - y) < t.d / 2 + 5) && !first.walls.some((w) => Math.min(w.a[0], w.b[0]) - 6 < x && x < Math.max(w.a[0], w.b[0]) + 6 && Math.min(w.a[1], w.b[1]) - 6 < y && y < Math.max(w.a[1], w.b[1]) + 6);
        if (free) return [x, y] as const;
      }
    }
    throw new Error("No empty place in a room.");
  })();
  const press = async (x: number, y: number) => { const p = await spot(x, y); await page.mouse.click(p.x, p.y); };
  const part = page.getByTestId("me-part");
  await press(...empty);
  await expect(part).toHaveAttribute("data-kind", "room");
  await expect(page.getByTestId("me-remove")).toHaveCount(0);
  await expect(page.getByTestId("me-room-clear")).toHaveCount(0);
  await page.keyboard.press("Delete");
  await page.keyboard.press("Backspace");
  await expect(editor).toHaveAttribute("data-dirty", "false");
  await expect(part).toHaveAttribute("data-kind", "room");
  await page.getByTestId("me-tab-check").click();
  await expect(page.getByTestId("me-picture")).toHaveCount(1);
  await expect(page.getByTestId("me-read")).toHaveCount(0);
  // A part drawn now may be taken back; then one more is drawn and saved.
  const floorBox = boundsOf(first.outline);
  const corner: [number, number] = [floorBox.x0 + (floorBox.x1 - floorBox.x0) * 0.9, floorBox.y0 + (floorBox.y1 - floorBox.y0) * 0.9];
  await page.getByTestId("me-tool-person").click();
  await press(...corner);
  await expect(part).toHaveAttribute("data-kind", "person");
  await page.getByTestId("me-remove").click();
  await press(...corner);
  await expect(part).toHaveAttribute("data-kind", "person");
  await page.getByTestId("me-save").click();
  await expect(editor).toHaveAttribute("data-waiting", "true", { timeout: 30_000 });
  await expect(page.getByTestId("me-remove")).toHaveCount(0);
  await expect(page.getByTestId("me-discard")).toHaveCount(0);
  await page.getByTestId("me-close").click();
  await expect(editor).toHaveCount(0);

  // The same without the page.
  const now = await read<FloorModelView>(sub.request, `${api}/model`);
  const put = async (data: object) => (await sub.request.put(`${api}/model`, { data: { stamp: now.stamp, ...data } })).status();
  expect(await put({ action: "draft", model: { ...now.draft!, rooms: now.draft!.rooms.slice(1) } })).toBe(403);
  expect(await put({ action: "publish", model: { ...now.draft!, walls: [] } })).toBe(403);
  expect(await put({ action: "discard" })).toBe(403);
  expect((await sub.request.post(`${api}/model`)).status()).toBe(403);
  const unchanged = await read<FloorModelView>(sub.request, `${api}/model`);
  expect([unchanged.stamp, unchanged.version]).toEqual([now.stamp, 1]);
  expect(errors).toEqual([]);

  // With Delete as well, the same editor offers the removals.
  await change({ mumbai: { all: G("VED"), floors: {}, dashboard: false, threeD: true } });
  await open3d();
  await page.getByTestId("t3-edit-model").click();
  await expect(editor).toHaveAttribute("data-busy", "false", { timeout: 30_000 });
  await expect(page.getByTestId("me-discard")).toBeVisible();
  await press(...empty);
  await expect(page.getByTestId("me-remove")).toBeVisible();
  await page.getByTestId("me-tab-check").click();
  await expect(page.getByTestId("me-read")).toBeVisible();
  await page.getByTestId("me-discard").click();
  await expect(editor).toHaveAttribute("data-waiting", "false", { timeout: 30_000 });
  expect(errors).toEqual([]);
  await page.close();
});

test("the Admin gives and takes each right by itself; an open page follows without being loaded again", async () => {
  test.setTimeout(420_000);
  give({ bangalore: floorsOnly({ [A.id]: G("VE") }) });
  const view = await sub.newPage();
  await openFloor(view, A);
  await expect(view.getByTestId("f4-edit")).toBeVisible();
  // A mark in the page's own memory: it is lost when the page is loaded again.
  await view.evaluate(() => { (window as unknown as { kept?: string }).kept = "yes"; });
  const kept = () => view.evaluate(() => (window as unknown as { kept?: string }).kept ?? "");
  const can = async (url: string, method: "get" | "delete" = "get") => (await sub.request[method](url)).status();

  const page = await master.newPage();
  const errors = consoleErrors(page);
  await page.goto("/admin?tab=users");
  await expect(page.getByTestId("subuser-choose")).toBeVisible({ timeout: 90_000 });
  await page.getByTestId("subuser-search").fill(SUB_EMAIL);
  await page.getByTestId(`subuser-${SUB_RECORD}`).click();
  const box = (need: string) => page.getByTestId(`access-bangalore-${A.id}-${need}`);
  const state = async () => [await box("view").isChecked(), await box("edit").isChecked(), await box("delete").isChecked()];
  const save = async () => {
    await page.getByTestId("access-save").click();
    await expect(page.getByTestId("access-saved")).toBeVisible();
  };
  const assigned = page.getByTestId("access-assigned-bangalore");
  await expect(assigned).toContainText(`${A.name} – View, Edit`);
  expect(await state()).toEqual([true, true, false]);
  // One tick, one right.
  await box("delete").check();
  expect(await state()).toEqual([true, true, true]);
  await box("edit").uncheck();
  expect(await state()).toEqual([true, false, true]);
  // What is shown as assigned is what is saved, not what is being ticked.
  await expect(assigned).toContainText(`${A.name} – View, Edit`);
  await save();
  await expect(assigned).toContainText(`${A.name} – View, Delete`);

  // The server holds to it at the next request; the open page follows by itself.
  expect(await can(`/api/floors/${A.id}/options`)).toBe(403);
  await expect(view.getByTestId("f4-edit")).toHaveCount(0, { timeout: 45_000 });
  await expect(view.getByTestId("dashboard-delete")).toBeVisible();
  await expect(view.getByTestId("floor-delete")).toBeVisible();
  expect(await kept()).toBe("yes");

  // View taken away: Edit and Delete stay as they are ticked, the table says that they do nothing, and they do nothing.
  await box("edit").check();
  await box("view").uncheck();
  expect(await state()).toEqual([false, true, true]);
  await expect(page.getByTestId(`access-bangalore-${A.id}-idle`)).toHaveText("Edit and Delete work only with View");
  await save();
  await expect(page.getByTestId("access-assigned")).toContainText("No access yet");
  expect(await can(`/api/floors/${A.id}/layout`)).toBe(403);
  expect(await can(`/api/floors/${A.id}`, "delete")).toBe(403);
  await expect(view.getByTestId("dashboard-floor4")).toHaveCount(0, { timeout: 45_000 });

  // Given again, then suspended: everything stops.
  await box("view").check();
  await save();
  await openFloor(view, A);
  for (const id of ["f4-edit", "dashboard-delete"]) await expect(view.getByTestId(id)).toBeVisible();
  await page.getByTestId("subuser-suspend").click();
  await expect(page.getByTestId("subuser-state")).toHaveText("Suspended");
  expect(await can(`/api/floors/${A.id}/layout`)).toBe(403);
  await expect(view.getByTestId("dashboard-floor4")).toHaveCount(0, { timeout: 45_000 });
  await view.close();

  // The Admin keeps everything: every button on every floor, and every change.
  for (const id of ["floor-add", "dashboard-delete", ...EDITS]) {
    if (id === "floor-add") await openFloor(page, A);
    await expect(page.getByTestId(id), id).toHaveCount(1);
  }
  await page.getByTestId("floor-settings").click();
  await expect(page.getByTestId("floor-settings-remove")).toBeVisible();
  await page.getByTestId("floor-settings-close").click();
  const before = await layoutOf(master.request, A);
  const lists = floor4Custom(before);
  expect((await master.request.put(`/api/floors/${A.id}/layout`, { data: { layout: { ...lists, vrv: lists.vrv.slice(1) } } })).status()).toBe(200);
  expect((await master.request.put(`/api/floors/${A.id}/plan`, { data: { zones: zonesOf(before).slice(1) } })).status()).toBe(200);
  expect((await master.request.get("/api/admin/sub-users")).status()).toBe(200);
  expect(errors).toEqual([]);
  await page.close();
});
