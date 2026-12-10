import { expect, test } from "@playwright/test";
import { UPS_UNITS } from "../services/dashboard/config";

// The UPS tab page (/ups): the four UPS dashboards on one page. The signed-in test reads the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("signed out, the UPS card has the Tab Page button and the tab page asks for sign-in", async ({ page }) => {
  await page.goto("/gurgaon");
  await expect(page.getByTestId("ups-tab-page")).toHaveText("View all UPS");
  await expect(page.getByTestId("ups-tab-page")).toHaveAttribute("href", "/ups");
  await page.goto("/ups");
  await expect(page).toHaveURL(/\/login\?next=%2Fups$/);
});

test("signed in, Tab Page opens the four UPS dashboards as tabs, each on its own device", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  // The UPS card keeps its four boxes and arrows.
  await expect(page.getByTestId("ups-card").locator('[data-testid^="ups-status-"][data-status]')).toHaveCount(4);
  await expect(async () => {
    await page.getByTestId("ups-tab-page").click();
    await expect(page).toHaveURL(/\/ups$/, { timeout: 5_000 });
  }).toPass();

  await expect(page.getByTestId("ups-tabs").getByRole("tab")).toHaveText(["UPS-1 (60KVA)", "UPS-2 (20KVA)", "UPS-3 (20KVA)", "UPS-4 (30KVA)"]);
  const root = page.getByTestId("ups-page");
  for (const unit of UPS_UNITS) {
    const tab = page.getByTestId(`ups-tab-${unit.id}`);
    if (unit !== UPS_UNITS[0]) await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("ups-tabs").getByRole("tab", { selected: true })).toHaveCount(1);
    await expect(root).toHaveAttribute("data-device", unit.devID, { timeout: 30_000 });
    await expect(root).toHaveAttribute("data-live", "true");
    await expect(page.getByTestId("ups-title")).toHaveText(unit.label);
    // The standard dashboard of that UPS: alarms, the three-phase table and its chart on its own sensors.
    await expect(root).toHaveAttribute("data-layout", "standard");
    await expect(page.locator('[data-testid^="ups-alarm-"]')).toHaveCount(10);
    await expect(page.getByTestId("ups-gauge")).toHaveCount(0);
    const chart = page.getByTestId("ups-trend");
    await expect(chart).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
    await expect(chart).toHaveAttribute("data-sensors", ["D40", "D41", "D42"].map((s) => `${unit.devID}/${s}`).join(","));
    await expect(page.getByTestId("ups-row-outputPower")).toContainText(/\d/);
    if (unit === UPS_UNITS[1]) await page.screenshot({ path: "test-results/ups-tab-page.png" });
  }
  // The address keeps the open tab: a refresh returns to it.
  await expect(page).toHaveURL(/\/ups\?unit=ups-4$/);
  await page.reload();
  await expect(page.getByTestId("ups-tab-ups-4")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("ups-page")).toHaveAttribute("data-device", "ZMGBMS_Z4");
  // Back returns to the main dashboard.
  await page.getByTestId("ups-back").click();
  await expect(page).toHaveURL(/\/gurgaon$/);
  await expect(page.getByTestId("dashboard")).toBeVisible();
  expect(errors).toEqual([]);
});
