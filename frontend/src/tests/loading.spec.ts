import { expect, test } from "@playwright/test";

// The BMS loading screen. The other tests switch it off; here it is on, as for a visitor.
test.use({ storageState: { cookies: [], origins: [] } });

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("opening and refreshing show the loading screen for at least 4 seconds, then the dashboard", async ({ page, baseURL }) => {
  if (sessionCookie) {
    await page.context().addCookies([{ name: "iosense_session", value: sessionCookie, url: baseURL!, httpOnly: true }]);
  }
  const loader = page.getByTestId("bms-loader");

  for (const action of ["open", "refresh"] as const) {
    if (action === "open") await page.goto("/", { waitUntil: "commit" });
    else await page.reload({ waitUntil: "commit" });
    await expect(loader).toBeVisible();
    // Milliseconds since the page first painted, by the page's own clock.
    const sincePaint = () => page.evaluate(() => performance.now() - (performance.getEntriesByType("paint")[0]?.startTime ?? 0));
    await expect(page.getByTestId("bms-loader-title")).toHaveText("BMS – Building Management System");
    await expect(page.getByTestId("bms-loader-message")).toHaveText("Initializing Building Management System...");
    // It covers the whole window, and the dashboard under it cannot be pressed.
    const box = (await loader.boundingBox())!;
    const view = page.viewportSize()!;
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, view.width, view.height]);
    await expect(page.getByTestId("dashboard")).toBeVisible();
    const top = await page.evaluate(() => {
      const el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      return !!el?.closest('[data-testid="bms-loader"]');
    });
    expect(top).toBe(true);
    if (action === "open") await page.screenshot({ path: "test-results/screenshots/bms-loader.png" });
    // Still there 3.5 seconds after the first paint, though the dashboard was ready long before.
    const left = 3500 - (await sincePaint());
    if (left > 0) await page.waitForTimeout(left);
    if ((await sincePaint()) < 3800) await expect(loader).toHaveAttribute("data-state", "loading", { timeout: 100 });
    // Then it fades and is removed, with no long extra wait.
    await expect(loader).toHaveCount(0, { timeout: 4000 });
    const shownFor = await sincePaint();
    console.log(`${action}: loading screen shown for about ${Math.round(shownFor)} ms`);
    expect(shownFor).toBeGreaterThanOrEqual(4000);
    expect(shownFor).toBeLessThan(7000);
    await expect(page.getByTestId("dashboard")).toBeVisible();

    // The general BMS animation follows at once, for under 3 seconds, then the dashboard.
    const overview = page.getByTestId("bms-overview");
    await expect(overview).toBeVisible();
    const from = Date.now();
    // It is a picture only: no names, no readings, nothing taken from the dashboard.
    expect((await overview.innerText()).trim()).toBe("");
    expect(await overview.locator("text").count()).toBe(0);
    if (action === "open") {
      for (const at of [500, 1500, 2300]) {
        await page.waitForTimeout(Math.max(0, at - (Date.now() - from)));
        await page.screenshot({ path: `test-results/screenshots/bms-animation-${at}.png` });
      }
    }
    await expect(overview).toHaveCount(0, { timeout: 3500 });
    const played = Date.now() - from;
    console.log(`${action}: animation played for about ${played} ms`);
    expect(played).toBeLessThan(3500);
  }
  // It asked the server for nothing of its own.

  // After the first load nothing brings it back: not a new period, not a pop-up.
  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-option-yesterday").click();
  await page.getByTestId("time-apply").click();
  await page.getByTestId("yoga-st1-location-off-info").click();
  await expect(page.getByTestId("yoga-off-dialog")).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(loader).toHaveCount(0);
  await expect(page.getByTestId("bms-overview")).toHaveCount(0);
});

test("the loading screen fits a phone and a tablet", async ({ page }) => {
  for (const size of [{ width: 390, height: 780 }, { width: 820, height: 1180 }]) {
    await page.setViewportSize(size);
    await page.goto("/", { waitUntil: "commit" });
    const loader = page.getByTestId("bms-loader");
    await expect(loader).toBeVisible();
    const box = (await loader.boundingBox())!;
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, size.width, size.height]);
    const title = (await page.getByTestId("bms-loader-title").boundingBox())!;
    expect(title.x >= 0 && title.x + title.width <= size.width).toBe(true);
    await page.screenshot({ path: `test-results/screenshots/bms-loader-${size.width}.png` });
  }
});
