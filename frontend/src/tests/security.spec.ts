import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// Security Mode, both states, and the reception on Floor 1. The setting is one file on the server;
// these tests use a file of their own (SECURITY_MODE_FILE, set in playwright.config.ts).
// The signed-in tests read the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;
const FILE = process.env.SECURITY_MODE_FILE!;
const RESTRICTED = "Floor monitoring access is currently restricted. Please contact the administrator.";
const DATA_APIS = ["/api/dashboard", "/api/ups?unit=ups-1", "/api/zone-trend?zone=A", "/api/energy-trend", "/api/ahu-trend", "/api/yoga-off-history", "/api/iosense/any", "/api/iosense/any.thing"];

const setMode = (enabled: boolean) => writeFileSync(FILE, JSON.stringify({ enabled }));

test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000 });
// The Admin account of the tests: the User ID of the real one, with a password made for this run only.
const ADMIN_ID = "Aaditya01";
const ADMIN_PASSWORD = `T-${randomBytes(9).toString("base64url")}$1`;
// The Employer account of the tests: the name and badge number of the real one, with its own password.
const EMPLOYER_PASSWORD = `E-${randomBytes(9).toString("base64url")}$2`;

test.beforeAll(() => {
  setMode(false);
  rmSync(process.env.USERS_FILE!, { force: true });
  rmSync(process.env.VISITORS_FILE!, { force: true });
  execFileSync("node", ["scripts/set-user.mjs", ADMIN_ID, "admin", "Aaditya"], { env: { ...process.env, USER_PASSWORD: ADMIN_PASSWORD } });
  execFileSync("node", ["scripts/set-user.mjs", "--badge", "501", "employer", "Shivam"], { env: { ...process.env, USER_PASSWORD: EMPLOYER_PASSWORD } });
});
test.afterAll(() => setMode(false));

async function signIn(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL, httpOnly: true }]);
}

/** With Security Mode OFF a dashboard or a 3D view opens for a signed-in person only: here the master user (playwright.config.ts). */
async function signInMaster(page: Page, baseURL: string) {
  await signIn(page, baseURL);
  await page.context().addCookies([{ name: "bms_access", value: process.env.E2E_MASTER_COOKIE!, url: baseURL, httpOnly: true }]);
}

async function openFloor(page: Page, n: number) {
  await page.getByTestId(`t3-floor-${n}`).click();
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-floor", String(n));
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
}

test("OFF: the display says so and cannot be changed, Login is disabled with its hover text, and every floor opens", async ({ page, baseURL, request }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  setMode(false);
  expect((await (await request.get("/api/security-mode")).json()).enabled).toBe(false);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signInMaster(page, baseURL!);
  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-security", "off");
  await expect(root).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await expect(page.getByTestId("t3-canvas").locator("canvas")).toBeVisible({ timeout: 30_000 });

  // The display: OFF, and a click or a key changes nothing, on the page or on the server.
  const sec = page.getByTestId("t3-security");
  await expect(sec).toHaveAttribute("data-state", "off");
  await expect(sec).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("t3-security-text")).toHaveText("OFF – Security Mode Disabled");
  await sec.click({ force: true });
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await expect(sec).toHaveAttribute("data-state", "off");
  expect((await (await request.get("/api/security-mode")).json()).enabled).toBe(false);
  // No request can write the setting.
  for (const method of ["post", "put", "patch", "delete"] as const) {
    expect((await request[method]("/api/security-mode", { data: { enabled: true } })).status()).toBe(405);
  }
  expect((await (await request.get("/api/security-mode")).json()).enabled).toBe(false);

  // Login: disabled, with the hover text, and a press starts nothing.
  const login = page.getByTestId("t3-login");
  await expect(login).toBeDisabled();
  await expect(page.getByTestId("t3-login-tip")).toBeHidden();
  await page.getByTestId("t3-login-wrap").hover({ timeout: 40_000 });
  await expect(page.getByTestId("t3-login-tip")).toBeVisible();
  await expect(page.getByTestId("t3-login-tip")).toHaveText("Please contact admin to enable the Security Mode.");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/security-off-overview.png` });
  await login.dispatchEvent("click");
  await page.getByTestId("t3-login-wrap").click({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/test$/);
  await page.mouse.move(600, 600);

  // Floor 1: the reception, reached with the usual move of the camera.
  await expect(page.getByTestId("t3-floor-1")).toContainText("Reception");
  await openFloor(page, 1);
  await expect(page.getByTestId("t3-banner")).toContainText("FLOOR 1 – RECEPTION");
  await expect(page.getByTestId("t3-restricted")).toHaveCount(0);
  await expect(page.locator(".t3-tag", { hasText: "Reception Desk" })).toBeVisible();
  await expect(page.locator(".t3-tag", { hasText: "Security Desk" })).toBeVisible();
  await expect(page.locator(".t3-tag", { hasText: "Visitor Waiting Area" }).first()).toBeVisible();
  await page.waitForTimeout(2500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor1-reception.png` });
  await page.getByTestId("t3-overview").click();
  await expect(root).toHaveAttribute("data-floor", "overview");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 20_000 });

  // Floors 2 to 9 open as before: Floor 5 with its monitoring, Floor 4 with its layout, the others under development.
  for (const n of [2, 3, 6, 7, 8, 9]) {
    await page.getByTestId("t3-floor").selectOption(String(n));
    await expect(root).toHaveAttribute("data-floor", String(n));
    await expect(page.getByTestId("t3-banner")).toContainText(`FLOOR ${n} – UNDER DEVELOPMENT`);
    await expect(root).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  }
  await page.getByTestId("t3-floor").selectOption("5");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  await expect(page.getByTestId("t3-system-hvac")).toBeVisible();
  await expect(page.getByTestId("t3-live")).toContainText("Live ·");
  // The data APIs answer as before.
  const api = await page.request.get("/api/dashboard");
  expect(api.status()).toBe(200);
  expect((await api.json()).success).toBe(true);
  expect(errors).toEqual([]);
});

test("ON: no API gives monitoring data, signed in or not", async ({ request, baseURL, playwright }) => {
  setMode(true);
  expect((await (await request.get("/api/security-mode")).json()).enabled).toBe(true);
  const contexts = [request];
  if (sessionCookie) contexts.push(await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Cookie: `iosense_session=${sessionCookie}` } }));
  for (const context of contexts) {
    for (const url of DATA_APIS) {
      const res = await context.get(url);
      expect(res.status(), url).toBe(403);
      const body = await res.text();
      expect(JSON.parse(body)).toEqual({ success: false, error: RESTRICTED, restricted: true });
    }
    expect((await context.post("/api/iosense/any", { data: {} })).status()).toBe(403);
  }
});

test("ON: every monitoring page leads to the building overview, and signed out it still asks for sign-in", async ({ page, baseURL }) => {
  setMode(true);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?next=%2Ftest$/);
  await expect(page.getByTestId("signed-out-message").last()).toBeVisible();
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await signIn(page, baseURL!);
  for (const url of ["/", "/ups", "/ups/ups-1", "/test?floor=5", "/anything/else"]) {
    await page.goto(url);
    await expect(page, url).toHaveURL(/\/test(\?floor=5)?$/);
    await expect(page.getByTestId("t3-page")).toHaveAttribute("data-security", "on");
    await expect(page.getByTestId("t3-page")).toHaveAttribute("data-floor", "overview");
    await expect(page.getByTestId("dashboard")).toHaveCount(0);
  }
});

test("ON: the overview works, Login opens the sign-in page, and no floor opens by list, box or building", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(180_000);
  setMode(true);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  // Every answer of a data API while the page is open.
  const dataAnswers: string[] = [];
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/") && !path.startsWith("/api/auth/") && path !== "/api/security-mode") dataAnswers.push(`${r.status()} ${path}`);
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page, baseURL!);
  const html = await (await page.request.get("/test")).text();
  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-security", "on");
  await expect(root).toHaveAttribute("data-live", "false");
  await expect(page.getByTestId("t3-canvas").locator("canvas")).toBeVisible({ timeout: 30_000 });

  const sec = page.getByTestId("t3-security");
  await expect(sec).toHaveAttribute("data-state", "on");
  await expect(sec).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("t3-security-text")).toHaveText("ON – Security Mode Enabled");
  await sec.click({ force: true });
  await expect(sec).toHaveAttribute("data-state", "on");
  await expect(page.getByTestId("t3-live")).toHaveText("Live data: Not accessible");
  // No reading in what the server sent, and none on screen.
  expect(html).not.toMatch(/\d+\.\d\s*°C/);
  await expect(page.locator("body")).not.toContainText(/\d+\.\d\s*°C/);

  // The floors: by the list, by the Floor box, and by a click on the building.
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    await expect(page.getByTestId(`t3-floor-${n}`)).toContainText("Restricted");
    await page.getByTestId(`t3-floor-${n}`).click();
    await expect(page.getByTestId("t3-restricted")).toHaveText(RESTRICTED);
    await expect(root).toHaveAttribute("data-floor", "overview");
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/security-on-restricted.png` });
  for (const n of [1, 5, 9]) {
    await page.getByTestId("t3-floor").selectOption(String(n));
    await expect(page.getByTestId("t3-restricted")).toHaveText(RESTRICTED);
    await expect(root).toHaveAttribute("data-floor", "overview");
    await expect(page.getByTestId("t3-floor")).toHaveValue("0");
  }
  const box = (await page.getByTestId("t3-canvas").boundingBox())!;
  for (const [fx, fy] of [[0.5, 0.45], [0.5, 0.55], [0.55, 0.65], [0.45, 0.35]]) {
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  }
  await expect(root).toHaveAttribute("data-floor", "overview");
  await page.getByTestId("t3-back").click();
  await expect(page.getByTestId("t3-restricted")).toHaveText(RESTRICTED);
  await expect(page).toHaveURL(/\/test$/);
  // Nothing of a floor on the page: no monitoring panels, cards, pop-ups or alarms.
  for (const id of ["t3-system-hvac", "t3-info", "t3-banner", "t3-loading", "t3-overview"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.locator(".t3-picker")).toHaveCount(0);
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);

  // The overview still turns and zooms, and its refresh reads the overview only.
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.8, { steps: 5 });
  await page.mouse.up();
  await page.mouse.wheel(0, -300);
  await page.getByTestId("t3-refresh").click();
  await expect(page.getByTestId("t3-refresh")).toHaveAttribute("data-state", "done");
  await expect(root).toHaveAttribute("data-security", "on");
  await expect(root).toHaveAttribute("data-floor", "overview");
  await page.waitForTimeout(3000);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/security-on-overview.png` });
  // No data API gave an answer other than a refusal (the page asks for none).
  expect(dataAnswers.filter((a) => !a.startsWith("403 "))).toEqual([]);

  // Login: enabled, and it shows exactly the three roles. Choosing nothing opens nothing.
  const login = page.getByTestId("t3-login");
  await expect(login).toBeEnabled();
  await login.click();
  await expect(page.getByTestId("j-roles")).toBeVisible();
  await expect(page.locator(".j-role b")).toHaveText(["Admin", "Employer", "Visitor"]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/security-on-roles.png` });
  await page.getByTestId("j-roles-close").click();
  await expect(page.getByTestId("j-roles")).toHaveCount(0);
  await expect(root).toHaveAttribute("data-access", "none");
  await expect(root).toHaveAttribute("data-floor", "overview");
  expect(errors).toEqual([]);
});

test("a change of the setting reaches an open page: ON closes an open floor, OFF brings everything back", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(240_000);
  setMode(false);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page, baseURL!);
  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await openFloor(page, 5);
  await expect(page.getByTestId("t3-system-hvac")).toBeVisible();
  // The administrator switches Security Mode ON while Floor 5 is open.
  setMode(true);
  await expect(root).toHaveAttribute("data-security", "on", { timeout: 40_000 });
  await expect(root).toHaveAttribute("data-floor", "overview");
  await expect(page.getByTestId("t3-system-hvac")).toHaveCount(0);
  await expect(page.getByTestId("t3-live")).toHaveText("Live data: Not accessible");
  // ...and OFF again: the normal page is back with nothing to restore by hand.
  setMode(false);
  await expect(root).toHaveAttribute("data-security", "off", { timeout: 70_000 });
  await expect(root).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await openFloor(page, 5);
  await expect(page.getByTestId("t3-system-hvac")).toBeVisible();
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true", { timeout: 60_000 });
});

// ---------------------------------------------------------------- the sign-in journey

const WALK = { timeout: 240_000 };

/** From the Login button to the password dialog: role, walk into the lobby, Jenny's greeting. */
async function toPassword(page: Page) {
  const root = page.getByTestId("t3-page");
  // Notes from inside the page when Jenny's typing indicator is shown (it is on screen for about a second).
  await page.evaluate(() => {
    const w = window as unknown as { sawTyping?: boolean };
    w.sawTyping = false;
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="j-typing"]')) w.sawTyping = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByTestId("t3-login").click();
  await expect(page.locator(".j-role b")).toHaveText(["Admin", "Employer", "Visitor"]);
  await page.getByTestId("j-role-admin").click();
  await expect(root).toHaveAttribute("data-journey", "approach");
  await expect(page.getByTestId("j-place")).toContainText("Ground Floor");
  // No Ground Floor in the list of floors, and no floor panel during the walk.
  await expect(page.getByTestId("t3-floor").locator("option")).toHaveText(["Building Overview", ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Floor ${n}`)]);
  await expect(page.getByTestId("t3-floors")).toHaveCount(0);
  // The walk in ends at the desk; Jenny types, then greets by the time of day.
  await expect(page.getByTestId("j-chat")).toBeVisible(WALK);
  await expect(page.getByTestId("j-chat-name")).toHaveText("Jenny – Receptionist");
  await expect(page.getByTestId("j-sound")).toHaveAttribute("aria-pressed", "true");
  const hour = await page.evaluate(() => new Date().getHours());
  const hello = hour >= 5 && hour < 12 ? "Good Morning" : hour >= 12 && hour < 17 ? "Good Afternoon" : "Good Evening";
  const lines = page.getByTestId("j-line");
  await expect(lines).toHaveText([`Jenny` + `Hello, ${hello} Aaditya Sir.`, `Aaditya` + `${hello}.`, `Jenny` + "Please enter your password, Sir."], { timeout: 30_000 });
  expect(await page.evaluate(() => (window as unknown as { sawTyping?: boolean }).sawTyping)).toBe(true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-jenny.png` });
  await expect(page.getByTestId("j-password")).toBeVisible({ timeout: 15_000 });
  await expect(root).toHaveAttribute("data-journey", "password");
}

/** From the right password to the floor dialog in the lift. */
async function toFloors(page: Page) {
  const root = page.getByTestId("t3-page");
  await page.getByTestId("j-userid").fill(ADMIN_ID);
  await page.getByTestId("j-pass").fill(ADMIN_PASSWORD);
  await page.getByTestId("j-submit").click();
  await expect(page.getByTestId("j-password")).toHaveCount(0, { timeout: 15_000 });
  await expect(root).toHaveAttribute("data-access", "admin");
  const lines = page.getByTestId("j-line");
  await expect(lines.nth(3)).toHaveText("Jenny" + "Thank you, Sir.", { timeout: 15_000 });
  await expect(lines.nth(4)).toHaveText("Jenny" + "Please proceed to the elevator, Sir.", { timeout: 15_000 });
  // The walk to the lift and in at the open doors; inside, the floor is asked for at once, before the lift moves.
  await expect(root).toHaveAttribute("data-journey", "walkToLift", { timeout: 15_000 });
  const lift = page.getByTestId("j-lift");
  await expect(lift).toBeVisible(WALK);
  await expect(lift).toHaveAttribute("data-doors", "open");
  await expect(lift).toHaveAttribute("data-level", "G");
  await expect(page.getByTestId("j-floors")).toBeVisible(WALK);
  await expect(lift).toHaveAttribute("data-doors", "open");
  await expect(lift).toHaveAttribute("data-level", "G");
  await expect(lift).toHaveAttribute("data-moving", "no");
  await expect(page.locator("#j-floors-title")).toHaveText("Which floor would you like to visit, Aaditya Sir?");
  await expect(page.locator(".j-floor small")).toHaveText([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Floor ${n}`));
}

async function rideTo(page: Page, n: number) {
  const root = page.getByTestId("t3-page");
  await page.getByTestId(`j-floor-${n}`).click();
  await expect(page.getByTestId("j-floors")).toHaveCount(0);
  const lift = page.getByTestId("j-lift");
  // Only now the doors close and the lift goes up, its indicator counting the floors.
  await expect(lift).toHaveAttribute("data-doors", "closed");
  await expect(lift).toHaveAttribute("data-moving", "up", { timeout: 15_000 });
  await expect(lift).toHaveAttribute("data-level", String(n), { timeout: 30_000 });
  await expect(root).toHaveAttribute("data-journey", "exitLift", { timeout: 20_000 });
  await expect(lift).toHaveAttribute("data-doors", "open");
  // Out of the lift, onto the chosen floor.
  await expect(root).toHaveAttribute("data-journey", "idle", WALK);
  await expect(root).toHaveAttribute("data-floor", String(n));
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 30_000 });
  await expect(page.getByTestId("j-veil")).toHaveAttribute("data-on", "false");
}

test("ON, Admin journey: roles, Jenny's greeting, a wrong password is refused, the right one leads by lift to Floor 4", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(900_000);
  setMode(true);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error" && !/status of 40[13]/.test(m.text())) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page, baseURL!);
  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-security", "on");
  await expect(root).toHaveAttribute("data-access", "none");
  await expect(page.getByTestId("t3-canvas").locator("canvas")).toBeVisible({ timeout: 30_000 });
  // Nothing that reaches the browser holds a password or its hash.
  const html = await (await page.request.get("/test")).text();
  expect(html).not.toContain(ADMIN_PASSWORD);
  expect(html).not.toMatch(/scrypt|"hash"|"salt"/);

  await toPassword(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-reception-password.png` });
  // The dialog: the User ID is shown, the password is masked, and Show / Hide works.
  await expect(page.getByTestId("j-userid")).toHaveValue(ADMIN_ID);
  const pass = page.getByTestId("j-pass");
  await expect(pass).toHaveAttribute("type", "password");
  await pass.fill("not-the-password");
  await page.getByTestId("j-show").click();
  await expect(pass).toHaveAttribute("type", "text");
  await page.getByTestId("j-show").click();
  await expect(pass).toHaveAttribute("type", "password");
  // A wrong password, then a wrong User ID with the right password: refused, still at reception, nothing opens.
  await page.getByTestId("j-submit").click();
  await expect(page.getByTestId("j-error")).toHaveText("Invalid User ID or Password. Please try again.");
  await page.getByTestId("j-userid").fill("Aaditya02");
  await pass.fill(ADMIN_PASSWORD);
  await page.getByTestId("j-submit").click();
  await expect(page.getByTestId("j-error")).toHaveText("Invalid User ID or Password. Please try again.");
  await expect(root).toHaveAttribute("data-journey", "password");
  await expect(root).toHaveAttribute("data-access", "none");
  await expect(page.getByTestId("j-lift")).toHaveCount(0);
  await expect(page.getByTestId("j-floors")).toHaveCount(0);
  expect((await page.request.get("/api/dashboard")).status()).toBe(403);
  expect((await page.context().cookies()).some((c) => c.name === "bms_access")).toBe(false);

  await toFloors(page);
  const cookie = (await page.context().cookies()).find((c) => c.name === "bms_access");
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.value).not.toContain(ADMIN_PASSWORD);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-lift-floors.png` });
  await rideTo(page, 4);
  // Floor 4: its BMS layout, with no values (nothing of it is mapped to a device yet).
  await expect(page.getByTestId("t3-banner")).toHaveCount(0);
  await expect(page.getByTestId("t3-live")).toHaveText("Floor 4: no data mapped yet");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-floor4.png` });

  // The same session: no password again. The page opens signed in, and the floors open directly.
  await page.reload();
  await expect(root).toHaveAttribute("data-access", "admin");
  await expect(page.getByTestId("t3-user")).toHaveText("Aaditya · Admin");
  await expect(page.getByTestId("t3-login")).toHaveCount(0);
  await expect(root).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await openFloor(page, 3);
  await expect(page.getByTestId("t3-banner")).toContainText("FLOOR 3 – UNDER DEVELOPMENT");
  // Log out: the overview only again, and the data is refused again.
  await page.getByTestId("t3-logout").click();
  await expect(root).toHaveAttribute("data-access", "none");
  await expect(root).toHaveAttribute("data-floor", "overview");
  await expect(page.getByTestId("t3-login")).toBeEnabled();
  expect((await page.request.get("/api/dashboard")).status()).toBe(403);
  expect(errors).toEqual([]);
});

test("ON, Admin journey to Floor 5: the existing BMS dashboard opens with live values", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(900_000);
  setMode(true);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page, baseURL!);
  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-access", "none");
  await expect(page.getByTestId("t3-canvas").locator("canvas")).toBeVisible({ timeout: 30_000 });
  await toPassword(page);
  await toFloors(page);
  await rideTo(page, 5);
  await expect(root).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await expect(root).toHaveAttribute("data-items", "43");
  await expect(page.getByTestId("t3-system-hvac")).toBeVisible();
  await expect(page.locator(".t3-picker")).toBeVisible();
  await expect(page.getByTestId("t3-live")).toContainText("Live ·");
  await expect(page.locator(".t3-tag", { hasText: /Zone-.*\d+\.\d °C/ }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("t3-banner")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-floor5.png` });
  // With the Admin session the main dashboard opens too.
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true", { timeout: 60_000 });
});

/** Walks in as a role and waits for Jenny's lines, which come one after another. */
async function enterAs(page: Page, role: "employer" | "visitor", lines: string[]) {
  await page.getByTestId("t3-login").click();
  await expect(page.locator(".j-role b")).toHaveText(["Admin", "Employer", "Visitor"]);
  await page.getByTestId(`j-role-${role}`).click();
  await expect(page.getByTestId("j-place")).toContainText("Ground Floor");
  await expect(page.getByTestId("j-chat")).toBeVisible(WALK);
  await expect(page.getByTestId("j-chat-name")).toHaveText("Jenny – Receptionist");
  await expect(page.getByTestId("j-line")).toHaveText(lines, { timeout: 90_000 });
}
const helloNow = async (page: Page) => {
  const hour = await page.evaluate(() => new Date().getHours());
  return hour >= 5 && hour < 12 ? "Good Morning" : hour >= 12 && hour < 17 ? "Good Afternoon" : "Good Evening";
};
const LONG = { timeout: 60_000 };

test("ON, Employer journey: Shivam's name, badge number and password; any floor; no Admin pages", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(900_000);
  setMode(true);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page, baseURL!);
  // The two roles are checked apart: an Admin's details do not pass as an Employer's, or the other way round.
  const mixed = [
    { role: "employer", employeeName: "Aaditya", badge: ADMIN_ID, password: ADMIN_PASSWORD },
    { role: "employer", employeeName: "Shivam", badge: "501", password: ADMIN_PASSWORD },
    { role: "admin", userId: "badge:501", password: EMPLOYER_PASSWORD },
    { role: "admin", userId: "Shivam", password: EMPLOYER_PASSWORD },
    { role: "visitor", userId: ADMIN_ID, password: ADMIN_PASSWORD },
  ];
  for (const data of mixed.slice(0, 4)) expect((await page.request.post("/api/access/login", { data })).status(), JSON.stringify(data.role)).toBe(401);
  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-access", "none");
  await expect(page.getByTestId("t3-canvas").locator("canvas")).toBeVisible({ timeout: 30_000 });
  const hello = await helloNow(page);
  await enterAs(page, "employer", [
    "Jenny" + `Hello, ${hello}! Welcome to our building.`,
    "Shivam" + `${hello}.`,
    "Jenny" + "Welcome, Shivam Sir. May I know your badge number, please?",
    "Shivam" + "My badge number is 501.",
    "Jenny" + "Thank you, Sir. Please enter your password to continue.",
  ]);
  // The dialog: employee name, badge number and an empty, masked password.
  await expect(page.getByTestId("j-password")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("j-employee")).toHaveValue("Shivam");
  await expect(page.getByTestId("j-badge")).toHaveValue("501");
  await expect(page.getByTestId("j-userid")).toHaveCount(0);
  const pass = page.getByTestId("j-pass");
  await expect(pass).toHaveValue("");
  await expect(pass).toHaveAttribute("type", "password");
  await page.getByTestId("j-show").click();
  await expect(pass).toHaveAttribute("type", "text");
  await page.getByTestId("j-show").click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-employer-password.png` });
  // Wrong password; then the right password with a wrong badge number; then with a wrong name.
  const wrong = "Invalid Employee Details or Password. Please try again.";
  await pass.fill("not-the-password");
  await page.getByTestId("j-submit").click();
  await expect(page.getByTestId("j-error")).toHaveText(wrong);
  await page.getByTestId("j-badge").fill("502");
  await pass.fill(EMPLOYER_PASSWORD);
  await page.getByTestId("j-submit").click();
  await expect(page.getByTestId("j-error")).toHaveText(wrong);
  await page.getByTestId("j-badge").fill("501");
  await page.getByTestId("j-employee").fill("Shiva");
  await pass.fill(EMPLOYER_PASSWORD);
  await page.getByTestId("j-submit").click();
  await expect(page.getByTestId("j-error")).toHaveText(wrong);
  await expect(root).toHaveAttribute("data-journey", "password");
  await expect(root).toHaveAttribute("data-access", "none");
  await expect(page.getByTestId("j-lift")).toHaveCount(0);
  expect((await page.request.get("/api/dashboard")).status()).toBe(403);
  // All three right.
  await page.getByTestId("j-employee").fill("Shivam");
  await pass.fill(EMPLOYER_PASSWORD);
  await page.getByTestId("j-submit").click();
  await expect(page.getByTestId("j-password")).toHaveCount(0, { timeout: 15_000 });
  await expect(root).toHaveAttribute("data-access", "employer");
  const lines = page.getByTestId("j-line");
  await expect(lines.nth(5)).toHaveText("Jenny" + "Thank you, Shivam Sir. Your access has been verified. Please proceed to the elevator.", LONG);
  await expect(lines.nth(6)).toHaveText("Jenny" + "Please proceed to the elevator, Sir.", LONG);
  const lift = page.getByTestId("j-lift");
  await expect(lift).toBeVisible(WALK);
  await expect(page.getByTestId("j-floors")).toBeVisible(WALK);
  await expect(page.locator("#j-floors-title")).toHaveText("Which floor would you like to visit, Shivam Sir?");
  await expect(page.locator(".j-floor small")).toHaveText([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Floor ${n}`));
  await rideTo(page, 4);
  await expect(page.getByTestId("t3-banner")).toHaveCount(0);
  await expect(page.getByTestId("t3-live")).toHaveText("Floor 4: no data mapped yet");
  await expect(page.getByTestId("t3-user")).toHaveText("Shivam · Employer");
  // Floor 5 for an Employer: the existing BMS dashboard with live values.
  await page.getByTestId("t3-overview").click();
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 30_000 });
  await openFloor(page, 5);
  await expect(root).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await expect(root).toHaveAttribute("data-items", "43");
  await expect(page.getByTestId("t3-system-hvac")).toBeVisible();
  await expect(page.locator(".t3-picker")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-employer-floor5.png` });
  // Not an Admin: the other pages stay shut.
  await page.getByTestId("t3-back").click();
  await expect(page.getByTestId("t3-restricted")).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/test$/);
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-access", "employer");
  await page.goto("/ups/ups-1");
  await expect(page).toHaveURL(/\/test$/);
  await page.getByTestId("t3-logout").click();
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-access", "none");
});

const savedVisitors = () => JSON.parse(readFileSync(process.env.VISITORS_FILE!, "utf8")) as { visitors: Record<string, { name: string; visitorId: string; registeredAt: string; lastVisitAt: string }>; visits: { visitorId: string; host: string; floor: number }[] };

/** Nothing about a phone, an email address or a code anywhere in what the visitor is shown. */
async function noContactAsked(page: Page) {
  await expect(page.locator('input[type="tel"], input[type="email"]')).toHaveCount(0);
  await expect(page.locator(".j-card")).not.toContainText(/phone|mobile|sms|email|verification code/i);
}

test("ON, Visitor journey: details and whom to meet with no email step, saved once, Floor 5 only without data", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(1_200_000);
  setMode(true);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page, baseURL!);
  // The email verification is gone, and a registration needs all its details and a real Admin to meet.
  expect((await page.request.post("/api/access/visitor/verify", { data: { code: "123456" } })).status()).toBe(404);
  expect((await page.request.post("/api/access/visitor/complete", { data: { name: "", visitorId: "1", host: "Aaditya" } })).status()).toBe(400);
  expect((await page.request.post("/api/access/visitor/complete", { data: { name: "X", visitorId: "1", host: "Nobody" } })).status()).toBe(400);
  expect(() => savedVisitors()).toThrow();
  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  await expect(page.getByTestId("t3-canvas").locator("canvas")).toBeVisible({ timeout: 30_000 });
  const hello = await helloNow(page);
  const opening = ["Jenny" + `Hello, ${hello}! Welcome to our building.`, "Visitor" + `${hello}.`, "Jenny" + "Welcome! May I have your details for today's visit, please?"];
  await enterAs(page, "visitor", opening);

  // The details come first: no email address and no code are asked for.
  await expect(page.getByTestId("j-register")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("j-email")).toHaveCount(0);
  await expect(page.getByTestId("j-otp")).toHaveCount(0);
  await noContactAsked(page);
  await expect(root).toHaveAttribute("data-access", "none");
  await expect(page.locator("#j-reg-title")).toHaveText("Visitor registration");
  await expect(page.getByTestId("j-visitor-email")).toHaveCount(0);
  await expect(page.getByTestId("j-visitor-name")).toHaveValue("");
  await expect(page.getByTestId("j-visitor-id")).toHaveValue("");
  await page.getByTestId("j-continue").click();
  await expect(page.getByTestId("j-error")).toHaveText("Please enter your full name.");
  await page.getByTestId("j-visitor-name").fill("Riya Sharma");
  await page.getByTestId("j-visitor-id").fill("V-1001");
  await page.getByTestId("j-host").click();
  await page.getByTestId("j-host-search").fill("zzz");
  await expect(page.getByTestId("j-host-pop")).toContainText("No match");
  await page.getByTestId("j-host-search").fill("aad");
  await expect(page.getByTestId("j-host-option")).toHaveText(["Aaditya"]);
  await page.getByTestId("j-host-option").click();
  await expect(page.getByTestId("j-host")).toContainText("Aaditya");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-visitor-register.png` });
  await page.getByTestId("j-continue").click();
  const lines = page.getByTestId("j-line");
  await expect(lines.nth(3)).toHaveText("Jenny" + "Thank you, Riya Sharma. You would like to meet Aaditya, correct?", LONG);
  await expect(page.getByTestId("j-confirm")).toBeVisible(LONG);
  await expect(page.getByTestId("j-yes")).toHaveText("Yes, Continue");
  await expect(page.getByTestId("j-no")).toHaveText("No, Change Details");
  // No: the details open again. Nothing is saved before Yes.
  await page.getByTestId("j-no").click();
  await expect(page.getByTestId("j-visitor-name")).toHaveValue("Riya Sharma");
  await page.getByTestId("j-visitor-id").fill("V-1002");
  await page.getByTestId("j-continue").click();
  await expect(page.getByTestId("j-confirm")).toBeVisible(LONG);
  expect(() => savedVisitors()).toThrow();
  await page.getByTestId("j-yes").click();
  await expect(root).toHaveAttribute("data-access", "visitor", { timeout: 15_000 });
  await expect(lines.last()).toHaveText("Jenny" + "Thank you, Riya Sharma. Your registration is complete. Please proceed to the elevator. Your destination is the 5th floor, where you will meet Aaditya.", LONG);
  // One profile and one visit are on the server's disk.
  let saved = savedVisitors();
  expect(Object.keys(saved.visitors)).toEqual(["v-1002"]);
  expect(saved.visitors["v-1002"]).toMatchObject({ name: "Riya Sharma", visitorId: "V-1002" });
  expect(saved.visits).toMatchObject([{ visitorId: "V-1002", host: "Aaditya", floor: 5 }]);
  const registeredAt = saved.visitors["v-1002"].registeredAt;

  // The lift: no floor is asked for; it goes to Floor 5 by itself.
  const lift = page.getByTestId("j-lift");
  await expect(lift).toBeVisible(WALK);
  await expect(lift).toContainText("Destination: Floor 5");
  await expect(lift).toHaveAttribute("data-level", "5", { timeout: 240_000 });
  await expect(page.getByTestId("j-floors")).toHaveCount(0);
  await expect(root).toHaveAttribute("data-journey", "idle", WALK);
  await expect(root).toHaveAttribute("data-floor", "5");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 30_000 });
  // Floor 5 as a place only: no monitoring panels, readings, time picker or pop-ups, and no data from the server.
  await expect(page.getByTestId("t3-banner")).toContainText("FLOOR 5 – VISITOR ACCESS");
  await expect(page.getByTestId("t3-banner")).toContainText("You are here to meet Aaditya.");
  await expect(page.getByTestId("t3-user")).toHaveText("Riya Sharma · Visitor");
  await expect(page.getByTestId("t3-live")).toHaveText("Visitor access: no monitoring data");
  await expect(root).toHaveAttribute("data-live", "false");
  for (const id of ["t3-system-hvac", "t3-info"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.locator(".t3-picker")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/\d+\.\d\s*°C/);
  for (const url of DATA_APIS) expect((await page.request.get(url)).status(), url).toBe(403);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-visitor-floor5.png` });
  // No other floor: by the list, by the Floor box, or by another page.
  await page.getByTestId("t3-overview").click();
  await expect(root).toHaveAttribute("data-floor", "overview");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 30_000 });
  for (const n of [1, 2, 3, 4, 6, 7, 8, 9]) {
    await expect(page.getByTestId(`t3-floor-${n}`)).toContainText("Restricted");
    await page.getByTestId(`t3-floor-${n}`).click();
    await expect(page.getByTestId("t3-restricted")).toHaveText(RESTRICTED);
    await expect(root).toHaveAttribute("data-floor", "overview");
    await expect(page.getByTestId("t3-floor").locator(`option[value="${n}"]`)).toBeDisabled();
  }
  await expect(page.getByTestId("t3-floor-5")).toContainText("Visitor access");
  await page.goto("/");
  await expect(page).toHaveURL(/\/test$/);

  // The same Visitor ID comes again (written differently): the one profile is brought up to date, no second profile.
  await page.getByTestId("t3-logout").click();
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-access", "none");
  await enterAs(page, "visitor", opening);
  await expect(page.getByTestId("j-register")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("j-visitor-name").fill("Riya S. Sharma");
  await page.getByTestId("j-visitor-id").fill("v-1002");
  if (!(await page.getByTestId("j-host").textContent())?.includes("Aaditya")) {
    await page.getByTestId("j-host").click();
    await page.getByTestId("j-host-option").click();
  }
  await page.getByTestId("j-continue").click();
  await expect(page.getByTestId("j-confirm")).toBeVisible(LONG);
  await page.getByTestId("j-yes").click();
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-access", "visitor", { timeout: 15_000 });
  saved = savedVisitors();
  expect(Object.keys(saved.visitors)).toEqual(["v-1002"]);
  expect(saved.visitors["v-1002"]).toMatchObject({ name: "Riya S. Sharma", registeredAt });
  expect(saved.visits).toHaveLength(2);
  // The conversation can be made small and opened again.
  await page.getByTestId("j-minimize").click();
  await expect(page.getByTestId("j-last")).toBeVisible();
  await page.getByTestId("j-minimize").click();
  await expect(page.getByTestId("j-line").first()).toBeVisible();
  await page.getByTestId("j-cancel").click();
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-journey", "idle");
});

/** A speech engine of the test's own, so what is said, in which voice and in which order can be read. */
async function listenToVoices(page: Page) {
  await page.addInitScript(() => {
    const said: { text: string; voice: string; overlap: boolean }[] = [];
    let busy = false;
    const voices = [
      { name: "Microsoft David - English (United States)", lang: "en-US", localService: true },
      { name: "Google UK English Female", lang: "en-GB", localService: false },
      { name: "Microsoft Ravi - English (India)", lang: "en-IN", localService: true },
      { name: "Microsoft Heera - English (India)", lang: "en-IN", localService: true },
    ];
    class Utterance {
      text: string;
      voice: { name: string } | null = null;
      lang = "";
      rate = 1;
      pitch = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    const engine = {
      getVoices: () => voices,
      cancel: () => {
        busy = false;
      },
      speak: (u: Utterance) => {
        said.push({ text: u.text, voice: u.voice?.name ?? "", overlap: busy });
        busy = true;
        setTimeout(() => {
          busy = false;
          u.onend?.();
        }, 300);
      },
    };
    Object.defineProperty(window, "speechSynthesis", { value: engine, configurable: true });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: Utterance, configurable: true });
    (window as unknown as { said: typeof said }).said = said;
  });
}
const saidSoFar = (page: Page) => page.evaluate(() => (window as unknown as { said: { text: string; voice: string; overlap: boolean }[] }).said);
const HEERA = "Microsoft Heera - English (India)";
const RAVI = "Microsoft Ravi - English (India)";
const QUICK = { timeout: 8_000 };
/** Where the first-person camera stands and which way it looks: "x,y,z|yaw,pitch". */
const eyeOf = async (page: Page) => (await page.getByTestId("t3-canvas").locator("canvas").getAttribute("data-eye")) ?? "";
/** The camera is at the desk, facing Jenny (straight ahead), and does not move or turn while `act` is done. */
async function steadyAtDesk(page: Page, act: () => Promise<void>) {
  await expect.poll(async () => Math.abs(Number((await eyeOf(page)).split("|")[1]?.split(",")[0])), { timeout: 10_000 }).toBeLessThan(0.03);
  const before = await eyeOf(page);
  expect(Math.abs(Number(before.split(",")[0])), "the eyes are in front of Jenny").toBeLessThan(0.05);
  await act();
  await page.waitForTimeout(2500);
  const nums = (eye: string) => eye.split(/[|,]/).map(Number);
  const after = nums(await eyeOf(page));
  nums(before).forEach((n, i) => expect(Math.abs(after[i] - n), `camera value ${i}`).toBeLessThan(0.03));
}

test("ON, voices and Skip Animation: every line is spoken in turn, and a skip never passes reception or the floor choice", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(900_000);
  setMode(true);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page, baseURL!);
  await listenToVoices(page);
  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  const skip = page.getByTestId("j-skip");
  await expect(page.getByTestId("t3-canvas").locator("canvas")).toBeVisible({ timeout: 30_000 });
  const hello = await helloNow(page);
  await expect(skip).toHaveCount(0);

  // Employer. The way in is skipped: reception at once, and the whole conversation still takes place.
  await page.getByTestId("t3-login").click();
  await expect(skip).toHaveCount(0);
  await page.getByTestId("j-role-employer").click();
  await expect(root).toHaveAttribute("data-journey", "approach");
  await expect(skip).toHaveText(/Skip Animation/);
  await skip.click();
  await expect(root).toHaveAttribute("data-journey", "greet", QUICK);
  await expect(root).toHaveAttribute("data-access", "none");
  await expect(root).toHaveAttribute("data-floor", "overview");
  await expect(skip).toHaveCount(0);
  // The monitor and the tablet on the counter are dark until Jenny asks for the details.
  const place = page.getByTestId("j-place");
  await expect(place).toHaveAttribute("data-screens", "off");
  if (SHOTS) {
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/journey-skip-reception.png` });
  }
  const employerLines = [
    ["Jenny", `Hello, ${hello}! Welcome to our building.`],
    ["Shivam", `${hello}.`],
    ["Jenny", "Welcome, Shivam Sir. May I know your badge number, please?"],
    ["Shivam", "My badge number is 501."],
    ["Jenny", "Thank you, Sir. Please enter your password to continue."],
  ];
  await expect(page.getByTestId("j-line")).toHaveText(employerLines.map(([who, text]) => who + text), { timeout: 90_000 });
  await expect(page.getByTestId("j-password")).toBeVisible({ timeout: 15_000 });
  await expect(skip).toHaveCount(0);
  await expect(place).toHaveAttribute("data-screens", "on");
  await expect(place).toHaveAttribute("data-result", "none");
  // Typing in the dialog moves nothing: the eyes stay at the desk, on Jenny.
  await steadyAtDesk(page, async () => {
    await page.getByTestId("j-pass").click();
    await page.getByTestId("j-pass").pressSequentially("abc", { delay: 120 });
    await page.getByTestId("j-pass").fill("");
  });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-desk-screens-employer.png` });
  // Each line was spoken as it appeared: Jenny in her one female Indian English voice, Shivam in a male one, never two at a time.
  let said = await saidSoFar(page);
  expect(said.map((s) => s.text)).toEqual(employerLines.map(([, text]) => text));
  expect(said.map((s) => s.voice)).toEqual(employerLines.map(([who]) => (who === "Jenny" ? HEERA : RAVI)));
  expect(said.some((s) => s.overlap)).toBe(false);
  // A wrong password: the message is shown and spoken, and nothing opens.
  await page.getByTestId("j-pass").fill("wrong-password");
  await page.getByTestId("j-submit").click();
  await expect(page.getByTestId("j-error")).toHaveText("Invalid Employee Details or Password. Please try again.");
  await expect.poll(async () => (await saidSoFar(page)).at(-1)).toMatchObject({ text: "Invalid Employee Details or Password. Please try again.", voice: HEERA });
  await expect(root).toHaveAttribute("data-access", "none");
  await expect(place).toHaveAttribute("data-result", "fail");
  await page.getByTestId("j-pass").fill(EMPLOYER_PASSWORD);
  await page.getByTestId("j-submit").click();
  await expect(root).toHaveAttribute("data-access", "employer", { timeout: 15_000 });
  await expect(place).toHaveAttribute("data-result", "ok");
  await expect(place).toHaveAttribute("data-screens", "on");
  await expect(page.getByTestId("j-line").last()).toHaveText("Jenny" + "Please proceed to the elevator, Sir.", LONG);
  said = await saidSoFar(page);
  expect(said.slice(-2)).toMatchObject([{ text: "Thank you, Shivam Sir. Your access has been verified. Please proceed to the elevator.", voice: HEERA }, { text: "Please proceed to the elevator, Sir.", voice: HEERA }]);
  // The way to the lift is skipped: the floor is still asked for, and no floor has opened.
  await expect(root).toHaveAttribute("data-journey", "walkToLift", { timeout: 15_000 });
  await skip.click();
  await expect(page.getByTestId("j-floors")).toBeVisible(QUICK);
  await expect(root).toHaveAttribute("data-journey", "choose");
  await expect(root).toHaveAttribute("data-floor", "overview");
  await expect(page.getByTestId("j-lift")).toHaveAttribute("data-level", "G");
  await expect(skip).toHaveCount(0);
  await expect(page.locator("#j-floors-title")).toHaveText("Which floor would you like to visit, Shivam Sir?");
  if (SHOTS) {
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/journey-skip-lift.png` });
  }
  // The floor is chosen; the ride is skipped, to that floor and no other. A second click does nothing more.
  await page.getByTestId("j-floor-3").click();
  await expect(root).toHaveAttribute("data-journey", /doorsClose2|ride2/);
  await skip.dblclick();
  await expect(root).toHaveAttribute("data-journey", "idle", QUICK);
  await expect(root).toHaveAttribute("data-floor", "3");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 30_000 });
  await expect(page.getByTestId("j-veil")).toHaveAttribute("data-on", "false");
  await expect(skip).toHaveCount(0);
  await expect(page.getByTestId("t3-user")).toHaveText("Shivam · Employer");
  await page.waitForTimeout(4000);
  await expect(root).toHaveAttribute("data-floor", "3");
  await expect(root).toHaveAttribute("data-journey", "idle");

  // Visitor. Both movements are skipped; the conversation, the details and the confirmation are not, and there is no floor choice.
  await page.getByTestId("t3-logout").click();
  await expect(root).toHaveAttribute("data-access", "none");
  const before = (await saidSoFar(page)).length;
  await page.getByTestId("t3-login").click();
  await page.getByTestId("j-role-visitor").click();
  await skip.click();
  await expect(root).toHaveAttribute("data-journey", "greet", QUICK);
  await expect(page.getByTestId("j-line")).toHaveText(["Jenny" + `Hello, ${hello}! Welcome to our building.`, "Visitor" + `${hello}.`, "Jenny" + "Welcome! May I have your details for today's visit, please?"], { timeout: 90_000 });
  await expect(page.getByTestId("j-register")).toBeVisible({ timeout: 15_000 });
  await expect(skip).toHaveCount(0);
  await page.getByTestId("j-continue").click();
  await expect(page.getByTestId("j-error")).toHaveText("Please enter your full name.");
  await expect.poll(async () => (await saidSoFar(page)).at(-1)).toMatchObject({ text: "Please enter your full name.", voice: HEERA });
  await expect(place).toHaveAttribute("data-screens", "on");
  // The visitor's form: the eyes do not turn away from Jenny and the tablet while it is open and filled in.
  await steadyAtDesk(page, async () => {
    await page.getByTestId("j-visitor-name").fill("Arjun Mehta");
    await page.getByTestId("j-visitor-id").fill("V-2001");
  });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-desk-screens-visitor.png` });
  if (!(await page.getByTestId("j-host").textContent())?.includes("Aaditya")) {
    await page.getByTestId("j-host").click();
    await page.getByTestId("j-host-option").click();
  }
  await page.getByTestId("j-continue").click();
  await expect(page.getByTestId("j-confirm")).toBeVisible(LONG);
  await steadyAtDesk(page, async () => {});
  await expect(skip).toHaveCount(0);
  await expect(root).toHaveAttribute("data-access", "none");
  await page.getByTestId("j-yes").click();
  const last = "Thank you, Arjun Mehta. Your registration is complete. Please proceed to the elevator. Your destination is the 5th floor, where you will meet Aaditya.";
  await expect(page.getByTestId("j-line").last()).toHaveText("Jenny" + last, LONG);
  await expect(root).toHaveAttribute("data-journey", "walkToLift", { timeout: 30_000 });
  said = (await saidSoFar(page)).slice(before);
  expect(said.map((s) => s.text)).toEqual([`Hello, ${hello}! Welcome to our building.`, `${hello}.`, "Welcome! May I have your details for today's visit, please?", "Please enter your full name.", "Thank you, Arjun Mehta. You would like to meet Aaditya, correct?", last]);
  expect(said.filter((s) => s.text !== `${hello}.`).every((s) => s.voice === HEERA)).toBe(true);
  expect(said.some((s) => s.overlap)).toBe(false);
  await skip.click();
  await expect(root).toHaveAttribute("data-journey", "idle", QUICK);
  await expect(root).toHaveAttribute("data-floor", "5");
  await expect(page.getByTestId("j-floors")).toHaveCount(0);
  await expect(page.getByTestId("t3-banner")).toContainText("FLOOR 5 – VISITOR ACCESS");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 30_000 });

  // Admin, with the voices switched off: nothing more is said, and everything works as text.
  await page.getByTestId("t3-logout").click();
  await expect(root).toHaveAttribute("data-access", "none");
  await page.getByTestId("t3-login").click();
  await page.getByTestId("j-role-admin").click();
  await skip.click();
  await expect(page.getByTestId("j-chat")).toBeVisible(QUICK);
  await page.getByTestId("j-sound").click();
  await expect(page.getByTestId("j-sound")).toHaveAttribute("aria-pressed", "false");
  const quietFrom = (await saidSoFar(page)).length;
  await expect(page.getByTestId("j-password")).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("j-userid").fill(ADMIN_ID);
  await page.getByTestId("j-pass").fill("wrong-password");
  await page.getByTestId("j-submit").click();
  await expect(page.getByTestId("j-error")).toHaveText("Invalid User ID or Password. Please try again.");
  await page.getByTestId("j-pass").fill(ADMIN_PASSWORD);
  await page.getByTestId("j-submit").click();
  await expect(root).toHaveAttribute("data-journey", "walkToLift", { timeout: 60_000 });
  await skip.click();
  await expect(page.getByTestId("j-floors")).toBeVisible(QUICK);
  await page.getByTestId("j-floor-7").click();
  await skip.click();
  await expect(root).toHaveAttribute("data-journey", "idle", QUICK);
  await expect(root).toHaveAttribute("data-floor", "7");
  expect((await saidSoFar(page)).length).toBeLessThanOrEqual(quietFrom + 1);
});
