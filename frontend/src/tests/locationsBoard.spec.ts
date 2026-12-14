import { expect, test, type Page } from "@playwright/test";
import { checkEquipmentTotals } from "./locationTotals";

/**
 * The dark locations page (2026-12-14). The Portfolio drawing has a building for each location the login may see,
 * one floor for each floor of it, all on one scale. A floor picked in the drawing or on a card's floor meter turns
 * the Devices mapped and Equipment cards to that floor (its devices, its equipment by type); the same floor again,
 * the cross or Escape shows every floor again. The search ("/") and the status filter keep the matching locations.
 * The counts are the server's own (/api/locations): real data, no mock.
 */
const sessionCookie = process.env.E2E_SESSION_COOKIE;
test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");

interface Floor {
  key: string;
  name: string;
  number: number;
  devices: number;
  equipment: number;
  zones: number;
  kinds: Record<string, number>;
}
interface Loc {
  id: string;
  name: string;
  storeys: number;
  floors: Floor[];
  devices: number;
  equipment: number;
}

function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

const levels = (l: Loc) => Math.max(l.storeys, 1, ...l.floors.map((f) => f.number));

test("the Portfolio drawing follows the buildings, and a picked floor fills Devices mapped and Equipment", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  const errors = consoleErrors(page);
  await context.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const listed = (await (await page.request.get("/api/locations")).json()) as { data: { locations: Loc[] } };
  const locations = listed.data.locations;
  expect(locations.length).toBeGreaterThan(0);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(page.getByTestId("locations-page")).toBeVisible({ timeout: 60_000 });
  const signedIn = (await page.getByTestId("locations-page").getAttribute("data-signed-in")) === "true";

  // One building for each location, with as many floors as it has, all on the scale of the tallest.
  for (const l of locations) await expect(page.getByTestId(`location-building-${l.id}`).locator("[data-level]")).toHaveCount(levels(l));
  const tallest = Math.max(...locations.map(levels));
  await expect(page.getByTestId("locations-portfolio")).toHaveAttribute("data-floor-height", String(Math.max(6, Math.min(24, Math.floor(252 / tallest)))));
  await expect(page.getByTestId("locations-total-storeys")).toHaveText(String(locations.reduce((n, l) => n + levels(l), 0)));
  await expect(page.getByTestId("locations-total-floors")).toHaveText(String(locations.reduce((n, l) => n + l.floors.length, 0)));
  await expect(page.getByTestId("locations-floor-blocks").locator("[data-cell]")).toHaveCount(locations.reduce((n, l) => n + levels(l), 0));
  await checkEquipmentTotals(page);
  // Needs attention names listed locations only.
  const ids = new Set(locations.map((l) => l.id));
  for (const at of await page.getByTestId("attention-item").evaluateAll((els) => els.map((el) => el.getAttribute("data-location")))) expect(ids.has(at!)).toBe(true);

  const floors = locations.flatMap((l) => l.floors.map((f) => ({ l, f })));
  test.skip(!floors.length, "No floor has a dashboard: nothing to pick.");
  // The floor with the most equipment.
  const { l, f } = floors.sort((a, b) => b.f.equipment - a.f.equipment)[0];
  const devices = page.getByTestId("kpi-devices");
  const equipment = page.getByTestId("kpi-equipment");
  const floor = page.getByTestId(`portfolio-floor-${l.id}-${f.key}`);
  // A slab is slanted: it is pressed on its front face, as a person would.
  const face = floor.locator("polygon.loc-face").first();

  await face.click();
  await expect(devices).toHaveAttribute("data-scope", "floor");
  await expect(equipment).toHaveAttribute("data-scope", "floor");
  await expect(floor).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("kpi-devices-scope")).toContainText(`${l.name} · ${f.name}`);
  await expect(page.getByTestId("portfolio-selected")).toHaveAttribute("data-floor", f.key);
  await expect(page.getByTestId("portfolio-open")).toHaveAttribute("href", /.+/);
  if (signedIn) {
    await expect(page.getByTestId("locations-total-devices")).toHaveText(String(f.devices));
    await expect(page.getByTestId("locations-total-equipment")).toHaveText(String(f.equipment));
    const kinds = await page.getByTestId("kpi-floor-kind").evaluateAll((els) => els.map((el) => Number(el.getAttribute("data-count"))));
    expect(kinds.reduce((n, c) => n + c, 0)).toBe(f.equipment);
  }

  // The same floor again: every floor again, with the totals of this login.
  await face.click();
  await expect(devices).toHaveAttribute("data-scope", "all");
  await expect(page.getByTestId("portfolio-selected")).toHaveCount(0);
  if (signedIn) {
    await expect(page.getByTestId("locations-total-devices")).toHaveText(String(locations.reduce((n, x) => n + x.devices, 0)));
    await expect(page.getByTestId("locations-total-equipment")).toHaveText(String(locations.reduce((n, x) => n + x.equipment, 0)));
  }

  // A cell of the card's floor meter picks the floor too; the cross in the top card lets it go.
  await page.getByTestId(`location-cell-${l.id}-${f.key}`).click();
  await expect(equipment).toHaveAttribute("data-scope", "floor");
  await expect(page.getByTestId(`location-card-${l.id}`)).toHaveClass(/ring-1/);
  await page.getByTestId("kpi-equipment-scope").click();
  await expect(equipment).toHaveAttribute("data-scope", "all");

  // With the keyboard: Enter on a floor of the drawing picks it, Escape lets it go.
  await floor.focus();
  await page.keyboard.press("Enter");
  await expect(devices).toHaveAttribute("data-scope", "floor");
  await page.keyboard.press("Escape");
  await expect(devices).toHaveAttribute("data-scope", "all");

  // "/" goes to the search; it keeps the matching locations, in the drawing and the cards.
  await page.keyboard.press("/");
  const search = page.getByTestId("locations-search");
  await expect(search).toBeFocused();
  await page.keyboard.type(l.name);
  const term = l.name.toLowerCase();
  for (const x of locations) {
    const kept = x.name.toLowerCase().includes(term) || x.floors.some((y) => y.name.toLowerCase().includes(term));
    await expect(page.getByTestId(`location-card-${x.id}`)).toHaveCount(kept ? 1 : 0);
    await expect(page.getByTestId(`location-building-${x.id}`)).toHaveCount(kept ? 1 : 0);
  }
  await search.fill("no such place zz");
  await expect(page.getByTestId("locations-no-match")).toBeVisible();
  await search.fill("");
  for (const x of locations) await expect(page.getByTestId(`location-card-${x.id}`)).toHaveCount(1);

  // The status filter: Live keeps the locations with devices.
  if (signedIn) {
    await page.getByTestId("locations-filter-live").click();
    for (const x of locations) await expect(page.getByTestId(`location-card-${x.id}`)).toHaveCount(x.devices > 0 ? 1 : 0);
    await page.getByTestId("locations-filter-all").click();
    await expect(page.getByTestId(`location-card-${l.id}`)).toBeVisible();
  }

  // Phone width: nothing off the side; the drawing scrolls inside its own box if it must.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("locations-portfolio")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(errors).toEqual([]);
});
