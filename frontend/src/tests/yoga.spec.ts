import { expect, test } from "@playwright/test";
import { YOGA_LOCATIONS, YOGA_ON_ABOVE, YOGA_REALTIME_MS } from "../services/dashboard/config";
import { purifierStatus, yogaCounts } from "../services/dashboard/yoga";

// ST-1 and ST-3 yoga air purifier counts. The signed-in tests read the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const ST1 = YOGA_LOCATIONS[0];

test("ON is above 60 and OFF is 60 or less; a missing reading is never counted as OFF", () => {
  // The example of the request: 75, 45, 82, 65, 30, 90 gives ON 4 and OFF 2.
  expect(yogaCounts([75, 45, 82, 65, 30, 90], 60)).toEqual({ total: 6, on: 4, off: 2, missing: 0 });
  // Exactly 60 is OFF; just above it is ON.
  expect(yogaCounts([60, 60.01, 0, 61, 59.9, 1000], 60)).toEqual({ total: 6, on: 3, off: 3, missing: 0 });
  // A missing or unusable reading withholds both counts.
  expect(yogaCounts([75, null, 82, 65, 30, 90], 60)).toEqual({ total: 6, on: null, off: null, missing: 1 });
  expect(yogaCounts([75, undefined, Number.NaN, 65, 30, 90], 60)).toEqual({ total: 6, on: null, off: null, missing: 2 });
  // Each purifier's own badge follows the same rule; no reading is neither ON nor OFF.
  expect([75, 45, 82, 65, 30, 90].map((v) => purifierStatus(v, 60))).toEqual(["on", "off", "on", "on", "off", "on"]);
  expect(purifierStatus(60, 60)).toBe("off");
  expect(purifierStatus(60.01, 60)).toBe("on");
  expect([null, undefined, Number.NaN].map((v) => purifierStatus(v, 60))).toEqual([null, null, null]);
  // The mapping: six purifiers of ST-1, each on its own current sensor.
  expect(YOGA_ON_ABOVE).toBe(60);
  expect(ST1.label).toBe("ST1 Location");
  expect(ST1.purifiers!.map((p) => [p.name, p.sensor])).toEqual([
    ["5th Floor ST-1 AHU Yoga Air Purifier-1", "D0"],
    ["5th Floor ST-1 AHU Yoga Air Purifier-2", "D2"],
    ["5th Floor ST-1 AHU Yoga Air Purifier-3", "D4"],
    ["5th Floor ST-1 AHU Yoga Air Purifier-4", "D6"],
    ["5th Floor ST-1 AHU Yoga Air Purifier-5", "D8"],
    ["5th Floor ST-1 AHU Yoga Air Purifier-6", "D10"],
  ]);
  // ST-3 has the same sensor tags on its own device; the two locations never share a device.
  const ST3 = YOGA_LOCATIONS[1];
  expect(ST3.label).toBe("ST3 Location");
  expect(ST3.purifiers!.map((p) => p.sensor)).toEqual(["D0", "D2", "D4", "D6", "D8", "D10"]);
  expect(ST3.purifiers!.every((p, i) => p.name === `5th Floor ST-3 AHU Yoga Air Purifier-${i + 1}`)).toBe(true);
  expect(ST3.devID).not.toBe(ST1.devID);
  expect(YOGA_LOCATIONS.every((l) => l.purifiers && !l.placeholder)).toBe(true);
});

test("signed in, the counts of each location are worked out from its own six live readings", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  const api = await page.request.get(`/api/dashboard?start=${Date.now() - 3_600_000}&end=${Date.now()}`);
  const served = (await api.json()).data.yoga as { label: string; total: number; on: number; off: number; missing: number }[];

  for (const [n, location] of YOGA_LOCATIONS.entries()) {
    // Straight from IOsense: the location's own six sensors.
    const last = await page.request.post("/api/iosense/getLastDataPoints", {
      data: { devices: location.purifiers!.map((p) => ({ devID: location.devID, sensor: p.sensor })) },
    });
    const rows = ((await last.json()).data ?? []) as { devID: string; sensor: string; value: number; time: string; unit: string }[];
    // Only a reading of the last 5 minutes counts; an older one is N/A.
    const isLive = (r?: { time: string }) => !!r && Date.now() - Date.parse(r.time) <= YOGA_REALTIME_MS;
    const readings = location.purifiers!.map((p) => {
      const r = rows.find((row) => row.sensor === p.sensor);
      return isLive(r) ? r!.value : null;
    });
    for (const [i, p] of location.purifiers!.entries()) {
      const row = rows.find((r) => r.sensor === p.sensor)!;
      console.log(`${p.name} [${location.devID}/${p.sensor}] ${row.value} ${row.unit} at ${row.time} -> ${readings[i] === null ? "no reading" : readings[i]! > YOGA_ON_ABOVE ? "ON" : "OFF"}`);
      expect(row.devID).toBe(location.devID);
      expect(row.unit).toBe("mA");
    }
    const expected = yogaCounts(readings, YOGA_ON_ABOVE);
    console.log(`${location.label} expected:`, JSON.stringify(expected));
    expect(served[n]).toMatchObject({ label: location.label, total: 6, on: expected.on, off: expected.off, missing: expected.missing });
    expect(location.devID).toBe(n === 0 ? "BMSINT_PP41" : "BMSINT_PP42");
    const newest = Math.max(...rows.map((r) => Date.parse(r.time)));
    const old = Date.now() - newest > YOGA_REALTIME_MS;
    expect((served[n] as unknown as { stale: boolean }).stale).toBe(old);
    console.log(`${location.devID} last reading ${new Date(newest).toISOString()}${old ? " (older than 5 minutes: N/A)" : ""}`);

    const slug = location.label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const text = (n: number | null) => (n === null ? "N/A" : String(n));
    await expect(page.getByTestId(`yoga-${slug}-total`)).toHaveText(/Total\s*6/);
    await expect(page.getByTestId(`yoga-${slug}-on`)).toHaveText(text(expected.on));
    await expect(page.getByTestId(`yoga-${slug}-off`)).toHaveText(text(expected.off));

    // The info icon beside Total lists the six purifiers: a live one with reading and image, an old one as N/A.
    await page.getByTestId(`yoga-${slug}-total-info`).click();
    const list = page.getByTestId(`yoga-${slug}-total-info-list`);
    await expect(list.locator("[data-status]")).toHaveCount(6);
    for (const [i, p] of location.purifiers!.entries()) {
      const row = page.getByTestId(`yoga-${slug}-total-info-${p.sensor}`);
      await expect(row).toContainText(p.name);
      if (readings[i] === null) {
        await expect(row).toHaveAttribute("data-status", "unavailable");
        await expect(row).toContainText("N/A");
        await expect(row.locator("img")).toHaveCount(0);
        continue;
      }
      const shown = Number(await row.getAttribute("data-value"));
      const status = purifierStatus(shown, YOGA_ON_ABOVE)!;
      await expect(row).toContainText(`${Math.round(shown).toLocaleString("en-IN")} mA`);
      await expect(row).toHaveAttribute("data-status", status);
      await expect(row.locator("img")).toHaveAttribute("src", `/dashboard/unit-${status}.svg`);
    }
    if (old) await expect(page.getByTestId(`yoga-${slug}-total-info-old`)).toContainText("N/A");
    // The list is fully on screen, not cut off by the card.
    const box = (await list.boundingBox())!;
    const view = page.viewportSize()!;
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= view.width && box.y + box.height <= view.height).toBe(true);
    await page.screenshot({ path: `test-results/screenshots/yoga-list-${slug}.png` });
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
  }
});

test("signed in, changed readings change the counts, and a missing one withholds them", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // The real answer of the dashboard API with only ST1's counts replaced, to see each state drawn.
  let next: Record<string, unknown> | null = null;
  await page.route("**/api/dashboard?*", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    if (next && json?.data?.yoga?.[0]) Object.assign(json.data.yoga[0], next);
    await route.fulfill({ response, json });
  });
  await page.goto("/gurgaon");
  const refresh = async (preset: string) => {
    await page.getByTestId("time-preset").click();
    await page.getByTestId(`time-option-${preset}`).click();
    await Promise.all([page.waitForResponse((r) => r.url().includes("/api/dashboard?")), page.getByTestId("time-apply").click()]);
  };
  const purifiers = (values: (number | null)[]) =>
    ST1.purifiers!.map((p, i) => ({ ...p, value: values[i], unit: "mA", status: purifierStatus(values[i], YOGA_ON_ABOVE) }));
  next = { ...yogaCounts([75, 45, 82, 65, 30, 90], YOGA_ON_ABOVE), purifiers: purifiers([75, 45, 82, 65, 30, 90]) };
  await refresh("yesterday");
  await expect(page.getByTestId("yoga-st1-location-on")).toHaveText("4", { timeout: 60_000 });
  await expect(page.getByTestId("yoga-st1-location-off")).toHaveText("2");
  // Each purifier carries its own image: 75 ON, 45 OFF.
  await page.getByTestId("yoga-st1-location-total-info").click();
  await expect(page.getByTestId("yoga-st1-location-total-info-D0").locator("img")).toHaveAttribute("src", "/dashboard/unit-on.svg");
  await expect(page.getByTestId("yoga-st1-location-total-info-D2").locator("img")).toHaveAttribute("src", "/dashboard/unit-off.svg");
  await expect(page.getByTestId("yoga-st1-location-total-info-D2")).toContainText("45 mA");
  await page.screenshot({ path: "test-results/screenshots/yoga-list-example.png" });
  await page.keyboard.press("Escape");
  next = { ...yogaCounts([75, null, 82, 65, 30, 90], YOGA_ON_ABOVE), purifiers: purifiers([75, null, 82, 65, 30, 90]) };
  await refresh("today");
  await expect(page.getByTestId("yoga-st1-location-on")).toHaveText("N/A", { timeout: 60_000 });
  await expect(page.getByTestId("yoga-st1-location-off")).toHaveText("N/A");
  await expect(page.getByTestId("yoga-st1-location-total")).toHaveText(/Total\s*6/);
  // The purifier without a reading is shown as N/A, with no ON or OFF image.
  await page.getByTestId("yoga-st1-location-total-info").click();
  await expect(page.getByTestId("yoga-st1-location-total-info-D2")).toHaveAttribute("data-status", "unavailable");
  await expect(page.getByTestId("yoga-st1-location-total-info-D2")).toContainText("N/A");
  await expect(page.getByTestId("yoga-st1-location-total-info-D2").locator("img")).toHaveCount(0);
  await page.keyboard.press("Escape");
  // ST3 keeps its own state: with ST1 changed to live readings it still shows what its own device gives.
  const st3Before = await page.getByTestId("yoga-st3-location-on").innerText();
  next = { ...yogaCounts([75, 45, 82, 65, 30, 90], YOGA_ON_ABOVE), purifiers: purifiers([75, 45, 82, 65, 30, 90]) };
  await refresh("yesterday");
  await expect(page.getByTestId("yoga-st1-location-on")).toHaveText("4", { timeout: 60_000 });
  await expect(page.getByTestId("yoga-st3-location-on")).toHaveText(st3Before);
  await page.getByTestId("yoga-card").screenshot({ path: "test-results/screenshots/yoga-card-missing.png" });
});

test("signed out, the info icons open an empty list and claim nothing", async ({ page }) => {
  await page.goto("/gurgaon");
  await page.getByTestId("yoga-st1-location-total-info").click();
  const list = page.getByTestId("yoga-st1-location-total-info-list");
  await expect(list).toHaveText("No readings to show.");
  await expect(list.locator("img")).toHaveCount(0);
  // A press outside closes it.
  await page.mouse.click(5, 5);
  await expect(list).toHaveCount(0);
  // The OFF icon opens the history pop-up, which shows no bars and no counts signed out.
  await page.getByTestId("yoga-st3-location-off-info").click();
  await expect(page.getByTestId("yoga-off-dialog")).toHaveAttribute("data-location", "st3-location");
  await expect(page.getByTestId("yoga-off-signed-out")).toBeVisible();
  await expect(page.locator('[data-testid^="yoga-off-bar-"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("yoga-off-dialog")).toHaveCount(0);
});
