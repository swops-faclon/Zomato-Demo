import { expect, test, type Page } from "@playwright/test";
import { VRV_UNITS } from "../services/dashboard/config";
import { faultStatus, powerStatus } from "../services/dashboard/vrv";

// Server Room Unit 1 pop-up. The signed-in tests read the real IOsense API; one of them
// then swaps the unit's three readings on the way to the browser to see every status drawn.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const TILE = "vrv-unit-server-room-unit-1";
const SHOTS = "test-results/unit";

test("on/off and Normal/Malfunction follow the rules", () => {
  expect(powerStatus(1)).toBe("on");
  expect(powerStatus(0)).toBe("off");
  for (const value of [null, undefined, 2, -1, 0.5, 20737, Number.NaN]) expect(powerStatus(value)).toBe("unknown");
  expect(faultStatus(0)).toBe("normal");
  expect(faultStatus(661)).toBe("malfunction");
  expect(faultStatus(1055)).toBe("malfunction");
  for (const value of [null, undefined, Number.NaN]) expect(faultStatus(value)).toBe("unknown");
  // The units added later: only 0 and 1 are taken; any other code is not guessed at.
  expect(faultStatus(0, "zeroOne")).toBe("normal");
  expect(faultStatus(1, "zeroOne")).toBe("malfunction");
  for (const value of [661, 1055, 2, -1, null, undefined]) expect(faultStatus(value, "zeroOne")).toBe("unknown");
  // Every unit has its own device and sensors; Server Room Unit 1 is as it was.
  expect(VRV_UNITS.map((u) => [u.title, u.devID, u.power, u.room, u.error, u.faultRule])).toEqual([
    ["Server Room Unit 1", "ZMGBMS_Y1", "D0", "D12", "D11", "nonZero"],
    ["Server Room – Unit 2", "ZMGBMS_Y1", "D4", "D20", "D19", "zeroOne"],
    ["UPS Room – Unit 1", "ZMGBMS_Y5", "D0", "D20", "D19", "zeroOne"],
    ["UPS Room – Unit 2", "ZMGBMS_Y5", "D8", "D36", "D35", "zeroOne"],
    ["Battery Room – Unit 1", "ZMGBMS_Y5", "D4", "D28", "D27", "zeroOne"],
    ["Battery Room – Unit 2", "ZMGBMS_Y5", "D12", "D44", "D43", "zeroOne"],
    ["Meeting Room-13", "ZMGBMS_AE6", "D4", "D20", "D19", "zeroOne"],
  ]);
  // No two units share an on/off, temperature or error sensor.
  for (const key of ["power", "room", "error"] as const) {
    expect(new Set(VRV_UNITS.map((u) => `${u.devID}/${u[key]}`)).size).toBe(VRV_UNITS.length);
  }
});

test("signed out, the pop-up opens empty and claims no status", async ({ page }) => {
  await page.goto("/gurgaon");
  await page.getByTestId(TILE).click();
  await expect(page.getByTestId("unit-title")).toHaveText("Server Room Unit 1");
  await expect(page.getByTestId("unit-power")).toHaveAttribute("data-status", "");
  await expect(page.getByTestId("unit-fault")).toHaveAttribute("data-status", "");
  await expect(page.getByTestId("unit-automation")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("unit-dialog")).toHaveCount(0);
});

async function signIn(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL, httpOnly: true }]);
}

test("signed in, Server Room Unit 1 shows its real D0, D12 and D11 readings", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page, baseURL!);
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");

  // Straight from IOsense, through the app's pass-through: the three sensors of the unit.
  const direct = await page.request.post("/api/iosense/getLastDataPoints", {
    data: { devices: ["D0", "D12", "D11"].map((sensor) => ({ devID: "ZMGBMS_Y1", sensor })) },
  });
  const rows = ((await direct.json()).data ?? []) as { sensor: string; value: number }[];
  const reading = (sensor: string) => rows.find((r) => r.sensor === sensor)?.value ?? null;
  console.log("ZMGBMS_Y1 from IOsense:", JSON.stringify(rows));
  expect(rows.length).toBe(3);

  // Every unit's tile opens its own pop-up.
  await expect(page.locator('[data-testid^="vrv-unit-"][role="button"]')).toHaveCount(VRV_UNITS.length);
  // Each tile's title carries an info icon that says it can be clicked; clicking it opens the pop-up too.
  await expect(page.locator('[data-testid^="vrv-info-"]')).toHaveCount(VRV_UNITS.length);
  await expect(page.getByTestId("vrv-info-ups-room-unit-2")).toBeVisible();
  await page.getByTestId("vrv-card").screenshot({ path: `${SHOTS}/vrv-info-icons.png` });
  await page.getByTestId("vrv-info-ups-room-unit-2").click();
  await expect(page.getByTestId("unit-title")).toHaveText("UPS Room – Unit 2");
  await page.getByTestId("unit-close").click();
  const before = await page.getByTestId("vrv-card").innerText();
  await page.getByTestId(TILE).click();
  const dialog = page.getByTestId("unit-dialog");
  await expect(dialog).toHaveAttribute("data-device", "ZMGBMS_Y1");
  await expect(page.getByTestId("unit-title")).toHaveText("Server Room Unit 1");

  const power = powerStatus(reading("D0"));
  await expect(page.getByTestId("unit-power")).toHaveAttribute("data-status", power);
  if (power !== "unknown") await expect(page.getByTestId("unit-power").locator("img")).toHaveAttribute("alt", power.toUpperCase());
  else await expect(page.getByTestId("unit-power")).toHaveText("Unknown");

  const shown = Number(await page.getByTestId("unit-temperature").locator("[data-value]").getAttribute("data-value"));
  // The room temperature moves a little between the two reads.
  expect(Math.abs(shown - (reading("D12") as number))).toBeLessThan(2);
  await expect(page.getByTestId("unit-temperature")).toContainText(`${shown.toFixed(2)} °C`);

  const fault = faultStatus(reading("D11"));
  await expect(page.getByTestId("unit-fault")).toHaveAttribute("data-status", fault);
  if (fault !== "unknown") {
    await expect(page.getByTestId("unit-fault").locator("img")).toHaveAttribute("src", `/dashboard/unit-${fault}.svg`);
  }
  // Every badge picture is really drawn.
  for (const img of await dialog.locator("img").all()) {
    expect(await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  }

  // The Automation widget is a demonstration: its switch sends nothing anywhere.
  const sent: string[] = [];
  page.on("request", (r) => sent.push(`${r.method()} ${r.url()}`));
  const toggle = page.getByTestId("unit-automation-switch");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  expect(sent.filter((r) => !r.includes("/api/dashboard"))).toEqual([]);
  await expect(page.getByTestId("unit-automation")).toContainText("Demo");

  await page.screenshot({ path: `${SHOTS}/unit-live.png` });
  await page.getByTestId("unit-close").click();
  await expect(dialog).toHaveCount(0);
  // The card behind is as it was.
  expect(await page.getByTestId("vrv-card").innerText()).toBe(before);
  expect(errors).toEqual([]);
});

test("signed in, each added unit shows its own device's readings", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page, baseURL!);
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");

  for (const unit of VRV_UNITS.slice(1)) {
    // Straight from IOsense: this unit's own three sensors.
    const direct = await page.request.post("/api/iosense/getLastDataPoints", {
      data: { devices: [unit.power, unit.room, unit.error].map((sensor) => ({ devID: unit.devID, sensor })) },
    });
    const rows = ((await direct.json()).data ?? []) as { sensor: string; value: number }[];
    const reading = (sensor: string) => rows.find((r) => r.sensor === sensor)?.value ?? null;
    const slug = unit.label.toLowerCase().replace(/[^a-z0-9]+/g, "-");

    await page.getByTestId(`vrv-unit-${slug}`).click();
    const dialog = page.getByTestId("unit-dialog");
    await expect(dialog).toHaveAttribute("data-device", unit.devID);
    await expect(page.getByTestId("unit-title")).toHaveText(unit.title);
    // Every unit carries the same demonstration Automation widget, mapped to nothing.
    await expect(page.getByTestId("unit-automation")).toContainText("Demo");
    const toggle = page.getByTestId("unit-automation-switch");
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(page.getByTestId("unit-temperature")).toContainText("Room Temperature");

    const power = powerStatus(reading(unit.power));
    const fault = faultStatus(reading(unit.error), unit.faultRule);
    const shown = Number(await page.getByTestId("unit-temperature").locator("[data-value]").getAttribute("data-value"));
    console.log(
      `${unit.title} [${unit.devID}] ${unit.power}=${reading(unit.power)} -> ${power} | ${unit.room}=${reading(unit.room)} -> shown ${shown} °C | ${unit.error}=${reading(unit.error)} -> ${fault}`,
    );
    await expect(page.getByTestId("unit-power")).toHaveAttribute("data-status", power);
    if (power === "unknown") await expect(page.getByTestId("unit-power")).toHaveText("Unknown");
    else await expect(page.getByTestId("unit-power").locator("img")).toHaveAttribute("src", `/dashboard/unit-${power}.svg`);
    // The room temperature moves a little between the two reads.
    expect(Math.abs(shown - (reading(unit.room) as number))).toBeLessThan(2);
    await expect(page.getByTestId("unit-fault")).toHaveAttribute("data-status", fault);
    if (fault === "unknown") await expect(page.getByTestId("unit-fault")).toHaveText("Unknown");
    else await expect(page.getByTestId("unit-fault").locator("img")).toHaveAttribute("src", `/dashboard/unit-${fault}.svg`);
    // The tile behind shows the same temperature as the pop-up.
    await expect(page.getByTestId(`vrv-unit-${slug}`)).toContainText(`${shown.toFixed(1)} °C`);

    await dialog.screenshot({ path: `${SHOTS}/unit-${slug}.png` });
    await page.getByTestId("unit-close").click();
    await expect(dialog).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test("signed in, every status is drawn for its reading", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await signIn(page, baseURL!);
  // The real answer of the dashboard API, with only this unit's three readings swapped.
  let next: { power: number | null; errorCode: number | null } | null = null;
  await page.route("**/api/dashboard?*", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    if (next && json?.data?.vrv?.[0]) Object.assign(json.data.vrv[0], next);
    await route.fulfill({ response, json });
  });
  await page.goto("/gurgaon");
  await page.getByTestId(TILE).click();
  const cases = [
    { power: 0, errorCode: 0, powerStatus: "off", faultStatus: "normal" },
    { power: 1, errorCode: 1055, powerStatus: "on", faultStatus: "malfunction" },
    { power: 20737, errorCode: null, powerStatus: "unknown", faultStatus: "unknown" },
    { power: null, errorCode: 661, powerStatus: "unknown", faultStatus: "malfunction" },
  ];
  const ranges = ["yesterday", "today", "yesterday", "today"];
  for (const [i, c] of cases.entries()) {
    next = { power: c.power, errorCode: c.errorCode };
    // A newly picked range makes the dashboard read again; the pop-up stays open and follows.
    await page.keyboard.press("Escape");
    await page.getByTestId("time-preset").click();
    await page.getByTestId(`time-option-${ranges[i]}`).click();
    await Promise.all([page.waitForResponse((r) => r.url().includes("/api/dashboard?")), page.getByTestId("time-apply").click()]);
    await page.getByTestId(TILE).click();
    await expect(page.getByTestId("unit-power")).toHaveAttribute("data-status", c.powerStatus, { timeout: 60_000 });
    await expect(page.getByTestId("unit-fault")).toHaveAttribute("data-status", c.faultStatus);
    if (c.powerStatus === "unknown") await expect(page.getByTestId("unit-power")).toHaveText("Unknown");
    else await expect(page.getByTestId("unit-power").locator("img")).toHaveAttribute("src", `/dashboard/unit-${c.powerStatus}.svg`);
    if (c.faultStatus === "unknown") await expect(page.getByTestId("unit-fault")).toHaveText("Unknown");
    else await expect(page.getByTestId("unit-fault").locator("img")).toHaveAttribute("src", `/dashboard/unit-${c.faultStatus}.svg`);
    await page.getByTestId("unit-dialog").screenshot({ path: `${SHOTS}/unit-${c.powerStatus}-${c.faultStatus}-${i}.png` });
  }
});

test("the set point temperature of a VRV unit is edited on screen and sends nothing", async ({ page }) => {
  await page.goto("/gurgaon");
  const card = page.getByTestId("vrv-card");
  await expect(card).not.toContainText("Error");
  await expect(card.getByText("Set Point Temperature")).toHaveCount(VRV_UNITS.length);
  const setPoint = page.getByTestId("vrv-setpoint-server-room-unit-1");
  await expect(setPoint).toHaveText("20 °C");
  const sent: string[] = [];
  page.on("request", (r) => sent.push(`${r.method()} ${r.url()}`));

  await page.getByTestId("vrv-setpoint-server-room-unit-1-edit").click();
  // Editing happens in the tile: the unit's pop-up does not open.
  await expect(page.getByTestId("unit-dialog")).toHaveCount(0);
  await page.getByTestId("vrv-setpoint-server-room-unit-1-input").fill("23.5");
  // The box is wide enough to show the whole value beside the browser's step arrows.
  const box = page.getByTestId("vrv-setpoint-server-room-unit-1-input");
  expect(await box.evaluate((el: HTMLInputElement) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByTestId("vrv-card").screenshot({ path: `${SHOTS}/vrv-setpoint-editing.png` });
  console.log("set point box:", JSON.stringify(await box.evaluate((el: HTMLInputElement) => ({ w: el.offsetWidth, h: el.offsetHeight, client: el.clientWidth, scroll: el.scrollWidth }))));
  await page.keyboard.press("Enter");
  await expect(setPoint).toHaveText("23.5 °C");
  await expect(page.getByTestId("unit-dialog")).toHaveCount(0);

  // Escape and an out-of-range entry both keep the value.
  await page.getByTestId("vrv-setpoint-server-room-unit-1-edit").click();
  await page.getByTestId("vrv-setpoint-server-room-unit-1-input").fill("18");
  await page.keyboard.press("Escape");
  await expect(setPoint).toHaveText("23.5 °C");
  await page.getByTestId("vrv-setpoint-server-room-unit-1-edit").click();
  await page.getByTestId("vrv-setpoint-server-room-unit-1-input").fill("99");
  await page.keyboard.press("Enter");
  await expect(setPoint).toHaveText("23.5 °C");

  // The tick saves the typed value and the cross discards it.
  const edit = page.getByTestId("vrv-setpoint-server-room-unit-1-edit");
  const input = page.getByTestId("vrv-setpoint-server-room-unit-1-input");
  await edit.click();
  await input.fill("25");
  await page.getByTestId("vrv-card").screenshot({ path: `${SHOTS}/vrv-setpoint-tick-cross.png` });
  await page.getByTestId("setpoint-toast-close").click();
  await page.getByTestId("vrv-setpoint-server-room-unit-1-discard").click();
  await expect(setPoint).toHaveText("23.5 °C");
  await expect(page.getByTestId("setpoint-toast")).toHaveCount(0);
  await edit.click();
  await input.fill("25");
  await page.getByTestId("vrv-setpoint-server-room-unit-1-save").click();
  await expect(setPoint).toHaveText("25 °C");
  // The tick announces the update; the message can be closed.
  const toast = page.getByTestId("setpoint-toast");
  await expect(toast).toHaveText("Set Point Temperature Updated Successfully");
  await page.screenshot({ path: `${SHOTS}/setpoint-toast.png` });
  await page.getByTestId("setpoint-toast-close").click();
  await expect(toast).toHaveCount(0);
  await expect(page.getByTestId("unit-dialog")).toHaveCount(0);

  // Each unit keeps its own value, and nothing was sent anywhere.
  await expect(page.getByTestId("vrv-setpoint-ups-room-unit-1")).toHaveText("20 °C");
  expect(sent).toEqual([]);
  await card.screenshot({ path: `${SHOTS}/vrv-setpoint.png` });
});
