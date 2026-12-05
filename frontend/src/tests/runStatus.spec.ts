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

/** The card's box names, in the order of RUN_STATUS_UNITS. */
const BOX_NAMES = ["AHU(ST1)", "AHU(ST3)", "Cafeteria Csu"];

test("signed in, each box shows the ON or OFF image of its own live reading, and opens its pop-up dashboard", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  // Straight from IOsense: the three sensors.
  const last = await page.request.post("/api/iosense/getLastDataPoints", { data: { devices: RUN_STATUS_UNITS.map(({ devID, sensor }) => ({ devID, sensor })) } });
  const rows = ((await last.json()).data ?? []) as { devID: string; sensor: string; value: number | null; time: string }[];
  const card = page.getByTestId("ahu-card");
  const cardBox = (await card.boundingBox())!;
  await expect(card.locator('[data-testid^="run-status-"][data-status]')).toHaveCount(3);

  for (const [i, unit] of RUN_STATUS_UNITS.entries()) {
    const row = rows.find((r) => r.devID === unit.devID && r.sensor === unit.sensor);
    const expected = runState(row?.value);
    console.log(`${BOX_NAMES[i]} [${unit.devID}/${unit.sensor}] ${row?.value} at ${row?.time} -> ${expected ? expected.toUpperCase() : "Unavailable"}`);
    const slug = runSlug(unit.label);
    const box = page.getByTestId(`run-status-${slug}`);
    await expect(box).toHaveAttribute("data-device", unit.devID);
    await expect(box).toHaveAttribute("data-sensor", unit.sensor);
    await expect(box).toHaveAttribute("data-status", expected ?? "unavailable");
    await expect(box).toContainText(BOX_NAMES[i]);
    if (expected) {
      await expect(box).toHaveAttribute("data-value", String(row!.value));
      await expect(box.locator("img")).toHaveAttribute("src", `/dashboard/unit-${expected}.svg`);
      // The image comes first, then the name, as in the reference picture.
      const image = (await box.locator("img").boundingBox())!;
      const name = (await box.getByText(BOX_NAMES[i]).boundingBox())!;
      expect(image.x).toBeLessThan(name.x);
    } else {
      await expect(box).toContainText("N/A");
      await expect(box.locator("img")).toHaveCount(0);
    }
    // The arrow opens the equipment's pop-up dashboard.
    await page.getByTestId(`run-status-${slug}-open`).click();
    const dialog = page.getByTestId("ahu-dialog");
    await expect(dialog).toHaveAttribute("data-device", unit.devID);
    await expect(dialog).toHaveAttribute("data-sensor", unit.sensor);
    await expect(page.getByTestId("ahu-title")).toHaveText(["AHU 1", "AHU 2", "CSU"][i]);
    await expect(page.getByTestId("ahu-place")).toHaveText(["5th Floor (ST-01)", "5th Floor (ST-03)", "5th Floor (Cafeteria)"][i]);
    // Status and Control Mode are the dashboard's own live values.
    if (expected) await expect(page.getByTestId("ahu-status").locator("img")).toHaveAttribute("src", `/dashboard/unit-${expected}.svg`);
    else await expect(page.getByTestId("ahu-status")).toContainText("Unavailable");
    await expect(page.getByTestId("ahu-mode")).toContainText(/Auto|Manual|Off|On|Trip|Unavailable/);
    // Every other parameter of the layout is there, with no value: nothing is mapped and nothing is made up.
    for (const name of ["Return Air Temp", "Supply Air Temp", "ΔT", "Filter Status-1", "Filter Status-2", "Open Status-1", "Open Status-2", "Level", "Chilled Water Valve Feedback", "Fresh Air Damper Feedback", "Return Air Temp Setpoint", "Setpoint"]) {
      await expect(dialog.getByText(name, { exact: false }).first()).toBeVisible();
    }
    await expect(dialog.getByText("—", { exact: true })).toHaveCount(12);
    expect(await dialog.evaluate((el) => /\d\s*(°C|ppm|%)/.test((el as HTMLElement).innerText))).toBe(false);
    await expect(page.getByTestId("ahu-trend")).toContainText("Supply And Return Air Temperature");
    await expect(page.getByTestId("ahu-trend")).toContainText("No readings in this period");
    // Its own time picker, on Today; the dashboard's picker is not touched.
    await expect(page.getByTestId("ahu-time-preset")).toHaveText("Today");
    await expect(page.getByTestId("dashboard")).toHaveAttribute("data-preset", "currentMonth");
    const shown = (await dialog.boundingBox())!;
    const view = page.viewportSize()!;
    expect(shown.x >= 0 && shown.y >= 0 && shown.x + shown.width <= view.width && shown.y + shown.height <= view.height).toBe(true);
    if (i === 0) await page.screenshot({ path: "test-results/screenshots/ahu-popup.png" });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  // The card is the size it was: the boxes sit inside it on one line.
  expect((await card.boundingBox())!.height).toBe(cardBox.height);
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
  await expect(st3).toHaveAttribute("data-status", "off");
  await expect(st3.locator("img")).toHaveAttribute("src", "/dashboard/unit-off.svg");
  await expect(csu).toHaveAttribute("data-status", "unavailable");
  await expect(csu).toContainText("N/A");
  await expect(csu.locator("img")).toHaveCount(0);
  await page.getByTestId("run-status-csu-open").click();
  await expect(page.getByTestId("ahu-status")).toContainText("Unavailable");
  await page.getByTestId("ahu-close").click();
  await page.getByTestId("run-status-ahu-st-1-open").click();
  await expect(page.getByTestId("ahu-status").locator("img")).toHaveAttribute("src", "/dashboard/unit-on.svg");
  await page.getByTestId("ahu-close").click();
  await page.getByTestId("ahu-card").screenshot({ path: "test-results/screenshots/run-status-states.png" });
});

test("signed out, the three names are shown and nothing is claimed", async ({ page }) => {
  await page.goto("/");
  for (const [i, unit] of RUN_STATUS_UNITS.entries()) {
    const box = page.getByTestId(`run-status-${runSlug(unit.label)}`);
    await expect(box).toHaveText(BOX_NAMES[i]);
    await expect(box.locator("img")).toHaveCount(0);
  }
  // The pop-up still opens, with the layout only.
  await page.getByTestId("run-status-ahu-st-1-open").click();
  await expect(page.getByTestId("ahu-title")).toHaveText("AHU 1");
  await expect(page.getByTestId("ahu-status").locator("img")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("ahu-dialog")).toHaveCount(0);
});
