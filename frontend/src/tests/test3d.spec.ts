import { expect, test } from "@playwright/test";

// The 3D test page (/test). The signed-in test reads the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;

test("signed out, the main dashboard has the Test button and the test page asks for sign-in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("test-page-link")).toHaveText("3D Model Dashboard");
  await expect(page.getByTestId("test-page-link")).toHaveAttribute("href", "/test");
  await page.goto("/test");
  await expect(page).toHaveURL(/\/login\?next=%2Ftest$/);
});

test("signed in, Test opens the 3D page with live values, selection and the main dashboard's pop-ups", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  // The main dashboard keeps its layout: floor plan and cards are still there.
  await expect(page.getByTestId("floor-plan")).toBeVisible();
  await expect(page.getByTestId("ups-card")).toBeVisible();
  await expect(async () => {
    await page.getByTestId("test-page-link").click();
    await expect(page).toHaveURL(/\/test$/, { timeout: 5_000 });
  }).toPass();

  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  // 6 zones, 3 rooms, 2 detectors, 6 meters, 7 VRV, 4 UPS, 3 AHU/CSU, 12 purifiers.
  await expect(root).toHaveAttribute("data-items", "43");
  await expect(page.getByTestId("t3-canvas").locator("canvas")).toBeVisible({ timeout: 30_000 });

  // First the whole building: nine floors, no monitoring panels, no construction text.
  await expect(root).toHaveAttribute("data-floor", "overview");
  await expect(page.locator('[data-testid^="t3-floor-"]')).toHaveCount(9);
  await expect(page.getByTestId("t3-floor").locator("option")).toHaveCount(10);
  await expect(page.getByTestId("t3-banner")).toHaveCount(0);
  await expect(page.getByTestId("t3-card-energy")).toHaveCount(0);
  await page.waitForTimeout(2500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-building.png` });

  // A floor under development, from the list: its text, and no monitoring panels.
  await page.getByTestId("t3-floor-3").click();
  await expect(root).toHaveAttribute("data-floor", "3");
  await expect(page.getByTestId("t3-banner")).toContainText("FLOOR 3 – UNDER DEVELOPMENT");
  await expect(page.getByTestId("t3-banner")).toContainText("Construction and infrastructure development in progress.");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 10_000 });
  await expect(page.getByTestId("t3-card-energy")).toHaveCount(0);
  await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-construction.png` });
  // Straight to another floor from the box at the top.
  await page.getByTestId("t3-floor").selectOption("7");
  await expect(page.getByTestId("t3-banner")).toContainText("FLOOR 7 – UNDER DEVELOPMENT");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 10_000 });
  // Back to the whole building.
  await page.getByTestId("t3-overview").click();
  await expect(root).toHaveAttribute("data-floor", "overview");
  await expect(page.getByTestId("t3-banner")).toHaveCount(0);
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 10_000 });

  // Floor 5: the loading text, then the monitoring view with no construction text.
  // The text is on screen for the 2.5 seconds of the move only, so the page itself notes that it was shown.
  await page.evaluate(() => {
    const w = window as unknown as { __loadingText?: string };
    new MutationObserver(() => {
      const el = document.querySelector('[data-testid="t3-loading"]');
      if (el) w.__loadingText = el.textContent ?? "";
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByTestId("t3-floor-5").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __loadingText?: string }).__loadingText)).toBe("Loading Floor 5 Monitoring...");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 10_000 });
  await expect(page.getByTestId("t3-banner")).toHaveCount(0);
  await expect(page.getByTestId("t3-loading")).toHaveCount(0);
  await page.waitForTimeout(2000);
  // No zone shows its readings before a click: not over the floor, not in the zone bar. The two text lines are gone.
  await expect(page.locator(".t3-labels .t3-tag").filter({ hasText: /Zone-/ })).toHaveCount(0);
  await expect(page.getByTestId("t3-zones")).not.toContainText(/°C|%/);
  await expect(page.getByText("Drag to turn")).toHaveCount(0);
  await expect(page.getByText("their places are not on the floor plan yet")).toHaveCount(0);
  await expect(page.getByTestId("t3-card-energy").locator(".t3-card-status")).toHaveAttribute("data-state", "Live");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-overview.png` });

  // The three cards carry real numbers.
  for (const id of ["energy", "electrical", "hvac"]) {
    await expect(page.getByTestId(`t3-card-${id}`).locator(".t3-card-value")).toHaveText(/\d/);
  }

  // A zone: a click opens its pop-up, and the details are the main dashboard's zone pop-up.
  await page.getByTestId("t3-item-zone:zoneA").click();
  await expect(root).toHaveAttribute("data-selected", "zone:zoneA");
  // The pop-up over the zone carries its temperature and, under it, its humidity; the card on the left has no readings.
  const zoneTag = page.locator(".t3-labels .t3-tag").filter({ hasText: /Zone-/ });
  await expect(zoneTag).toHaveCount(1);
  await expect(zoneTag).toHaveText(/Zone-A.*\d+\.\d °C\s*\d+\.\d %$/);
  await expect(page.getByTestId("t3-info")).not.toContainText(/Temperature|Humidity|°C/);
  await expect(page.getByTestId("t3-info")).toContainText("Open details and charts");
  await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-zone.png` });
  await page.getByTestId("t3-open").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // A system: its equipment is listed with live status.
  await page.getByTestId("t3-system-vrv").click();
  await expect(page.locator('[data-testid^="t3-item-vrv:"]')).toHaveCount(7);
  await page.getByTestId("t3-item-vrv:Server Room Unit 1").click();
  await expect(page.getByTestId("t3-info")).toContainText("ZMGBMS_Y1");
  await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-vrv.png` });

  // A UPS from the bottom panel: its dashboard opens inside the 3D page, one tab for each UPS.
  await page.getByTestId("t3-chip-ups:ups-1").click();
  await expect(page.getByTestId("t3-info")).toContainText("ZMGBMS_Z1");
  await page.getByTestId("t3-open").click();
  await expect(page.getByTestId("t3-ups").getByTestId("ups-page")).toHaveAttribute("data-device", "ZMGBMS_Z1", { timeout: 30_000 });
  await expect(page.locator('[data-testid^="ups-chart-"][data-loading="false"]')).toHaveCount(3, { timeout: 60_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-ups.png` });
  await page.getByTestId("t3-ups-tab-ups-4").click();
  await expect(page.getByTestId("t3-ups").getByTestId("ups-page")).toHaveAttribute("data-device", "ZMGBMS_Z4", { timeout: 30_000 });
  await page.getByTestId("t3-ups-close").click();
  await expect(page.getByTestId("t3-ups")).toHaveCount(0);

  // The CSU: the main dashboard's pop-up, in the 3D page's colours.
  await page.getByTestId("t3-chip-ahu:2").click();
  await page.getByTestId("t3-open").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.waitForTimeout(4000);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-csu.png` });
  await page.keyboard.press("Escape");
  await page.getByTestId("t3-chip-ahu:0").click();
  await page.getByTestId("t3-open").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.waitForTimeout(4000);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-ahu.png` });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // An energy meter: the main dashboard's energy pop-up.
  await page.getByTestId("t3-card-energy").click();
  await expect(page.locator('[data-testid^="t3-item-meter:"]')).toHaveCount(6);
  await page.locator('[data-testid^="t3-item-meter:"]').first().click();
  await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-energy.png` });
  await page.getByTestId("t3-open").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  // Refresh Dashboard: reads the data again with no page load; the floor and the page stay as they are.
  const refresh = page.getByTestId("t3-refresh");
  await expect(refresh).toHaveAttribute("title", "Refresh Dashboard");
  await expect(refresh).toHaveAttribute("data-state", "idle", { timeout: 30_000 });
  let reads = 0;
  let pageLoads = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/dashboard") reads++;
    if (r.isNavigationRequest()) pageLoads++;
  });
  await refresh.click();
  // A second press while the first read is on its way starts nothing new.
  await refresh.click({ force: true });
  await expect(refresh).toHaveAttribute("data-state", "done", { timeout: 30_000 });
  expect(reads).toBeGreaterThanOrEqual(1);
  expect(reads).toBeLessThanOrEqual(2);
  expect(pageLoads).toBe(0);
  await expect(page).toHaveURL(/\/test$/);
  await expect(root).toHaveAttribute("data-floor", "5");
  await expect(page.getByTestId("t3-card-energy")).toContainText(/[\d,]+\.\d\d\s*kWh/);
  await expect(refresh).toHaveAttribute("data-state", "idle", { timeout: 10_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-refresh.png` });

  // Reset goes back to the whole floor; Back goes to the main dashboard.
  await page.getByTestId("t3-reset").click();
  await expect(root).toHaveAttribute("data-selected", "");
  await expect(root).toHaveAttribute("data-system", "overview");
  await expect(root).toHaveAttribute("data-floor", "5");
  await page.getByTestId("t3-back").click();
  await expect(page.getByTestId("dashboard")).toBeVisible({ timeout: 30_000 });
  expect(errors, errors.join("\n")).toEqual([]);
});
