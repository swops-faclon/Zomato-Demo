import { expect, test } from "@playwright/test";

// The 4th floor: a second page of the main dashboard and a floor of the 3D page.
// It is a layout only: no cluster or device is mapped to it, so it shows no value and reads nothing.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;

test("main dashboard: the 4th-floor page shows its layout with no values and asks IOsense for nothing", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  const api: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/api/")) api.push(r.url()); });
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.goto("/?floor=4");
  const root = page.getByTestId("dashboard-floor4");
  await expect(root).toHaveAttribute("data-mapped", "false");
  // Two pages, one tab each.
  await expect(page.getByTestId("floor-tab-4")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("floor-tab-5")).toHaveAttribute("href", "/");
  await expect(page.getByTestId("floor4-note")).toContainText("mapping is pending");
  // The plan of the 4th floor: its own picture and one box for each of its six zones, with no reading.
  await expect(page.getByTestId("floor-plan").locator("image").first()).toHaveAttribute("href", "/dashboard/floorplan-4.svg");
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(6);
  for (const id of ["zoneA", "zoneB", "zoneC", "zoneD", "zoneE", "zoneF"]) await expect(page.getByTestId(`callout-${id}`)).toHaveText(new RegExp(`^Zone ${id.slice(-1)}$`));
  // Nothing opens: no zone area to press.
  await expect(page.locator('[data-testid^="zone-area-"]')).toHaveCount(0);
  // The cards of the drawing, with their names and no value.
  await expect(page.getByTestId("kpi-consumption")).toHaveAttribute("data-current", "");
  await expect(page.getByTestId("energy-total")).toHaveText("");
  await expect(page.getByTestId("energy-card")).toContainText("SDB S-1 (Incomer No.1)");
  await expect(page.getByTestId("hvac-card")).toContainText("BTU 3");
  await expect(page.getByTestId("f4-ahu-card")).toContainText("Cafeteria Csu");
  await expect(page.getByTestId("f4-vrv-card")).toContainText("Board Room Unit 3");
  await expect(page.getByTestId("f4-yoga-card")).toContainText("ST3 Location");
  await expect(root).not.toContainText(/\d\s?(kWh|kW|°C|%)/);
  await page.waitForLoadState("networkidle");
  expect(api).toEqual([]);
  // The tabs are a strip of their own over the top bar, in floor order.
  await expect(page.getByTestId("floor-tabs").locator("a")).toHaveText(["4th Floor", "5th Floor"]);
  // The 4th floor has a time picker of its own.
  await expect(root).toHaveAttribute("data-preset", "currentMonth");
  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-option-yesterday").click();
  await page.getByTestId("time-apply").click();
  await expect(root).toHaveAttribute("data-preset", "yesterday");
  await page.waitForLoadState("networkidle");
  expect(api).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-main.png` });
  // The other tab is the 5th floor, as it was: its own range, not changed by the 4th floor's.
  await page.getByTestId("floor-tab-5").click();
  await expect(page.getByTestId("dashboard")).toBeVisible();
  await expect(page.getByTestId("floor-tab-5")).toHaveAttribute("aria-current", "page");
  await expect(page.locator('[data-testid^="callout-"]')).toHaveCount(11);
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-preset", "currentMonth");
  // Back on the 4th floor, its own range is still the one picked there.
  await page.getByTestId("floor-tab-4").click();
  await expect(page.getByTestId("dashboard-floor4")).toHaveAttribute("data-preset", "yesterday");
  expect(errors).toEqual([]);
});

test("3D page, signed in: Floor 4 opens its layout with no values; Floor 5 stays live", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/test");
  const root = page.getByTestId("t3-page");
  await expect(root).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await expect(page.getByTestId("t3-floor-4")).toContainText("BMS layout · no data");
  await page.getByTestId("t3-floor-4").click();
  await expect(root).toHaveAttribute("data-floor", "4");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  // Not a floor under development: the same panels as Floor 5, with no value in them.
  await expect(page.getByTestId("t3-banner")).toHaveCount(0);
  await expect(page.getByTestId("t3-live")).toHaveText("Floor 4: no data mapped yet");
  await expect(root).toHaveAttribute("data-items", "15");
  await expect(page.getByTestId("t3-zones").locator("button")).toHaveText(["Zone F", "Zone E", "Zone D", "Zone C", "Zone B", "Zone A"]);
  for (const card of ["energy", "electrical", "hvac"]) {
    await expect(page.getByTestId(`t3-card-${card}`).locator(".t3-card-status")).toHaveText("No data");
    // No number in front of a unit ("BTU 1" is a name).
    await expect(page.getByTestId(`t3-card-${card}`)).not.toContainText(/\d\s?(kWh|kW|°C|%)/);
    await expect(page.getByTestId(`t3-card-${card}`).locator(".t3-card-value")).toContainText("--");
  }
  await expect(page.getByTestId("t3-health-vrv")).toHaveText("VRV System (4)--");
  await expect(page.getByTestId("t3-bottom")).toContainText("Board Room Unit 3");
  // A zone: its pop-up over the floor, with no reading and nothing to open.
  await page.getByTestId("t3-item-zone:f4-zoneE").click();
  await expect(page.locator(".t3-tag")).toHaveText("Zone E-- °C-- %");
  await expect(page.getByTestId("t3-zone-popup")).toHaveCount(0);
  await expect(page.getByTestId("t3-info")).toHaveCount(0);
  // A piece of equipment: its card says it is not mapped, with no details to open.
  await page.getByTestId("t3-system-vrv").click();
  await page.getByTestId("t3-item-vrv:f4-Meeting Room-12").click();
  await expect(page.getByTestId("t3-info")).toContainText("No data mapped");
  await expect(page.getByTestId("t3-open")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor4-3d.png` });
  // Floor 5 is as it was: live values.
  await page.getByTestId("t3-floor").selectOption("5");
  await expect(root).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  await expect(root).toHaveAttribute("data-items", "43");
  await expect(page.getByTestId("t3-card-energy").locator(".t3-card-status")).toHaveText("Live");
  await expect(page.getByTestId("t3-card-energy")).toContainText(/\d/);
  expect(errors).toEqual([]);
});
