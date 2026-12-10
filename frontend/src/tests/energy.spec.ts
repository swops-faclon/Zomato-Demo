import { expect, test, type Page } from "@playwright/test";
import { DG_ENERGY_SENSOR, ENERGY_METERS, ENERGY_SENSOR } from "../services/dashboard/config";
import { describePeriod, presetPeriod } from "../services/dashboard/period";

// EB / DG pop-up of the source table. The signed-in tests read the real IOsense API (no mocks).

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = "test-results/energy";
const OPTIONS = [
  "today", "yesterday", "currentWeek", "previousWeek", "previous7Days", "currentMonth",
  "previousMonth", "previous3Months", "previous12Months", "currentYear", "previousYear",
];

test("energy trend API refuses signed-out callers", async ({ request }) => {
  expect((await request.get("/api/energy-trend?meter=ZMGBMS_T1&source=eb&start=1&end=2")).status()).toBe(401);
});

test("signed out, every source row has an info icon and the pop-up opens empty", async ({ page }) => {
  await page.goto("/gurgaon");
  await expect(page.locator('[data-testid^="energy-info-"]')).toHaveCount(ENERGY_METERS.length);
  await page.getByTestId("energy-info-ZMGBMS_T3").click();
  await expect(page.getByTestId("energy-title")).toHaveText("SDB-03 S-1 (Incomer No.1)");
  await expect(page.getByTestId("energy-source")).toHaveValue("eb");
  await expect(page.getByTestId("zone-chart")).toHaveAttribute("data-points", "0");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("energy-dialog")).toHaveCount(0);
});

async function signIn(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL, httpOnly: true }]);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
}

const dialog = (page: Page) => page.getByTestId("energy-dialog");
const loaded = async (page: Page) => expect(dialog(page)).toHaveAttribute("data-loading", "false", { timeout: 90_000 });

/** The same question put straight to IOsense through the app's pass-through. */
async function direct(page: Page, devID: string, sensor: string, period: { startTime: number; endTime: number }) {
  const res = await page.request.post("/api/iosense/getWidgetData", {
    data: {
      startTime: period.startTime, endTime: period.endTime, timezone: "Asia/Kolkata",
      timeBucket: ["year", "month", "day", "hour"], timeFrame: "hour", type: "combinedBarLineChartV2", cycleTime: "00:00",
      config: [{ type: "device", devID, sensor, operator: "consumption", key: "value" }],
    },
  });
  const buckets = (await res.json()).data.data.hour as Record<string, { data: number }[]>;
  return Object.keys(buckets).sort().map((k) => Number(buckets[k][0].data));
}

test("signed in, an incomer's pop-up charts EB by default and DG on request, from its own sensors", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page, baseURL!);
  const before = await page.getByTestId("dashboard").getAttribute("data-period");

  // The first click can come before the page reacts to clicks: try again until the pop-up is open.
  await expect(async () => {
    await page.getByTestId("energy-info-ZMGBMS_T1").click();
    await expect(page.getByTestId("energy-title")).toHaveText("HVAC Panel S-1 (Incomer No.1)", { timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  // EB first, its own picker on Today, not linked.
  await expect(page.getByTestId("energy-source")).toHaveValue("eb");
  await expect(page.getByTestId("energy-source").locator("option")).toHaveText(["EB", "DG"]);
  await expect(dialog(page)).toHaveAttribute("data-linked", "false");
  await expect(page.getByTestId("energy-time-preset")).toHaveText("Today");
  await loaded(page);
  await expect(dialog(page)).toHaveAttribute("data-device", "ZMGBMS_T1");
  await expect(dialog(page)).toHaveAttribute("data-sensor", ENERGY_SENSOR);
  await expect(page.getByTestId("energy-chart-title")).toHaveText("EB Consumption Trend");
  await expect(page.getByTestId("energy-periodicity")).toContainText("Hourly");

  // The charted hours are IOsense's own figures for this meter's D30.
  const today = presetPeriod("today", Date.now());
  const eb = await page.request.get(`/api/energy-trend?meter=ZMGBMS_T1&source=eb&start=${today.startTime}&end=${today.endTime}`);
  const ebPoints = ((await eb.json()).data.points as { values: { value: number } }[]).map((p) => p.values.value);
  const ebDirect = await direct(page, "ZMGBMS_T1", ENERGY_SENSOR, today);
  console.log("ZMGBMS_T1 EB today, per hour:", ebPoints.map((v) => v.toFixed(2)).join(" "));
  // The running hour keeps counting between the two reads; every finished hour must agree.
  for (let i = 0; i < Math.min(ebPoints.length, ebDirect.length) - 1; i++) expect(Math.abs(ebPoints[i] - ebDirect[i])).toBeLessThan(0.01);
  await expect(page.getByTestId("zone-chart")).toHaveAttribute("data-points", String(ebPoints.length));

  // Tooltip: the hour and the reading.
  const chartBox = (await page.getByTestId("zone-chart").locator('svg[role="img"]').boundingBox())!;
  await page.mouse.move(chartBox.x + chartBox.width / 2, chartBox.y + chartBox.height / 2);
  await expect(page.getByTestId("zone-tooltip")).toContainText("EB Consumption:");
  await expect(page.getByTestId("zone-tooltip")).toContainText("kWh");
  await page.screenshot({ path: `${SHOTS}/eb-today.png` });

  // DG replaces the chart, from D66 of the same meter.
  await page.getByTestId("energy-source").selectOption("dg");
  await loaded(page);
  await expect(dialog(page)).toHaveAttribute("data-source", "dg");
  await expect(dialog(page)).toHaveAttribute("data-sensor", DG_ENERGY_SENSOR);
  await expect(page.getByTestId("energy-chart-title")).toHaveText("DG Consumption Trend");
  const dg = await page.request.get(`/api/energy-trend?meter=ZMGBMS_T1&source=dg&start=${today.startTime}&end=${today.endTime}`);
  const dgPoints = ((await dg.json()).data.points as { values: { value: number } }[]).map((p) => p.values.value);
  const dgDirect = await direct(page, "ZMGBMS_T1", DG_ENERGY_SENSOR, today);
  console.log("ZMGBMS_T1 DG today, per hour:", dgPoints.join(" "));
  for (let i = 0; i < Math.min(dgPoints.length, dgDirect.length) - 1; i++) expect(Math.abs(dgPoints[i] - dgDirect[i])).toBeLessThan(0.01);
  await page.screenshot({ path: `${SHOTS}/dg-today.png` });

  // The settings menu, as in the reference: one time control, four chart controls.
  await page.getByTestId("energy-settings").click();
  await expect(page.getByTestId("energy-settings-list")).toContainText("Time Controls");
  await expect(page.getByTestId("energy-settings-list")).toContainText("Chart Control");
  await expect(page.getByTestId("energy-settings-list").getByRole("switch")).toHaveText([
    "Link to Global Time Picker", "Data Points", "Data Labels", "Legends", "Gradient",
  ]);
  for (const [key, on] of [["linked", "false"], ["points", "true"], ["labels", "false"], ["legends", "true"], ["gradient", "false"]]) {
    await expect(page.getByTestId(`energy-setting-${key}`)).toHaveAttribute("aria-checked", on);
  }
  await page.getByTestId("energy-trend").screenshot({ path: `${SHOTS}/settings-menu.png` });
  // Chart controls: legend off, gradient on, labels on.
  await page.getByTestId("energy-setting-legends").click();
  await expect(page.getByTestId("zone-chart-legend")).toHaveCount(0);
  await page.getByTestId("energy-setting-gradient").click();
  await expect(page.getByTestId("zone-area-fill-value")).toHaveCount(1);
  await page.getByTestId("energy-setting-points").click();
  await expect(page.getByTestId("zone-series-value").locator("circle")).toHaveCount(0);

  // Linked: no second picker; the chart takes the dashboard picker's range (Current Month).
  await page.getByTestId("energy-setting-linked").click();
  await expect(dialog(page)).toHaveAttribute("data-linked", "true");
  await expect(page.getByTestId("energy-time-picker")).toHaveCount(0);
  await expect(page.getByTestId("energy-linked-range")).toContainText("Current Month");
  await page.keyboard.press("Escape");
  await loaded(page);
  const month = presetPeriod("currentMonth", Date.now());
  expect(Number((await dialog(page).getAttribute("data-period"))!.split("/")[0])).toBe(month.startTime);
  await expect(page.getByTestId("energy-periodicity")).toContainText("Daily");

  // DG's settings were DG's alone: EB of the same incomer is still unlinked, on Today, with its legend.
  await page.getByTestId("energy-source").selectOption("eb");
  await expect(dialog(page)).toHaveAttribute("data-linked", "false");
  await expect(page.getByTestId("energy-time-preset")).toHaveText("Today");
  await loaded(page);
  await expect(page.getByTestId("zone-chart-legend")).toHaveCount(1);
  await expect(page.getByTestId("zone-area-fill-value")).toHaveCount(0);

  // EB's own picker: the eleven ranges in order, and a pick changes this chart only.
  await page.getByTestId("energy-time-preset").click();
  await expect(page.locator('[data-testid^="energy-time-option-"]')).toHaveCount(OPTIONS.length);
  expect(
    await page.locator('[data-testid^="energy-time-option-"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")!.replace("energy-time-option-", ""))),
  ).toEqual(OPTIONS);
  await page.getByTestId("energy-time-option-previous7Days").click();
  await page.getByTestId("energy-time-apply").click();
  await loaded(page);
  await expect(page.getByTestId("energy-time-preset")).toHaveText("Previous 7 Days");
  await expect(page.getByTestId("energy-periodicity")).toContainText("Daily");
  expect(await page.getByTestId("dashboard").getAttribute("data-period")).toBe(before);
  await page.screenshot({ path: `${SHOTS}/eb-previous-7-days.png` });

  // The download menu of the chart.
  await page.getByTestId("energy-menu").click();
  await expect(page.getByTestId("energy-menu-list").getByRole("menuitem")).toHaveText([
    "View In full Screen", "Download SVG", "Download PNG", "Download JPEG", "Download CSV", "Download XLSX", "Download PDF",
  ]);
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByTestId("energy-menu-csv").click()]);
  expect(csv.suggestedFilename()).toMatch(/^ZMGBMS_T1-eb-consumption-.*\.csv$/);

  // Another incomer starts from its own defaults; coming back, the first one is as it was left.
  await page.getByTestId("energy-close").click();
  await page.getByTestId("energy-info-ZMGBMS_T9").click();
  await expect(page.getByTestId("energy-title")).toHaveText("UPS Input Panel S-2 (Incomer2)");
  await expect(page.getByTestId("energy-source")).toHaveValue("eb");
  await expect(page.getByTestId("energy-time-preset")).toHaveText("Today");
  await loaded(page);
  await expect(dialog(page)).toHaveAttribute("data-device", "ZMGBMS_T9");
  await page.getByTestId("energy-close").click();
  await page.getByTestId("energy-info-ZMGBMS_T1").click();
  await expect(page.getByTestId("energy-time-preset")).toHaveText("Previous 7 Days");
  await page.getByTestId("energy-source").selectOption("dg");
  await expect(dialog(page)).toHaveAttribute("data-linked", "true");

  // Linked, the chart follows the dashboard's picker when it changes.
  await page.getByTestId("energy-close").click();
  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-option-yesterday").click();
  await page.getByTestId("time-apply").click();
  await page.getByTestId("energy-info-ZMGBMS_T1").click();
  await expect(page.getByTestId("energy-linked-range")).toContainText("Yesterday");
  await loaded(page);
  const yesterday = presetPeriod("yesterday", Date.now());
  expect(await dialog(page).getAttribute("data-period")).toBe(`${yesterday.startTime}/${yesterday.endTime}`);
  await expect(page.getByTestId("energy-linked-range")).toContainText(describePeriod(yesterday));
  await page.getByTestId("energy-close").click();
  expect(errors).toEqual([]);
});

test("signed in, every incomer opens its own meter for EB and DG", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(240_000);
  await signIn(page, baseURL!);
  for (const meter of ENERGY_METERS) {
    await page.getByTestId(`energy-info-${meter.devID}`).click();
    await expect(page.getByTestId("energy-title")).toHaveText(meter.label);
    await loaded(page);
    await expect(dialog(page)).toHaveAttribute("data-device", meter.devID);
    await expect(dialog(page)).toHaveAttribute("data-sensor", ENERGY_SENSOR);
    const ebCount = await page.getByTestId("zone-chart").getAttribute("data-points");
    await page.getByTestId("energy-source").selectOption("dg");
    await loaded(page);
    await expect(dialog(page)).toHaveAttribute("data-sensor", DG_ENERGY_SENSOR);
    console.log(`${meter.label} [${meter.devID}]: EB ${ENERGY_SENSOR} ${ebCount} hourly points, DG ${DG_ENERGY_SENSOR} ${await page.getByTestId("zone-chart").getAttribute("data-points")} hourly points`);
    await page.getByTestId("energy-close").click();
    await expect(dialog(page)).toHaveCount(0);
  }
});
