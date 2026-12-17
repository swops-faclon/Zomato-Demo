import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import type { Access, LocationAccess } from "../security/grants";
import { planPng } from "./planPng";

/**
 * Delete location (2026-12-17): in the edit window of every location, with a question that names what goes with it.
 * The location goes with its floors, pictures and the access given to it; every other location, and every other
 * organisation, stays as it is. Everything is saved in the tests' own files (playwright.config.ts), which are put back
 * as they were. Nothing is recorded: no screenshot and no video.
 */
const sessionCookie = process.env.E2E_SESSION_COOKIE;
test.describe.configure({ mode: "serial" });
test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");

const organisation = (() => {
  try {
    return (JSON.parse(sessionCookie ?? "{}") as { organisation?: string }).organisation ?? "";
  } catch {
    return "";
  }
})();
const OTHER = "e2e-another-organisation";
const LOCATIONS = process.env.LOCATIONS_FILE!;
const FILES = ["LOCATIONS_FILE", "FLOORS_FILE", "FLOOR_SETTINGS_FILE", "FLOOR4_LAYOUT_FILE", "FLOOR4_MAPPING_FILE", "FLOOR4_EQUIPMENT_FILE", "FLOOR5_MAPPING_FILE", "FLOOR_ELEMENTS_FILE", "SUBUSERS_FILE", "SECURITY_MODE_FILE"].map((name) => process.env[name]!);
const before = new Map<string, string | null>();

type Orgs<T> = { organisations: Record<string, T> };
const saved = <T,>(file: string): Record<string, T> => (existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Orgs<T>).organisations : {});
const save = (file: string, organisations: object) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ organisations }));
};
/** What another organisation has saved: the same addresses, its own names. Nothing here may change it. */
const others = [{ id: "mumbai", name: "Another Mumbai", storeys: 2 }, { id: "gurgaon", name: "Another Gurgaon", storeys: 7 }];

/* The tests' own people, signed in with the tests' own key. */
const MASTER_ID = `e2e${randomBytes(10).toString("hex")}m`;
const SUB_ID = `e2e${randomBytes(10).toString("hex")}s`;
const SUB_EMAIL = `delete-${randomBytes(3).toString("hex")}@example.com`;
const signedUser = (data: object) => {
  const body = Buffer.from(JSON.stringify({ ...data, organisation, kind: "iouser", exp: Date.now() + 2 * 60 * 60 * 1000 })).toString("base64url");
  return `${body}.${createHmac("sha256", Buffer.from(process.env.ACCESS_SECRET!)).update(body).digest("base64url")}`;
};
const place = (letters: string): LocationAccess => ({ all: { view: letters.includes("V"), edit: letters.includes("E"), delete: letters.includes("D") }, floors: {}, dashboard: true, threeD: true });
const person = (id: string, access: Access, more: object = {}) => ({ id, kind: "iosense", name: "Delete Tester", email: `${id}@example.com`, iosenseUserId: id, masterUserId: MASTER_ID, suspended: false, access, createdAt: new Date().toISOString(), ...more });
type People = { users: { id: string; access: Access; accessFrom?: string }[]; roleAccess?: Record<string, { name: string; access: Access }> };

function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${m.text()} ${m.location().url}`); });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}
const pathOf = (page: Page) => new URL(page.url()).pathname;
const listed = async (context: BrowserContext) => ((await (await context.request.get("/api/locations")).json()) as { data: { locations: { id: string; floors: { key: string }[] }[] } }).data.locations;
async function addFloor(context: BrowserContext, name: string, number: number, location: string) {
  const res = await context.request.post("/api/floors", { multipart: { name, number: String(number), location, image: { name: "plan.png", mimeType: "image/png", buffer: planPng() } }, timeout: 120_000 });
  expect(res.ok(), await res.text()).toBe(true);
  return ((await res.json()) as { data: { floor: { id: string } } }).data.floor.id;
}

test.beforeAll(() => {
  for (const file of FILES) before.set(file, existsSync(file) ? readFileSync(file, "utf8") : null);
});
test.afterAll(() => {
  for (const [file, text] of before) {
    if (text === null) rmSync(file, { force: true });
    else writeFileSync(file, text);
  }
});
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // Deleting must never reach a real list: the server has to show a name written only in the tests' own file.
  const marker = `Mumbai ${randomBytes(3).toString("hex")}`;
  save(LOCATIONS, { [organisation]: [{ id: "mumbai", name: marker, storeys: 1 }] });
  const read = JSON.stringify(await (await context.request.get("/api/locations")).json());
  save(LOCATIONS, { [OTHER]: others });
  test.skip(!read.includes(marker), "The server does not read the tests' own files: start it with the tests' environment.");
});

test("Delete location asks first, names what goes, and takes that location away with its floors, pictures and access", async ({ page, context }) => {
  test.setTimeout(240_000);
  const errors = consoleErrors(page);
  const tag = randomBytes(3).toString("hex");
  const name = `E2E Delete ${tag}`;
  const id = `e2e-delete-${tag}`;
  const add = () => context.request.post("/api/locations", { multipart: { name, storeys: "4", image: { name: "a.png", mimeType: "image/png", buffer: planPng() } } });
  expect((await add()).ok()).toBe(true);
  const floor = await addFloor(context, "Ground", 1, id);
  const second = await addFloor(context, "Canteen", 3, id);
  const kept = await addFloor(context, `Stays ${tag}`, 1, "mumbai");
  const layouts = () => Object.keys(saved(process.env.FLOOR4_LAYOUT_FILE!));
  expect(readFileSync(process.env.FLOORS_FILE!, "utf8")).toContain(floor);
  expect(layouts().filter((key) => key.includes(floor) || key.includes(second) || key.includes(kept))).toHaveLength(3);
  const pictures = path.join(path.dirname(LOCATIONS), "location-images");
  const picture = saved<{ id: string; image?: { file: string } }[]>(LOCATIONS)[organisation].find((l) => l.id === id)!.image!.file;
  expect(readdirSync(pictures)).toContain(picture);
  // Own ticks on this location only, saved before "role or own" was written down; own ticks on two; a role's.
  const people = saved<People>(process.env.SUBUSERS_FILE!);
  save(process.env.SUBUSERS_FILE!, { ...people, [organisation]: { ...people[organisation], seen: [], users: [person("su00000000a1", { [id]: place("V") }), person("su00000000a2", { [id]: place("VED"), mumbai: place("VE") }, { accessFrom: "custom" })], roleAccess: { r1: { name: "Operator", access: { [id]: place("VD"), gurgaon: place("V") } } } } });

  await page.goto("/");
  const at = (testid: string) => page.getByTestId(testid);
  await expect(at(`location-card-${id}`)).toBeVisible({ timeout: 60_000 });
  // Every location has it, in its edit window; a new location that is being added has not.
  for (const one of ["gurgaon", "mumbai", "bangalore", id]) {
    await at(`location-edit-${one}`).click();
    await expect(at("location-form-delete")).toHaveText("Delete location");
    await expect(at("location-form-save")).toBeVisible();
    await at("location-form-close").click();
    await expect(at("location-form")).toHaveCount(0);
  }
  await at("location-add").click();
  await expect(at("location-form-save")).toBeVisible();
  await expect(at("location-form-delete")).toHaveCount(0);
  await at("location-form-close").click();

  // On a phone the button has a line of its own, under Cancel and Save, inside the window.
  await page.setViewportSize({ width: 390, height: 844 });
  await at(`location-edit-${id}`).click();
  const [button, saveButton, form] = await Promise.all(["location-form-delete", "location-form-save", "location-form"].map(async (one) => (await at(one).boundingBox())!));
  expect(button.y).toBeGreaterThanOrEqual(saveButton.y + saveButton.height);
  expect(button.width).toBeGreaterThan(form.width * 0.8);
  expect(button.y + button.height).toBeLessThan(form.y + form.height);
  await at("location-form-close").click();
  await page.setViewportSize({ width: 1280, height: 800 });

  // The question: the location and its floors by name. It starts on Cancel; a press beside it does nothing.
  await at(`location-edit-${id}`).click();
  await at("location-form-delete").click();
  const question = at("location-delete-panel");
  await expect(at("location-delete-name")).toHaveText(name);
  await expect(at("location-delete-floors")).toContainText("Its 2 floors with a dashboard are deleted with it: Canteen, Ground.");
  await expect(at("location-delete-built-in")).toHaveCount(0);
  await expect(question).toContainText("This cannot be undone.");
  await expect(at("location-delete-cancel")).toBeFocused();
  await page.mouse.click(4, 4);
  await expect(question).toBeVisible();
  // Escape, Back and Cancel close the question only; nothing is deleted.
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await expect(at("location-form")).toBeVisible();
  await at("location-form-delete").click();
  await at("location-delete-cancel").click();
  await expect(question).toHaveCount(0);
  expect((await listed(context)).map((l) => l.id)).toContain(id);

  // A refusal of the server is said in the question, and everything stays.
  await page.route(`**/api/locations/${id}`, (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ success: false, error: "The location could not be deleted completely. Try again." }) }));
  await at("location-form-delete").click();
  await at("location-delete-confirm").click();
  await expect(at("location-delete-error")).toHaveText("The location could not be deleted completely. Try again.");
  await page.unroute(`**/api/locations/${id}`);
  expect(errors.splice(0).every((e) => /status of 500/.test(e))).toBe(true);

  // Confirmed: the card goes, the others stay.
  await at("location-delete-confirm").click();
  await expect(at("location-form")).toHaveCount(0);
  await expect(at(`location-card-${id}`)).toHaveCount(0);
  for (const one of ["gurgaon", "mumbai", "bangalore"]) await expect(at(`location-card-${one}`)).toBeVisible();
  const left = await listed(context);
  expect(left.map((l) => l.id)).toEqual(["gurgaon", "mumbai", "bangalore"]);
  expect(left[1].floors.map((f) => f.key)).toContain(kept);

  // On the server: its floors, their layouts, its picture and the access to it are gone, and nothing else.
  expect(readFileSync(process.env.FLOORS_FILE!, "utf8")).not.toContain(floor);
  expect(readFileSync(process.env.FLOORS_FILE!, "utf8")).toContain(kept);
  expect(layouts().filter((key) => key.includes(floor) || key.includes(second))).toEqual([]);
  expect(layouts().some((key) => key.includes(kept))).toBe(true);
  expect(readdirSync(pictures)).not.toContain(picture);
  expect(saved(LOCATIONS)[OTHER]).toEqual(others);
  const now = saved<People>(process.env.SUBUSERS_FILE!)[organisation];
  // (Nobody's empty own access turns into the access of their role.)
  expect(now.users.map((u) => [u.accessFrom, Object.keys(u.access)])).toEqual([["custom", []], ["custom", ["mumbai"]]]);
  expect(now.users[1].access.mumbai).toEqual(place("VE"));
  expect(now.roleAccess!.r1).toEqual({ name: "Operator", access: { gurgaon: place("V") } });

  // Its addresses lead to the locations there are; a second deletion finds nothing.
  for (const address of [`/${id}`, `/${id}?floor=${floor}`, `/test?location=${id}`]) {
    await page.goto(address);
    await expect(at("locations-page"), address).toBeVisible({ timeout: 60_000 });
    expect(pathOf(page), address).toBe("/");
  }
  expect((await context.request.delete(`/api/locations/${id}`)).status()).toBe(404);
  // An address that never was a location still says so.
  await page.goto(`/never-${tag}`);
  await expect(page.getByText(/could not be found/i)).toBeVisible();
  await page.goto("/");
  expect(errors.splice(0).filter((e) => !/status of 404.*never-/.test(e))).toEqual([]);

  // The same name again is a new location: no floor, no access of before, also when it was saved again in between.
  const mid = saved<People>(process.env.SUBUSERS_FILE!);
  mid[organisation].users[1].access[id] = place("VED");
  save(process.env.SUBUSERS_FILE!, mid);
  expect((await add()).ok()).toBe(true);
  expect((await listed(context)).find((l) => l.id === id)!.floors).toEqual([]);
  expect(Object.keys(saved<People>(process.env.SUBUSERS_FILE!)[organisation].users[1].access)).toEqual(["mumbai"]);
  expect((await context.request.delete(`/api/locations/${id}`)).status()).toBe(200);
  expect((await context.request.delete(`/api/floors/${kept}`)).ok()).toBe(true);
  expect(errors).toEqual([]);
});

test("Gurgaon, Mumbai and Bangalore can be deleted too; the page stays usable with no location left", async ({ page, context, browser, baseURL }) => {
  test.setTimeout(300_000);
  const errors = consoleErrors(page);
  const at = (testid: string) => page.getByTestId(testid);
  await page.goto("/");
  await expect(at("location-card-gurgaon")).toBeVisible({ timeout: 60_000 });
  for (const id of ["mumbai", "gurgaon", "bangalore"]) {
    await at(`location-edit-${id}`).click();
    await at("location-form-delete").click();
    if (id === "gurgaon") {
      await expect(at("location-delete-floors")).toContainText("5th Floor, 4th Floor");
      await expect(at("location-delete-built-in")).toContainText("A new location cannot bring them back");
    } else await expect(at("location-delete-built-in")).toHaveCount(0);
    await at("location-delete-confirm").click();
    await expect(at(`location-card-${id}`)).toHaveCount(0);
  }
  await expect(at("locations-empty")).toHaveText("There is no location. Add one with Add location.");
  await expect(at("locations-portfolio")).toHaveCount(0);
  expect(await listed(context)).toEqual([]);
  expect(saved(LOCATIONS)[OTHER]).toEqual(others);
  // No page of Gurgaon is left: its floors, its UPS pages and its 3D view lead here. Administration opens.
  for (const address of ["/gurgaon", "/gurgaon?floor=4", "/?floor=4", "/ups", "/test", "/mumbai"]) {
    await page.goto(address);
    await expect(at("locations-empty"), address).toBeVisible({ timeout: 60_000 });
    expect(pathOf(page), address).toBe("/");
  }
  await page.goto("/admin");
  await expect(at("admin-tab-users").filter({ visible: true })).toBeVisible({ timeout: 60_000 });

  // Security Mode ON: reception is the one page there is, and it still opens (no page leads to the other for ever).
  const mode = process.env.SECURITY_MODE_FILE!;
  const was = existsSync(mode) ? readFileSync(mode, "utf8") : null;
  const guest = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  try {
    writeFileSync(mode, JSON.stringify({ enabled: true }));
    await guest.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
    const visitor = await guest.newPage();
    const res = await visitor.goto("/");
    expect(res!.status()).toBe(200);
    expect(pathOf(visitor)).toBe("/test");
    await expect(visitor.locator("canvas").first()).toBeVisible({ timeout: 90_000 });
  } finally {
    if (was === null) rmSync(mode, { force: true });
    else writeFileSync(mode, was);
    await guest.close();
  }

  // Added again: Mumbai gets its address back; Gurgaon is a new building of its own, with every level free.
  await page.goto("/");
  for (const [name, storeys, id] of [["Mumbai", "2", "mumbai"], ["Gurgaon", "6", "gurgaon-2"]]) {
    await at("location-add").click();
    await at("location-form-name").fill(name);
    await at("location-form-storeys").fill(storeys);
    await at("location-form-save").click();
    await expect(at("location-form")).toHaveCount(0);
    await expect(at(`location-card-${id}`)).toHaveAttribute("data-floors", "0");
  }
  const floor = await addFloor(context, "4th Floor", 4, "gurgaon-2");
  await page.goto(`/gurgaon-2?floor=${floor}`);
  await expect(at("dashboard-floor4")).toBeVisible({ timeout: 60_000 });
  await expect(at("location-bar")).toHaveAttribute("data-location", "gurgaon-2");
  // (Away from the floor's page first: an open one would ask for the values of the floor that goes.)
  await page.goto("/");
  await expect(at("location-card-gurgaon-2")).toHaveAttribute("data-floors", "1");
  expect((await context.request.delete("/api/locations/gurgaon-2")).status()).toBe(200);
  expect(readFileSync(process.env.FLOORS_FILE!, "utf8")).not.toContain(floor);
  expect(errors).toEqual([]);
});

test("only the master user deletes a location: a sub-user with every right on it has no button, and the server refuses", async ({ browser, baseURL, context }) => {
  test.setTimeout(120_000);
  const nobody = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const sub = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  try {
    await nobody.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
    expect((await nobody.request.delete("/api/locations/mumbai")).status()).toBe(401);

    const people = saved<People>(process.env.SUBUSERS_FILE!);
    save(process.env.SUBUSERS_FILE!, { ...people, [organisation]: { ...people[organisation], seen: [], users: [person("su00000000a3", { mumbai: place("VED"), gurgaon: place("VED") }, { accessFrom: "custom", email: SUB_EMAIL, iosenseUserId: SUB_ID })] } });
    await sub.addCookies([
      { name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true },
      { name: "iosense_user", value: signedUser({ userId: SUB_ID, email: SUB_EMAIL, name: "Delete Tester", role: "sub", masters: [MASTER_ID] }), url: baseURL!, httpOnly: true },
    ]);
    const page = await sub.newPage();
    await page.goto("/");
    await expect(page.getByTestId("location-card-mumbai")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("location-edit-mumbai")).toHaveCount(0);
    for (const id of ["mumbai", "gurgaon", "not-a-location"]) expect((await sub.request.delete(`/api/locations/${id}`)).status(), id).toBe(403);
    // Asked by another site's page: refused, also with the master user's cookies.
    expect((await context.request.delete("/api/locations/mumbai", { headers: { origin: "https://example.com", "sec-fetch-site": "cross-site" } })).status()).toBe(403);
    expect((await listed(context)).map((l) => l.id)).toEqual(["gurgaon", "mumbai", "bangalore"]);
  } finally {
    await nobody.close();
    await sub.close();
  }
});
