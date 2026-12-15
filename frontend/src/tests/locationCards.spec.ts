import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { checkEquipmentTotals } from "./locationTotals";

/**
 * The location cards (2026-12-10, dark page 2026-12-14): Add location in the title row (name, total floors, a
 * picture that is not required), the pencil that edits a location, the card's floors that open their dashboard,
 * the picture or the coloured banner, and the counts and buttons at the same height on every card. A building
 * with more floors gets more floors everywhere: in the Portfolio drawing (every floor thinner so it still fits),
 * in its card's floor meter and in the totals.
 * Everything is saved in the tests' own locations file (playwright.config.ts), emptied before and after.
 */
const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;
const FILE = process.env.LOCATIONS_FILE!;

test.describe.configure({ mode: "serial" });
test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");

const reset = () => {
  mkdirSync(path.dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify({ organisations: {} }));
};
test.beforeAll(reset);
test.afterAll(reset);

function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}
const top = async (page: Page, testid: string) => Math.round((await page.getByTestId(testid).boundingBox())!.y);

test("a location is added with its floors and picture, edited with the pencil, and every card has the same layout", async ({ page, context, baseURL }) => {
  test.setTimeout(180_000);
  const errors = consoleErrors(page);
  await context.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // The server must read the tests' own locations file, or this test would add a location to the real list: a name
  // written only in that file has to come back from the server, else the test does not run.
  const organisation = (JSON.parse(sessionCookie!) as { organisation: string }).organisation;
  const marker = `Mumbai ${randomBytes(3).toString("hex")}`;
  writeFileSync(FILE, JSON.stringify({ organisations: { [organisation]: [{ id: "mumbai", name: marker, storeys: 1 }] } }));
  const listed = (await (await page.request.get("/api/locations")).json()) as { data?: { locations: { name: string }[] } };
  reset();
  test.skip(!listed.data?.locations.some((l) => l.name === marker), "The server does not read the tests' locations file (LOCATIONS_FILE): start it with the tests' environment.");
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/");
  await expect(page.getByTestId("locations-page")).toBeVisible({ timeout: 60_000 });

  // The three cards: the floor chips are gone; the building's floors open their dashboard; no picture yet, so the blank one.
  for (const id of ["gurgaon", "mumbai", "bangalore"]) {
    await expect(page.getByTestId(`location-building-${id}`)).toBeVisible();
    await expect(page.getByTestId(`location-image-none-${id}`)).toBeVisible();
    await expect(page.getByTestId(`location-edit-${id}`)).toBeVisible();
  }
  await expect(page.getByTestId("location-card-gurgaon").locator("a.rounded-full")).toHaveCount(0);
  await expect(page.getByTestId("location-building-gurgaon")).toHaveAttribute("data-storeys", "9");
  await expect(page.getByTestId("location-floor-4")).toHaveAttribute("href", "/gurgaon?floor=4");
  // Floors: the active ones (with a dashboard) out of all the building's floors, "● 3 / 9".
  for (const id of ["gurgaon", "mumbai", "bangalore"]) {
    const card = page.getByTestId(`location-card-${id}`);
    const active = await card.getAttribute("data-floors");
    await expect(page.getByTestId(`location-floors-active-${id}`)).toHaveText(active!);
    await expect(page.getByTestId(`location-storeys-${id}`)).toHaveText((await card.getAttribute("data-storeys"))!);
    await expect(page.getByTestId(`location-floors-${id}`)).toContainText(`${active} of ${await card.getAttribute("data-storeys")} floors active`);
    await expect(card).toContainText("Floors active");
  }
  await expect(page.getByTestId("location-floors-gurgaon")).toHaveAttribute("data-total", "9");
  // Equipment: the total of the cards, made of its zones, devices and each type (AHU, CSU, VRV, …).
  const master = await checkEquipmentTotals(page);
  expect(master?.equipment).toBeGreaterThan(0);
  // The counts and the buttons stand at the same height on every card.
  const counts = await Promise.all(["gurgaon", "mumbai", "bangalore"].map((id) => top(page, `location-storeys-${id}`)));
  expect(new Set(counts).size, `counts at ${counts}`).toBe(1);
  const buttons = await Promise.all(["gurgaon", "mumbai", "bangalore"].map((id) => top(page, `location-open-${id}`)));
  expect(new Set(buttons).size, `buttons at ${buttons}`).toBe(1);
  // Add location is in the title row, above the totals and the cards.
  const add = (await page.getByTestId("location-add").boundingBox())!;
  expect(add.y + add.height).toBeLessThan((await page.getByTestId("kpi-devices").boundingBox())!.y);
  expect(add.y + add.height).toBeLessThan((await page.getByTestId("location-card-gurgaon").boundingBox())!.y);
  const storeysBefore = Number(await page.getByTestId("locations-total-storeys").textContent());
  await expect(page.getByTestId("locations-portfolio")).toHaveAttribute("data-floor-height", "24");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/location-cards-1280.png`, fullPage: true });

  // Add location: the name and the total floors are asked for; the picture is not required.
  await page.getByTestId("location-add").click();
  const form = page.getByTestId("location-form");
  await expect(form).toHaveAttribute("data-mode", "add");
  await page.getByTestId("location-form-save").click();
  await expect(page.getByTestId("location-form-error")).toHaveText("Give the location a name.");
  await page.getByTestId("location-form-name").fill("gurgaon");
  await page.getByTestId("location-form-storeys").fill("4");
  const before = errors.length;
  await page.getByTestId("location-form-save").click();
  await expect(page.getByTestId("location-form-error")).toContainText("There is a location named “gurgaon” already");
  // The server's refusal (400) is the one line the browser writes for it; nothing else.
  await expect.poll(() => errors.length).toBe(before + 1);
  expect(errors.splice(before, 1)[0]).toContain("status of 400");
  const tag = randomBytes(3).toString("hex");
  const name = `E2E Pune ${tag}`;
  const id = `e2e-pune-${tag}`;
  await page.getByTestId("location-form-name").fill(name);
  await page.getByTestId("location-form-storeys").fill("14");
  const picture = await sharp({ create: { width: 480, height: 300, channels: 3, background: { r: 47, g: 85, b: 212 } } }).png().toBuffer();
  await page.getByTestId("location-form-file").setInputFiles({ name: "pune.png", mimeType: "image/png", buffer: picture });
  await expect(page.getByTestId("location-form-preview")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/location-add-dialog.png` });
  await page.getByTestId("location-form-save").click();
  await expect(form).toHaveCount(0);

  // The new card: 14 floors and its picture.
  const card = page.getByTestId(`location-card-${id}`);
  await expect(card).toBeVisible();
  await expect(page.getByTestId(`location-name-${id}`)).toHaveText(name);
  await expect(page.getByTestId(`location-storeys-${id}`)).toHaveText("14");
  // A new location has no floor with a dashboard yet: 0 of its 14 floors are active.
  await expect(page.getByTestId(`location-floors-active-${id}`)).toHaveText("0");
  // Every part grows with the floors: the Portfolio building has its 14 floors (each thinner, 18 px, so the tallest
  // building still fits), the card's meter 14 cells and the totals 14 floors more.
  const building = page.getByTestId(`location-building-${id}`);
  await expect(building).toHaveAttribute("data-storeys", "14");
  await expect(building.locator("[data-level]")).toHaveCount(14);
  await expect(page.getByTestId("locations-portfolio")).toHaveAttribute("data-floor-height", "18");
  await expect(page.getByTestId(`location-meter-${id}`).locator("> *")).toHaveCount(14);
  await expect(page.getByTestId("locations-total-storeys")).toHaveText(String(storeysBefore + 14));
  await expect(page.getByTestId("locations-lead")).toContainText(`${storeysBefore + 14} floors`);
  const image = page.getByTestId(`location-image-${id}`);
  await expect(image).toBeVisible();
  expect(await image.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(480);
  const src = (await image.getAttribute("src"))!;
  const served = await page.request.get(src);
  expect(served.status()).toBe(200);
  expect(served.headers()["content-type"]).toBe("image/png");
  // No name is cut short at this width.
  for (const shown of ["gurgaon", "mumbai", "bangalore"]) expect(await page.getByTestId(`location-name-${shown}`).evaluate((el) => el.scrollWidth <= el.clientWidth), shown).toBe(true);
  await card.scrollIntoViewIfNeeded();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/location-added-1280.png`, fullPage: true });

  // Its own page opens, with the location in the location bar.
  await page.goto(`/${id}`);
  await expect(page.getByTestId("location-bar")).toHaveAttribute("data-location", id);
  await expect(page.getByTestId("location-select").locator(`option[value="${id}"]`)).toHaveText(name);
  await page.goto("/");

  // The pencil: new name, 6 floors, the picture taken away (the blank one again). The address stays.
  await page.getByTestId(`location-edit-${id}`).click();
  await expect(form).toHaveAttribute("data-mode", "edit");
  await expect(page.getByTestId("location-form-name")).toHaveValue(name);
  await expect(page.getByTestId("location-form-storeys")).toHaveValue("14");
  await expect(page.getByTestId("location-form-preview")).toBeVisible();
  await page.getByTestId("location-form-name").fill(`${name} West`);
  await page.getByTestId("location-form-storeys").fill("6");
  await page.getByTestId("location-form-remove-image").click();
  await page.getByTestId("location-form-save").click();
  await expect(form).toHaveCount(0);
  await expect(page.getByTestId(`location-name-${id}`)).toHaveText(`${name} West`);
  await expect(page.getByTestId(`location-storeys-${id}`)).toHaveText("6");
  await expect(page.getByTestId(`location-building-${id}`).locator("[data-level]")).toHaveCount(6);
  await expect(page.getByTestId(`location-meter-${id}`).locator("> *")).toHaveCount(6);
  await expect(page.getByTestId("locations-portfolio")).toHaveAttribute("data-floor-height", "24");
  await expect(page.getByTestId(`location-image-none-${id}`)).toBeVisible();
  expect((await page.request.get(src)).status()).toBe(404);

  // Gurgaon cannot have fewer floors than its reception and its 4th and 5th floor need.
  await page.getByTestId("location-edit-gurgaon").click();
  await page.getByTestId("location-form-storeys").fill("4");
  await page.getByTestId("location-form-save").click();
  await expect(page.getByTestId("location-form-error")).toContainText("at least 5 floors");
  await page.getByTestId("location-form-cancel").click();
  await page.getByTestId("unsaved-discard").click();
  await expect(form).toHaveCount(0);

  // A floor of the card opens that floor's dashboard.
  await page.getByTestId("location-floor-4").click();
  await expect(page).toHaveURL(/\/gurgaon\?floor=4$/);

  // A wide screen: the page takes its whole width, and the three cards share it (no empty column).
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto("/");
  await expect(page.getByTestId("location-card-gurgaon")).toBeVisible();
  expect((await page.getByTestId("locations-main").boundingBox())!.width).toBeGreaterThan(1880);
  const wide = (await page.getByTestId("location-card-gurgaon").boundingBox())!;
  expect(wide.width).toBeGreaterThan(420);
  const right = (await page.getByTestId("location-add").boundingBox())!;
  expect(right.x + right.width).toBeGreaterThan(1880);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/location-cards-1920.png` });

  // Phone width: one card for each row, nothing off the side.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("location-card-gurgaon")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/location-cards-390.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test("only the master user adds or changes a location", async ({ browser, baseURL }) => {
  // Signed in to IOsense, but nobody is signed in to the application: refused, and nothing is kept.
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  await context.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const added = await context.request.post("/api/locations", { multipart: { name: "Not allowed", storeys: "3" } });
  expect([401, 403]).toContain(added.status());
  const changed = await context.request.patch("/api/locations/mumbai", { multipart: { name: "Not allowed", storeys: "3" } });
  expect([401, 403]).toContain(changed.status());
  await context.close();
});
