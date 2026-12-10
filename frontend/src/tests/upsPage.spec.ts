import { expect, test } from "@playwright/test";
import { UPS_PAGE, UPS_STATUS_SENSOR, UPS_UNITS } from "../services/dashboard/config";
import { runSlug, upsState } from "../services/dashboard/runStatus";
import { alarmState } from "../services/dashboard/ups";

// The page of each UPS (/ups/<id>). The signed-in tests read the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("an alarm of 1 is an alarm, 0 is normal, anything else is unknown; the page has its mapping", () => {
  expect([1, 0, 2, -1, 0.5, null, undefined, Number.NaN].map((v) => alarmState(v))).toEqual(["alarm", "normal", "unknown", "unknown", "unknown", "unknown", "unknown", "unknown"]);
  expect(UPS_PAGE.alarms.map((a) => `${a.label}=${a.sensor}`)).toEqual([
    "Input Power Mode=D60", "Inverter Supply=D61", "UPS On Bypass=D62", "Rectifier Fault=D63", "Inverter Fault=D64",
    "Over Load=D65", "Battery Low=D66", "Mains Frequency Abnormal=D67", "Mains Voltage Abnormal=D68", "Over Temperature=D69",
  ]);
  const row = (key: string) => UPS_PAGE.phases.find((r) => r.key === key)!.sensors;
  expect(row("outputPower")).toEqual(["D40", "D41", "D42"]);
  expect(row("inputCurrent")).toEqual(["D12", "D13", "D14"]);
  expect(row("outputCurrent")).toEqual(["D16", "D17", "D18"]);
  expect(row("inputVoltage")).toEqual(["D0", "D1", "D2"]);
  expect(row("outputVoltage")).toEqual(["D4", "D5", "D6"]);
  expect(row("outputLoad")).toEqual(["D56", "D57", "D58"]);
  expect(row("bypassVoltage")).toEqual(["D8", "D9", "D10"]);
  expect(UPS_PAGE.battery).toEqual({ positive: "D24", negative: "D25" });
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
    await page.goto("/gurgaon");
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

    let shown = 0;
    let points: string | null = "";
    {
      // The main dashboard's UPS page is the standard one: no gauges, no card layout of the 3D page.
      await expect(root).toHaveAttribute("data-layout", "standard");
      await expect(page.getByTestId("ups-gauge")).toHaveCount(0);
      await expect(page.locator('[data-testid^="ups-chart-"]')).toHaveCount(0);
      // Ten alarms, each with its own state.
      const alarmSensors = UPS_PAGE.alarms.map((a) => a.sensor);
      const alarmRows = ((await (await page.request.post("/api/iosense/getLastDataPoints", { data: { devices: alarmSensors.map((sensor) => ({ devID: unit.devID, sensor })) } })).json()).data ?? []) as { sensor: string; value: number | null }[];
      await expect(page.locator('[data-testid^="ups-alarm-"]')).toHaveCount(10);
      const states: string[] = [];
      for (const alarm of UPS_PAGE.alarms) {
        const box = page.getByTestId(`ups-alarm-${alarm.key}`);
        await expect(box).toContainText(alarm.label);
        const state = alarmState(alarmRows.find((r) => r.sensor === alarm.sensor)?.value);
        await expect(box.locator("[data-state]")).toHaveAttribute("data-state", state);
        states.push(`${alarm.sensor}=${state}`);
      }
      report.push(`  alarms: ${states.join(" ")}`);
      await expect(page.getByTestId("ups-kpi-alarms")).toContainText(String(states.filter((x) => x.endsWith("=alarm")).length));

      // The three-phase table: every row on its own sensors with the live reading.
      for (const row of UPS_PAGE.phases) {
        const cells = page.getByTestId(`ups-row-${row.key}`).locator("td[data-sensor]");
        await expect(cells).toHaveCount(3);
        for (const [i, sensor] of row.sensors.entries()) {
          const cell = cells.nth(i);
          await expect(cell).toHaveAttribute("data-sensor", sensor);
          const value = await cell.getAttribute("data-value");
          if (value) {
            shown += 1;
            await expect(cell).toContainText(/\d/);
            const now = direct(sensor);
            if (now !== null) expect(Math.abs(Number(value) - now)).toBeLessThan(Math.max(5, Math.abs(now) * 0.5));
          }
        }
      }
      expect(shown).toBeGreaterThan(0);
      for (const id of ["ups-kpi-load", "ups-kpi-power", "ups-kpi-battery", "ups-battery-positive", "ups-battery-negative", "ups-network"]) await expect(page.getByTestId(id)).toBeVisible();

      // One chart by phase with its own time picker; its tabs change the metric.
      const chart = page.getByTestId("ups-trend");
      await expect(chart).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
      await expect(chart).toHaveAttribute("data-sensors", ["D40", "D41", "D42"].map((x) => `${unit.devID}/${x}`).join(","));
      expect(Number(await chart.getAttribute("data-points"))).toBeGreaterThan(0);
      await expect(page.getByTestId("ups-time-preset")).toHaveText("Today");
      await page.screenshot({ path: `test-results/ups-page-${unit.id}.png`, fullPage: true });
      await page.getByTestId("ups-metric-outputCurrent").click();
      await expect(chart).toHaveAttribute("data-metric", "outputCurrent");
      await expect(chart).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
      await expect(chart).toHaveAttribute("data-sensors", ["D16", "D17", "D18"].map((x) => `${unit.devID}/${x}`).join(","));
      points = await chart.getAttribute("data-points");
    }
    report.push(`${unit.label} [${unit.devID}] ${status.toUpperCase()}, ${shown} live readings shown, ${points} chart points`);

    await page.getByTestId("ups-back").click();
    await expect(page).toHaveURL(/\/gurgaon$/);
    await expect(page.getByTestId("dashboard")).toBeVisible();
  }
  console.log("\nUPS pages checked against IOsense:\n" + report.join("\n") + "\n");
  expect(errors).toEqual([]);
});

test("signed in, a UPS line chart has its settings and its downloads", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // The card layout with these charts is the UPS dashboard of the 3D page.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/test");
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-live", "true", { timeout: 60_000 });
  await page.getByTestId("t3-floor-5").click();
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-floor", "5");
  await expect(page.getByTestId("t3-page")).toHaveAttribute("data-moving", "false", { timeout: 20_000 });
  await page.getByTestId("t3-chip-ups:ups-1").click();
  await page.getByTestId("t3-open").click();
  await expect(page.getByTestId("t3-ups").getByTestId("ups-page")).toHaveAttribute("data-layout", "monitoring", { timeout: 30_000 });
  // Every line chart has both buttons; the gauges and alarms have none.
  for (const metric of ["power", "outputCurrent", "battery"]) {
    await expect(page.getByTestId(`ups-${metric}-settings`)).toBeVisible();
    await expect(page.getByTestId(`ups-${metric}-menu`)).toBeVisible();
  }
  await expect(page.getByTestId("t3-ups").locator('[data-testid$="-settings"]')).toHaveCount(3);

  const chart = page.getByTestId("ups-chart-power");
  await expect(chart).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
  const other = page.getByTestId("ups-chart-outputCurrent");
  await expect(other).toHaveAttribute("data-loading", "false", { timeout: 30_000 });

  // A press on a legend name hides its line, another press shows it; the other chart is not touched.
  await expect(chart.locator('[data-testid^="zone-series-"]')).toHaveCount(3);
  await page.getByTestId("ups-chart-power").getByTestId("zone-legend-y").click();
  await page.getByTestId("ups-chart-power").getByTestId("zone-legend-b").click();
  await expect(chart).toHaveAttribute("data-hidden", "y,b");
  await expect(chart.locator('[data-testid^="zone-series-"]')).toHaveCount(1);
  await expect(chart.getByTestId("zone-series-r")).toHaveCount(1);
  await expect(chart.getByTestId("zone-legend-y")).toHaveAttribute("data-hidden", "true");
  await expect(chart.getByTestId("zone-legend-r")).toHaveAttribute("data-hidden", "false");
  // The last visible line stays.
  await chart.getByTestId("zone-legend-r").click();
  await expect(chart.getByTestId("zone-series-r")).toHaveCount(1);
  await expect(other.locator('[data-testid^="zone-series-"]')).toHaveCount(3);
  await chart.getByTestId("zone-legend-y").click();
  await expect(chart.locator('[data-testid^="zone-series-"]')).toHaveCount(2);
  await chart.getByTestId("zone-legend-b").click();
  await expect(chart).toHaveAttribute("data-hidden", "");
  await expect(chart.locator('[data-testid^="zone-series-"]')).toHaveCount(3);

  // All five gauge sections sit together, before the charts.
  const bottoms = await page.locator('[data-testid^="ups-gauges-"]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().bottom));
  expect(bottoms.length).toBe(5);
  const chartTop = await chart.evaluate((e) => e.getBoundingClientRect().top);
  expect(Math.max(...bottoms)).toBeLessThanOrEqual(chartTop);

  // Settings: only Chart Control, starting from the look the chart had; each switch changes this chart only.
  await page.getByTestId("ups-power-settings").click();
  await expect(page.getByTestId("ups-power-settings-list")).toHaveText("Chart ControlData PointsData LabelsLegendsGradient");
  const state = async (key: string) => page.getByTestId(`ups-power-setting-${key}`).getAttribute("aria-checked");
  expect([await state("points"), await state("labels"), await state("legends"), await state("gradient")]).toEqual(["true", "false", "true", "true"]);
  await expect(chart.getByTestId("zone-chart-legend")).toHaveCount(1);
  await expect(chart.locator('[data-testid^="zone-area-fill-"]')).toHaveCount(3);
  await page.getByTestId("ups-power-setting-legends").click();
  await expect(chart.getByTestId("zone-chart-legend")).toHaveCount(0);
  await page.getByTestId("ups-power-setting-gradient").click();
  await expect(chart.locator('[data-testid^="zone-area-fill-"]')).toHaveCount(0);
  const circles = await chart.locator("svg[role='img'] circle").count();
  await page.getByTestId("ups-power-setting-points").click();
  expect(await chart.locator("svg[role='img'] circle").count()).toBeLessThan(circles);
  const texts = await chart.locator("svg[role='img'] text").count();
  await page.getByTestId("ups-power-setting-labels").click();
  expect(await chart.locator("svg[role='img'] text").count()).toBeGreaterThan(texts);
  await expect(other.getByTestId("zone-chart-legend")).toHaveCount(1);
  await expect(other.locator('[data-testid^="zone-area-fill-"]')).toHaveCount(3);
  await page.getByTestId("ups-title").click(); // a press outside closes the menu; Escape would close the whole overlay of the 3D page

  // The three-line menu: full screen and six downloads, each a real file.
  await page.getByTestId("ups-power-menu").click();
  await expect(page.getByTestId("ups-power-menu-list")).toHaveText("View In full ScreenDownload SVGDownload PNGDownload JPEGDownload CSVDownload XLSXDownload PDF");
  await page.getByTestId("ups-title").click();
  for (const format of ["svg", "png", "jpeg", "csv", "xlsx", "pdf"]) {
    await page.getByTestId("ups-power-menu").click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId(`ups-power-menu-${format}`).click()]);
    expect(download.suggestedFilename()).toMatch(new RegExp(`^ups-1-power-\\d\\d-\\d\\d-\\d{4}_\\d\\d-\\d\\d-\\d{4}\\.${format === "jpeg" ? "jpg" : format}$`));
    const path = `test-results/downloads/${download.suggestedFilename()}`;
    await download.saveAs(path);
    const { size } = await import("node:fs").then((fs) => fs.statSync(path));
    expect(size).toBeGreaterThan(200);
    if (format === "csv") {
      const text = await import("node:fs").then((fs) => fs.readFileSync(path, "utf8"));
      expect(text.split("\r\n")[0]).toContain("Time,Output Power Phase R (kW),Output Power Phase Y (kW),Output Power Phase B (kW)");
      expect(text.trim().split("\r\n").length - 1).toBe(Number(await chart.getAttribute("data-points")));
    }
  }
  await expect(page.getByTestId("ups-power-menu-error")).toHaveCount(0);

  await page.getByTestId("ups-power-menu").click();
  await page.getByTestId("ups-power-menu-fullscreen").click();
  await expect(chart).toHaveAttribute("data-full-screen", "true");
  await page.getByTestId("ups-power-menu").click();
  await expect(page.getByTestId("ups-power-menu-fullscreen")).toHaveText("Exit full Screen");
  await page.getByTestId("ups-power-menu-fullscreen").click();
  await expect(chart).toHaveAttribute("data-full-screen", "false");
  expect(errors).toEqual([]);
});
