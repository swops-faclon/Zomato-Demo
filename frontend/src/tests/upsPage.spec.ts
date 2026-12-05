import { expect, test } from "@playwright/test";
import { UPS_PAGE, UPS_STATUS_SENSOR, UPS_UNITS } from "../services/dashboard/config";
import { runSlug, upsState } from "../services/dashboard/runStatus";
import { flagState } from "../services/dashboard/ups";

// The page of each UPS (/ups/<id>). The signed-in tests read the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("a flag of 1 is Yes, 0 is No, anything else is not known", () => {
  expect([1, 0, 2, null, undefined, Number.NaN].map((v) => flagState(v))).toEqual(["Yes", "No", null, null, null, null]);
});

test("signed out, a UPS page asks for sign-in and its refresh route answers 401", async ({ page }) => {
  await page.goto("/ups/ups-2");
  await expect(page).toHaveURL(/\/login\?next=%2Fups%2Fups-2$/);
  expect((await page.request.get("/api/ups?unit=ups-1")).status()).toBe(401);
});

test("signed in, the arrow of each UPS card opens its page with live readings, and Back returns", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  expect((await page.request.get("/api/ups?unit=ups-9")).status()).toBe(400);
  // An unknown UPS has no page.
  await page.goto("/ups/ups-9");
  await expect(page.getByTestId("ups-page")).toHaveCount(0);
  await expect(page.getByText(/could not be found/i)).toBeVisible();

  const report: string[] = [];
  for (const unit of UPS_UNITS) {
    await page.goto("/");
    await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
    await expect(async () => {
      await page.getByTestId(`ups-status-${runSlug(unit.label)}-open`).click();
      await expect(page).toHaveURL(new RegExp(`/ups/${unit.id}$`), { timeout: 5_000 });
    }).toPass();
    const root = page.getByTestId("ups-page");
    await expect(root).toHaveAttribute("data-live", "true");
    await expect(root).toHaveAttribute("data-device", unit.devID);
    await expect(page.getByTestId("ups-title")).toHaveText(unit.label);

    // Straight from IOsense: every sensor of the page.
    const sensors = [UPS_STATUS_SENSOR, ...UPS_PAGE.phases.flatMap((row) => row.sensors)];
    const last = await page.request.post("/api/iosense/getLastDataPoints", { data: { devices: sensors.map((sensor) => ({ devID: unit.devID, sensor })) } });
    const rows = ((await last.json()).data ?? []) as { devID: string; sensor: string; value: number | null }[];
    const direct = (sensor: string) => rows.find((r) => r.devID === unit.devID && r.sensor === sensor)?.value ?? null;

    const status = upsState(direct(UPS_STATUS_SENSOR));
    await expect(root).toHaveAttribute("data-status", status);
    await expect(page.getByTestId("ups-status").locator("img")).toHaveAttribute("alt", status.toUpperCase());

    // Each cell of the phase table carries its own sensor; a real number is shown.
    let shown = 0;
    for (const row of UPS_PAGE.phases) {
      for (const sensor of row.sensors) {
        const cell = page.getByTestId(`ups-row-${row.key}`).locator(`td[data-sensor="${sensor}"]`);
        await expect(cell).toHaveCount(1);
        const value = await cell.getAttribute("data-value");
        if (value) {
          shown += 1;
          await expect(cell).toContainText(/\d/);
          // The same reading as IOsense gives now, unless it moved between the two requests.
          const now = direct(sensor);
          if (now !== null) expect(Math.abs(Number(value) - now)).toBeLessThan(Math.max(5, Math.abs(now) * 0.5));
        }
      }
    }
    expect(shown).toBeGreaterThan(0);
    await expect(page.getByTestId("ups-kpi-load")).toContainText(/\d/);
    await expect(page.getByTestId("ups-kpi-power")).toContainText("kW");

    // Extra battery readings and flags only where the device has them.
    await expect(page.locator('[data-testid^="ups-flag-"]')).toHaveCount(unit.extended ? UPS_PAGE.extended.flags.length : 0);

    // The chart: three phase lines of the unit's own sensors; another tab reads other sensors.
    const trend = page.getByTestId("ups-trend");
    await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
    await expect(trend).toHaveAttribute("data-sensors", ["D56", "D57", "D58"].map((s) => `${unit.devID}/${s}`).join(","));
    expect(Number(await trend.getAttribute("data-points"))).toBeGreaterThan(0);
    await page.getByTestId("ups-tab-power").click();
    await expect(trend).toHaveAttribute("data-sensors", ["D40", "D41", "D42"].map((s) => `${unit.devID}/${s}`).join(","), { timeout: 30_000 });
    await page.getByTestId("ups-tab-load").click();
    await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 30_000 });

    await page.screenshot({ path: `test-results/ups-page-${unit.id}.png`, fullPage: true });
    report.push(`${unit.label} [${unit.devID}] ${status.toUpperCase()}, ${shown} of ${UPS_PAGE.phases.length * 3} phase readings shown, ${await trend.getAttribute("data-points")} chart points`);

    await page.getByTestId("ups-back").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("dashboard")).toBeVisible();
  }
  console.log("\nUPS pages checked against IOsense:\n" + report.join("\n") + "\n");
  expect(errors).toEqual([]);
});
