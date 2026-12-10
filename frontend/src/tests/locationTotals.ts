import { expect, type Page } from "@playwright/test";

/**
 * The locations page's Equipment total is the sum of the cards this login sees, its Zones and Devices chips the
 * sum of their zones and devices, and its types (AHU, CSU, VRV, …) add up to the total. Signed out of IOsense,
 * no count is shown.
 */
export async function checkEquipmentTotals(page: Page) {
  const cards = page.locator('section[data-testid^="location-card-"]');
  await expect(cards.first()).toBeVisible();
  if ((await page.getByTestId("locations-page").getAttribute("data-signed-in")) !== "true") {
    await expect(page.getByTestId("locations-total-equipment")).toHaveText("--");
    await expect(page.getByTestId("locations-kind-zones")).toHaveCount(0);
    return;
  }
  const sum = async (attribute: string) => (await cards.evaluateAll((els, a) => els.map((el) => Number(el.getAttribute(a))), attribute)).reduce((n, v) => n + v, 0);
  const equipment = await sum("data-equipment");
  await expect(page.getByTestId("locations-total-equipment")).toHaveText(String(equipment));
  await expect(page.getByTestId("locations-kind-zones")).toHaveAttribute("data-count", String(await sum("data-zones")));
  await expect(page.getByTestId("locations-kind-devices")).toHaveAttribute("data-count", String(await sum("data-devices")));
  const kinds = await page.getByTestId("locations-kind").evaluateAll((els) => els.map((el) => [el.getAttribute("data-kind"), Number(el.getAttribute("data-count"))] as const));
  expect(kinds.reduce((n, [, c]) => n + c, 0), JSON.stringify(kinds)).toBe(equipment);
  expect(kinds.every(([, c]) => c > 0)).toBe(true);
  return { equipment, kinds: Object.fromEntries(kinds) as Record<string, number> };
}
