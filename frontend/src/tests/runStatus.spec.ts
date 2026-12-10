import { expect, test } from "@playwright/test";
import { RUN_STATUS_UNITS } from "../services/dashboard/config";
import { controlMode, damperState, deltaT, filterState } from "../services/dashboard/ahu";
import { runSlug, runState } from "../services/dashboard/runStatus";

// ON / OFF of AHU ST-1, AHU ST-3 and the CSU. The signed-in tests read the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("1 is ON, 0 is OFF, anything else is neither; each equipment has its own sensor", () => {
  expect(runState(1)).toBe("on");
  expect(runState(0)).toBe("off");
  expect([null, undefined, Number.NaN, 2, -1, 0.5, 20737].map((v) => runState(v))).toEqual([null, null, null, null, null, null, null]);
  expect(RUN_STATUS_UNITS).toEqual([
    {
      label: "AHU ST-1",
      devID: "ZMGBMS_AC1",
      sensor: "D39",
      card: { mode: "D40", returnAir: "D32", supplyAir: "D33" },
      parameters: { co2: "D34", chilledWater: "D35", freshAirDamper: "D36", returnSetpoint: "D37", co2Setpoint: "D38", filter1: "D41", filter2: "D42", damper1: "D43", damper2: "D44" },
    },
    {
      label: "AHU ST-3",
      devID: "ZMGBMS_AC1",
      sensor: "D55",
      card: { mode: "D56", returnAir: "D48", supplyAir: "D49" },
      parameters: { co2: "D50", chilledWater: "D51", freshAirDamper: "D52", returnSetpoint: "D53", co2Setpoint: "D54", filter1: "D57", filter2: "D58", damper1: "D59", damper2: "D60" },
    },
    { label: "CSU", devID: "BMSINT_PP40", sensor: "D9" },
  ]);
});

/** The card's box names, in the order of RUN_STATUS_UNITS. */
const BOX_NAMES = ["AHU(ST1)", "AHU(ST3)", "Cafeteria Csu"];

test("signed in, each box shows the ON or OFF image of its own live reading, and opens its pop-up dashboard", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");
  // Straight from IOsense: the three sensors.
  const last = await page.request.post("/api/iosense/getLastDataPoints", {
    data: { devices: [...RUN_STATUS_UNITS.map(({ devID, sensor }) => ({ devID, sensor })), ...RUN_STATUS_UNITS.flatMap((u) => [...Object.values(u.card ?? {}), ...Object.values(u.parameters ?? {})].map((sensor) => ({ devID: u.devID, sensor })))] },
  });
  const rows = ((await last.json()).data ?? []) as { devID: string; sensor: string; value: number | null; time: string }[];
  const direct = (sensor: string) => rows.find((r) => r.devID === "ZMGBMS_AC1" && r.sensor === sensor)?.value ?? null;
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
    else await expect(page.getByTestId("ahu-status")).toContainText(/Unavailable|Unknown/);
    const name = ["AHU 1", "AHU 2", "CSU"][i];
    const { card: c, parameters: p } = unit;
    if (c && p) {
      // AHU 1 and AHU 2: control mode, return and supply air temperature from the unit's own sensors, and their difference.
      const mode = controlMode(direct(c.mode));
      await expect(page.getByTestId("ahu-mode")).toContainText(mode ?? "--");
      const shownReturn = Number(await page.getByTestId("ahu-return").locator("[data-value]").getAttribute("data-value"));
      const shownSupply = Number(await page.getByTestId("ahu-supply").locator("[data-value]").getAttribute("data-value"));
      const shownDelta = Number(await page.getByTestId("ahu-delta").locator("[data-value]").getAttribute("data-value"));
      console.log(`${name} card: mode ${c.mode}=${direct(c.mode)} -> ${mode}; return ${c.returnAir} ${direct(c.returnAir)} (shown ${shownReturn}); supply ${c.supplyAir} ${direct(c.supplyAir)} (shown ${shownSupply}); delta T shown ${shownDelta}`);
      // The air moves a little between the two reads.
      expect(Math.abs(shownReturn - direct(c.returnAir)!)).toBeLessThan(1.5);
      expect(Math.abs(shownSupply - direct(c.supplyAir)!)).toBeLessThan(1.5);
      expect(shownDelta).toBeCloseTo(shownReturn - shownSupply, 6);
      const text = (n: number) => `${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} °C`;
      await expect(page.getByTestId("ahu-return")).toContainText(text(shownReturn));
      await expect(page.getByTestId("ahu-supply")).toContainText(text(shownSupply));
      await expect(page.getByTestId("ahu-delta")).toContainText(text(shownDelta));
      // The list: every row from its own sensor of the unit's device.
      await expect(page.getByTestId("ahu-parameters").locator('[data-mapped="true"]')).toHaveCount(1);
      for (const [key, rule] of [["filter1", filterState], ["filter2", filterState], ["damper1", damperState], ["damper2", damperState]] as const) {
        const sensor = p[key];
        const cell = page.getByTestId(`ahu-${key}`).locator("[data-value]");
        await expect(cell).toHaveAttribute("title", `${unit.devID} / ${sensor}`);
        const meaning = rule(direct(sensor));
        console.log(`${name} ${key} ${sensor}=${direct(sensor)} -> ${meaning ?? "--"}`);
        await expect(cell).toHaveAttribute("data-state", meaning ?? "");
        // Clean is good (green), dirty is a warning (amber); a damper open or closed is neither (grey).
        const words: Record<string, [string, string]> = { CLEAN: ["Clean", "good"], DIRTY: ["Dirty", "warn"], CLOSE: ["Closed", "neutral"], OPEN: ["Open", "neutral"] };
        await expect(cell).toHaveText(meaning ? words[meaning][0] : "--");
        if (meaning) await expect(cell.locator("[data-tone]")).toHaveAttribute("data-tone", words[meaning][1]);
      }
      for (const [key, measure, slack] of [["co2", "ppm", 150], ["chilledWater", "%", 30], ["freshAirDamper", "%", 30], ["returnSetpoint", "°C", 0.01], ["co2Setpoint", "ppm", 0.01]] as const) {
        const sensor = p[key];
        const cell = page.getByTestId(`ahu-${key}`).locator("[data-value]");
        await expect(cell).toHaveAttribute("title", `${unit.devID} / ${sensor}`);
        const shown = Number(await cell.getAttribute("data-value"));
        console.log(`${name} ${key} ${sensor}=${direct(sensor)} ${measure}, shown "${await cell.innerText()}"`);
        // A measured value moves a little between the two reads; a set point does not.
        expect(Math.abs(shown - direct(sensor)!)).toBeLessThanOrEqual(slack);
        await expect(cell).toHaveText(new RegExp(`^-?[\\d,.]+ ${measure}$`));
      }
      await expect(dialog.getByText("—", { exact: true })).toHaveCount(0);
      // The new layout: each measured value beside its set point, the time of the reading, each reading on its part of the picture.
      await expect(page.getByTestId("ahu-updated")).toHaveText(/^Updated \d{2}:\d{2}$/);
      await expect(page.getByTestId("ahu-returnSetpoint")).toContainText("Setpoint");
      await expect(page.getByTestId("ahu-co2Setpoint")).toContainText("Setpoint");
      // The side column: set point tracking, air temperatures, component status; at its right the process view over the chart.
      const side = (await page.getByTestId("ahu-tracking").boundingBox())!;
      const picture = (await page.getByTestId("ahu-diagram").boundingBox())!;
      const chart = (await page.getByTestId("ahu-trend").boundingBox())!;
      expect(side.x + side.width).toBeLessThanOrEqual(picture.x);
      expect(picture.y + picture.height).toBeLessThanOrEqual(chart.y);
      expect((await page.getByTestId("ahu-components").boundingBox())!.x).toBe(side.x);
      // Each value tag sits over the picture, inside its width.
      for (const key of ["freshAirDamper", "chilledWater"]) {
        const tag = (await page.getByTestId(`ahu-${key}`).boundingBox())!;
        expect(tag.y + tag.height).toBeLessThanOrEqual(picture.y);
        expect(tag.x).toBeGreaterThan(picture.x);
        expect(tag.x + tag.width).toBeLessThan(picture.x + picture.width);
      }
      // The difference from the set point is coloured by the rule: return air within 1 °C is good; CO2 at or under its set point is good.
      const shownSet = Number(await page.getByTestId("ahu-returnSetpoint").locator("[data-value]").getAttribute("data-value"));
      const tones = page.getByTestId("ahu-tracking").locator("[data-tone]");
      await expect(tones.nth(0)).toHaveAttribute("data-tone", Math.abs(shownReturn - shownSet) <= 1 ? "good" : "warn");
      const shownCo2 = Number(await page.getByTestId("ahu-co2").locator("[data-value]").getAttribute("data-value"));
      const shownCo2Set = Number(await page.getByTestId("ahu-co2Setpoint").locator("[data-value]").getAttribute("data-value"));
      await expect(tones.nth(1)).toHaveAttribute("data-tone", shownCo2 <= shownCo2Set ? "good" : "warn");
    } else {
      // The CSU pop-up has the same layout from its own readings (see csu.spec.ts), and none of the AHU's rows.
      await expect(page.getByTestId("csu-toggle")).toHaveAttribute("data-state", expected ?? "unknown");
      for (const id of ["ahu-return", "ahu-parameters", "ahu-diagram"]) await expect(page.getByTestId(id)).toHaveCount(0);
    }
    const trend = page.getByTestId("ahu-trend");
    await expect(trend).toContainText(c ? "Supply And Return Air Temperature" : "BTU Temperature 1 And 2");
    if (c) {
      // The fan turns and the air moves only while the unit runs.
      await expect(page.getByTestId("ahu-diagram")).toHaveAttribute("data-running", String(expected === "on"));
      await expect(page.getByTestId("ahu-airflow")).toHaveCount(expected === "on" ? 1 : 0);
    }
    // The card: red frame, pale red heading and a red turning fan while it runs; grey and still otherwise.
    await expect(page.getByTestId("ahu-unit-card")).toHaveAttribute("data-running", String(expected === "on"));
    // Stopped: no frame. Running: the red frame goes around the name and its status only, not along the whole line.
    await expect(page.getByTestId("ahu-unit-card")).toHaveCSS("border-top-color", expected === "on" ? "rgb(255, 128, 128)" : "rgba(0, 0, 0, 0)");
    const framed = (await page.getByTestId("ahu-unit-card").boundingBox())!;
    const status = (await page.getByTestId("ahu-status").boundingBox())!;
    const modeBox = (await page.getByTestId("ahu-mode").boundingBox())!;
    expect(status.x + status.width).toBeLessThanOrEqual(framed.x + framed.width);
    expect(framed.x + framed.width).toBeLessThanOrEqual(modeBox.x);
    expect(framed.width).toBeLessThan((await dialog.boundingBox())!.width / 2);
    await expect(page.getByTestId("ahu-fan-mark")).toHaveCSS("color", expected === "on" ? "rgb(239, 68, 68)" : "rgb(154, 161, 171)");
    if (c) {
      // Today's supply and return air temperature of the unit, hour by hour.
      await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
      await expect(trend).toHaveAttribute("data-sensors", `${unit.devID}/${c.supplyAir},${unit.devID}/${c.returnAir}`);
      expect(Number(await trend.getAttribute("data-points"))).toBeGreaterThan(0);
      await expect(trend).not.toContainText("No readings in this period");
      await expect(trend).toContainText("Supply Air Temp");
      await expect(trend).toContainText("Return Air Temp");
      // One axis for both lines, and the return air set point as a dashed level when it is inside the axis.
      await expect(trend.getByText("Air Temperature (°C)", { exact: true })).toHaveCount(1);
      const setpoint = direct(p!.returnSetpoint);
      if (setpoint !== null) await expect(trend.getByTestId("chart-reference")).toHaveAttribute("data-value", String(setpoint));
      // The other tabs chart the unit's own CO2, and its valve and damper feedback.
      await page.getByTestId("ahu-tab-co2").click();
      await expect(trend).toHaveAttribute("data-sensors", `${unit.devID}/${p!.co2}`, { timeout: 60_000 });
      await expect(trend).toHaveAttribute("data-metric", "co2");
      await expect(trend).toContainText("Indoor CO₂");
      expect(Number(await trend.getAttribute("data-points"))).toBeGreaterThan(0);
      await page.getByTestId("ahu-tab-valve").click();
      await expect(trend).toHaveAttribute("data-sensors", `${unit.devID}/${p!.chilledWater},${unit.devID}/${p!.freshAirDamper}`, { timeout: 60_000 });
      await expect(trend.getByText("Feedback (%)", { exact: true })).toHaveCount(1);
      await page.getByTestId("ahu-tab-temperature").click();
      await expect(trend).toHaveAttribute("data-sensors", `${unit.devID}/${c.supplyAir},${unit.devID}/${c.returnAir}`, { timeout: 60_000 });
    }
    // Its own time picker, on Today; the dashboard's picker is not touched.
    await expect(page.getByTestId("ahu-time-preset")).toHaveText("Today");
    await expect(page.getByTestId("dashboard")).toHaveAttribute("data-preset", "currentMonth");
    const shown = (await dialog.boundingBox())!;
    const view = page.viewportSize()!;
    expect(shown.x >= 0 && shown.y >= 0 && shown.x + shown.width <= view.width && shown.y + shown.height <= view.height).toBe(true);
    if (i < 2) await page.screenshot({ path: `test-results/screenshots/ahu-popup${i ? "-st3" : ""}.png` });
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
  await page.goto("/gurgaon");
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
  await expect(page.getByTestId("ahu-status")).toContainText("Unknown");
  await expect(page.getByTestId("csu-toggle")).toHaveAttribute("data-state", "unknown");
  await page.getByTestId("ahu-close").click();
  await page.getByTestId("run-status-ahu-st-3-open").click();
  await expect(page.getByTestId("ahu-diagram")).toHaveAttribute("data-running", "false");
  await expect(page.locator(".ahu-fan-run")).toHaveCount(0);
  // Stopped: no frame, white heading, grey fan that does not turn.
  await expect(page.getByTestId("ahu-unit-card")).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  await expect(page.getByTestId("ahu-unit-card")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.getByTestId("ahu-fan-mark")).toHaveCSS("color", "rgb(154, 161, 171)");
  expect(await page.getByTestId("ahu-fan-mark").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  await expect(page.getByTestId("ahu-status").locator("img")).toHaveAttribute("src", "/dashboard/unit-off.svg");
  await page.getByTestId("ahu-close").click();
  await page.getByTestId("run-status-ahu-st-1-open").click();
  await expect(page.getByTestId("ahu-status").locator("img")).toHaveAttribute("src", "/dashboard/unit-on.svg");
  // Running: red frame (#FF8080), pale red heading (#FFF1F1), red fan that turns, ON badge.
  await expect(page.getByTestId("ahu-unit-card")).toHaveCSS("border-top-color", "rgb(255, 128, 128)");
  await expect(page.getByTestId("ahu-unit-card")).toHaveCSS("background-color", "rgb(255, 241, 241)");
  // The red part ends after the ON mark; the rest of the heading line stays white.
  const redPart = (await page.getByTestId("ahu-unit-card").boundingBox())!;
  expect(redPart.x + redPart.width).toBeLessThanOrEqual((await page.getByTestId("ahu-mode").boundingBox())!.x);
  await expect(page.getByTestId("ahu-unit-card").locator("xpath=..")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.getByTestId("ahu-fan-mark")).toHaveCSS("color", "rgb(239, 68, 68)");
  expect(await page.getByTestId("ahu-fan-mark").evaluate((el) => getComputedStyle(el).animationName)).toBe("bms-spin");
  // Running: the fan turns and the air moves through the unit.
  await expect(page.getByTestId("ahu-diagram")).toHaveAttribute("data-running", "true");
  await expect(page.getByTestId("ahu-airflow").locator("path")).toHaveCount(9);
  expect(await page.getByTestId("ahu-diagram").locator(".ahu-fan-run").evaluate((el) => getComputedStyle(el).animationName)).toBe("bms-spin");
  expect(await page.getByTestId("ahu-airflow").locator("path").first().evaluate((el) => getComputedStyle(el).animationName)).toBe("ahu-air");
  await page.getByTestId("ahu-dialog").screenshot({ path: "test-results/screenshots/ahu-popup-running.png" });
  await page.getByTestId("ahu-close").click();
  await page.getByTestId("ahu-card").screenshot({ path: "test-results/screenshots/run-status-states.png" });
});

test("AHU 1's card: 1 is AUTO and 0 is MANUAL; Delta T is return minus supply, and needs both", () => {
  expect([1, 0].map((v) => controlMode(v))).toEqual(["AUTO", "MANUAL"]);
  expect([null, undefined, Number.NaN, 2, -1, 0.5].map((v) => controlMode(v))).toEqual([null, null, null, null, null, null]);
  expect(deltaT(22.92, 22.17)).toBeCloseTo(0.75, 10);
  expect(deltaT(20, 23.5)).toBeCloseTo(-3.5, 10);
  expect([deltaT(null, 22), deltaT(22, undefined), deltaT(Number.NaN, 22), deltaT(null, null)]).toEqual([null, null, null, null]);
  // The list: filter 0 clean / 1 dirty, damper 0 close / 1 open; anything else is neither.
  expect([0, 1, 2, null, Number.NaN].map((v) => filterState(v))).toEqual(["CLEAN", "DIRTY", null, null, null]);
  expect([0, 1, 2, null, Number.NaN].map((v) => damperState(v))).toEqual(["CLOSE", "OPEN", null, null, null]);
});

test("signed in, AHU 1's card follows changed readings, and a missing one shows --", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // The real answer of the dashboard API with only AHU 1's card readings replaced, to see each state drawn.
  let next: { mode: number | null; returnAirC: number | null; supplyAirC: number | null } | null = null;
  let parameters: Record<string, number | null> = {};
  await page.route("**/api/dashboard?*", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    if (next) {
      const card = json.data.runStatus[0].card;
      Object.assign(card, { mode: controlMode(next.mode), returnAirC: next.returnAirC, supplyAirC: next.supplyAirC, deltaT: deltaT(next.returnAirC, next.supplyAirC) });
      for (const [key, value] of Object.entries(parameters)) json.data.runStatus[0].parameters[key].value = value;
    }
    await route.fulfill({ response, json });
  });
  await page.goto("/gurgaon");
  const refresh = async (preset: string) => {
    await page.getByTestId("time-preset").click();
    await page.getByTestId(`time-option-${preset}`).click();
    await Promise.all([page.waitForResponse((r) => r.url().includes("/api/dashboard?")), page.getByTestId("time-apply").click()]);
  };
  next = { mode: 0, returnAirC: 24.5, supplyAirC: 18.25 };
  await refresh("yesterday");
  await page.getByTestId("run-status-ahu-st-1-open").click();
  // The pop-up shows the dashboard's latest values, also while it stays open.
  await expect(page.getByTestId("ahu-mode")).toContainText("MANUAL", { timeout: 60_000 });
  await expect(page.getByTestId("ahu-return")).toContainText("24.50 °C");
  await expect(page.getByTestId("ahu-supply")).toContainText("18.25 °C");
  await expect(page.getByTestId("ahu-delta")).toContainText("6.25 °C");
  await page.getByTestId("ahu-close").click();
  // The list rows too: a dirty filter, an open damper, a missing CO2 reading.
  parameters = { filter1: 1, damper2: 1, co2: null, chilledWater: 45.26 };
  next = { mode: 5, returnAirC: 24.5, supplyAirC: null };
  await refresh("today");
  await page.getByTestId("run-status-ahu-st-1-open").click();
  await expect(page.getByTestId("ahu-supply")).toContainText("--", { timeout: 60_000 });
  await expect(page.getByTestId("ahu-mode")).toContainText("--");
  await expect(page.getByTestId("ahu-return")).toContainText("24.50 °C");
  await expect(page.getByTestId("ahu-delta")).toContainText("--");
  await expect(page.getByTestId("ahu-filter1")).toContainText("Dirty");
  await expect(page.getByTestId("ahu-damper2")).toContainText("Open");
  await expect(page.getByTestId("ahu-co2")).toContainText("--");
  await expect(page.getByTestId("ahu-chilledWater")).toContainText("45.3 %");
  await page.getByTestId("ahu-dialog").screenshot({ path: "test-results/screenshots/ahu-popup-states.png" });
  await page.getByTestId("ahu-close").click();
  // AHU 2 has its own sensors: the readings changed for AHU 1 do not reach it.
  await page.getByTestId("run-status-ahu-st-3-open").click();
  await expect(page.getByTestId("ahu-title")).toHaveText("AHU 2");
  await expect(page.getByTestId("ahu-return").locator("[data-value]")).toHaveAttribute("title", "ZMGBMS_AC1 / D48");
  await expect(page.getByTestId("ahu-return")).not.toContainText("24.50 °C");
  await expect(page.getByTestId("ahu-filter1")).not.toContainText("Dirty");
  await expect(page.getByTestId("ahu-chilledWater")).not.toContainText("45.3 %");
  await page.getByTestId("ahu-close").click();
  // The CSU pop-up has its own card and none of the AHU's rows.
  await page.getByTestId("run-status-csu-open").click();
  await expect(page.getByTestId("ahu-return")).toHaveCount(0);
  await expect(page.getByTestId("csu-btu")).toBeVisible();
});

test("signed out, the three names are shown and nothing is claimed", async ({ page }) => {
  await page.goto("/gurgaon");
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

test("signed in, the chart of AHU 1 is the hourly mean of supply (D33) and return (D32) air temperature", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // Yesterday in India: a complete day, so both answers must agree exactly.
  const DAY = 86_400_000;
  const IST = 19_800_000;
  const start = Math.floor((Date.now() + IST) / DAY) * DAY - IST - DAY;
  const end = start + DAY - 1;
  const res = await page.request.get(`/api/ahu-trend?unit=ahu-st-1&start=${start}&end=${end}`);
  expect(res.status()).toBe(200);
  const api = (await res.json()).data;
  expect(api).toMatchObject({ devID: "ZMGBMS_AC1", sensors: { supply: "D33", return: "D32" }, periodicity: "hour" });
  const widget = await page.request.post("/api/iosense/getWidgetData", {
    data: {
      startTime: start, endTime: end, timezone: "Asia/Kolkata", timeBucket: ["year", "month", "day", "hour"], timeFrame: "hour",
      type: "combinedBarLineChartV2", cycleTime: "00:00",
      config: [
        { type: "device", devID: "ZMGBMS_AC1", sensor: "D33", operator: "mean", key: "s" },
        { type: "device", devID: "ZMGBMS_AC1", sensor: "D32", operator: "mean", key: "r" },
      ],
    },
  });
  const hours = (await widget.json()).data.data.hour as Record<string, { sensor: string; data: number | string | null }[]>;
  const keys = Object.keys(hours).sort((a, b) => Number(a.split("-")[0]) - Number(b.split("-")[0]));
  expect(api.points.length).toBe(keys.length);
  expect(api.points.length).toBeGreaterThan(0);
  let compared = 0;
  for (const [i, key] of keys.entries()) {
    for (const [line, sensor] of [["supply", "D33"], ["return", "D32"]] as const) {
      const raw = hours[key].find((p) => p.sensor === sensor)?.data;
      const shown = api.points[i].values[line];
      if (raw === null || raw === undefined) expect(shown).toBeNull();
      else {
        expect(shown).toBeCloseTo(Number(raw), 6);
        compared++;
      }
    }
  }
  expect(compared).toBeGreaterThan(0);
  const first = api.points.find((p: { values: { supply: number | null; return: number | null } }) => p.values.supply !== null && p.values.return !== null);
  console.log(`AHU 1 trend, yesterday: ${api.points.length} hours, ${compared} values equal to IOsense; first hour supply ${first?.values.supply} °C, return ${first?.values.return} °C`);
  // Only a unit with mapped temperature sensors has a chart; a wrong period is refused.
  // AHU 2 (ST-03) has its own two sensors, D49 and D48.
  const st3 = (await (await page.request.get(`/api/ahu-trend?unit=ahu-st-3&start=${start}&end=${end}`)).json()).data;
  expect(st3).toMatchObject({ devID: "ZMGBMS_AC1", sensors: { supply: "D49", return: "D48" }, periodicity: "hour" });
  const direct3 = await page.request.post("/api/iosense/getWidgetData", {
    data: {
      startTime: start, endTime: end, timezone: "Asia/Kolkata", timeBucket: ["year", "month", "day", "hour"], timeFrame: "hour",
      type: "combinedBarLineChartV2", cycleTime: "00:00",
      config: [
        { type: "device", devID: "ZMGBMS_AC1", sensor: "D49", operator: "mean", key: "s" },
        { type: "device", devID: "ZMGBMS_AC1", sensor: "D48", operator: "mean", key: "r" },
      ],
    },
  });
  const hours3 = (await direct3.json()).data.data.hour as Record<string, { sensor: string; data: number | string | null }[]>;
  const keys3 = Object.keys(hours3).sort((a, b) => Number(a.split("-")[0]) - Number(b.split("-")[0]));
  expect(st3.points.length).toBe(keys3.length);
  let compared3 = 0;
  for (const [i, key] of keys3.entries()) {
    for (const [line, sensor] of [["supply", "D49"], ["return", "D48"]] as const) {
      const raw = hours3[key].find((p) => p.sensor === sensor)?.data;
      if (raw === null || raw === undefined) expect(st3.points[i].values[line]).toBeNull();
      else {
        expect(st3.points[i].values[line]).toBeCloseTo(Number(raw), 6);
        compared3++;
      }
    }
  }
  expect(compared3).toBeGreaterThan(0);
  console.log(`AHU 2 trend, yesterday: ${st3.points.length} hours, ${compared3} values equal to IOsense`);
  // The CSU charts the two temperatures of its BTU meter; a unit that does not exist is refused.
  const csu = (await (await page.request.get(`/api/ahu-trend?unit=csu&start=${start}&end=${end}`)).json()).data;
  expect(csu).toMatchObject({ devID: "BMSINT_PP29", sensors: { supply: "D4", return: "D5" }, periodicity: "hour" });
  expect((await page.request.get(`/api/ahu-trend?unit=nope&start=${start}&end=${end}`)).status()).toBe(400);
  // Other metrics: each from the unit's own sensors; one the unit does not have is refused.
  const co2 = (await (await page.request.get(`/api/ahu-trend?unit=ahu-st-1&metric=co2&start=${start}&end=${end}`)).json()).data;
  expect(co2).toMatchObject({ devID: "ZMGBMS_AC1", metric: "co2", sensors: { co2: "D34" } });
  const directCo2 = await page.request.post("/api/iosense/getWidgetData", {
    data: {
      startTime: start, endTime: end, timezone: "Asia/Kolkata", timeBucket: ["year", "month", "day", "hour"], timeFrame: "hour",
      type: "combinedBarLineChartV2", cycleTime: "00:00",
      config: [{ type: "device", devID: "ZMGBMS_AC1", sensor: "D34", operator: "mean", key: "c" }],
    },
  });
  const co2Hours = (await directCo2.json()).data.data.hour as Record<string, { sensor: string; data: number | string | null }[]>;
  const firstKey = Object.keys(co2Hours).sort((a, b) => Number(a.split("-")[0]) - Number(b.split("-")[0]))[0];
  expect(co2.points[0].values.co2).toBeCloseTo(Number(co2Hours[firstKey].find((x) => x.sensor === "D34")!.data), 6);
  expect((await (await page.request.get(`/api/ahu-trend?unit=ahu-st-3&metric=valve&start=${start}&end=${end}`)).json()).data).toMatchObject({ sensors: { chilledWater: "D51", freshAirDamper: "D52" } });
  expect((await (await page.request.get(`/api/ahu-trend?unit=csu&metric=flow&start=${start}&end=${end}`)).json()).data).toMatchObject({ devID: "BMSINT_PP29", sensors: { flow: "D1" } });
  expect((await page.request.get(`/api/ahu-trend?unit=csu&metric=co2&start=${start}&end=${end}`)).status()).toBe(400);
  expect((await page.request.get(`/api/ahu-trend?unit=ahu-st-1&metric=flow&start=${start}&end=${end}`)).status()).toBe(400);
  expect((await page.request.get(`/api/ahu-trend?unit=ahu-st-1&start=${end}&end=${start}`)).status()).toBe(400);
});

test("signed out, the temperature trend is refused", async ({ request }) => {
  const res = await request.get(`/api/ahu-trend?unit=ahu-st-1&start=${Date.now() - 3_600_000}&end=${Date.now()}`);
  expect(res.status()).toBe(401);
});
