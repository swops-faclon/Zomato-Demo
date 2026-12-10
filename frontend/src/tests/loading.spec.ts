import { expect, test } from "@playwright/test";

// The BMS loading screen. The other tests switch it off; here it is on, as for a visitor.
test.use({ storageState: { cookies: [], origins: [] } });

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("the main dashboard opens and refreshes with no loading animation", async ({ page, baseURL }) => {
  if (sessionCookie) {
    await page.context().addCookies([{ name: "iosense_session", value: sessionCookie, url: baseURL!, httpOnly: true }]);
  }
  await page.goto("/gurgaon", { waitUntil: "commit" });
  const loader = page.getByTestId("bms-loader");
  for (const action of ["open", "refresh"] as const) {
    if (action === "refresh") await page.reload({ waitUntil: "commit" });
    await expect(loader).toHaveCount(0);
    if (sessionCookie) await expect(page.getByTestId("dashboard")).toBeVisible();
    await page.waitForTimeout(800);
    await expect(loader).toHaveCount(0);
  }
});

/** What the page itself saw of the loading screen: when it came and went, its size, and whether it was on top. */
interface Seen {
  from: number;
  to: number;
  text: string;
  box: number[];
  onTop: boolean;
}
const WATCH = () => {
  const w = window as unknown as { __loader?: Partial<Seen> };
  const find = () => document.querySelector<HTMLElement>('[data-testid="bms-loader"]');
  new MutationObserver(() => {
    const el = find();
    if (el && !w.__loader) {
      w.__loader = { from: performance.now() };
      // Measured a moment later, when the screen has been laid out.
      setTimeout(() => {
        const now = find();
        if (!now || !w.__loader) return;
        const r = now.getBoundingClientRect();
        const top = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
        Object.assign(w.__loader, { text: now.innerText.trim(), box: [r.x, r.y, r.width, r.height], onTop: !!top?.closest('[data-testid="bms-loader"]') });
      }, 400);
    }
    if (!el && w.__loader && !w.__loader.to) w.__loader.to = performance.now();
  }).observe(document, { childList: true, subtree: true });
};

test("the Test button shows the BMS animation for at least 2.5 seconds, then the 3D page", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs a signed-in session (E2E_SESSION_COOKIE)");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // The page watches its own loading screen, from before anything is drawn, on every load.
  await page.addInitScript(WATCH);
  const loader = page.getByTestId("bms-loader");
  const seen = () => page.evaluate(() => (window as unknown as { __loader?: Seen }).__loader);

  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toBeVisible();
  await expect(loader).toHaveCount(0);
  expect(await seen()).toBeUndefined();

  for (const action of ["press", "refresh"] as const) {
    if (action === "press") await page.getByTestId("test-page-link").click();
    else await page.reload({ waitUntil: "commit" });
    // It comes, then fades and is removed, and the 3D page is there.
    await expect.poll(async () => (await seen())?.to ?? 0, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect(loader).toHaveCount(0);
    await expect(page.getByTestId("t3-page")).toBeVisible();
    await expect(page).toHaveURL(/\/test$/);
    const saw = (await seen())!;
    const shownFor = saw.to - saw.from;
    console.log(`${action}: loading animation shown for about ${Math.round(shownFor)} ms`);
    expect(shownFor).toBeGreaterThanOrEqual(2500);
    // It is a picture only (no title, no names, no readings), it covers the whole window, and the page under it cannot be pressed.
    expect(saw.text).toBe("");
    const view = page.viewportSize()!;
    expect(saw.box).toEqual([0, 0, view.width, view.height]);
    expect(saw.onTop).toBe(true);
  }

  // Back on the main dashboard there is still no animation.
  await page.getByTestId("t3-back").click();
  await expect(page.getByTestId("dashboard")).toBeVisible({ timeout: 30_000 });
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
