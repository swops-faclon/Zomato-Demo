import { expect, test } from "@playwright/test";

// The 3D test page (/test). The signed-in test reads the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;

test("signed out, the main dashboard has the Test button and the test page asks for sign-in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("test-page-link")).toHaveText("Test");
  await expect(page.getByTestId("test-page-link")).toHaveAttribute("href", "/test");
  await page.goto("/test");
  await expect(page).toHaveURL(/\/login\?next=%2Ftest$/);
});

test("signed in, Test opens the 3D page with live values, selection and the main dashboard's pop-ups", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(240_000);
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
  await page.waitForTimeout(2500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-overview.png` });

  // The three cards carry real numbers.
  for (const id of ["energy", "electrical", "hvac"]) {
    await expect(page.getByTestId(`t3-card-${id}`).locator(".t3-card-value")).toHaveText(/\d/);
  }

  // A zone: the card shows its temperature, and the details are the main dashboard's zone pop-up.
  await page.getByTestId("t3-item-zone:zoneA").click();
  await expect(root).toHaveAttribute("data-selected", "zone:zoneA");
  await expect(page.getByTestId("t3-info")).toContainText(/Temperature\s*[\d.]+ °C/);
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

  // A UPS from the bottom panel: its card links to that UPS's own dashboard.
  await page.getByTestId("t3-chip-ups:ups-1").click();
  await expect(page.getByTestId("t3-info")).toContainText("ZMGBMS_Z1");
  await expect(page.getByTestId("t3-open")).toHaveAttribute("href", "/ups/ups-1");

  // An energy meter: the main dashboard's energy pop-up.
  await page.getByTestId("t3-card-energy").click();
  await expect(page.locator('[data-testid^="t3-item-meter:"]')).toHaveCount(6);
  await page.locator('[data-testid^="t3-item-meter:"]').first().click();
  await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test3d-energy.png` });
  await page.getByTestId("t3-open").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  // Reset goes back to the whole floor; Back goes to the main dashboard.
  await page.getByTestId("t3-reset").click();
  await expect(root).toHaveAttribute("data-selected", "");
  await expect(root).toHaveAttribute("data-system", "overview");
  await page.getByTestId("t3-back").click();
  await expect(page.getByTestId("dashboard")).toBeVisible({ timeout: 30_000 });
  expect(errors, errors.join("\n")).toEqual([]);
});
