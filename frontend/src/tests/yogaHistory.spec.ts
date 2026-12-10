import { expect, test, type Page } from "@playwright/test";
import { YOGA_LOCATIONS, YOGA_ON_ABOVE } from "../services/dashboard/config";
import { countOffEvents, yogaSlug } from "../services/dashboard/yoga";

// OFF event history of the yoga air purifiers. The signed-in tests read the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("OFF events are counted by transitions, not by readings", () => {
  // The example of the request: three separate OFF periods.
  expect(countOffEvents([75, 55, 50, 40, 60, 72, 58, 45, 80, 59], 60).events).toBe(3);
  // Always ON: none. Exactly 60 is OFF.
  expect(countOffEvents([75, 61, 90], 60).events).toBe(0);
  expect(countOffEvents([61, 60, 61], 60).events).toBe(1);
  // An OFF period that began before the range is not a new event; the next one is.
  expect(countOffEvents([40, 30, 80, 20], 60, "off").events).toBe(1);
  expect(countOffEvents([40, 30, 80, 20], 60, "on").events).toBe(2);
  expect(countOffEvents([40, 30, 80, 20], 60, "unknown").events).toBe(2);
  // A gap (no usable value) is neither ON nor OFF: it does not split an OFF period.
  expect(countOffEvents([40, null, undefined, Number.NaN, 30, 80], 60)).toEqual({ events: 1, readings: 3, last: "on" });
  // No readings at all: nothing counted, and the state stays as it was.
  expect(countOffEvents([], 60, "off")).toEqual({ events: 0, readings: 0, last: "off" });
});

/** The same count, worked out here from the raw readings IOsense gives for the period. */
async function expectedCount(page: Page, devID: string, sensor: string, start: number, end: number) {
  const read = async (sTime: number, eTime: number) => {
    const res = await page.request.post("/api/iosense/getDataByTimeRange", { data: { devID, sensor, sTime, eTime } });
    const rows = ((await res.json()).data ?? []) as { time: string; value: number }[];
    return rows.map((r) => ({ time: Date.parse(r.time), value: r.value })).sort((a, b) => a.time - b.time);
  };
  const before = (await read(start - 3_600_000, start - 1)).filter((r) => r.time < start).pop();
  const state = before ? (before.value > YOGA_ON_ABOVE ? "on" : "off") : "unknown";
  const rows = (await read(start, end)).filter((r) => r.time >= start && r.time <= end);
  return { ...countOffEvents(rows.map((r) => r.value), YOGA_ON_ABOVE, state), state };
}

test("signed in, each location's pop-up shows the OFF events of its own six purifiers", async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  const before = await page.getByTestId("dashboard").getAttribute("data-period");

  for (const location of YOGA_LOCATIONS) {
    const slug = yogaSlug(location.label);
    const dialog = page.getByTestId("yoga-off-dialog");
    // The first press can land before the page has finished starting up; it is repeated until the pop-up is there.
    await expect(async () => {
      if (!(await dialog.count())) await page.getByTestId(`yoga-${slug}-off-info`).click();
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    // Its own device, and Current Month to start with.
    await expect(dialog).toHaveAttribute("data-location", slug);
    await expect(dialog).toHaveAttribute("data-device", location.devID);
    await expect(dialog).toHaveAttribute("data-preset", "currentMonth");
    await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
    const [start, end] = (await dialog.getAttribute("data-period"))!.split("/").map(Number);
    await expect(page.locator('[data-testid^="yoga-off-bar-"]')).toHaveCount(6);

    let total = 0;
    for (const p of location.purifiers!) {
      const bar = page.getByTestId(`yoga-off-bar-${p.sensor}`);
      const shown = Number(await bar.getAttribute("data-count"));
      const expected = await expectedCount(page, location.devID, p.sensor, start, end);
      console.log(`${p.name} [${location.devID}/${p.sensor}] ${expected.readings} readings, before: ${expected.state} -> ${expected.events} OFF event(s), shown ${shown}`);
      expect(shown).toBe(expected.events);
      // A reading can arrive between the two reads of a period that ends now.
      expect(Math.abs(Number(await bar.getAttribute("data-readings")) - expected.readings)).toBeLessThanOrEqual(2);
      // The exact name under the bar and the count above it.
      await expect(bar).toContainText(p.name.split(" Yoga ")[0]);
      await expect(bar).toContainText(`Yoga ${p.name.split(" Yoga ")[1]}`);
      await expect(bar.locator("text").first()).toHaveText(String(shown));
      total += shown;
    }
    await expect(page.getByTestId("yoga-off-total")).toHaveAttribute("data-value", String(total));
    // The tooltip names the purifier and its count.
    const first = location.purifiers![0];
    await page.getByTestId(`yoga-off-bar-${first.sensor}`).hover();
    await expect(page.getByTestId("yoga-off-tooltip")).toContainText(first.name);
    await expect(page.getByTestId("yoga-off-tooltip")).toContainText("OFF events:");
    await page.screenshot({ path: `test-results/screenshots/yoga-off-history-${slug}.png` });
    await page.getByTestId("yoga-off-close").click();
    await expect(dialog).toHaveCount(0);
  }
  // The dashboard's own period was never touched.
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-period", before!);
});

test("signed in, a new period recounts the bars, and each location keeps its own period", async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  const dashboardPreset = await page.getByTestId("dashboard").getAttribute("data-preset");
  const dialog = page.getByTestId("yoga-off-dialog");
  const [ST1, ST3] = YOGA_LOCATIONS;

  // ST1: from Current Month to Yesterday.
  await page.getByTestId("yoga-st1-location-off-info").click();
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
  const monthPeriod = await dialog.getAttribute("data-period");
  await page.getByTestId("yoga-off-time-preset").click();
  await page.getByTestId("yoga-off-time-option-yesterday").click();
  const asked = page.waitForRequest((r) => r.url().includes("/api/yoga-off-history?") && r.url().includes("location=st1-location"));
  await page.getByTestId("yoga-off-time-apply").click();
  await asked;
  await expect(dialog).toHaveAttribute("data-preset", "yesterday");
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
  const dayPeriod = (await dialog.getAttribute("data-period"))!;
  expect(dayPeriod).not.toBe(monthPeriod);
  const [start, end] = dayPeriod.split("/").map(Number);
  expect(end - start).toBeLessThanOrEqual(86_400_000);
  for (const p of ST1.purifiers!) {
    const expected = await expectedCount(page, ST1.devID, p.sensor, start, end);
    await expect(page.getByTestId(`yoga-off-bar-${p.sensor}`)).toHaveAttribute("data-count", String(expected.events));
  }
  await page.screenshot({ path: "test-results/screenshots/yoga-off-history-yesterday.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // ST3 still opens on Current Month, on its own device.
  await page.getByTestId("yoga-st3-location-off-info").click();
  await expect(dialog).toHaveAttribute("data-location", "st3-location");
  await expect(dialog).toHaveAttribute("data-preset", "currentMonth");
  await expect(dialog).toHaveAttribute("data-device", ST3.devID);
  await page.getByTestId("yoga-off-close").click();
  // ST1 remembers its own choice; the dashboard's picker did not move.
  await page.getByTestId("yoga-st1-location-off-info").click();
  await expect(dialog).toHaveAttribute("data-preset", "yesterday");
  await page.getByTestId("yoga-off-close").click();
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-preset", dashboardPreset!);
});

test("signed in, the drop-down shows one purifier alone, month by month, with its own period", async ({ page, baseURL }) => {
  test.setTimeout(300_000);
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  const dialog = page.getByTestId("yoga-off-dialog");
  const ST1 = YOGA_LOCATIONS[0];
  const purifier = ST1.purifiers![4];

  await page.getByTestId("yoga-st1-location-off-info").click();
  await expect(dialog).toHaveAttribute("data-view", "all");
  // The drop-down names every purifier of the location, after "All Air Purifiers".
  await expect(page.getByTestId("yoga-off-purifier").locator("option")).toHaveText(["All Air Purifiers", ...ST1.purifiers!.map((p) => p.name)]);
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
  const allPeriod = await dialog.getAttribute("data-period");

  // One purifier: its own chart, on Current Year, one bar a month.
  await page.getByTestId("yoga-off-purifier").selectOption(purifier.sensor);
  await expect(dialog).toHaveAttribute("data-view", purifier.sensor);
  await expect(dialog).toHaveAttribute("data-preset", "currentYear");
  await expect(page.getByTestId("yoga-off-chart-title")).toHaveText(`${purifier.name}: OFF Events per Month`);
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 240_000 });
  const [start, end] = (await dialog.getAttribute("data-period"))!.split("/").map(Number);
  const bars = page.locator('[data-testid^="yoga-off-bar-"]');
  const months = new Date(end + 19_800_000).getUTCMonth() + 1;
  await expect(bars).toHaveCount(months);
  // The newest month, recounted here from the raw readings of that month alone.
  const now = new Date(end + 19_800_000);
  const monthStart = Math.max(start, Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 19_800_000);
  const expected = await expectedCount(page, ST1.devID, purifier.sensor, monthStart, end);
  const id = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  await expect(page.getByTestId(`yoga-off-bar-${id}`)).toHaveAttribute("data-count", String(expected.events));
  const shown = await bars.evaluateAll((els) => els.map((el) => `${el.getAttribute("data-testid")!.slice(13)}: ${el.getAttribute("data-count") || "N/A"} (${el.getAttribute("data-readings")} readings)`));
  console.log(`${purifier.name} by month:\n  ${shown.join("\n  ")}`);
  await page.screenshot({ path: "test-results/screenshots/yoga-off-history-single.png" });

  // A period picked for this purifier stays with it; "All" keeps its Current Month.
  await page.getByTestId("yoga-off-time-preset").click();
  await page.getByTestId("yoga-off-time-option-previous3Months").click();
  await page.getByTestId("yoga-off-time-apply").click();
  await expect(dialog).toHaveAttribute("data-preset", "previous3Months");
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
  await expect(bars).toHaveCount(3);
  await page.getByTestId("yoga-off-purifier").selectOption("all");
  await expect(dialog).toHaveAttribute("data-preset", "currentMonth");
  await expect(dialog).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
  // The same month as before (it ends "now", so only its start is fixed).
  expect((await dialog.getAttribute("data-period"))!.split("/")[0]).toBe(allPeriod!.split("/")[0]);
  await expect(bars).toHaveCount(6);
  // Another purifier starts on its own default; the first one still has what was picked for it.
  await page.getByTestId("yoga-off-purifier").selectOption(ST1.purifiers![0].sensor);
  await expect(dialog).toHaveAttribute("data-preset", "currentYear");
  await page.getByTestId("yoga-off-purifier").selectOption(purifier.sensor);
  await expect(dialog).toHaveAttribute("data-preset", "previous3Months");
  await page.getByTestId("yoga-off-close").click();
  // ST3 is untouched: all purifiers, Current Month.
  await page.getByTestId("yoga-st3-location-off-info").click();
  await expect(dialog).toHaveAttribute("data-view", "all");
  await expect(dialog).toHaveAttribute("data-preset", "currentMonth");
  expect((await page.request.get(`/api/yoga-off-history?location=st1-location&sensor=D5&start=${Date.now() - 3_600_000}&end=${Date.now()}`)).status()).toBe(400);
});

test("the history API refuses a signed-out call and an unknown location", async ({ request, page, baseURL }) => {
  const now = Date.now();
  const signedOut = await request.get(`/api/yoga-off-history?location=st1-location&start=${now - 3_600_000}&end=${now}`);
  expect(signedOut.status()).toBe(401);
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  expect((await page.request.get(`/api/yoga-off-history?location=nowhere&start=${now - 3_600_000}&end=${now}`)).status()).toBe(400);
  expect((await page.request.get(`/api/yoga-off-history?location=st1-location&start=${now}&end=${now - 5}`)).status()).toBe(400);
});
