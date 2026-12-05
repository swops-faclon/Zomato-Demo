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

    let shown = 0;
    let points: string | null = "";
    {
      await expect(root).toHaveAttribute("data-layout", "monitoring");
      // Ten alarms, each with its own sensor and its own indicator.
      const alarmSensors = UPS_PAGE.alarms.map((a) => a.sensor);
      const alarmRows = ((await (await page.request.post("/api/iosense/getLastDataPoints", { data: { devices: alarmSensors.map((sensor) => ({ devID: unit.devID, sensor })) } })).json()).data ?? []) as { sensor: string; value: number | null }[];
      await expect(page.locator('[data-testid^="ups-alarm-"]')).toHaveCount(10);
      const states: string[] = [];
      for (const alarm of UPS_PAGE.alarms) {
        const box = page.getByTestId(`ups-alarm-${alarm.key}`);
        await expect(box).toContainText(alarm.label);
        await expect(box).toHaveAttribute("data-sensor", alarm.sensor);
        const state = alarmState(alarmRows.find((r) => r.sensor === alarm.sensor)?.value);
        await expect(box).toHaveAttribute("data-state", state);
        await expect(box).toContainText({ alarm: "Alarm", normal: "Normal", unknown: "Unknown" }[state]);
        states.push(`${alarm.sensor}=${state}`);
      }
      report.push(`  alarms: ${states.join(" ")}`);
      const unknownCount = states.filter((x) => x.endsWith("=unknown")).length;
      const alarmCount = states.filter((x) => x.endsWith("=alarm")).length;
      await expect(page.getByTestId("ups-alarms-summary")).toHaveText(alarmCount ? `${alarmCount} ACTIVE` : unknownCount === 10 ? "NO ALARM DATA" : "NO ACTIVE ALARM");

      // Five gauge sections of three gauges, each on its own sensor with the live reading.
      await expect(page.getByTestId("ups-gauge")).toHaveCount(15);
      for (const section of UPS_PAGE.gauges) {
        const row = UPS_PAGE.phases.find((r) => r.key === section.key)!;
        const card = page.getByTestId(`ups-gauges-${section.key}`);
        await expect(card).toContainText(section.title);
        for (const [i, sensor] of row.sensors.entries()) {
          const gauge = card.getByTestId("ups-gauge").nth(i);
          await expect(gauge).toHaveAttribute("data-sensor", sensor);
          await expect(gauge).toContainText(`${"RYB"[i]} Phase`);
          const value = await gauge.getAttribute("data-value");
          if (value) {
            shown += 1;
            await expect(gauge).toContainText(/\d/);
            const now = direct(sensor);
            if (now !== null) expect(Math.abs(Number(value) - now)).toBeLessThan(Math.max(5, Math.abs(now) * 0.5));
          }
        }
      }
      expect(shown).toBeGreaterThan(0);

      // Three line charts on their own sensors, all on the page's one period.
      const charts = {
        power: ["D40", "D41", "D42"],
        outputCurrent: ["D16", "D17", "D18"],
        battery: ["D24", "D25"],
      };
      for (const [metric, sensors] of Object.entries(charts)) {
        const chart = page.getByTestId(`ups-chart-${metric}`);
        await expect(chart).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
        await expect(chart).toHaveAttribute("data-sensors", sensors.map((x) => `${unit.devID}/${x}`).join(","));
        expect(Number(await chart.getAttribute("data-points"))).toBeGreaterThan(0);
      }
      await expect(page.locator('[data-testid^="ups-chart-"]')).toHaveCount(3);
      // No time picker at the top: each chart has its own.
      await expect(page.getByTestId("ups-time-preset")).toHaveCount(0);
      for (const metric of Object.keys(charts)) await expect(page.getByTestId(`ups-time-${metric}-preset`)).toHaveText("Today");
      const before: Record<string, string | null> = {};
      for (const metric of Object.keys(charts)) before[metric] = await page.getByTestId(`ups-chart-${metric}`).getAttribute("data-period");
      await page.screenshot({ path: `test-results/ups-page-${unit.id}.png`, fullPage: true });
      // A chart's picker changes that chart only.
      await page.getByTestId("ups-time-power-preset").click();
      await page.getByTestId("ups-time-power-option-yesterday").click();
      await page.getByTestId("ups-time-power-apply").click();
      const power = page.getByTestId("ups-chart-power");
      await expect(power).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
      await expect(power).toHaveAttribute("data-points", "24");
      await expect(power).not.toHaveAttribute("data-period", before.power!);
      await expect(page.getByTestId("ups-time-power-preset")).toHaveText("Yesterday");
      for (const metric of ["outputCurrent", "battery"]) {
        await expect(page.getByTestId(`ups-time-${metric}-preset`)).toHaveText("Today");
        const chart = page.getByTestId(`ups-chart-${metric}`);
        const [start] = (await chart.getAttribute("data-period"))!.split("/");
        expect(start).toBe(before[metric]!.split("/")[0]);
      }
      points = await power.getAttribute("data-points");
    }
    report.push(`${unit.label} [${unit.devID}] ${status.toUpperCase()}, ${shown} live readings shown, ${points} chart points`);

    await page.getByTestId("ups-back").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("dashboard")).toBeVisible();
  }
  console.log("\nUPS pages checked against IOsense:\n" + report.join("\n") + "\n");
  expect(errors).toEqual([]);
});

test("signed in, a UPS line chart has its settings and its downloads", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/ups/ups-1");
  // Every line chart has both buttons; the gauges and alarms have none.
  for (const metric of ["power", "outputCurrent", "battery"]) {
    await expect(page.getByTestId(`ups-${metric}-settings`)).toBeVisible();
    await expect(page.getByTestId(`ups-${metric}-menu`)).toBeVisible();
  }
  await expect(page.locator('[data-testid$="-settings"]')).toHaveCount(3);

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
  await chart.screenshot({ path: "test-results/ups-chart-hidden-lines.png" });
  // The last visible line stays.
  await chart.getByTestId("zone-legend-r").click();
  await expect(chart.getByTestId("zone-series-r")).toHaveCount(1);
  await expect(other.locator('[data-testid^="zone-series-"]')).toHaveCount(3);
  await chart.getByTestId("zone-legend-y").click();
  await expect(chart.locator('[data-testid^="zone-series-"]')).toHaveCount(2);
  // After a refresh every line is back.
  await page.reload();
  await expect(chart).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
  await expect(other).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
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
  await page.keyboard.press("Escape");
  await chart.screenshot({ path: "test-results/ups-chart-settings.png" });

  // The three-line menu: full screen and six downloads, each a real file.
  await page.getByTestId("ups-power-menu").click();
  await expect(page.getByTestId("ups-power-menu-list")).toHaveText("View In full ScreenDownload SVGDownload PNGDownload JPEGDownload CSVDownload XLSXDownload PDF");
  await page.keyboard.press("Escape");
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
