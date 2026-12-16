import { createHmac, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { checkEquipmentTotals } from "./locationTotals";
import { planPng } from "./planPng";

/**
 * The three locations (Gurgaon, Mumbai, Bangalore), the locations page, Add Dashboard on a new
 * location (one floor at a time, with its layout picture), the 3D page of each location, and the Administration page: the master user gives
 * a sub-user View / Edit / Delete for each location and floor, and the server holds the sub-user
 * to it. Everything is saved in files of the tests' own; no reading is compared here.
 */
const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;
// Sign-in is by IOsense SSO only. After an SSO sign-in the server leaves a signed cookie that says
// who IOsense named (api/auth/sso); the tests make the same cookie with the tests' own key.
const MASTER_ID = `e2e${randomBytes(10).toString("hex")}m`;
const SUB_ID = `e2e${randomBytes(10).toString("hex")}s`;
const SUB_EMAIL = `viewer-${randomBytes(3).toString("hex")}@example.com`;
const SUB_RECORD = `su${randomBytes(5).toString("hex")}`;
const organisation = (() => {
  try {
    return (JSON.parse(sessionCookie ?? "{}") as { organisation?: string }).organisation ?? "";
  } catch {
    return "";
  }
})();
function ioUser(data: object): string {
  const body = Buffer.from(JSON.stringify({ ...data, organisation, kind: "iouser", exp: Date.now() + 60 * 60 * 1000 })).toString("base64url");
  return `${body}.${createHmac("sha256", Buffer.from(process.env.ACCESS_SECRET!)).update(body).digest("base64url")}`;
}
const asMaster = (context: BrowserContext, baseURL: string) =>
  context.addCookies([{ name: "iosense_user", value: ioUser({ userId: MASTER_ID, email: "master@example.com", name: "E2E Master", role: "master", masters: [] }), url: baseURL, httpOnly: true }]);
const asSub = (context: BrowserContext, baseURL: string, masters: string[]) =>
  context.addCookies([{ name: "iosense_user", value: ioUser({ userId: SUB_ID, email: SUB_EMAIL, name: "Test Viewer", role: "sub", masters }), url: baseURL, httpOnly: true }]);

const DENIED = "You do not have permission to access this section. Please contact your administrator.";
/** A browser nobody is signed in on (the other tests run as the master user, playwright.config.ts). */
const NOBODY = { cookies: [], origins: [] };

type Floor = { id: string; number: number; name: string; location?: string };

test.describe.configure({ mode: "serial" });
test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");

const signIn = (context: BrowserContext, baseURL: string) =>
  context.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL, httpOnly: true }]);

async function floorsOf(request: APIRequestContext, location: string): Promise<Floor[]> {
  const body = (await (await request.get("/api/floors")).json()) as { data?: { floors: Floor[] } };
  return (body.data?.floors ?? []).filter((f) => (f.location ?? "gurgaon") === location).sort((a, b) => a.number - b.number);
}

/**
 * This test's own sub-user record in the server's sub-users file: taken out, and put in when given. Nothing
 * else in the file is touched, so another test using the same server (subUserManagement.spec.ts) keeps its own.
 */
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

/** Mumbai and Bangalore start and end with no floor, so every run sets them up itself. */
async function clearNewLocations(context: BrowserContext) {
  for (const location of ["mumbai", "bangalore"]) {
    for (const floor of await floorsOf(context.request, location)) {
      expect((await context.request.delete(`/api/floors/${floor.id}`)).ok(), `delete ${floor.id}`).toBeTruthy();
    }
  }
}

test.beforeAll(async ({ browser, baseURL }) => {
  ownSubUser(null);
  const context = await browser.newContext({ baseURL });
  await signIn(context, baseURL!);
  await clearNewLocations(context);
  await context.close();
});

test.afterAll(async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL });
  await signIn(context, baseURL!);
  await clearNewLocations(context);
  await context.close();
  ownSubUser(null);
});

/** The tabs on the screen (the page left behind is kept hidden by the framework, and is not counted). */
const tabs = (page: Page) => page.locator('[data-testid="floor-tabs"]:visible a');

function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test("the locations page lists Gurgaon, Mumbai and Bangalore, and the old floor address still opens", async ({ page, context, baseURL }) => {
  const errors = consoleErrors(page);
  await signIn(context, baseURL!);
  await page.goto("/");
  await expect(page.getByTestId("locations-page")).toBeVisible();
  for (const id of ["gurgaon", "mumbai", "bangalore"]) await expect(page.getByTestId(`location-card-${id}`)).toBeVisible();
  await expect(page.getByTestId("location-card-gurgaon")).toContainText("Gurgaon");
  await expect(page.getByTestId("location-floor-4")).toBeVisible();
  await expect(page.getByTestId("location-floor-5")).toBeVisible();
  await expect(page.getByTestId("location-card-mumbai")).toHaveAttribute("data-floors", "0");
  await expect(page.getByTestId("location-card-bangalore")).toHaveAttribute("data-floors", "0");
  await expect(page.getByTestId("location-open-gurgaon")).toHaveAttribute("href", "/gurgaon");
  await expect(page.getByTestId("location-3d-gurgaon")).toHaveAttribute("href", "/test");
  // A location with no floor yet has no 3D building to open.
  await expect(page.getByTestId("location-3d-mumbai")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/locations-page.png`, fullPage: true });

  // A link saved before the locations came still opens the same floor.
  await page.goto("/?floor=4");
  await expect(page).toHaveURL(/\/gurgaon\?floor=4$/);
  await expect(page.getByTestId("location-select")).toHaveValue("gurgaon");
  // A city that is not a location has no page.
  expect(errors).toEqual([]);
  await page.goto("/pune");
  await expect(page.getByText(/could not be found/i)).toBeVisible();
  await expect(page.getByTestId("location-bar")).toHaveCount(0);
  await expect(page.getByTestId("dashboard")).toHaveCount(0);
});

test("A floor's name is its own within its location: another location can use it again, the same location cannot", async ({ page, context, baseURL }) => {
  test.setTimeout(240_000);
  await signIn(context, baseURL!);
  await clearNewLocations(context);
  const add = (name: string, number: number, location: string) =>
    context.request.post("/api/floors", { multipart: { name, number: String(number), location, image: { name: "plan.png", mimeType: "image/png", buffer: planPng() } } });
  const rename = (id: string, name: string) => context.request.patch(`/api/floors/${id}`, { data: { name } });
  try {
    // "4th Floor" is built in at Gurgaon only: Mumbai and Bangalore can each have one; Gurgaon cannot have a second.
    for (const [number, location] of [[1, "mumbai"], [1, "bangalore"]] as const) {
      const res = await add("4th Floor", number, location);
      expect(res.ok(), await res.text()).toBeTruthy();
    }
    for (const [name, number, location] of [["4th floor", 6, "gurgaon"], ["5TH FLOOR", 6, "gurgaon"], [" 4TH  floor ", 2, "bangalore"]] as const) {
      const res = await add(name, number, location);
      expect(res.status()).toBe(400);
      expect((await res.json()).error).toContain("already");
    }
    // Renaming follows the same rule.
    expect((await add("Cafeteria", 2, "bangalore")).ok()).toBe(true);
    const [first, second] = await floorsOf(context.request, "bangalore");
    expect((await rename(second.id, "4th Floor")).status()).toBe(400);
    expect((await rename(second.id, "5th Floor")).ok()).toBe(true);
    const [mumbai] = await floorsOf(context.request, "mumbai");
    expect((await rename(mumbai.id, "5th Floor")).ok()).toBe(true);
    expect((await floorsOf(context.request, "bangalore")).map((f) => f.name)).toEqual([first.name, "5th Floor"]);

    // Add New Floor: the empty field says what it is, not a floor's name; a name of this location is refused, one of another location is not.
    await page.goto("/bangalore");
    await expect(tabs(page)).toHaveText(["4th Floor", "5th Floor"]);
    await page.getByTestId("floor-add").click();
    await expect(page.getByTestId("floor-add-name")).toHaveAttribute("placeholder", "Floor name");
    await expect(page.getByTestId("floor-add-name")).toHaveValue("");
    await page.getByTestId("floor-add-name").fill("5th floor");
    await page.getByTestId("floor-add-save").click();
    await expect(page.getByTestId("floor-add-error")).toHaveText("There is a floor named “5th floor” already. Give this floor another name.");
    expect((await rename(second.id, "Cafeteria")).ok()).toBe(true);
    await page.reload();
    await page.getByTestId("floor-add").click();
    // "5th Floor" is now a name of Mumbai (and Gurgaon), not of Bangalore: only the picture is missing.
    await page.getByTestId("floor-add-name").fill("5th Floor");
    await page.getByTestId("floor-add-save").click();
    await expect(page.getByTestId("floor-add-error")).toHaveText("Upload the picture of the floor’s layout.");
    await page.getByTestId("floor-add-file").setInputFiles({ name: "plan.png", mimeType: "image/png", buffer: planPng() });
    await page.getByTestId("floor-add-save").click();
    await expect(page.getByTestId("dashboard-floor4")).toHaveAttribute("data-floor-name", "5th Floor", { timeout: 60_000 });
    await expect(tabs(page)).toHaveText(["4th Floor", "Cafeteria", "5th Floor"]);
  } finally {
    await clearNewLocations(context);
  }
});

test("Add Dashboard asks for the floor and its layout and adds that one dashboard only; each location has its own tabs and 3D building", async ({ page, context, baseURL }) => {
  test.setTimeout(240_000);
  const errors = consoleErrors(page);
  await signIn(context, baseURL!);
  const addDashboard = async (location: string, name: string) => {
    await page.goto(`/${location}`);
    await expect(page.getByTestId("no-dashboards")).toBeVisible();
    await page.getByTestId("location-add-dashboard").click();
    // Add New Floor opens: nothing is added before Save.
    await expect(page.getByTestId("floor-add-panel")).toBeVisible();
    expect(await floorsOf(context.request, location)).toEqual([]);
    await page.getByTestId("floor-add-name").fill(name);
    await page.getByTestId("floor-add-save").click();
    await expect(page.getByTestId("floor-add-error")).toHaveText("Upload the picture of the floor’s layout.");
    await page.getByTestId("floor-add-file").setInputFiles({ name: `${location}-layout.png`, mimeType: "image/png", buffer: planPng() });
    await page.getByTestId("floor-add-save").click();
    await expect(page.getByTestId("dashboard-floor4")).toBeVisible({ timeout: 60_000 });
    await expect(page).toHaveURL(new RegExp(`/${location}\\?floor=fl[0-9a-f]+$`));
  };

  await addDashboard("mumbai", "Floor 1");
  await expect(tabs(page)).toHaveText(["Floor 1"]);
  const mumbai = await floorsOf(context.request, "mumbai");
  expect(mumbai.map((f) => f.number)).toEqual([1]);

  // Bangalore's building has three levels: Add Dashboard still adds the one floor that was asked for, not one on every level.
  await addDashboard("bangalore", "Floor 1");
  await expect(tabs(page)).toHaveText(["Floor 1"]);
  expect((await floorsOf(context.request, "bangalore")).map((f) => f.number)).toEqual([1]);
  // The next floors are added one at a time (the + button's window is tested in floors.spec.ts).
  for (const number of [2, 3]) {
    const res = await context.request.post("/api/floors", { multipart: { name: `Floor ${number}`, number: String(number), location: "bangalore", image: { name: "plan.png", mimeType: "image/png", buffer: planPng() } } });
    expect(res.ok(), await res.text()).toBeTruthy();
  }
  await page.reload();
  await expect(tabs(page)).toHaveText(["Floor 1", "Floor 2", "Floor 3"]);
  const bangalore = await floorsOf(context.request, "bangalore");
  expect(bangalore.map((f) => f.number)).toEqual([1, 2, 3]);
  await page.goto("/");
  await expect(page.getByTestId("location-3d-mumbai")).toHaveAttribute("href", "/test?location=mumbai");
  // Nothing was mapped for them: no device or sensor of another floor is used.
  const mapped = (await (await context.request.get(`/api/floors/${bangalore[0].id}/mapping`)).text());
  expect(mapped).not.toMatch(/ZMGBMS/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/locations-bangalore.png`, fullPage: true });

  // The location box goes from one city to another, and each city shows its own floors only.
  await page.goto("/bangalore");
  await expect(tabs(page)).toHaveCount(3);
  await page.getByTestId("location-select").selectOption("mumbai");
  await expect(page).toHaveURL(/\/mumbai/);
  await expect(tabs(page)).toHaveText(["Floor 1"]);

  // The 3D page of a location shows that location's building: its own floors and no other.
  await page.goto("/test?location=bangalore");
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-location", "bangalore", { timeout: 90_000 });
  await expect(page.locator('[data-testid^="t3-floor-"]')).toHaveCount(3);
  await page.goto("/test?location=mumbai");
  await expect(root).toHaveAttribute("data-location", "mumbai", { timeout: 90_000 });
  await expect(page.locator('[data-testid^="t3-floor-"]')).toHaveCount(1);
  if (SHOTS) {
    await page.waitForTimeout(6_000);
    await page.screenshot({ path: `${SHOTS}/locations-3d-mumbai.png` });
  }
  expect(errors).toEqual([]);
});

test("Administration: sign-in is IOsense SSO only, and a sub-user is held to the access the master account gave", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const owner = await browser.newContext({ baseURL });
  await signIn(owner, baseURL!);
  const bangalore = await floorsOf(owner.request, "bangalore");
  const mumbai = await floorsOf(owner.request, "mumbai");
  expect(bangalore.length).toBe(3);
  await owner.close();
  // A sub-user of the master account in IOsense, set up here with no access yet (as "Set up access" leaves one).
  ownSubUser({ id: SUB_RECORD, kind: "iosense", name: "Test Viewer", email: SUB_EMAIL, iosenseUserId: SUB_ID, masterUserId: MASTER_ID, suspended: false, access: {}, createdAt: new Date().toISOString() });
  const admin = await browser.newContext({ baseURL, storageState: NOBODY });
  await signIn(admin, baseURL!);
  const page = await admin.newPage();

  // 1, 2. Nobody is signed in: the browser is sent to the fresh SSO-token sign-in, never the locations page,
  // every data API refuses, and a location asked for directly comes back after the sign-in.
  await page.goto("/");
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByTestId("locations-page")).toHaveCount(0);
  for (const url of ["/api/floors", "/api/locations", "/api/dashboard", "/api/floor4/layout", `/api/floors/${mumbai[0].id}/layout`, "/api/floor-settings"]) {
    expect((await admin.request.get(url)).status(), url).toBe(401);
  }
  await page.goto("/gurgaon");
  await expect(page).toHaveURL(/\/signin\?next=%2Fgurgaon$/);
  await expect(page.getByTestId("sso-signin-page")).toBeVisible();
  // No user ID and no password: the one box is for an IOsense SSO token.
  await expect(page.getByTestId("sso-token")).toBeVisible();
  await expect(page.locator("input:not([type=hidden])")).toHaveCount(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/signin-sso.png`, fullPage: true });
  for (const [url, next] of [["/bangalore", "%2Fbangalore"], [`/mumbai?floor=${mumbai[0].id}`, `%2Fmumbai%3Ffloor%3D${mumbai[0].id}`], ["/test", "%2Ftest"], ["/test?location=mumbai", "%2Ftest%3Flocation%3Dmumbai"], ["/ups", "%2Fups"]]) {
    await page.goto(url);
    await expect(page, url).toHaveURL(new RegExp(`/signin\\?next=${next}$`));
    await expect(page.getByTestId("dashboard-floor4")).toHaveCount(0);
    await expect(page.getByTestId("t3-page")).toHaveCount(0);
  }
  // The password sign-in of sub-users is gone.
  expect((await admin.request.post("/api/access/sub-login", { data: { loginId: SUB_EMAIL, password: "Any-Password-1!" } })).ok()).toBe(false);

  // Without a sign-in the Administration page is the SSO sign-in, and its API gives nothing.
  await page.goto("/admin");
  await expect(page.getByTestId("sso-signin-page")).toBeVisible();
  await expect(page.locator("input[type=password]")).toHaveCount(0);
  expect((await admin.request.get("/api/admin/sub-users")).status()).toBe(401);
  // 3. The IOsense master account, signed in with SSO: the 3D view and the dashboards open.
  await asMaster(admin, baseURL!);
  await page.goto("/test?location=bangalore");
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-location", "bangalore", { timeout: 90_000 });
  await page.goto("/mumbai");
  await expect(page.getByTestId("dashboard-floor4")).toBeVisible({ timeout: 60_000 });
  // A floor added with its layout picture is changed with EDIT DESIGN.
  await expect(page.getByTestId("f4-design")).toHaveText("EDIT DESIGN");
  await expect(page.getByRole("button", { name: "Delete Dashboard" }).first()).toBeVisible();
  // The header's Administration button is a drop-down (its chevron turns when open) with Overview and User management.
  await page.goto("/");
  // The master account's totals: every location and floor.
  const masterTotals = await checkEquipmentTotals(page);
  const adminButton = page.getByTestId("admin-link");
  await expect(adminButton).toHaveAttribute("aria-haspopup", "menu");
  await expect(adminButton).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("admin-chevron")).toBeVisible();
  await expect(page.getByTestId("admin-menu")).toHaveCount(0);
  await adminButton.click();
  await expect(adminButton).toHaveAttribute("aria-expanded", "true");
  const adminMenu = page.getByTestId("admin-menu");
  await expect(adminMenu.getByRole("menuitem")).toHaveText([/Overview/, /User management/]);
  await page.keyboard.press("Escape");
  await expect(adminMenu).toHaveCount(0);
  await expect(adminButton).toBeFocused();
  // The keyboard: ↓ opens it on Overview, ↓ moves to User management; a press outside closes it.
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("admin-menu-overview")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("admin-menu-users")).toBeFocused();
  await page.getByTestId("locations-main").click({ position: { x: 5, y: 5 } });
  await expect(adminMenu).toHaveCount(0);
  // User management opens that tab of the Administration page; Overview the first tab.
  await adminButton.click();
  await page.getByTestId("admin-menu-users").click();
  await expect(page).toHaveURL(/\/admin\?tab=users$/);
  await expect(page.getByTestId("admin-tab-users")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("admin-back").click();
  await page.getByTestId("admin-link").click();
  await page.getByTestId("admin-menu-overview").click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByTestId("admin-tab-overview")).toHaveAttribute("aria-selected", "true");
  // Signed in already: the sign-in page is not shown again.
  await page.goto("/signin?next=%2Fadmin");
  await expect(page.getByTestId("admin-page")).toBeVisible({ timeout: 30_000 });

  // User management: the sub-user set up from IOsense is listed in the Administration configuration; an app account with a password is refused.
  await page.getByTestId("admin-tab-users").click();
  await expect(page.getByTestId("admin-config")).toBeVisible();
  // Nobody is listed until a role is chosen or a search typed: the test's person is found by their e-mail.
  await expect(page.getByTestId("subuser-choose")).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("subuser-search").fill(SUB_EMAIL);
  await page.getByTestId(`subuser-${SUB_RECORD}`).click();
  await expect(page.getByTestId("access-table")).toBeVisible();
  await expect(page.getByTestId("subuser-reset")).toHaveCount(0);
  const app = await admin.request.post("/api/admin/sub-users", { data: { kind: "app", name: "Plain", loginId: "plain@example.com", password: "Strong-Pass-1!" } });
  expect(app.status()).toBe(400);
  expect((await app.json()).error).toContain("IOsense SSO only");
  // Access: all of Mumbai to view, one floor of Bangalore to edit.
  await page.getByTestId("access-mumbai-all-view").check();
  // Mumbai: the dashboards only. The 3D view is given by its own tick, so it is not there by itself. Bangalore: both.
  await expect(page.getByTestId("access-mumbai-dashboard")).toBeChecked();
  await expect(page.getByTestId("access-mumbai-threeD")).not.toBeChecked();
  await expect(page.getByTestId("access-bangalore-dashboard")).toBeChecked();
  await page.getByTestId("access-bangalore-threeD").check();
  // Edit gives Edit only: the table says that it needs View, and View is ticked by the master user.
  await page.getByTestId(`access-bangalore-${bangalore[0].id}-edit`).check();
  await expect(page.getByTestId(`access-bangalore-${bangalore[0].id}-view`)).not.toBeChecked();
  await expect(page.getByTestId(`access-bangalore-${bangalore[0].id}-idle`)).toHaveText("Edit works only with View");
  await page.getByTestId(`access-bangalore-${bangalore[0].id}-view`).check();
  await expect(page.getByTestId(`access-bangalore-${bangalore[0].id}-idle`)).toHaveCount(0);
  await page.getByTestId("access-save").click();
  await expect(page.getByTestId("access-saved")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-access.png`, fullPage: true });
  // The Overview tab gives the locations as information only: floors and devices, no control to add a floor.
  await page.getByTestId("admin-tab-overview").click();
  await expect(page.getByTestId("admin-locations")).toBeVisible();
  for (const id of ["gurgaon", "mumbai", "bangalore"]) await expect(page.getByTestId(`admin-location-${id}`)).toBeVisible();
  // One table: each location is a group of rows, and its floors sit inside its own group.
  await expect(page.getByTestId("admin-locations").locator("table")).toHaveCount(1);
  for (const id of ["gurgaon", "mumbai", "bangalore"]) {
    const floors = Number(await page.getByTestId(`admin-floors-${id}`).textContent());
    await expect(page.getByTestId(`admin-location-${id}`).locator('tr[data-testid^="admin-floor-"]')).toHaveCount(floors);
  }
  await expect(page.getByTestId("admin-locations").getByRole("button", { name: /add/i })).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-locations.png`, fullPage: true });

  // 4. The sub-user signs in with SSO. Only while IOsense names this master account as theirs are they signed in here.
  const sub = await browser.newContext({ baseURL, storageState: NOBODY });
  const view = await sub.newPage();
  await signIn(sub, baseURL!);
  await asSub(sub, baseURL!, []);
  await view.goto("/");
  await expect(view).toHaveURL(/\/signin$/);
  await asSub(sub, baseURL!, [MASTER_ID]);
  await view.goto("/mumbai");
  await expect(view).toHaveURL(/\/mumbai/, { timeout: 30_000 });
  await view.goto("/");
  await expect(view.getByTestId("viewer-chip")).toContainText("Test Viewer");
  await expect(view.getByTestId("location-card-gurgaon")).toHaveCount(0);
  await expect(view.getByTestId("location-card-mumbai")).toHaveAttribute("data-floors", "1");
  await expect(view.getByTestId("location-card-bangalore")).toHaveAttribute("data-floors", "1");
  // The totals are the sub-user's own: only the floors they were given are counted (no Gurgaon card, no Gurgaon equipment).
  const subTotals = await checkEquipmentTotals(view);
  // Gurgaon's floors are not the sub-user's, so their equipment is fewer than the master account's.
  if (masterTotals && subTotals) expect(subTotals.equipment).toBeLessThan(masterTotals.equipment);
  await expect(view.getByTestId("admin-link")).toHaveCount(0);
  // Each view has its own button: Mumbai has no 3D view for this sub-user, Bangalore has both.
  await expect(view.getByTestId("location-open-mumbai")).toBeVisible();
  await expect(view.getByTestId("location-3d-mumbai")).toHaveCount(0);
  await expect(view.getByTestId("location-open-bangalore")).toBeVisible();
  await expect(view.getByTestId("location-3d-bangalore")).toBeVisible();
  if (SHOTS) await view.screenshot({ path: `${SHOTS}/subuser-locations.png`, fullPage: true });

  // 5, 6. A location that was not given, and a 3D view that was not given: the message, and nothing of the page.
  for (const url of ["/gurgaon", "/test?location=mumbai", "/test"]) {
    await view.goto(url);
    await expect(view, url).toHaveURL(/\/\?denied=1$/);
    await expect(view.getByTestId("locations-denied")).toHaveText(DENIED);
    await expect(view.getByTestId("t3-page")).toHaveCount(0);
  }
  await view.goto("/test?location=bangalore");
  await expect(view.getByTestId("t3-page")).toHaveAttribute("data-location", "bangalore", { timeout: 90_000 });
  // Their own floor only: the other two are not listed.
  await expect(view.locator('[data-testid^="t3-floor-"]')).toHaveCount(1);
  // Pages that were not given lead back to the locations page.
  for (const url of ["/gurgaon?floor=4", "/admin", "/ups"]) {
    await view.goto(url);
    await expect(view.getByTestId("dashboard"), url).toHaveCount(0);
    await expect(view.getByTestId("dashboard-floor4"), url).toHaveCount(0);
    await expect(view.getByTestId("admin-page"), url).toHaveCount(0);
  }
  // A floor that was not given opens the floor of that city the sub-user may see, never the one asked for.
  await view.goto(`/bangalore?floor=${bangalore[1].id}`);
  await expect(view).toHaveURL(new RegExp(`/bangalore\\?floor=${bangalore[0].id}$`));
  // The server refuses the same by API, whatever the page shows.
  const get = async (url: string) => (await sub.request.get(url)).status();
  expect(await get("/api/admin/sub-users")).toBe(403);
  expect(await get("/api/floor5/summary")).toBe(403);
  expect(await get("/api/floors/4/layout")).toBe(403);
  expect(((await (await sub.request.get("/api/floor5/summary")).json()) as { error: string }).error).toBe(DENIED);
  expect(await get(`/api/floors/${bangalore[1].id}/layout`)).toBe(403);
  expect(await get(`/api/floors/${bangalore[0].id}/layout`)).toBe(200);
  expect(await get(`/api/floors/${mumbai[0].id}/layout`)).toBe(200);
  expect((await sub.request.delete(`/api/floors/${bangalore[0].id}`)).status()).toBe(403);
  expect((await sub.request.delete(`/api/floors/${mumbai[0].id}`)).status()).toBe(403);
  expect((await sub.request.post("/api/floors", { multipart: { name: "Floor 2", number: "2", location: "bangalore", image: { name: "plan.png", mimeType: "image/png", buffer: planPng() } } })).status()).toBe(403);
  expect((await sub.request.post("/api/admin/iosense-sub-users", { data: { userId: SUB_ID } })).status()).toBe(403);
  const seen = await floorsOf(sub.request, "bangalore");
  expect(seen.map((f) => f.id)).toEqual([bangalore[0].id]);

  // View only: the floor opens with no button that changes it.
  await view.goto("/mumbai");
  await expect(view.getByTestId("dashboard-floor4")).toBeVisible({ timeout: 60_000 });
  await expect(view.getByRole("button", { name: /^(EDIT|Edit|EDIT LAYOUT|EDIT FLOOR LAYOUT|EDIT DESIGN|UPLOAD DESIGN|Delete Dashboard|Floor settings)$/ })).toHaveCount(0);
  // Edit: the edit buttons are there, Delete Dashboard is not.
  await view.goto(`/bangalore?floor=${bangalore[0].id}`);
  await expect(view.getByTestId("dashboard-floor4")).toBeVisible({ timeout: 60_000 });
  await expect(view.getByTestId("f4-design")).toHaveText("EDIT DESIGN");
  await expect(view.getByRole("button", { name: "Delete Dashboard" })).toHaveCount(0);
  await expect(tabs(view)).toHaveText([bangalore[0].name]);
  if (SHOTS) await view.screenshot({ path: `${SHOTS}/subuser-bangalore.png`, fullPage: true });

  // 8, 9. The master user takes Bangalore's dashboards away and gives Mumbai's 3D view: both hold at the next request.
  await page.getByTestId("admin-tab-users").click();
  // The test's own person, found by their e-mail.
  await page.getByTestId("subuser-search").fill(SUB_EMAIL);
  await page.getByTestId(`subuser-${SUB_RECORD}`).click();
  await page.getByTestId("access-bangalore-dashboard").uncheck();
  await page.getByTestId("access-mumbai-threeD").check();
  await page.getByTestId("access-save").click();
  await expect(page.getByTestId("access-saved")).toBeVisible();
  await view.goto(`/bangalore?floor=${bangalore[0].id}`);
  await expect(view).toHaveURL(/\/\?denied=1$/);
  await expect(view.getByTestId("locations-denied")).toHaveText(DENIED);
  await expect(view.getByTestId("location-open-bangalore")).toHaveCount(0);
  await view.goto("/test?location=mumbai");
  await expect(view.getByTestId("t3-page")).toHaveAttribute("data-location", "mumbai", { timeout: 90_000 });
  // Taking the last floor of Bangalore away closes its data at once, whatever the browser still shows.
  await page.getByTestId(`access-bangalore-${bangalore[0].id}-view`).uncheck();
  await page.getByTestId("access-save").click();
  await expect(page.getByTestId("access-saved")).toBeVisible();
  expect(await get(`/api/floors/${bangalore[0].id}/layout`)).toBe(403);

  // Suspended by the master user: nothing more is given.
  await page.getByTestId("subuser-suspend").click();
  await expect.poll(async () => get("/api/floors"), { timeout: 15_000 }).toBe(403);
  await view.goto("/mumbai");
  await expect(view.getByTestId("dashboard-floor4")).toHaveCount(0);

  // Sign out: who the browser signed in as with SSO is cleared, and the next view asks for the sign-in again.
  await page.goto("/");
  await page.getByTestId("access-signout").click();
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByTestId("sso-token")).toBeVisible();
  await page.goto("/bangalore");
  await expect(page).toHaveURL(/\/signin\?next=%2Fbangalore$/);
  expect((await admin.request.get("/api/floors")).status()).toBe(401);

  await admin.close();
  await sub.close();
});
