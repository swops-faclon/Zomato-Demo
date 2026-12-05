import { expect, test } from "@playwright/test";

// The BMS loading screen. The other tests switch it off; here it is on, as for a visitor.
test.use({ storageState: { cookies: [], origins: [] } });

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("the main dashboard opens and refreshes with no loading animation", async ({ page, baseURL }) => {
  if (sessionCookie) {
    await page.context().addCookies([{ name: "iosense_session", value: sessionCookie, url: baseURL!, httpOnly: true }]);
  }
  await page.goto("/", { waitUntil: "commit" });
  const loader = page.getByTestId("bms-loader");
  for (const action of ["open", "refresh"] as const) {
    if (action === "refresh") await page.reload({ waitUntil: "commit" });
    await expect(loader).toHaveCount(0);
    if (sessionCookie) await expect(page.getByTestId("dashboard")).toBeVisible();
    await page.waitForTimeout(800);
    await expect(loader).toHaveCount(0);
  }
});

test("the Test button shows the BMS animation for at least 2.5 seconds, then the 3D page", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs a signed-in session (E2E_SESSION_COOKIE)");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const loader = page.getByTestId("bms-loader");

  await page.goto("/");
  await expect(page.getByTestId("dashboard")).toBeVisible();
  await expect(loader).toHaveCount(0);

  for (const action of ["press", "refresh"] as const) {
    const started = Date.now();
    if (action === "press") await page.getByTestId("test-page-link").click();
    else await page.reload({ waitUntil: "commit" });
    await expect(loader).toBeVisible();
    // It is a picture only: no title, no names, no readings.
    expect((await loader.innerText()).trim()).toBe("");
    // It covers the whole window, and the page under it cannot be pressed.
    const box = (await loader.boundingBox())!;
    const view = page.viewportSize()!;
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, view.width, view.height]);
    const top = await page.evaluate(() => {
      const el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      return !!el?.closest('[data-testid="bms-loader"]');
    });
    expect(top).toBe(true);
    if (action === "press") {
      await page.waitForTimeout(1200);
      await page.screenshot({ path: "test-results/screenshots/bms-loader-test-page.png" });
    }
    // Then it fades and is removed, and the 3D page is there.
    await expect(loader).toHaveCount(0, { timeout: 30_000 });
    const shownFor = Date.now() - started;
    console.log(`${action}: loading animation shown for about ${shownFor} ms`);
    expect(shownFor).toBeGreaterThanOrEqual(2500);
    await expect(page.getByTestId("t3-page")).toBeVisible();
    await expect(page).toHaveURL(/\/test$/);
  }

  // Back on the main dashboard there is still no animation.
  await page.getByTestId("t3-back").click();
  await expect(page.getByTestId("dashboard")).toBeVisible();
  await expect(loader).toHaveCount(0);
});

test("the loading animation fits a phone and a tablet", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs a signed-in session (E2E_SESSION_COOKIE)");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  for (const size of [{ width: 390, height: 780 }, { width: 820, height: 1180 }]) {
    await page.setViewportSize(size);
    await page.goto("/test", { waitUntil: "commit" });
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
