import { expect, test } from "@playwright/test";

// The BMS loading screen. The other tests switch it off; here it is on, as for a visitor.
test.use({ storageState: { cookies: [], origins: [] } });

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("opening and refreshing show the BMS animation for at least 2.5 seconds, then the dashboard", async ({ page, baseURL }) => {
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
    // It is a picture only: no title, no names, no readings.
    expect((await loader.innerText()).trim()).toBe("");
    expect(await loader.locator("text").count()).toBe(0);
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
    if (action === "open") {
      for (const at of [600, 1500, 2300]) {
        const left = at - (await sincePaint());
        if (left > 0) await page.waitForTimeout(left);
        await page.screenshot({ path: `test-results/screenshots/bms-loader-${at}.png` });
      }
    }
    // Still there 2.2 seconds after the first paint, though the dashboard was ready long before.
    const left = 2200 - (await sincePaint());
    if (left > 0) await page.waitForTimeout(left);
    if ((await sincePaint()) < 2400) await expect(loader).toHaveAttribute("data-state", "loading", { timeout: 100 });
    // Then it fades and is removed, with no long extra wait.
    await expect(loader).toHaveCount(0, { timeout: 4000 });
    const shownFor = await sincePaint();
    console.log(`${action}: loading animation shown for about ${Math.round(shownFor)} ms`);
    expect(shownFor).toBeGreaterThanOrEqual(2500);
    expect(shownFor).toBeLessThan(5000);
    await expect(page.getByTestId("dashboard")).toBeVisible();
  }

  // After the first load nothing brings it back: not a new period, not a pop-up.
  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-option-yesterday").click();
  await page.getByTestId("time-apply").click();
  await page.getByTestId("yoga-st1-location-off-info").click();
  await expect(page.getByTestId("yoga-off-dialog")).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(loader).toHaveCount(0);
});

test("the loading animation fits a phone and a tablet", async ({ page }) => {
  for (const size of [{ width: 390, height: 780 }, { width: 820, height: 1180 }]) {
    await page.setViewportSize(size);
    await page.goto("/", { waitUntil: "commit" });
    const loader = page.getByTestId("bms-loader");
    await expect(loader).toBeVisible();
    const box = (await loader.boundingBox())!;
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, size.width, size.height]);
    const picture = (await loader.locator("svg").boundingBox())!;
    expect(picture.x >= 0 && picture.x + picture.width <= size.width && picture.y >= 0 && picture.y + picture.height <= size.height).toBe(true);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `test-results/screenshots/bms-loader-${size.width}.png` });
  }
});
