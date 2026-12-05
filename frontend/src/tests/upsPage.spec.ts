import { expect, test } from "@playwright/test";
import { UPS_PAGE, UPS_STATUS_SENSOR, UPS_UNITS } from "../services/dashboard/config";
import { runSlug, upsState } from "../services/dashboard/runStatus";
import { alarmState } from "../services/dashboard/ups";

// The page of each UPS (/ups/<id>). The signed-in tests read the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("an alarm of 1 is an alarm, 0 is normal, anything else is unknown; the monitoring page has its mapping", () => {
  expect([1, 0, 2, -1, 0.5, null, undefined, Number.NaN].map((v) => alarmState(v))).toEqual(["alarm", "normal", "unknown", "unknown", "unknown", "unknown", "unknown", "unknown"]);
  expect(UPS_UNITS.filter((u) => u.monitoring).map((u) => u.devID)).toEqual(["ZMGBMS_Z1"]);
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
    if (unit.monitoring) {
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
      await expect(page.getByTestId("ups-time-preset")).toHaveText("Today");
      const before = await page.getByTestId("ups-chart-power").getAttribute("data-period");
      await page.screenshot({ path: `test-results/ups-page-${unit.id}.png`, fullPage: true });
      // The time picker changes every chart together.
      await page.getByTestId("ups-time-preset").click();
      await page.getByTestId("ups-time-option-yesterday").click();
      await page.getByTestId("ups-time-apply").click();
      for (const metric of Object.keys(charts)) {
        const chart = page.getByTestId(`ups-chart-${metric}`);
        await expect(chart).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
        await expect(chart).not.toHaveAttribute("data-period", before!);
        await expect(chart).toHaveAttribute("data-points", "24");
      }
      const periods = await page.locator('[data-testid^="ups-chart-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-period")));
      expect(new Set(periods).size).toBe(1);
      points = await page.getByTestId("ups-chart-power").getAttribute("data-points");
    } else {
      // Each cell of the phase table carries its own sensor; a real number is shown.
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

      // The chart: three phase lines of the unit's own sensors; another tab reads other sensors.
      const trend = page.getByTestId("ups-trend");
      await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
      await expect(trend).toHaveAttribute("data-sensors", ["D56", "D57", "D58"].map((s) => `${unit.devID}/${s}`).join(","));
      expect(Number(await trend.getAttribute("data-points"))).toBeGreaterThan(0);
      await page.getByTestId("ups-tab-power").click();
      await expect(trend).toHaveAttribute("data-sensors", ["D40", "D41", "D42"].map((s) => `${unit.devID}/${s}`).join(","), { timeout: 30_000 });
      await page.getByTestId("ups-tab-load").click();
      await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 30_000 });
      points = await trend.getAttribute("data-points");
      await page.screenshot({ path: `test-results/ups-page-${unit.id}.png`, fullPage: true });
    }
    report.push(`${unit.label} [${unit.devID}] ${status.toUpperCase()}, ${shown} live readings shown, ${points} chart points`);

    await page.getByTestId("ups-back").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("dashboard")).toBeVisible();
  }
  console.log("\nUPS pages checked against IOsense:\n" + report.join("\n") + "\n");
  expect(errors).toEqual([]);
});
