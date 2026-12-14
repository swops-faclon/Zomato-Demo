import { expect, test, type Page } from "@playwright/test";
import { consumptionChange } from "../components/dashboard/ConsumptionCard";
import { AVERAGE_TEMPERATURE_CLUSTER, PEAK_DEMAND_CLUSTER, TOTAL_CONSUMPTION_CLUSTER } from "../services/dashboard/config";
import { comparisonPeriod, dateField, describePeriod, presetLabel, presetPeriod, siteTime, timeField } from "../services/dashboard/period";

// These tests talk to the real IOsense API (no mocks).

function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

const CARDS = ["floor-plan", "yoga-card", "ahu-card", "ups-card", "energy-card", "hvac-card", "vrv-card"];
const DESKTOP_SIZES = [
  { width: 2560, height: 1440 },
  { width: 1920, height: 1080 },
  { width: 1780, height: 1307 },
  { width: 1366, height: 768 },
];

/** The dashboard covers the window corner to corner, never scrolls, and its text is not stretched. */
async function expectExactFit(page: Page, prefix: string) {
  for (const viewport of DESKTOP_SIZES) {
    await page.setViewportSize(viewport);
    const scroll = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    }));
    expect(scroll).toEqual(viewport);
    expect(await page.getByTestId("dashboard").boundingBox()).toEqual({ x: 0, y: 0, ...viewport });
    for (const id of CARDS) {
      const card = (await page.getByTestId(id).boundingBox())!;
      expect(card.x + card.width).toBeLessThanOrEqual(viewport.width + 0.5);
      expect(card.y + card.height).toBeLessThanOrEqual(viewport.height + 0.5);
    }
    // Real text, no scaling transform anywhere above it.
    const transforms = await page.getByText("Total Energy Consumption").evaluate((el) => {
      const found: string[] = [];
      for (let node: Element | null = el; node; node = node.parentElement) found.push(getComputedStyle(node).transform);
      return found.filter((t) => t !== "none");
    });
    expect(transforms).toEqual([]);
    await page.screenshot({ path: `test-results/screenshots/${prefix}-${viewport.width}x${viewport.height}.png` });
  }
  // Phone: cards stack, no sideways scrolling.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: `test-results/screenshots/${prefix}-390x844.png`, fullPage: true });
}

test("signed out, the home page shows the empty layout and fills any screen", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/gurgaon");
  await expect(page).toHaveURL(/\/gurgaon$/);
  // The page streams in: wait until it is shown before measuring anything.
  await expect(page.getByTestId("dashboard")).toBeVisible();
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "false");
  await expect(page.getByTestId("signed-out-note")).toContainText("Not signed in to IOsense");
  await expect(page.locator("img[src*='layout.svg']")).toHaveCount(0);
  // Labels are there, values are not (no mock data).
  await expect(page.getByTestId("energy-card")).toContainText("HVAC Panel S-1 (Incomer No.1)");
  await expect(page.getByTestId("ups-card")).toContainText("UPS-1 (60KVA)");
  await expect(page.getByTestId("kpi-consumption")).not.toContainText(/\d/);
  await expect(page.getByTestId("kpi-temperature")).not.toContainText(/\d/);
  await expectExactFit(page, "layout");
  expect(errors).toEqual([]);
});

test("signed in, the same layout shows live IOsense data", async ({ page, context, baseURL }) => {
  // Needs a real session: a fresh one-time SSO token, or the value of an
  // existing iosense_session cookie.
  const ssoToken = process.env.IOSENSE_SSO_TOKEN;
  const sessionCookie = process.env.E2E_SESSION_COOKIE;
  test.skip(!ssoToken && !sessionCookie, "Set IOSENSE_SSO_TOKEN or E2E_SESSION_COOKIE to run this test");
  const errors = collectConsoleErrors(page);
  // Walks through every time range against the real API; the year-long ones are slow.
  test.setTimeout(420_000);

  await page.setViewportSize({ width: 1920, height: 1080 });
  if (ssoToken) {
    // The portal's link opens the locations page; Gurgaon's dashboard is one step on.
    await page.goto(`/?token=${encodeURIComponent(ssoToken)}`);
    await expect(page.getByTestId("locations-page")).toBeVisible();
    await page.goto("/gurgaon");
  } else {
    await context.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
    await page.goto("/gurgaon");
  }
  await expect(page).toHaveURL(/\/gurgaon$/);
  await expect(page.getByTestId("dashboard")).toBeVisible();
  await expect(page.getByTestId("signed-out-note")).toHaveCount(0);
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  await expect(page.getByTestId("kpi-consumption")).toContainText(/[\d,]+\.\d\d kWh/);
  await expect(page.getByTestId("kpi-demand")).toContainText(/[\d,]+\.\d\d kW/);
  await expect(page.getByTestId("kpi-temperature")).toContainText(/\d+\.\d\d °C/);
  await expect(page.getByTestId("callout-zoneA")).toContainText(/\d+\.\d °C/);

  const api = await page.request.get("/api/dashboard");
  expect(api.ok()).toBe(true);
  const body = await api.json();
  expect(typeof body.data.kpis.totalConsumptionKwh).toBe("number");
  expect(body.data.energy.rows).toHaveLength(6);

  // Comparison card: the cluster's consumption this month against the same days last month.
  const { comparison, period } = body.data;
  expect(comparison.previousLabel).toBe("Last Month");
  const earlier = comparisonPeriod(period).period;
  expect(comparison.previousPeriod).toEqual(earlier);
  expect(dateField(earlier.startTime)).toBe(dateField(presetPeriod("previousMonth", Date.now()).startTime));
  expect(comparison.currentKwh).toBeGreaterThan(0);
  expect(comparison.previousKwh).toBeGreaterThan(0);
  const card = page.getByTestId("kpi-consumption");
  const shownCurrent = Number(await card.getAttribute("data-current"));
  const shownPrevious = Number(await card.getAttribute("data-previous"));
  // The page was read moments before the API call, so the running month may have grown a little.
  expect(Math.abs(shownCurrent - comparison.currentKwh)).toBeLessThan(50);
  const percent = (Math.abs(shownCurrent - shownPrevious) / shownPrevious) * 100;
  await expect(page.getByTestId("consumption-current")).toHaveText(/^[\d,]+\.\d\d kWh$/);
  await expect(page.getByTestId("consumption-change")).toContainText(`(${percent.toFixed(2)} %)`);
  await expect(card).toHaveAttribute("data-change", shownCurrent > shownPrevious ? "up" : "down");
  await expect(page.getByTestId("consumption-change")).toHaveCSS(
    "color",
    shownCurrent > shownPrevious ? "rgb(217, 45, 32)" : "rgb(0, 162, 81)",
  );
  await page.getByTestId("kpi-consumption").screenshot({ path: "test-results/screenshots/consumption-card.png" });

  // Global time picker: Current Month by default; consumption follows the picked range, live values stay.
  const dashboard = page.getByTestId("dashboard");
  await expect(dashboard).toHaveAttribute("data-preset", "currentMonth");
  await expect(page.getByTestId("kpi-consumption")).not.toContainText("Current Month");
  const monthPeriod = (await dashboard.getAttribute("data-period"))!;

  // Energy card "Today's EB / DG": the clusters' consumption today against the whole previous day.
  for (const [testId, figures] of [
    ["energy-eb-today", body.data.energy.today.ebKwh],
    ["energy-dg-today", body.data.energy.today.dgKwh],
  ] as const) {
    const box = page.getByTestId(testId);
    expect(typeof figures.current).toBe("number");
    expect(typeof figures.previous).toBe("number");
    await expect(box).toContainText(/[\d,]+\.\d kWh/);
    const shownToday = Number(await box.getAttribute("data-current"));
    const shownBefore = Number(await box.getAttribute("data-previous"));
    expect(Math.abs(shownBefore - figures.previous)).toBeLessThan(0.01);
    const difference = Math.round((shownToday - shownBefore) * 100) / 100;
    await expect(box).toHaveAttribute("data-change", difference > 0 ? "up" : difference < 0 ? "down" : "same");
    if (difference !== 0 && shownBefore > 0) {
      await expect(box).toContainText(`(${((Math.abs(shownToday - shownBefore) / shownBefore) * 100).toFixed(2)} %)`);
    }
  }
  // The table's bottom row shows the same today's figures as the two boxes.
  const oneDecimal = (value: number) => value.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  await expect(page.getByTestId("energy-table-total-eb")).toHaveText(
    oneDecimal(Number(await page.getByTestId("energy-eb-today").getAttribute("data-current"))),
  );
  await expect(page.getByTestId("energy-table-total-dg")).toHaveText(
    oneDecimal(Number(await page.getByTestId("energy-dg-today").getAttribute("data-current"))),
  );
  // The yoga card: Total, ON and OFF per location, counted from live readings (checked against IOsense in yoga.spec.ts).
  for (const slug of ["st1-location", "st3-location"]) {
    await expect(page.getByTestId(`yoga-${slug}-total`)).toHaveText(/Total\s*6/);
    await expect(page.getByTestId(`yoga-${slug}-total`).locator("img")).toHaveAttribute("src", "/dashboard/info.svg");
    await expect(page.getByTestId(`yoga-${slug}-on`).locator("img")).toHaveAttribute("alt", "ON");
    await expect(page.getByTestId(`yoga-${slug}-off`).locator("img")).toHaveCount(2);
  }
  await page.getByTestId("yoga-card").screenshot({ path: "test-results/screenshots/yoga-card.png" });
  // The floor's one BTU meter is shown in the BTU 3 box, as today's consumption.
  // BTU 1 and BTU 2 have no device: they show the placeholder figures from config (dummy data).
  await expect(page.getByTestId("hvac-btu-1")).toContainText("18.5 kWh");
  await expect(page.getByTestId("hvac-btu-2")).toContainText("22.3 kWh");
  const meters = body.data.hvac.meters as { value: number }[];
  expect(Math.abs(body.data.hvac.totalKwh - (meters[0].value + meters[1].value + meters[2].value))).toBeLessThan(0.001);
  await expect(page.getByTestId("hvac-btu-3")).toContainText(/[\d,.]+ kWh/);
  const btuToday = presetPeriod("today", Date.now());
  const btuDirect = await page.request.post("/api/iosense/getWidgetData", {
    data: {
      startTime: btuToday.startTime, endTime: btuToday.endTime, timezone: "Asia/Kolkata", timeBucket: ["year", "month"],
      timeFrame: "month", type: "combinedBarLineChartV2", cycleTime: "00:00",
      config: [{ type: "device", devID: "BMSINT_PP29", sensor: "D6", operator: "consumption", key: "btu" }],
    },
  });
  const btuPoints = Object.values((await btuDirect.json()).data.data.month as Record<string, { data: number }[]>);
  // The meter keeps counting between the two reads, so a small gap is allowed.
  expect(Math.abs(btuPoints[0][0].data - body.data.hvac.meters[2].value)).toBeLessThan(5);
  expect(body.data.hvac.meters[0].value).toBe(18.5);
  // The same second opinion, straight from IOsense: the whole previous day of the EB cluster.
  const dayBefore = presetPeriod("yesterday", Date.now());
  const direct = await page.request.post("/api/iosense/getWidgetData", {
    data: {
      startTime: dayBefore.startTime, endTime: dayBefore.endTime, timezone: "Asia/Kolkata", timeBucket: ["year", "month"],
      timeFrame: "month", type: "combinedBarLineChartV2", cycleTime: "00:00",
      config: [{ type: "cluster", clusterID: TOTAL_CONSUMPTION_CLUSTER.id, operator: "consumption", clusterOperator: "sum", key: "value" }],
    },
  });
  const directPoints = Object.values((await direct.json()).data.data.month as Record<string, { data: number }[]>);
  expect(Math.abs(directPoints[0][0].data - body.data.energy.today.ebKwh.previous)).toBeLessThan(0.01);

  // Energy card "Total": the cluster's consumption today, on any range (the same read as Today's EB).
  const totalText = (await page.getByTestId("energy-total").textContent())!;
  expect(totalText).toMatch(/^[\d,]+\.\d kWh$/);
  expect(body.data.energy.totalKwh).toBe(body.data.energy.today.ebKwh.current);
  expect(body.data.energy.totalKwh).toBeLessThan(comparison.currentKwh);

  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-option-today").click();
  await page.getByTestId("time-apply").click();
  await expect(dashboard).not.toHaveAttribute("data-period", monthPeriod, { timeout: 60_000 });
  const todayBody = await (await page.request.get(`/api/dashboard?start=${presetPeriod("today", Date.now()).startTime}&end=${Date.now()}`)).json();
  expect(Math.abs(todayBody.data.energy.totalKwh - body.data.energy.totalKwh)).toBeLessThan(50);
  expect(Math.abs(todayBody.data.energy.totalKwh - todayBody.data.comparison.currentKwh)).toBeLessThan(50);
  await expect(page.getByTestId("energy-total")).toHaveText(/^[\d,]+\.\d kWh$/);
  await expect(page.getByTestId("consumption-previous")).toContainText(/^Last Month \([\d,]+\.\d\d kWh\)$/);
  await expect(page.getByTestId("energy-card")).toContainText("Today’s EB (Grid)");
  const todayKwh = Number((await dashboard.getAttribute("data-total-kwh"))!);
  expect(todayKwh).toBeLessThan(body.data.kpis.totalConsumptionKwh);
  await expect(page.getByTestId("kpi-temperature")).toContainText(/\d+\.\d\d °C/);

  // Every range: the request sent, the backend's answer and the values on screen must agree.
  const LABELS = {
    yesterday: "Last Month", currentWeek: "Last Month", previousWeek: "Last Month", previous7Days: "Last Month",
    previousMonth: "Last Month", previous3Months: "Previous 3 Months", previous12Months: "Previous 12 Months",
    currentYear: "Last Year", previousYear: "Previous 12 Months",
  } as const;
  const kwh = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const stamp = (ms: number) => `${dateField(ms)} ${timeField(ms)}`;
  // Asks IOsense directly (through the app's data API) for the cluster's consumption, as a second opinion.
  const clusterDirect = async (startTime: number, endTime: number) => {
    const res = await page.request.post("/api/iosense/getWidgetData", {
      data: {
        startTime, endTime, timezone: "Asia/Kolkata", timeBucket: ["year", "month"], timeFrame: "month",
        type: "combinedBarLineChartV2", cycleTime: "00:00",
        config: [{ type: "cluster", clusterID: TOTAL_CONSUMPTION_CLUSTER.id, operator: "consumption", clusterOperator: "sum", key: "total" }],
      },
    });
    expect(res.ok()).toBe(true);
    const months = (await res.json()).data.data.month as Record<string, { data: number | string }[]>;
    const keys = Object.keys(months).sort((a, b) => Number(a.split("-")[0]) - Number(b.split("-")[0]));
    const total = keys.reduce((sum, key) => sum + (typeof months[key][0].data === "number" ? months[key][0].data : 0), 0);
    return {
      total,
      firstStart: keys.length ? Number(keys[0].split("-")[0]) : NaN,
      lastEnd: keys.length ? Number(keys[keys.length - 1].split("-")[1]) : NaN,
    };
  };
  // The same second opinion for the peak-demand and temperature clusters: the monthly values as IOsense gives them.
  const clusterMonths = async (clusterID: string, operator: string, clusterOperator: string, startTime: number, endTime: number) => {
    const res = await page.request.post("/api/iosense/getWidgetData", {
      data: {
        startTime, endTime, timezone: "Asia/Kolkata", timeBucket: ["year", "month"], timeFrame: "month",
        type: "combinedBarLineChartV2", cycleTime: "00:00",
        config: [{ type: "cluster", clusterID, operator, clusterOperator, key: "value" }],
      },
    });
    expect(res.ok()).toBe(true);
    const months = (await res.json()).data.data.month as Record<string, { data: number | string }[]>;
    return Object.entries(months)
      .map(([key, points]) => ({ length: Number(key.split("-")[1]) - Number(key.split("-")[0]), value: points[0].data }))
      .filter((m): m is { length: number; value: number } => typeof m.value === "number" && m.value !== 0);
  };
  const peakDirect = async (p: { startTime: number; endTime: number }) => {
    const months = await clusterMonths(PEAK_DEMAND_CLUSTER.id, "mean", "mean", p.startTime, p.endTime);
    const weight = months.reduce((sum, m) => sum + m.length, 0);
    return months.length ? months.reduce((sum, m) => sum + m.value * m.length, 0) / weight : null;
  };
  const temperatureDirect = async (p: { startTime: number; endTime: number }) => {
    const months = await clusterMonths(AVERAGE_TEMPERATURE_CLUSTER.id, "mean", "mean", p.startTime, p.endTime);
    const weight = months.reduce((sum, m) => sum + m.length, 0);
    return months.length ? months.reduce((sum, m) => sum + m.value * m.length, 0) / weight : null;
  };
  const report: string[] = [];
  for (const id of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
    await page.getByTestId("time-preset").click();
    await page.getByTestId(`time-option-${id}`).click();
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) => {
          if (!r.url().includes("/api/dashboard?")) return false;
          // The answer to this choice, not a periodic refresh of the previous one.
          const q = new URL(r.url()).searchParams;
          const [s0, e0] = [Number(q.get("start")), Number(q.get("end"))];
          return id === "previous7Days" ? e0 - s0 === 7 * 86_400_000 : s0 === presetPeriod(id, Date.now()).startTime;
        },
        { timeout: 90_000 },
      ),
      page.getByTestId("time-apply").click(),
    ]);
    // 1–4. Label, start, end and the parameters sent: epoch milliseconds, site time.
    const sent = new URL(response.url()).searchParams;
    const [start, end] = [Number(sent.get("start")), Number(sent.get("end"))];
    const expected = presetPeriod(id, end);
    if (id === "previous7Days") expect(end - start).toBe(7 * 86_400_000);
    else expect(start).toBe(presetPeriod(id, Date.now()).startTime);
    if (["yesterday", "previousWeek", "previousMonth", "previous3Months", "previous12Months", "previousYear"].includes(id)) {
      expect(end).toBe(presetPeriod(id, Date.now()).endTime);
    } else {
      expect(Math.abs(end - Date.now())).toBeLessThan(60_000);
      expect(start).toBe(expected.startTime);
    }
    await expect(page.getByTestId("time-preset")).toHaveText(presetLabel(id));
    await expect(page.getByTestId("time-dates")).toHaveText(describePeriod({ startTime: start, endTime: end }));

    // 5. The backend's answer is for exactly that range, and for the matching earlier range.
    expect(response.status()).toBe(200);
    const answer = (await response.json()).data;
    expect(answer.period.startTime).toBe(start);
    expect(answer.period.endTime).toBeLessThanOrEqual(end);
    expect(end - answer.period.endTime).toBeLessThan(60_000);
    expect(answer.comparison.previousPeriod).toEqual(comparisonPeriod(answer.period).period);
    expect(answer.comparison.previousLabel).toBe(LABELS[id]);

    // 6–7. What is on screen is what the backend answered.
    await expect(dashboard).toHaveAttribute("data-period", `${answer.period.startTime}/${answer.period.endTime}`);
    await expect(dashboard).toHaveAttribute("data-loading", "false");
    await expect(page.getByTestId("refresh-error")).toHaveCount(0);
    const { currentKwh, previousKwh } = answer.comparison;
    await expect(page.getByTestId("consumption-current")).toHaveText(currentKwh === null ? "No data" : `${kwh(currentKwh)} kWh`);
    await expect(page.getByTestId("consumption-previous")).toHaveText(
      `${LABELS[id]} (${previousKwh === null ? "no data" : `${kwh(previousKwh)} kWh`})`,
    );
    if (currentKwh !== null && previousKwh !== null) {
      await expect(page.getByTestId("consumption-change")).toContainText(
        `(${(Math.abs((currentKwh - previousKwh) / previousKwh) * 100).toFixed(2)} %)`,
      );
    } else {
      await expect(page.getByTestId("consumption-change")).toHaveText("");
    }
    // The energy table's total is the sum of its rows.
    const rows = answer.energy.rows.map((r: { ebKwh: number | null }) => r.ebKwh ?? 0);
    if (answer.energy.ebKwh !== null) {
      expect(Math.abs(answer.energy.ebKwh - rows.reduce((a: number, b: number) => a + b, 0))).toBeLessThan(0.01);
    }

    // Second opinion straight from IOsense: same range, no day cut off at either end, same total.
    const direct = await clusterDirect(answer.period.startTime, answer.period.endTime);
    // IOsense cuts bucket times to the whole second.
    expect(Math.abs(direct.firstStart - answer.period.startTime)).toBeLessThan(1000);
    expect(answer.period.endTime - direct.lastEnd).toBeGreaterThanOrEqual(0);
    // IOsense rounds bucket ends to the second and may serve the running bucket a few minutes old.
    expect(answer.period.endTime - direct.lastEnd).toBeLessThan(10 * 60_000);
    expect(Math.abs(direct.total - (currentKwh ?? 0))).toBeLessThanOrEqual(Math.max(0.01, (currentKwh ?? 0) * 0.005));
    const before = await clusterDirect(answer.comparison.previousPeriod.startTime, answer.comparison.previousPeriod.endTime);
    expect(Math.abs(before.total - (previousKwh ?? 0))).toBeLessThanOrEqual(Math.max(0.01, (previousKwh ?? 0) * 0.005));

    // Peak Demand and Average Temperature: same range, same earlier range, shown as answered.
    const lines: string[] = [];
    for (const [name, unit, values, direct] of [
      ["demand", "kW", answer.comparison.peakKw, peakDirect],
      ["temperature", "°C", answer.comparison.temperatureC, temperatureDirect],
    ] as const) {
      const { current, previous } = values as { current: number | null; previous: number | null };
      await expect(page.getByTestId(`${name}-current`)).toHaveText(current === null ? "No data" : `${kwh(current)} ${unit}`);
      await expect(page.getByTestId(`${name}-previous`)).toHaveText(
        `${LABELS[id]} (${previous === null ? "no data" : `${kwh(previous)} ${unit}`})`,
      );
      if (current !== null && previous !== null) {
        await expect(page.getByTestId(`kpi-${name}`)).toHaveAttribute(
          "data-change",
          // The card's own rule: the difference as shown (two decimals) decides, so a rounding-sized gap is "same".
          Math.round((current - previous) * 100) / 100 === 0 ? "same" : current > previous ? "up" : "down",
        );
        if (Math.round((current - previous) * 100) / 100 !== 0) {
          await expect(page.getByTestId(`${name}-change`)).toContainText(
            `${kwh(Math.abs(current - previous))} (${(Math.abs((current - previous) / previous) * 100).toFixed(2)} %)`,
          );
        }
      } else {
        await expect(page.getByTestId(`${name}-change`)).toHaveText("");
      }
      const [directNow, directBefore] = [await direct(answer.period), await direct(answer.comparison.previousPeriod)];
      // A running range keeps moving between the two reads; allow half a percent.
      for (const [shownValue, directValue] of [[current, directNow], [previous, directBefore]] as const) {
        if (shownValue === null || directValue === null) expect(directValue).toBe(shownValue);
        else expect(Math.abs(directValue - shownValue)).toBeLessThanOrEqual(Math.max(0.01, Math.abs(shownValue) * 0.005));
      }
      lines.push(
        `${name} ${current === null ? "no data" : `${kwh(current)} ${unit}`} (direct ${directNow === null ? "no data" : kwh(directNow)})` +
          ` vs ${previous === null ? "no data" : `${kwh(previous)} ${unit}`} (direct ${directBefore === null ? "no data" : kwh(directBefore)})`,
      );
    }

    report.push(
      `${presetLabel(id).padEnd(18)} | ${stamp(start)} → ${stamp(end)} | start=${start} end=${end}` +
        ` | cluster ${currentKwh === null ? "no data" : kwh(currentKwh)} (IOsense direct ${kwh(direct.total)})` +
        ` | ${LABELS[id]} ${stamp(answer.comparison.previousPeriod.startTime)} → ${stamp(answer.comparison.previousPeriod.endTime)}:` +
        ` ${previousKwh === null ? "no data" : kwh(previousKwh)} (direct ${kwh(before.total)})` +
        ` | table EB ${answer.energy.ebKwh === null ? "no data" : kwh(answer.energy.ebKwh)}` +
        ` | ${lines.join(" | ")}`,
    );
  }
  console.log(`\nTime ranges checked against IOsense:\n${report.join("\n")}\n`);

  // While a new range is being read, the old range's figures are not shown.
  await page.route("**/api/dashboard?*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-option-previousWeek").click();
  await page.getByTestId("time-apply").click();
  await expect(page.getByTestId("consumption-current")).toHaveText("Loading…");
  await expect(page.getByTestId("demand-current")).toHaveText("Loading…");
  await expect(page.getByTestId("temperature-current")).toHaveText("Loading…");
  await expect(page.getByTestId("consumption-previous")).toHaveText("");
  await expect(page.getByTestId("consumption-change")).toHaveText("");
  await expect(dashboard).toHaveAttribute("data-total-kwh", "");
  await expect(page.getByTestId("consumption-current")).toHaveText(/^[\d,]+\.\d\d kWh$/, { timeout: 30_000 });
  await page.unroute("**/api/dashboard?*");

  // Custom range typed into the fields: yesterday only.
  const yesterday = presetPeriod("yesterday", Date.now());
  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-start-date").fill(dateField(yesterday.startTime));
  await page.getByTestId("time-start-time").fill("00:00");
  await page.getByTestId("time-end-date").fill(dateField(yesterday.startTime));
  await page.getByTestId("time-end-time").fill("23:59");
  await expect(page.getByTestId("time-option-custom")).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: "test-results/screenshots/time-picker-custom.png" });
  await page.getByTestId("time-apply").click();
  await expect(dashboard).toHaveAttribute("data-period", `${yesterday.startTime}/${yesterday.startTime + 86_340_000}`, { timeout: 60_000 });
  await expect(page.getByTestId("time-preset")).toHaveText("Custom");
  // The "Today's" boxes do not follow the picked range.
  await expect(page.getByTestId("energy-eb-today")).toContainText("Today’s EB (Grid)");
  await expect(page.getByTestId("energy-eb-today")).toContainText(/[\d,]+\.\d kWh/);

  // An end before the start cannot be applied.
  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-end-date").fill("01/01/2020");
  await expect(page.getByTestId("time-error")).toContainText("after the start");
  await expect(page.getByTestId("time-apply")).toBeDisabled();
  await page.getByTestId("time-cancel").click();
  await expect(page.getByTestId("time-panel")).toHaveCount(0);

  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-option-currentMonth").click();
  await page.getByTestId("time-apply").click();
  await expect(dashboard).toHaveAttribute("data-preset", "currentMonth");
  await expectExactFit(page, "dashboard");
  expect(errors).toEqual([]);
});

test("time picker: default look, options and panel match the design", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/gurgaon");
  const picker = page.getByTestId("time-picker");
  await expect(picker).toBeVisible();
  await expect(picker).toContainText("Duration :");
  await expect(page.getByTestId("time-preset")).toHaveText("Current Month");
  const month = presetPeriod("currentMonth", Date.now());
  await expect(page.getByTestId("time-dates")).toHaveText(describePeriod(month));
  const box = (await picker.boundingBox())!;
  // At the left of the top bar, which is straight under the strip of floor tabs; the tabs are under the location bar.
  const tabs = (await page.locator('[data-testid="floor-tabs"]:visible').boundingBox())!;
  const bar = (await page.locator('[data-testid="location-bar"]:visible').boundingBox())!;
  expect(bar.y).toBeLessThan(40);
  expect(tabs.y - (bar.y + bar.height)).toBeLessThan(40);
  expect(box.x).toBeLessThan(40);
  expect(box.y - (tabs.y + tabs.height)).toBeLessThan(40);
  await picker.screenshot({ path: "test-results/screenshots/time-picker-closed.png" });

  await page.getByTestId("time-preset").click();
  const panel = page.getByTestId("time-panel");
  await expect(panel.locator("ul button")).toHaveText([
    "Custom", "Today", "Yesterday", "Current Week", "Previous Week", "Previous 7 Days",
    "Current Month", "Previous Month", "Previous 3 Months", "Previous 12 Months", "Current Year", "Previous Year",
  ]);
  await expect(page.getByTestId("time-option-currentMonth")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("time-start-date")).toHaveValue(dateField(month.startTime));
  await expect(page.getByTestId("time-start-time")).toHaveValue("00:00");
  await expect(page.getByTestId("time-end-date")).toHaveValue(dateField(month.endTime));
  await expect(page.getByTestId("time-day-1")).toHaveAttribute("aria-pressed", "true");
  // The whole panel is on screen.
  const panelBox = (await panel.boundingBox())!;
  expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(1080);
  await page.screenshot({ path: "test-results/screenshots/time-picker-open.png" });

  // Picking a range fills the fields; two clicks in the calendar make a custom range.
  await page.getByTestId("time-option-previousMonth").click();
  const previous = presetPeriod("previousMonth", Date.now());
  await expect(page.getByTestId("time-start-date")).toHaveValue(dateField(previous.startTime));
  await expect(page.getByTestId("time-end-date")).toHaveValue(dateField(previous.endTime));
  await expect(page.getByTestId("time-end-time")).toHaveValue("23:59");
  await page.getByTestId("time-day-3").click();
  await page.getByTestId("time-day-9").click();
  await expect(page.getByTestId("time-option-custom")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("time-start-date")).toHaveValue(/^03\//);
  await expect(page.getByTestId("time-end-date")).toHaveValue(/^09\//);
  await page.getByTestId("time-apply").click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId("time-preset")).toHaveText("Custom");

  // Escape closes without changing the choice.
  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-option-today").click();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId("time-preset")).toHaveText("Custom");
  expect(errors).toEqual([]);
});

test("every ready-made range has the right start and end", () => {
  // Friday 4 Dec 2026, 15:30 at the site (Asia/Kolkata).
  const now = siteTime(2026, 11, 4, 15, 30);
  const range = (id: Parameters<typeof presetPeriod>[0]) => {
    const p = presetPeriod(id, now);
    return `${dateField(p.startTime)} ${timeField(p.startTime)} - ${dateField(p.endTime)} ${timeField(p.endTime)}`;
  };
  expect(range("today")).toBe("04/12/2026 00:00 - 04/12/2026 15:30");
  expect(range("yesterday")).toBe("03/12/2026 00:00 - 03/12/2026 23:59");
  expect(range("currentWeek")).toBe("30/11/2026 00:00 - 04/12/2026 15:30");
  expect(range("previousWeek")).toBe("23/11/2026 00:00 - 29/11/2026 23:59");
  expect(range("previous7Days")).toBe("27/11/2026 15:30 - 04/12/2026 15:30");
  expect(range("currentMonth")).toBe("01/12/2026 00:00 - 04/12/2026 15:30");
  expect(range("previousMonth")).toBe("01/11/2026 00:00 - 30/11/2026 23:59");
  expect(range("previous3Months")).toBe("01/09/2026 00:00 - 30/11/2026 23:59");
  expect(range("previous12Months")).toBe("01/12/2025 00:00 - 30/11/2026 23:59");
  expect(range("currentYear")).toBe("01/01/2026 00:00 - 04/12/2026 15:30");
  expect(range("previousYear")).toBe("01/01/2025 00:00 - 31/12/2025 23:59");
  // Edges: a Monday, a Sunday, January, and a leap-year February.
  const at = (y: number, m: number, d: number, id: Parameters<typeof presetPeriod>[0]) => {
    const p = presetPeriod(id, siteTime(y, m, d, 0, 5));
    return `${dateField(p.startTime)} - ${dateField(p.endTime)}`;
  };
  expect(at(2026, 10, 30, "currentWeek")).toBe("30/11/2026 - 30/11/2026");
  expect(at(2026, 11, 6, "currentWeek")).toBe("30/11/2026 - 06/12/2026");
  expect(at(2026, 11, 6, "previousWeek")).toBe("23/11/2026 - 29/11/2026");
  expect(at(2027, 0, 15, "previousMonth")).toBe("01/12/2026 - 31/12/2026");
  expect(at(2027, 0, 15, "previous3Months")).toBe("01/10/2026 - 31/12/2026");
  expect(at(2028, 2, 10, "previousMonth")).toBe("01/02/2028 - 29/02/2028");
  expect(describePeriod(presetPeriod("currentMonth", now))).toBe("01 Dec 2026 - 04 Dec 2026");
});

test("comparison period and percentage follow the rules", () => {
  const show = (p: { startTime: number; endTime: number }) =>
    `${dateField(p.startTime)} ${timeField(p.startTime)} - ${dateField(p.endTime)} ${timeField(p.endTime)}`;
  const now = siteTime(2026, 11, 4, 15, 30);
  // 1–4 Dec is compared with 1–4 Nov, the same number of days.
  const month = comparisonPeriod(presetPeriod("currentMonth", now));
  expect(show(month.period)).toBe("01/11/2026 00:00 - 04/11/2026 15:30");
  expect(month.label).toBe("Last Month");
  expect(show(comparisonPeriod(presetPeriod("today", now)).period)).toBe("04/11/2026 00:00 - 04/11/2026 15:30");
  // Whole calendar months are compared with the whole months just before.
  expect(show(comparisonPeriod(presetPeriod("previousMonth", now)).period)).toBe("01/10/2026 00:00 - 31/10/2026 23:59");
  const quarter = comparisonPeriod(presetPeriod("previous3Months", now));
  expect(show(quarter.period)).toBe("01/06/2026 00:00 - 31/08/2026 23:59");
  expect(quarter.label).toBe("Previous 3 Months");
  expect(show(comparisonPeriod(presetPeriod("previous12Months", now)).period)).toBe("01/12/2024 00:00 - 30/11/2025 23:59");
  // A whole month typed into the fields (end 23:59) counts as a whole month too.
  const typedNov = { startTime: siteTime(2026, 10, 1), endTime: siteTime(2026, 10, 30, 23, 59) };
  expect(show(comparisonPeriod(typedNov).period)).toBe("01/10/2026 00:00 - 31/10/2026 23:59");
  // March is compared with the whole of February, in a leap year too.
  const march28 = comparisonPeriod(presetPeriod("previousMonth", siteTime(2028, 3, 10)));
  expect(show(march28.period)).toBe("01/02/2028 00:00 - 29/02/2028 23:59");
  // Current Year: the same dates one year earlier; 29 Feb has no twin in a normal year.
  const thisYear = comparisonPeriod(presetPeriod("currentYear", now));
  expect(show(thisYear.period)).toBe("01/01/2025 00:00 - 04/12/2025 15:30");
  expect(thisYear.label).toBe("Last Year");
  const leapDay = comparisonPeriod(presetPeriod("currentYear", siteTime(2028, 1, 29, 12, 0)));
  expect(show(leapDay.period)).toBe("01/01/2027 00:00 - 28/02/2027 12:00");
  // Across a year change: January is compared with December.
  expect(show(comparisonPeriod(presetPeriod("currentMonth", siteTime(2027, 0, 3, 9, 0))).period)).toBe("01/12/2026 00:00 - 03/12/2026 09:00");
  expect(show(comparisonPeriod(presetPeriod("currentWeek", now)).period)).toBe("30/10/2026 00:00 - 03/11/2026 15:30");
  // The 31st has no twin in a shorter month: it falls back to that month's last day.
  const march31 = { startTime: siteTime(2026, 2, 1), endTime: siteTime(2026, 2, 31, 10, 0) };
  expect(show(comparisonPeriod(march31).period)).toBe("01/02/2026 00:00 - 28/02/2026 23:59");
  const year = comparisonPeriod(presetPeriod("previousYear", now));
  expect(year.label).toBe("Previous 12 Months");
  expect(show(year.period)).toBe("01/01/2024 00:00 - 31/12/2024 23:59");
  // Any other long range: the period of the same length just before.
  const odd = comparisonPeriod({ startTime: siteTime(2026, 8, 10), endTime: siteTime(2026, 10, 20) });
  expect(odd.label).toBe("Previous Period");
  expect(odd.period.endTime).toBe(siteTime(2026, 8, 10) - 1);

  expect(consumptionChange(7269.74, 6978.88)).toMatchObject({ direction: "up" });
  expect(consumptionChange(7269.74, 6978.88)!.percent!.toFixed(2)).toBe("4.17");
  expect(consumptionChange(7269.74, 6978.88)!.difference.toFixed(2)).toBe("290.86");
  expect(consumptionChange(900, 1000)).toMatchObject({ direction: "down", percent: 10 });
  expect(consumptionChange(500, 500)).toMatchObject({ direction: "same", percent: 0 });
  // No division by zero, and nothing invented when a value is missing.
  expect(consumptionChange(500, 0)).toMatchObject({ direction: "up", percent: null });
  expect(consumptionChange(0, 0)).toMatchObject({ direction: "same", percent: null });
  expect(consumptionChange(500, null)).toBeNull();
  expect(consumptionChange(null, 500)).toBeNull();
});

test("dashboard data API refuses a bad time range", async ({ request, baseURL }) => {
  const sessionCookie = process.env.E2E_SESSION_COOKIE;
  test.skip(!sessionCookie, "Set E2E_SESSION_COOKIE to run this test");
  const headers = { Cookie: `iosense_session=${sessionCookie}; bms_access=${process.env.E2E_MASTER_COOKIE}` };
  const now = Date.now();
  for (const query of [`start=${now}&end=${now - 1000}`, `start=${now}`, "start=abc&end=def", `start=0&end=${now}`]) {
    const res = await request.get(`${baseURL}/api/dashboard?${query}`, { headers });
    expect(res.status(), query).toBe(400);
  }
});

test("a session IOsense rejects is ended and the empty layout is shown", async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "iosense_session", value: encodeURIComponent(JSON.stringify({ token: "not-a-real-jwt" })), url: baseURL! },
  ]);
  await page.goto("/gurgaon");
  // The session is ended and the locations page opens, signed out; no reading is shown.
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("locations-page")).toBeVisible();
  await expect(page.getByTestId("dashboard")).toHaveCount(0);
  expect((await context.cookies()).find((c) => c.name === "iosense_session")).toBeUndefined();
});

test("deep link is remembered across the login redirect", async ({ page }) => {
  await page.goto("/reports?range=week");
  await expect(page).toHaveURL(/\/login\?next=%2Freports%3Frange%3Dweek$/);
});

test("invalid token in the URL is rejected by IOsense and removed from the URL", async ({ page }) => {
  await page.goto("/?token=not-a-real-sso-token");
  await expect(page).toHaveURL(/\/login\?error=/);
  expect(page.url()).not.toContain("not-a-real-sso-token");
  await expect(page.getByTestId("login-error")).toContainText("Invalid or expired token");
  await page.screenshot({ path: "test-results/screenshots/login-invalid-token.png", fullPage: true });
});

test("the sign-in pages take an SSO token and nothing else; a token is never put in the address", async ({ browser, baseURL, request }) => {
  // A browser nobody is signed in on (this project's own pages carry the master user's cookie).
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  for (const path of ["/login", "/signin", "/admin"]) {
    await page.goto(path);
    // The page streams its form in place of the one drawn first: until React swaps them, the new one waits hidden in the page.
    await expect(page.locator("input:not([type=hidden])"), path).toHaveCount(1);
    await expect(page.getByTestId("sso-token"), path).toBeVisible();
    await expect(page.locator("input[type=password]"), path).toHaveCount(0);
  }
  // A token IOsense refuses: back on the sign-in page with IOsense's reason, the token in no address.
  await page.goto("/signin?next=%2Fmumbai");
  await expect(page.getByTestId("sso-submit")).toBeDisabled();
  await page.getByTestId("sso-token").fill("not-a-real-sso-token");
  await page.getByTestId("sso-submit").click();
  await expect(page).toHaveURL(/\/signin\?next=%2Fmumbai&error=/);
  expect(page.url()).not.toContain("not-a-real-sso-token");
  await expect(page.getByTestId("login-error")).toContainText("Invalid or expired token");
  await page.screenshot({ path: "test-results/screenshots/signin-invalid-token.png", fullPage: true });
  // A form on another site cannot sign a browser in: refused before IOsense is asked.
  const forged = await request.post("/api/auth/sso", { form: { token: "x" }, headers: { "sec-fetch-site": "cross-site" }, maxRedirects: 0 });
  expect(forged.status()).toBe(303);
  expect(forged.headers().location).toContain("error=Sign+in+from+this+application");
  await context.close();
});

test("data API refuses signed-out callers", async ({ request }) => {
  const res = await request.post("/api/iosense/findUserDevices", { data: {} });
  expect(res.status()).toBe(401);
  const unknown = await request.post("/api/iosense/doesNotExist", { data: {} });
  expect(unknown.status()).toBe(404);
});

test("dashboard data API refuses signed-out callers", async ({ request }) => {
  const res = await request.get("/api/dashboard");
  expect(res.status()).toBe(401);
});
