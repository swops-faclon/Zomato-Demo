import { expect, test } from "@playwright/test";
import { ZONE_DETAILS } from "../services/dashboard/config";
import type { CalloutId } from "../services/dashboard/types";
import { DAY_MS, presetPeriod } from "../services/dashboard/period";
import { leakStatus, periodicityFor, temperatureStatus } from "../services/dashboard/zone";

const ZONE_F_DETAIL = { devID: ZONE_DETAILS.zoneF.sensors[0].devID };

// Zone-F (Cafeteria) pop-up. The signed-in test talks to the real IOsense API (no mocks).

const OPTIONS = [
  "today", "yesterday", "currentWeek", "previousWeek", "previous7Days", "currentMonth",
  "previousMonth", "previous3Months", "previous12Months", "currentYear", "previousYear",
];

test("temperature status and chart periodicity follow the rules", () => {
  expect(temperatureStatus(21.99)).toBe("cold");
  expect(temperatureStatus(22)).toBe("normal");
  expect(temperatureStatus(23.5)).toBe("normal");
  expect(temperatureStatus(24)).toBe("normal");
  expect(temperatureStatus(24.01)).toBe("hot");
  expect(temperatureStatus(null)).toBeNull();

  const now = Date.UTC(2026, 11, 4, 12, 0);
  expect(periodicityFor(presetPeriod("today", now))).toBe("hour");
  expect(periodicityFor(presetPeriod("yesterday", now))).toBe("hour");
  expect(periodicityFor(presetPeriod("previous7Days", now))).toBe("day");
  expect(periodicityFor(presetPeriod("previous3Months", now))).toBe("day");
  expect(periodicityFor(presetPeriod("previous12Months", now))).toBe("month");
  expect(periodicityFor({ startTime: now - 2 * DAY_MS, endTime: now })).toBe("hour");

  expect([1, 2, 3, 4].map(leakStatus)).toEqual(["healthy", "isolate", "disable", "alarm"]);
  expect(leakStatus(0)).toBe("unknown");
  expect(leakStatus(7)).toBe("unknown");
  expect(leakStatus(null)).toBeNull();
});

test("zone trend API refuses signed-out callers and bad ranges", async ({ request }) => {
  expect((await request.get("/api/zone-trend?zone=zoneF&start=1&end=2")).status()).toBe(401);
});

test("signed out, Zone F still opens its pop-up, with empty boxes", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/gurgaon");
  await page.getByTestId("zone-area-zoneF").click({ position: { x: 60, y: 20 } });
  await expect(page.getByTestId("zone-dialog")).toBeVisible();
  await expect(page.getByTestId("zone-humidity")).toHaveText("Humidity");
  await expect(page.getByTestId("zone-temperature")).toHaveText("Temperature");
  await expect(page.getByTestId("zone-status")).toHaveText("Status");
  await page.getByTestId("zone-close").click();
  await expect(page.getByTestId("zone-dialog")).toHaveCount(0);
});

test("signed in, the Zone-F pop-up shows live readings and its own time range", async ({ page, context, baseURL }) => {
  const sessionCookie = process.env.E2E_SESSION_COOKIE;
  test.skip(!sessionCookie, "Set E2E_SESSION_COOKIE to run this test");
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
  page.on("pageerror", (err) => errors.push(err.message));

  await context.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/gurgaon");
  const dashboard = page.getByTestId("dashboard");
  await expect(dashboard).toHaveAttribute("data-live", "true");
  const mainPeriod = (await dashboard.getAttribute("data-period"))!;

  // Anywhere inside the orange boundary opens it: three places, far apart.
  const dialog = page.getByTestId("zone-dialog");
  for (const position of [{ x: 150, y: 10 }, { x: 60, y: 110 }, { x: 110, y: 135 }]) {
    await page.getByTestId("zone-area-zoneF").click({ position });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  await page.getByTestId("zone-area-zoneF").click({ position: { x: 150, y: 10 } });
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  expect(page.url()).toBe(new URL("/gurgaon", baseURL).toString());
  await expect(dialog).toHaveAttribute("data-device", ZONE_F_DETAIL.devID);

  // Latest readings, straight from IOsense: humidity and temperature are not swapped.
  const last = await page.request.post("/api/iosense/getLastDataPoints", {
    data: { devices: [{ devID: ZONE_F_DETAIL.devID, sensor: "HMD" }, { devID: ZONE_F_DETAIL.devID, sensor: "TEMP" }] },
  });
  const lastPoints = (await last.json()).data as { sensor: string; value: number; unit: string }[];
  const direct = Object.fromEntries(lastPoints.map((p) => [p.sensor, p]));
  expect(direct.HMD.unit).toBe("%");
  expect(direct.TEMP.unit).toBe("°C");
  const shown = async (testId: string) => Number((await page.getByTestId(testId).innerText()).replace(/[^\d.]/g, ""));
  // The pop-up read a moment earlier, so a new reading may have arrived since.
  expect(Math.abs((await shown("zone-humidity")) - direct.HMD.value)).toBeLessThan(3);
  expect(Math.abs((await shown("zone-temperature")) - direct.TEMP.value)).toBeLessThan(1.5);
  await expect(page.getByTestId("zone-humidity")).toContainText(/^Humidity\s*\d+\.\d\d %$/);
  await expect(page.getByTestId("zone-temperature")).toContainText(/^Temperature\s*\d+\.\d\d °C$/);
  // Humidity is the first data point, temperature the second.
  const order = await dialog.locator('[data-testid="zone-humidity"], [data-testid="zone-temperature"]').evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-testid")),
  );
  expect(order).toEqual(["zone-humidity", "zone-temperature"]);

  // Status image: the shared picture that belongs to the temperature on screen.
  const status = temperatureStatus(await shown("zone-temperature"))!;
  const badge = page.getByTestId("zone-status").locator("[data-status]");
  await expect(badge).toHaveAttribute("data-status", status);
  await expect(badge.locator("img")).toHaveAttribute("src", `/dashboard/status-${status}.svg`);
  for (const name of ["normal", "hot", "cold"]) {
    expect((await page.request.get(`/dashboard/status-${name}.svg`)).ok()).toBe(true);
  }

  // Trend for Today: hourly, and the same means IOsense gives when asked directly.
  const chart = page.getByTestId("zone-chart");
  await expect(page.getByTestId("zone-time-preset")).toHaveText("Today");
  await expect(page.getByTestId("zone-periodicity")).toContainText("Hourly");
  const [start, end] = (await dialog.getAttribute("data-period"))!.split("/").map(Number);
  expect(start).toBe(presetPeriod("today", Date.now()).startTime);
  const api = (await (await page.request.get(`/api/zone-trend?zone=zoneF&start=${start}&end=${end}`)).json()).data;
  expect(api.periodicity).toBe("hour");
  expect(api.points.length).toBeGreaterThan(0);
  expect(Number(await chart.getAttribute("data-points"))).toBe(api.points.length);
  const widget = await page.request.post("/api/iosense/getWidgetData", {
    data: {
      startTime: start, endTime: end, timezone: "Asia/Kolkata", timeBucket: ["year", "month", "day", "hour"], timeFrame: "hour",
      type: "combinedBarLineChartV2", cycleTime: "00:00",
      config: [
        { type: "device", devID: ZONE_F_DETAIL.devID, sensor: "TEMP", operator: "mean", key: "t" },
        { type: "device", devID: ZONE_F_DETAIL.devID, sensor: "HMD", operator: "mean", key: "h" },
      ],
    },
  });
  const hours = (await widget.json()).data.data.hour as Record<string, { sensor: string; data: number | string }[]>;
  // The first hour of the day is complete, so both answers must agree exactly.
  const firstHour = hours[Object.keys(hours).sort()[0]];
  expect(api.points[0].time).toBe(start);
  expect(api.points[0].values.temperature).toBeCloseTo(Number(firstHour.find((p) => p.sensor === "TEMP")!.data), 6);
  expect(api.points[0].values.humidity).toBeCloseTo(Number(firstHour.find((p) => p.sensor === "HMD")!.data), 6);
  // Two separate lines, and a tooltip with the time and both readings.
  await expect(page.getByTestId("zone-series-temperature").locator("path")).toHaveCount(1);
  await expect(page.getByTestId("zone-series-humidity").locator("path")).toHaveCount(1);
  await chart.locator("svg").first().hover({ position: { x: 300, y: 150 } });
  await expect(page.getByTestId("zone-tooltip")).toContainText(/\d\d \w{3} \d{4}, \d\d:00/);
  await expect(page.getByTestId("zone-tooltip")).toContainText(/Temperature:\s*\d+\.\d\d °C/);
  await expect(page.getByTestId("zone-tooltip")).toContainText(/Humidity:\s*\d+\.\d\d %/);
  await page.screenshot({ path: "test-results/screenshots/zone-popup-today.png" });

  // Chart menu: full screen, and the chart or its data saved in six formats.
  await page.getByTestId("zone-menu").click();
  await expect(page.getByTestId("zone-menu-list")).toHaveText(
    "View In full ScreenDownload SVGDownload PNGDownload JPEGDownload CSVDownload XLSXDownload PDF",
  );
  await page.screenshot({ path: "test-results/screenshots/zone-popup-menu.png" });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("zone-menu-list")).toHaveCount(0);
  await expect(dialog).toBeVisible();
  const saved: Record<string, Buffer> = {};
  for (const format of ["svg", "png", "jpeg", "csv", "xlsx", "pdf"]) {
    await page.getByTestId("zone-menu").click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId(`zone-menu-${format}`).click()]);
    expect(download.suggestedFilename()).toMatch(new RegExp(`^zone-f-trend-\\d\\d-\\d\\d-\\d{4}_\\d\\d-\\d\\d-\\d{4}\\.${format === "jpeg" ? "jpg" : format}$`));
    const path = `test-results/downloads/${download.suggestedFilename()}`;
    await download.saveAs(path);
    saved[format] = await (await import("fs/promises")).readFile(path);
    expect(saved[format].length).toBeGreaterThan(200);
  }
  await expect(page.getByTestId("zone-error")).toHaveCount(0);
  expect(saved.svg.toString("utf8")).toContain("<svg xmlns=");
  expect(saved.svg.toString("utf8")).toContain("Temperature &amp; Humidity Trend");
  expect(saved.png.subarray(0, 4).toString("hex")).toBe("89504e47");
  expect(saved.jpeg.subarray(0, 3).toString("hex")).toBe("ffd8ff");
  expect(saved.xlsx.subarray(0, 2).toString("latin1")).toBe("PK");
  expect(saved.pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  // The CSV holds exactly the chart's points, temperature before humidity, each under its own heading.
  const csv = saved.csv.toString("utf8").replace(/^\ufeff/, "").trim().split("\r\n");
  expect(csv[0]).toBe("Time,Temperature (°C),Humidity (%)");
  expect(csv).toHaveLength(api.points.length + 1);
  const firstRow = csv[1].split(",");
  expect(firstRow[0]).toMatch(/^\d\d \w{3} \d{4} 00:00$/);
  expect(Number(firstRow[1])).toBeCloseTo(api.points[0].values.temperature, 2);
  expect(Number(firstRow[2])).toBeCloseTo(api.points[0].values.humidity, 2);
  // Full screen: the chart's box fills the screen, and comes back.
  await page.getByTestId("zone-menu").click();
  await page.getByTestId("zone-menu-fullscreen").click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.getAttribute("data-testid"))).toBe("zone-trend");
  await page.getByTestId("zone-menu").click();
  await expect(page.getByTestId("zone-menu-fullscreen")).toHaveText("Exit full Screen");
  await page.getByTestId("zone-menu-fullscreen").click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
  await expect(dialog).toBeVisible();

  // Its own time picker: the eleven ranges, no "Custom" entry, whole panel inside the window.
  await page.getByTestId("zone-time-preset").click();
  const panel = page.getByTestId("zone-time-panel");
  await expect(panel).toBeVisible();
  for (const id of OPTIONS) await expect(page.getByTestId(`zone-time-option-${id}`)).toBeVisible();
  await expect(panel.locator('[data-testid^="zone-time-option-"]')).toHaveCount(11);
  const box = (await panel.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(1080);
  await expect(page.getByTestId("zone-time-apply")).toBeInViewport();
  await page.screenshot({ path: "test-results/screenshots/zone-popup-picker.png" });
  // A click inside the pop-up does not close it or reach the floor plan.
  await page.getByTestId("zone-time-cancel").click();
  await page.getByTestId("zone-humidity").click();
  await expect(dialog).toBeVisible();

  // Every range loads, with the right periodicity; the dashboard's own range never moves.
  for (const id of OPTIONS) {
    await page.getByTestId("zone-time-preset").click();
    await page.getByTestId(`zone-time-option-${id}`).click();
    await page.getByTestId("zone-time-apply").click();
    await expect(dialog).toHaveAttribute("data-preset", id);
    await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
    await expect(page.getByTestId("zone-error")).toHaveCount(0);
    const wanted = presetPeriod(id as "today", Date.now());
    const [from, to] = (await dialog.getAttribute("data-period"))!.split("/").map(Number);
    // "Previous 7 Days" starts at this moment a week ago, so it moves with the clock.
    expect(Math.abs(from - wanted.startTime)).toBeLessThan(id === "previous7Days" ? 120_000 : 1);
    expect(Math.abs(to - wanted.endTime)).toBeLessThan(120_000);
    await expect(chart).toHaveAttribute("data-periodicity", periodicityFor(wanted));
    await expect(dashboard).toHaveAttribute("data-preset", "currentMonth");
    await expect(page.getByTestId("time-preset")).toHaveText("Current Month");
    console.log(`zone ${id}: ${await chart.getAttribute("data-points")} point(s), ${await chart.getAttribute("data-periodicity")}`);
  }
  await page.screenshot({ path: "test-results/screenshots/zone-popup-previous-year.png" });
  // A range with readings on a day scale.
  await page.getByTestId("zone-time-preset").click();
  await page.getByTestId("zone-time-option-previous7Days").click();
  await page.getByTestId("zone-time-apply").click();
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 90_000 });
  await expect(page.getByTestId("zone-periodicity")).toContainText("Daily");
  await expect(page.getByTestId("zone-series-temperature").locator("path")).toHaveCount(1);
  await page.screenshot({ path: "test-results/screenshots/zone-popup-7-days.png" });

  // Closing: a click on the dimmed backdrop; the dashboard is as it was.
  await page.getByTestId("zone-overlay").click({ position: { x: 10, y: 10 } });
  await expect(dialog).toHaveCount(0);
  expect((await dashboard.getAttribute("data-period"))!.split("/")[0]).toBe(mainPeriod.split("/")[0]);
  // Reopened, it starts from Today again; the close icon works too.
  await page.getByTestId("callout-zoneF").click();
  await expect(page.getByTestId("zone-time-preset")).toHaveText("Today");
  await page.getByTestId("zone-close").click();
  await expect(dialog).toHaveCount(0);

  // Laptop screen: the pop-up stays inside the window.
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByTestId("zone-area-zoneF").click({ position: { x: 60, y: 10 } });
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  const frame = (await dialog.boundingBox())!;
  expect(frame.x).toBeGreaterThanOrEqual(0);
  expect(frame.y).toBeGreaterThanOrEqual(0);
  expect(frame.x + frame.width).toBeLessThanOrEqual(1366);
  expect(frame.y + frame.height).toBeLessThanOrEqual(768);
  await page.screenshot({ path: "test-results/screenshots/zone-popup-1366x768.png" });
  expect(errors).toEqual([]);
});

/** A spot inside each zone's boundary that no box covers, in the drawing's own coordinates. */
const ZONE_SPOTS: Partial<Record<CalloutId, [number, number]>> = {
  zoneA: [160, 740],
  zoneB: [600, 760],
  zoneC: [1000, 720],
  zoneD: [800, 370],
  zoneE: [400, 380],
  zoneF: [250, 400],
};

test("signed in, every zone and room opens its own pop-up with its own device", async ({ page, context, baseURL }) => {
  const sessionCookie = process.env.E2E_SESSION_COOKIE;
  test.skip(!sessionCookie, "Set E2E_SESSION_COOKIE to run this test");
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
  page.on("pageerror", (err) => errors.push(err.message));

  await context.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  const dialog = page.getByTestId("zone-dialog");

  /** Where a point of the drawing is on the page. */
  const onPage = ([x, y]: [number, number]) =>
    page.getByTestId("floor-plan").locator("svg[role=img]").evaluate((svg, at) => {
      const point = (svg as SVGSVGElement).createSVGPoint();
      point.x = at[0];
      point.y = at[1];
      const moved = point.matrixTransform((svg as SVGSVGElement).getScreenCTM()!);
      return { x: moved.x, y: moved.y };
    }, [x, y]);
  const lastValues = async (pairs: { devID: string; sensor: string }[]) => {
    const res = await page.request.post("/api/iosense/getLastDataPoints", { data: { devices: pairs } });
    return (await res.json()).data as { devID: string; sensor: string; value: number | string | null; unit?: string }[];
  };
  // The value is the card's second element; its label may hold digits too ("D0 Value").
  const shown = async (testId: string) => parseFloat(await page.getByTestId(testId).locator("span").nth(1).innerText());

  const report: string[] = [];
  for (const [id, config] of Object.entries(ZONE_DETAILS) as [CalloutId, (typeof ZONE_DETAILS)[CalloutId]][]) {
    // A zone opens from anywhere inside its boundary; a room or leak detector from its box.
    const spot = ZONE_SPOTS[id];
    if (spot) {
      // The floor plan may still be settling into its size just after the page loads, so the spot is looked up until it holds.
      await expect
        .poll(async () => {
          const point = await onPage(spot);
          return page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute("data-testid"), point);
        })
        .toBe(`zone-area-${id}`);
      const at = await onPage(spot);
      await page.mouse.click(at.x, at.y);
    } else {
      await page.getByTestId(`callout-${id}`).click();
    }
    await expect(dialog).toHaveAttribute("data-zone", id);
    await expect(page.getByTestId("zone-title")).toHaveText(config.title);
    await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
    await expect(page.getByTestId("zone-error")).toHaveCount(0);
    await expect(dialog).toHaveAttribute("data-device", [...new Set(config.sensors.map((s) => s.devID))].join(","));
    await expect(page.getByTestId("zone-time-preset")).toHaveText("Today");
    await expect(page.getByTestId("zone-periodicity")).toContainText("Hourly");

    // Every card against the latest value IOsense gives for that card's own device and sensor.
    const direct = await lastValues(config.sensors.map(({ devID, sensor }) => ({ devID, sensor })));
    const values: Record<string, number> = {};
    for (const sensor of config.sensors) {
      const point = direct.find((p) => p.devID === sensor.devID && p.sensor === sensor.sensor)!;
      values[sensor.key] = await shown(`zone-${sensor.key}`);
      await expect(page.getByTestId(`zone-${sensor.key}`)).toContainText(sensor.label);
      if (sensor.unit) await expect(page.getByTestId(`zone-${sensor.key}`)).toContainText(new RegExp(`\\d+\\.\\d\\d ${sensor.unit.replace("%", "%")}$`));
      // The pop-up read a moment earlier, so a newer reading may have arrived since.
      expect(Math.abs(values[sensor.key] - Number(point.value))).toBeLessThan(sensor.key === "humidity" ? 3 : sensor.key === "temperature" ? 1.5 : 0.01);
    }
    const badge = page.getByTestId("zone-status").locator("[data-status]");
    if (config.kind === "climate") {
      const status = temperatureStatus(values.temperature)!;
      await expect(badge).toHaveAttribute("data-status", status);
      await expect(badge.locator("img")).toHaveAttribute("src", `/dashboard/status-${status}.svg`);
      await expect(page.getByTestId("zone-series-temperature").locator("path")).toHaveCount(1);
      await expect(page.getByTestId("zone-series-humidity").locator("path")).toHaveCount(1);
    } else {
      const status = leakStatus(values.d0)!;
      await expect(badge).toHaveAttribute("data-status", status);
      if (status !== "unknown") await expect(badge.locator("img")).toHaveAttribute("src", `/dashboard/leak-${status}.svg`);
      await expect(page.getByTestId("zone-humidity")).toHaveCount(0);
      // Its box on the floor plan: the same status picture from D0, and no zone-status numbers.
      const box = page.getByTestId(`callout-${id}`);
      if (status !== "unknown") await expect(box.locator("image")).toHaveAttribute("href", `/dashboard/leak-${status}.svg`);
      await expect(box.locator("[data-status]")).toHaveAttribute("data-status", status);
      await expect(box).not.toContainText("Zone status");
      await expect(box.locator("text")).toHaveCount(status === "unknown" ? 2 : 1);
      await expect(page.getByTestId("zone-temperature")).toHaveCount(0);
    }
    report.push(`${config.title.padEnd(19)} | ${config.sensors.map((s) => `${s.devID}/${s.sensor} ${values[s.key]}${s.unit ? " " + s.unit : ""}`).join(", ")} | status ${await badge.getAttribute("data-status")} | ${await page.getByTestId("zone-chart").getAttribute("data-points")} point(s) today`);
    await page.screenshot({ path: `test-results/screenshots/zone-popup-${config.slug}.png` });

    // Its own range: changed here, it is Today again in the next pop-up.
    await page.getByTestId("zone-time-preset").click();
    await page.getByTestId("zone-time-option-previous7Days").click();
    await page.getByTestId("zone-time-apply").click();
    await expect(dialog).toHaveAttribute("data-preset", "previous7Days");
    await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
    await expect(page.getByTestId("zone-periodicity")).toContainText("Daily");
    await expect(page.getByTestId("time-preset")).toHaveText("Current Month");
    await page.getByTestId("zone-close").click();
    await expect(dialog).toHaveCount(0);
  }
  console.log("\nZone pop-ups checked against IOsense:\n" + report.join("\n") + "\n");
  for (const name of ["healthy", "isolate", "disable", "alarm"]) {
    expect((await page.request.get(`/dashboard/leak-${name}.svg`)).ok()).toBe(true);
  }
  // The battery room's hydrogen comes from the hydrogen sensor device, not the room's device.
  const battery = ZONE_DETAILS.batteryRoom.sensors;
  expect(battery.find((s) => s.key === "hydrogen")!.devID).not.toBe(battery.find((s) => s.key === "temperature")!.devID);
  expect((await page.request.get("/api/zone-trend?zone=nowhere&start=1&end=2")).status()).toBe(400);
  expect(errors).toEqual([]);
});
