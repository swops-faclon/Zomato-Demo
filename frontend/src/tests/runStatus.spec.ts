import { expect, test } from "@playwright/test";
import { RUN_STATUS_UNITS } from "../services/dashboard/config";
import { runSlug, runState } from "../services/dashboard/runStatus";

// ON / OFF of AHU ST-1, AHU ST-3 and the CSU. The signed-in tests read the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("1 is ON, 0 is OFF, anything else is neither; each equipment has its own sensor", () => {
  expect(runState(1)).toBe("on");
  expect(runState(0)).toBe("off");
  expect([null, undefined, Number.NaN, 2, -1, 0.5, 20737].map((v) => runState(v))).toEqual([null, null, null, null, null, null, null]);
  expect(RUN_STATUS_UNITS).toEqual([
    { label: "AHU ST-1", devID: "ZMGBMS_AC1", sensor: "D39" },
    { label: "AHU ST-3", devID: "ZMGBMS_AC1", sensor: "D55" },
    { label: "CSU", devID: "BMSINT_PP40", sensor: "D9" },
  ]);
});

test("signed in, each one shows its own live reading with the ON or OFF image", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  // Straight from IOsense: the three sensors.
  const last = await page.request.post("/api/iosense/getLastDataPoints", { data: { devices: RUN_STATUS_UNITS.map(({ devID, sensor }) => ({ devID, sensor })) } });
  const rows = ((await last.json()).data ?? []) as { devID: string; sensor: string; value: number | null; time: string }[];

  for (const unit of RUN_STATUS_UNITS) {
    const row = rows.find((r) => r.devID === unit.devID && r.sensor === unit.sensor);
    const expected = runState(row?.value);
    console.log(`${unit.label} [${unit.devID}/${unit.sensor}] ${row?.value} at ${row?.time} -> ${expected ? expected.toUpperCase() : "Unavailable"}`);
    const chip = page.getByTestId(`run-status-${runSlug(unit.label)}`);
    await expect(chip).toHaveAttribute("data-device", unit.devID);
    await expect(chip).toHaveAttribute("data-sensor", unit.sensor);
    await expect(chip).toHaveAttribute("data-status", expected ?? "unavailable");
    await expect(chip).toContainText(unit.label);
    if (expected) {
      await expect(chip).toHaveAttribute("data-value", String(row!.value));
      await expect(chip).toContainText(String(row!.value));
      await expect(chip.locator("img")).toHaveAttribute("src", `/dashboard/unit-${expected}.svg`);
      await expect(chip.locator("img")).toHaveAttribute("alt", expected.toUpperCase());
    } else {
      await expect(chip).toContainText("Unavailable");
      await expect(chip.locator("img")).toHaveCount(0);
    }
  }
  // The card's own three boxes are still there, and everything stays inside the card.
  const card = page.getByTestId("ahu-card");
  await expect(card).toContainText("AHU(ST1)");
  await expect(card).toContainText("AHU(ST3)");
  await expect(card).toContainText("Cafeteria Csu");
  const box = (await card.boundingBox())!;
  const chips = (await page.getByTestId("run-status").boundingBox())!;
  expect(chips.x >= box.x && chips.x + chips.width <= box.x + box.width && chips.y >= box.y && chips.y + chips.height <= box.y + box.height).toBe(true);
  await card.screenshot({ path: "test-results/screenshots/run-status.png" });
});

test("signed in, ON, OFF and an unexpected reading are each drawn for the right equipment only", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // The real answer of the dashboard API with only the three readings replaced, to see each state drawn.
  const values: (number | null)[] = [1, 0, 7];
  await page.route("**/api/dashboard?*", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.runStatus.forEach((item: { value: number | null; status: string | null }, i: number) => {
      item.value = values[i];
      item.status = runState(values[i]);
    });
    await route.fulfill({ response, json });
  });
  await page.goto("/");
  await page.getByTestId("time-preset").click();
  await page.getByTestId("time-option-yesterday").click();
  await Promise.all([page.waitForResponse((r) => r.url().includes("/api/dashboard?")), page.getByTestId("time-apply").click()]);
  const [st1, st3, csu] = RUN_STATUS_UNITS.map((u) => page.getByTestId(`run-status-${runSlug(u.label)}`));
  await expect(st1).toHaveAttribute("data-status", "on", { timeout: 60_000 });
  await expect(st1.locator("img")).toHaveAttribute("src", "/dashboard/unit-on.svg");
  await expect(st1).toContainText("1");
  await expect(st3).toHaveAttribute("data-status", "off");
  await expect(st3.locator("img")).toHaveAttribute("src", "/dashboard/unit-off.svg");
  await expect(csu).toHaveAttribute("data-status", "unavailable");
  await expect(csu).toContainText("Unavailable");
  await expect(csu.locator("img")).toHaveCount(0);
  await page.getByTestId("ahu-card").screenshot({ path: "test-results/screenshots/run-status-states.png" });
});

test("signed out, the three names are shown and nothing is claimed", async ({ page }) => {
  await page.goto("/");
  for (const unit of RUN_STATUS_UNITS) {
    const chip = page.getByTestId(`run-status-${runSlug(unit.label)}`);
    await expect(chip).toHaveText(unit.label);
    await expect(chip.locator("img")).toHaveCount(0);
  }
});
