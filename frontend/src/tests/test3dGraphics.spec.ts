import { expect, test, type Page } from "@playwright/test";

// The 3D page when the browser gives it no 3D graphics (WebGL), or takes them back: only the 3D view stops, the page
// stays and says what happened. Before, the whole page fell to the browser's "This page couldn't load".

const sessionCookie = process.env.E2E_SESSION_COOKIE;

/** Signed in; the loading screen is off so the page is seen at once. */
async function signIn(page: Page, baseURL: string) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL, httpOnly: true }]);
  await page.addInitScript(() => localStorage.setItem("bms-loader", "off"));
}

test("without WebGL the 3D page stays: a notice in place of the 3D view, with a button to start it again", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(120_000);
  const thrown: string[] = [];
  page.on("pageerror", (e) => thrown.push(e.message));
  await signIn(page, baseURL!);
  // The browser refuses 3D graphics, as Chrome does after the graphics driver was reset or with acceleration off.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      if (kind.startsWith("webgl") || kind === "experimental-webgl") return null;
      return (original as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof original;
  });
  await page.goto("/test");

  const notice = page.getByTestId("t3-gl-notice");
  await expect(notice).toBeVisible({ timeout: 60_000 });
  await expect(notice).toHaveAttribute("data-state", "failed");
  await expect(notice.getByRole("heading")).toHaveText("The 3D view could not start");
  await expect(page.getByTestId("t3-gl-detail")).toContainText("WebGL");
  // The page itself is there: its bar and its way back.
  await expect(page.getByTestId("t3-page")).toBeVisible();
  await expect(page.getByTestId("t3-back")).toBeVisible();
  await expect(page.getByText(/couldn.t load/)).toHaveCount(0);
  await expect(page.getByTestId("t3-canvas").locator("canvas")).toHaveCount(0);
  // The notice is in the middle of the screen, whole, and the button can be pressed.
  const box = (await notice.boundingBox())!;
  expect(box.x).toBeGreaterThan(0);
  expect(box.y).toBeGreaterThan(60);
  expect(box.x + box.width).toBeLessThan(1600);
  expect(box.y + box.height).toBeLessThan(900);

  // Started again: still no graphics, so the notice says it tried.
  await page.getByTestId("t3-gl-again").click();
  await expect(page.getByTestId("t3-gl")).toHaveAttribute("data-attempt", "1");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("It was started again and still could not start.");
  // The way back still works.
  await page.getByTestId("t3-back").click();
  await expect(page).not.toHaveURL(/\/test/);
  expect(thrown).toEqual([]);
});

test("graphics taken back: the 3D view starts again when they return, and says so when they do not", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(150_000);
  const thrown: string[] = [];
  page.on("pageerror", (e) => thrown.push(e.message));
  await signIn(page, baseURL!);
  // Keeps every 3D context of the page, so the test can make the browser take it back.
  await page.addInitScript(() => {
    const kept: WebGLRenderingContext[] = [];
    (window as unknown as { kept: WebGLRenderingContext[] }).kept = kept;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      const ctx = (original as (...a: unknown[]) => unknown).call(this, kind, ...rest);
      if (kind.startsWith("webgl") && ctx) kept.push(ctx as WebGLRenderingContext);
      return ctx;
    } as typeof original;
  });
  const lose = () => page.evaluate(() => {
    const kept = (window as unknown as { kept: WebGLRenderingContext[] }).kept;
    const ext = kept[kept.length - 1].getExtension("WEBGL_lose_context")!;
    (window as unknown as { ext: WEBGL_lose_context }).ext = ext;
    ext.loseContext();
  });
  await page.goto("/test");
  const guard = page.getByTestId("t3-gl");
  const canvas = page.getByTestId("t3-canvas").locator("canvas");
  await expect(canvas).toBeVisible({ timeout: 60_000 });
  await expect(guard).toHaveAttribute("data-attempt", "0");

  // Taken back for a moment: when they return, the 3D view is built afresh, with no notice.
  await lose();
  await page.waitForTimeout(500);
  await page.evaluate(() => (window as unknown as { ext: WEBGL_lose_context }).ext.restoreContext());
  await expect(guard).toHaveAttribute("data-attempt", "1");
  await expect(page.getByTestId("t3-gl-notice")).toHaveCount(0);
  await expect(canvas).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { kept: unknown[] }).kept.length)).toBe(2);

  // Taken back for good: after a few seconds the notice says so; the button starts the 3D view again.
  await lose();
  const notice = page.getByTestId("t3-gl-notice");
  await expect(notice).toBeVisible({ timeout: 10_000 });
  await expect(notice).toHaveAttribute("data-state", "lost");
  await expect(notice.getByRole("heading")).toHaveText("The 3D view stopped");
  await expect(page.getByTestId("t3-back")).toBeVisible();
  await page.getByTestId("t3-gl-again").click();
  await expect(notice).toHaveCount(0);
  await expect(guard).toHaveAttribute("data-attempt", "2");
  await expect(canvas).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { kept: unknown[] }).kept.length)).toBe(3);
  // The new view draws: its context is a live one.
  expect(await page.evaluate(() => {
    const kept = (window as unknown as { kept: WebGLRenderingContext[] }).kept;
    return kept[kept.length - 1].isContextLost();
  })).toBe(false);
  expect(thrown).toEqual([]);
});
