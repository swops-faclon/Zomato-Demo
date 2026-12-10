import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

/**
 * The three locations (Gurgaon, Mumbai, Bangalore), the locations page, the one-click setup of a
 * new location, the 3D page of each location, and the Administration page: the master user gives
 * a sub-user View / Edit / Delete for each location and floor, and the server holds the sub-user
 * to it. Everything is saved in files of the tests' own; no reading is compared here.
 */
const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;
const ADMIN_ID = "Aaditya01";
const ADMIN_PASSWORD = `L-${randomBytes(9).toString("base64url")}$1`;
const SUB_LOGIN = `viewer-${randomBytes(3).toString("hex")}@example.com`;
const SUB_PASSWORD = `S-${randomBytes(9).toString("base64url")}$2`;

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

/** Mumbai and Bangalore start and end with no floor, so every run sets them up itself. */
async function clearNewLocations(context: BrowserContext) {
  for (const location of ["mumbai", "bangalore"]) {
    for (const floor of await floorsOf(context.request, location)) {
      expect((await context.request.delete(`/api/floors/${floor.id}`)).ok(), `delete ${floor.id}`).toBeTruthy();
    }
  }
}

test.beforeAll(async ({ browser, baseURL }) => {
  rmSync(process.env.SUBUSERS_FILE!, { force: true });
  const env = { ...process.env, USER_PASSWORD: ADMIN_PASSWORD };
  try {
    execFileSync("node", ["scripts/set-user.mjs", ADMIN_ID, "admin", "Aaditya"], { env, stdio: "pipe" });
  } catch {
    execFileSync("node", ["scripts/set-user.mjs", ADMIN_ID, "admin", "Aaditya", "--update"], { env, stdio: "pipe" });
  }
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
  rmSync(process.env.SUBUSERS_FILE!, { force: true });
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

test("one click sets up Mumbai with one floor and Bangalore with three, each with its own tabs and 3D building", async ({ page, context, baseURL }) => {
  test.setTimeout(240_000);
  const errors = consoleErrors(page);
  await signIn(context, baseURL!);

  await page.goto("/mumbai");
  await expect(page.getByTestId("no-dashboards")).toBeVisible();
  await page.getByTestId("location-setup").click();
  await expect(page.getByTestId("dashboard-floor4")).toBeVisible({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/mumbai\?floor=fl[0-9a-f]+$/);
  await expect(tabs(page)).toHaveText(["Floor 1"]);
  const mumbai = await floorsOf(context.request, "mumbai");
  expect(mumbai.map((f) => f.number)).toEqual([1]);

  await page.goto("/bangalore");
  await page.getByTestId("location-setup").click();
  await expect(page.getByTestId("dashboard-floor4")).toBeVisible({ timeout: 60_000 });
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

test("Administration: only the right password opens it, and a sub-user is held to the access given", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const owner = await browser.newContext({ baseURL });
  await signIn(owner, baseURL!);
  const bangalore = await floorsOf(owner.request, "bangalore");
  const mumbai = await floorsOf(owner.request, "mumbai");
  expect(bangalore.length).toBe(3);
  await owner.close();
  const admin = await browser.newContext({ baseURL, storageState: NOBODY });
  await signIn(admin, baseURL!);
  const page = await admin.newPage();

  // 1, 2. Nobody is signed in: the locations page shows the three cards with nothing saved for them,
  // every data API refuses, and Open dashboards and 3D view both lead to the sign-in, which remembers the view.
  await page.goto("/");
  await expect(page.getByTestId("locations-page")).toHaveAttribute("data-viewer", "open");
  for (const id of ["gurgaon", "mumbai", "bangalore"]) await expect(page.getByTestId(`location-card-${id}`)).toBeVisible();
  await expect(page.getByTestId("locations-total-devices")).toHaveText("--");
  for (const url of ["/api/floors", "/api/locations", "/api/dashboard", "/api/floor4/layout", `/api/floors/${mumbai[0].id}/layout`, "/api/floor-settings"]) {
    expect((await admin.request.get(url)).status(), url).toBe(401);
  }
  await page.getByTestId("location-open-gurgaon").click();
  await expect(page).toHaveURL(/\/signin\?next=%2Fgurgaon$/);
  await expect(page.getByTestId("access-signin-page")).toBeVisible();
  for (const [url, next] of [["/bangalore", "%2Fbangalore"], [`/mumbai?floor=${mumbai[0].id}`, `%2Fmumbai%3Ffloor%3D${mumbai[0].id}`], ["/test", "%2Ftest"], ["/test?location=mumbai", "%2Ftest%3Flocation%3Dmumbai"], ["/ups", "%2Fups"]]) {
    await page.goto(url);
    await expect(page, url).toHaveURL(new RegExp(`/signin\\?next=${next}$`));
    await expect(page.getByTestId("dashboard-floor4")).toHaveCount(0);
    await expect(page.getByTestId("t3-page")).toHaveCount(0);
  }

  // Without a sign-in the Administration page is the sign-in form, and its API gives nothing.
  await page.goto("/admin");
  await expect(page.getByTestId("access-signin-page")).toBeVisible();
  expect((await admin.request.get("/api/admin/sub-users")).status()).toBe(401);
  await page.getByTestId("signin-id").fill(ADMIN_ID);
  await page.getByTestId("signin-password").fill("not-the-password");
  await page.getByTestId("signin-submit").click();
  await expect(page.getByTestId("signin-error")).toBeVisible();
  await expect(page.getByTestId("admin-page")).toHaveCount(0);
  // 3. The master user signs in from the 3D view they asked for, and lands on that very view; the dashboards open too.
  await page.goto("/test?location=bangalore");
  await expect(page).toHaveURL(/\/signin\?next=/);
  await page.getByTestId("signin-id").fill(ADMIN_ID);
  await page.getByTestId("signin-password").fill(ADMIN_PASSWORD);
  await page.getByTestId("signin-submit").click();
  await expect(page).toHaveURL(/\/test\?location=bangalore$/, { timeout: 30_000 });
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-location", "bangalore", { timeout: 90_000 });
  await page.goto("/mumbai");
  await expect(page.getByTestId("dashboard-floor4")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "EDIT FLOOR LAYOUT" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete Dashboard" }).first()).toBeVisible();
  // Signed in already: the sign-in page is not shown again.
  await page.goto("/signin?next=%2Fadmin");
  await expect(page.getByTestId("admin-page")).toBeVisible({ timeout: 30_000 });

  // The master user adds a sub-user with an app account.
  await page.getByTestId("subuser-add").click();
  await page.getByTestId("subuser-kind-app").click();
  await page.getByTestId("subuser-name").fill("Test Viewer");
  await page.getByTestId("subuser-login").fill(SUB_LOGIN);
  await page.getByTestId("subuser-password").fill(SUB_PASSWORD);
  // The eye button shows what is typed and hides it again.
  await expect(page.getByTestId("subuser-password")).toHaveAttribute("type", "password");
  await page.getByTestId("subuser-password-eye").click();
  await expect(page.getByTestId("subuser-password")).toHaveAttribute("type", "text");
  await expect(page.getByTestId("subuser-password")).toHaveValue(SUB_PASSWORD);
  await page.getByTestId("subuser-password-eye").click();
  await expect(page.getByTestId("subuser-password")).toHaveAttribute("type", "password");
  // A password with no upper-case letter, number or special character is refused by the server.
  for (const weak of ["alllowercase1!", "NoNumberHere!", "NoSpecial123"]) {
    const refused = await admin.request.post("/api/admin/sub-users", { data: { kind: "app", name: "Weak", loginId: `weak-${weak.length}@example.com`, password: weak } });
    expect(refused.status(), weak).toBe(400);
  }
  await page.getByTestId("subuser-add-save").click();
  await expect(page.getByTestId("access-table")).toBeVisible();
  // Access: all of Mumbai to view, one floor of Bangalore to edit.
  await page.getByTestId("access-mumbai-all-view").check();
  // Mumbai: the dashboards only, not the 3D view. Bangalore: both.
  await expect(page.getByTestId("access-mumbai-threeD")).toBeChecked();
  await page.getByTestId("access-mumbai-threeD").uncheck();
  await expect(page.getByTestId("access-bangalore-dashboard")).toBeChecked();
  await page.getByTestId(`access-bangalore-${bangalore[0].id}-edit`).check();
  await expect(page.getByTestId(`access-bangalore-${bangalore[0].id}-view`)).toBeChecked();
  await page.getByTestId("access-save").click();
  await expect(page.getByTestId("access-saved")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-access.png`, fullPage: true });
  // No password, and no hash of one, is on the page or in the answer of the API.
  const listed = await (await admin.request.get("/api/admin/sub-users")).text();
  for (const text of [await page.content(), listed]) {
    expect(text).not.toContain(SUB_PASSWORD);
    expect(text).not.toMatch(/"hash"|"salt"/);
  }
  // The login is an e-mail address: a plain name is refused.
  expect((await admin.request.post("/api/admin/sub-users", { data: { kind: "app", name: "Plain", loginId: "plain-name", password: SUB_PASSWORD } })).status()).toBe(400);
  // The same login name is not taken twice, and the first sub-user is not written over.
  const twice = await admin.request.post("/api/admin/sub-users", { data: { kind: "app", name: "Other", loginId: SUB_LOGIN, password: SUB_PASSWORD } });
  expect(twice.status()).toBe(400);
  // The locations tab gives information only: floors and devices, no control to add a floor.
  await page.getByTestId("admin-tab-locations").click();
  await expect(page.getByTestId("admin-locations")).toBeVisible();
  for (const id of ["gurgaon", "mumbai", "bangalore"]) await expect(page.getByTestId(`admin-location-${id}`)).toBeVisible();
  await expect(page.getByTestId("admin-locations").getByRole("button", { name: /add/i })).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-locations.png`, fullPage: true });

  // The sub-user signs in with the app account.
  // 4. The sub-user presses Open on Mumbai, signs in, and lands on Mumbai's dashboards.
  const sub = await browser.newContext({ baseURL, storageState: NOBODY });
  const view = await sub.newPage();
  await view.goto("/");
  await view.getByTestId("location-open-mumbai").click();
  await expect(view).toHaveURL(/\/signin\?next=%2Fmumbai$/);
  await view.getByTestId("signin-tab-sub").click();
  await view.getByTestId("signin-id").fill(SUB_LOGIN);
  await view.getByTestId("signin-password").fill("Wrong-Password-1!");
  await view.getByTestId("signin-submit").click();
  await expect(view.getByTestId("signin-error")).toBeVisible();
  await view.getByTestId("signin-password").fill(SUB_PASSWORD);
  await view.getByTestId("signin-submit").click();
  await expect(view).toHaveURL(/\/mumbai/, { timeout: 30_000 });
  // The tests keep no IOsense session on the server, so the sub-user's browser gets the test session.
  await signIn(sub, baseURL!);
  await view.goto("/");
  await expect(view.getByTestId("viewer-chip")).toContainText("Test Viewer");
  await expect(view.getByTestId("location-card-gurgaon")).toHaveCount(0);
  await expect(view.getByTestId("location-card-mumbai")).toHaveAttribute("data-floors", "1");
  await expect(view.getByTestId("location-card-bangalore")).toHaveAttribute("data-floors", "1");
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
  await expect(view.locator('[data-testid^="t3-floor-"]')).toHaveCount(3);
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
  expect((await sub.request.post("/api/locations/mumbai/setup")).status()).toBe(403);
  expect((await sub.request.post("/api/admin/sub-users", { data: { kind: "app", name: "x", loginId: "x-one@example.com", password: SUB_PASSWORD } })).status()).toBe(403);
  const seen = await floorsOf(sub.request, "bangalore");
  expect(seen.map((f) => f.id)).toEqual([bangalore[0].id]);

  // View only: the floor opens with no button that changes it.
  await view.goto("/mumbai");
  await expect(view.getByTestId("dashboard-floor4")).toBeVisible({ timeout: 60_000 });
  await expect(view.getByRole("button", { name: /^(EDIT|Edit|EDIT LAYOUT|EDIT FLOOR LAYOUT|Delete Dashboard|Floor settings)$/ })).toHaveCount(0);
  // Edit: the edit buttons are there, Delete Dashboard is not.
  await view.goto(`/bangalore?floor=${bangalore[0].id}`);
  await expect(view.getByTestId("dashboard-floor4")).toBeVisible({ timeout: 60_000 });
  await expect(view.getByRole("button", { name: "EDIT FLOOR LAYOUT" })).toBeVisible();
  await expect(view.getByRole("button", { name: "Delete Dashboard" })).toHaveCount(0);
  await expect(tabs(view)).toHaveText([bangalore[0].name]);
  if (SHOTS) await view.screenshot({ path: `${SHOTS}/subuser-bangalore.png`, fullPage: true });

  // 8, 9. The master user takes Bangalore's dashboards away and gives Mumbai's 3D view: both hold at the next request.
  await page.getByTestId("admin-tab-users").click();
  if (!(await page.getByTestId("subuser-suspend").count())) await page.locator('[data-testid^="subuser-su"]').first().click();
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

  // Logout: the master user's session is cleared, and the next view asks for the sign-in again.
  await page.goto("/");
  await page.getByTestId("access-signout").click();
  await expect(page.getByTestId("locations-page")).toHaveAttribute("data-viewer", "open");
  await page.goto("/bangalore");
  await expect(page).toHaveURL(/\/signin\?next=%2Fbangalore$/);
  expect((await admin.request.get("/api/floors")).status()).toBe(401);

  await admin.close();
  await sub.close();
});
