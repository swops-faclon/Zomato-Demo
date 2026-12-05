import { writeFileSync } from "node:fs";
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
test.beforeAll(() => setMode(false));
test.afterAll(() => setMode(false));

async function signIn(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL, httpOnly: true }]);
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
  await signIn(page, baseURL!);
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
  await page.getByTestId("t3-login-wrap").hover({ timeout: 10_000 });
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

  // Floors 2 to 9 open as before: Floor 5 with its monitoring, the others under development.
  for (const n of [2, 3, 4, 6, 7, 8, 9]) {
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
  await expect(page.getByTestId("signed-out-message")).toBeVisible();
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

  // Login: enabled, and it opens the existing sign-in page. Signing in does not open the floors.
  const login = page.getByTestId("t3-login");
  await expect(login).toBeEnabled();
  await expect(login).toHaveAttribute("href", "/login");
  await login.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId("signed-out-message")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/security-on-login.png` });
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
  await page.goto("/");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true", { timeout: 60_000 });
});
