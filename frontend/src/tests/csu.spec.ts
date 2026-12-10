import { expect, test } from "@playwright/test";
import { CSU_MONITOR, RUN_STATUS_UNITS } from "../services/dashboard/config";
import { deltaT } from "../services/dashboard/ahu";
import { csuMode, tripState, CSU_MODE_TEXT } from "../services/dashboard/csu";
import { runState } from "../services/dashboard/runStatus";

// The CSU pop-up: status, trip, control mode, flow rate and BTU temperatures. The signed-in tests read the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const RUN = RUN_STATUS_UNITS.find((u) => u.label === "CSU")!;

test("the CSU rules and its sensors", () => {
  expect(RUN).toEqual({ label: "CSU", devID: "BMSINT_PP40", sensor: "D9" });
  expect(CSU_MONITOR).toEqual({ devID: "BMSINT_PP40", trip: "D4", auto: "D7", manual: "D8", btu: { devID: "BMSINT_PP29", flow: "D1", temp1: "D4", temp2: "D5" } });
  expect([1, 0, null, undefined, 2, Number.NaN].map((v) => tripState(v))).toEqual(["TRIP", "NORMAL", null, null, null, null]);
  // D7 = 1 auto, D8 = 1 manual, both at once is not a valid mode, neither is not known.
  expect(csuMode(1, 0)).toBe("AUTO");
  expect(csuMode(0, 1)).toBe("MANUAL");
  expect(csuMode(1, 1)).toBe("INVALID");
  expect([csuMode(0, 0), csuMode(null, null), csuMode(null, 0), csuMode(2, 5), csuMode(1, null), csuMode(null, 1)]).toEqual([null, null, null, null, "AUTO", "MANUAL"]);
  // Delta T is temperature 2 minus temperature 1, and needs both.
  expect(deltaT(19.82, 19.72)).toBeCloseTo(0.1, 6);
  expect([deltaT(null, 19.72), deltaT(19.82, null), deltaT(Number.NaN, 1)]).toEqual([null, null, null]);
});

test("signed in, the CSU card shows the live reading of each of its sensors, and only reads", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // Every request the page makes while the card is open and used: none may change anything.
  const sent: string[] = [];
  page.on("request", (r) => sent.push(`${r.method()} ${new URL(r.url()).pathname}`));
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");

  const { btu } = CSU_MONITOR;
  const last = await page.request.post("/api/iosense/getLastDataPoints", {
    data: {
      devices: [
        ...[RUN.sensor, CSU_MONITOR.trip, CSU_MONITOR.auto, CSU_MONITOR.manual].map((sensor) => ({ devID: CSU_MONITOR.devID, sensor })),
        ...[btu.flow, btu.temp1, btu.temp2].map((sensor) => ({ devID: btu.devID, sensor })),
      ],
    },
  });
  const rows = ((await last.json()).data ?? []) as { devID: string; sensor: string; value: number | null; unit?: string }[];
  const direct = (devID: string, sensor: string) => rows.find((r) => r.devID === devID && r.sensor === sensor);
  const value = (devID: string, sensor: string) => direct(devID, sensor)?.value ?? null;

  await expect(async () => {
    await page.getByTestId("run-status-csu-open").click();
    await expect(page.getByTestId("ahu-dialog")).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  const before = sent.length;
  await expect(page.getByTestId("ahu-title")).toHaveText("CSU");

  // Section A. The switch, Run Status and Equipment Feedback all show the one D9 reading.
  const run = runState(value(RUN.devID, RUN.sensor));
  const toggle = page.getByTestId("csu-toggle");
  await expect(toggle).toHaveAttribute("data-state", run ?? "unknown");
  await expect(toggle).toHaveAttribute("aria-checked", String(run === "on"));
  await expect(toggle).toHaveAttribute("title", new RegExp(`^${RUN.devID} / ${RUN.sensor}: `));
  await expect(toggle).toContainText(run ? run.toUpperCase() : "--");
  if (run) await expect(page.getByTestId("ahu-status").locator("img")).toHaveAttribute("src", `/dashboard/unit-${run}.svg`);
  else await expect(page.getByTestId("ahu-status")).toContainText("Unknown");
  // Equipment Feedback is not shown as a separate row.
  await expect(page.getByTestId("ahu-dialog").getByText("Equipment Feedback")).toHaveCount(0);
  const trip = tripState(value(CSU_MONITOR.devID, CSU_MONITOR.trip));
  const tripCell = page.getByTestId("csu-trip").locator("[data-state]");
  await expect(tripCell).toHaveAttribute("title", "BMSINT_PP40 / D4");
  await expect(tripCell).toHaveAttribute("data-state", trip ?? "");
  await expect(tripCell).toHaveText(trip === "TRIP" ? "TRIP" : trip === "NORMAL" ? "No Trip" : "Unknown");
  const mode = csuMode(value(CSU_MONITOR.devID, CSU_MONITOR.auto), value(CSU_MONITOR.devID, CSU_MONITOR.manual));
  const modeCell = page.getByTestId("ahu-mode").locator("[data-state]");
  await expect(modeCell).toHaveAttribute("title", "BMSINT_PP40 / D7 auto, BMSINT_PP40 / D8 manual");
  await expect(modeCell).toHaveText(mode ? CSU_MODE_TEXT[mode] : "Unknown");
  console.log(`CSU: run D9=${value(RUN.devID, RUN.sensor)} -> ${run}; trip D4=${value(CSU_MONITOR.devID, CSU_MONITOR.trip)} -> ${trip}; auto D7=${value(CSU_MONITOR.devID, CSU_MONITOR.auto)}, manual D8=${value(CSU_MONITOR.devID, CSU_MONITOR.manual)} -> ${mode}`);

  // Section B. Each value from its own sensor of the BTU meter, with the unit IOsense has for it.
  await expect(page.getByTestId("csu-btu")).toHaveAttribute("data-device", "BMSINT_PP29");
  const shown: Record<string, number> = {};
  for (const [id, sensor, slack] of [["csu-flow", btu.flow, 5000], ["csu-temp1", btu.temp1, 1.5], ["csu-temp2", btu.temp2, 1.5]] as const) {
    const cell = page.getByTestId(id).locator("[data-value]");
    await expect(cell).toHaveAttribute("title", `BMSINT_PP29 / ${sensor}`);
    const row = direct(btu.devID, sensor)!;
    await expect(cell).toHaveAttribute("data-unit", row.unit ?? "");
    shown[id] = Number(await cell.getAttribute("data-value"));
    console.log(`CSU ${id} ${sensor}=${row.value} ${row.unit}, shown "${await cell.innerText()}"`);
    // A measured value moves a little between the two reads.
    expect(Math.abs(shown[id] - row.value!)).toBeLessThanOrEqual(slack);
    await expect(cell).toHaveText(new RegExp(`^-?[\\d,.]+ ${(row.unit ?? "").replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}$`));
  }
  const delta = page.getByTestId("csu-delta").locator("[data-value]");
  expect(Number(await delta.getAttribute("data-value"))).toBeCloseTo(shown["csu-temp2"] - shown["csu-temp1"], 6);
  await expect(delta).toHaveAttribute("title", "BMSINT_PP29 / D5 minus BMSINT_PP29 / D4");
  console.log(`CSU delta T shown "${await delta.innerText()}"`);

  // Read only: the switch is not a control. A forced click changes nothing and sends nothing.
  expect(await toggle.evaluate((el) => ({ tag: el.tagName, tab: (el as HTMLElement).tabIndex, pointer: getComputedStyle(el).pointerEvents, inputs: el.querySelectorAll("input,button").length }))).toEqual({ tag: "SPAN", tab: -1, pointer: "none", inputs: 0 });
  await toggle.click({ force: true });
  await toggle.dispatchEvent("click");
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("data-state", run ?? "unknown");
  // The only controls of the card are the period picker and Close.
  await expect(page.getByTestId("csu-unit").locator("button, input, a")).toHaveCount(0);
  await expect(page.getByTestId("csu-btu").locator("button, input, a")).toHaveCount(0);

  // The chart: the two BTU temperatures over the pop-up's own period, today by default.
  const trend = page.getByTestId("ahu-trend");
  await expect(trend).toContainText("BTU Temperature 1 And 2");
  await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 60_000 });
  await expect(trend).toHaveAttribute("data-sensors", "BMSINT_PP29/D4,BMSINT_PP29/D5");
  expect(Number(await trend.getAttribute("data-points"))).toBeGreaterThan(0);
  await expect(page.getByTestId("ahu-time-preset")).toHaveText("Today");
  // Its second tab: the flow rate of the same meter.
  await page.getByTestId("ahu-tab-flow").click();
  await expect(trend).toHaveAttribute("data-sensors", "BMSINT_PP29/D1", { timeout: 60_000 });
  await expect(trend).toContainText("Flow Rate");
  // Same layout as the AHUs: facts at the left, the process view over the chart at the right.
  const side = (await page.getByTestId("csu-btu").boundingBox())!;
  const picture = (await page.getByTestId("csu-diagram").boundingBox())!;
  expect(side.x + side.width).toBeLessThanOrEqual(picture.x);
  expect(picture.y + picture.height).toBeLessThanOrEqual((await trend.boundingBox())!.y);
  await page.waitForTimeout(500);
  expect(sent.slice(before).filter((r) => !r.startsWith("GET "))).toEqual([]);
  expect(sent.filter((r) => !r.startsWith("GET ") && !r.includes("/_next/"))).toEqual([]);

  const dialog = (await page.getByTestId("ahu-dialog").boundingBox())!;
  const view = page.viewportSize()!;
  expect(dialog.x >= 0 && dialog.y >= 0 && dialog.x + dialog.width <= view.width && dialog.y + dialog.height <= view.height).toBe(true);
  await page.screenshot({ path: "test-results/screenshots/csu-popup.png" });
});

test("signed in, the CSU card follows changed readings: on, trip, modes, missing values", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  // The real answer of the dashboard API with only the CSU's readings replaced, to see each state drawn. Nothing is sent to a device.
  let next: { run: number | null; trip: number | null; auto: number | null; manual: number | null; flow: number | null; temp1: number | null; temp2: number | null } | null = null;
  await page.route("**/api/dashboard?*", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    if (next) {
      const item = json.data.runStatus.find((r: { label: string }) => r.label === "CSU");
      Object.assign(item, { value: next.run, status: runState(next.run) });
      Object.assign(item.csu.trip, { value: next.trip, state: tripState(next.trip) });
      item.csu.auto.value = next.auto;
      item.csu.manual.value = next.manual;
      item.csu.mode = csuMode(next.auto, next.manual);
      item.csu.btu.flow.value = next.flow;
      item.csu.btu.temp1.value = next.temp1;
      item.csu.btu.temp2.value = next.temp2;
      item.csu.btu.deltaT = deltaT(next.temp2, next.temp1);
    }
    await route.fulfill({ response, json });
  });
  await page.goto("/gurgaon");
  const refresh = async (preset: string) => {
    await page.getByTestId("time-preset").click();
    await page.getByTestId(`time-option-${preset}`).click();
    await Promise.all([page.waitForResponse((r) => r.url().includes("/api/dashboard?")), page.getByTestId("time-apply").click()]);
  };

  // Running, tripped, auto.
  next = { run: 1, trip: 1, auto: 1, manual: 0, flow: 1234.5, temp1: 7.25, temp2: 12.5 };
  await refresh("yesterday");
  await page.getByTestId("run-status-csu-open").click();
  const toggle = page.getByTestId("csu-toggle");
  await expect(toggle).toHaveAttribute("data-state", "on", { timeout: 60_000 });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(toggle).toContainText("ON");
  await expect(toggle.locator("span").first()).toHaveCSS("background-color", "rgb(10, 138, 38)");
  await expect(page.getByTestId("ahu-status").locator("img")).toHaveAttribute("src", "/dashboard/unit-on.svg");
  await expect(page.getByTestId("csu-diagram")).toHaveAttribute("data-running", "true");
  await expect(page.getByTestId("csu-flow-arrows").locator("path")).toHaveCount(3);
  await expect(page.getByTestId("csu-trip")).toContainText("TRIP");
  await expect(page.getByTestId("csu-trip").locator("[data-state] span")).toHaveCSS("background-color", "rgb(217, 45, 32)");
  await expect(page.getByTestId("ahu-mode")).toContainText("AUTO");
  await expect(page.getByTestId("csu-flow")).toContainText("1,234.5");
  await expect(page.getByTestId("csu-temp1")).toContainText("7.25");
  await expect(page.getByTestId("csu-temp2")).toContainText("12.50");
  await expect(page.getByTestId("csu-delta")).toContainText("5.25");
  await expect(page.getByTestId("ahu-unit-card")).toHaveCSS("border-top-color", "rgb(255, 128, 128)");
  await page.getByTestId("ahu-dialog").screenshot({ path: "test-results/screenshots/csu-popup-on-trip.png" });

  // The open card follows the next reading: stopped, no trip, manual, one temperature missing.
  next = { run: 0, trip: 0, auto: 0, manual: 1, flow: 0, temp1: null, temp2: 12.5 };
  await page.getByTestId("ahu-close").click();
  await refresh("today");
  await page.getByTestId("run-status-csu-open").click();
  await expect(toggle).toHaveAttribute("data-state", "off", { timeout: 60_000 });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(toggle.locator("span").first()).toHaveCSS("background-color", "rgb(75, 75, 75)");
  await expect(page.getByTestId("csu-diagram")).toHaveAttribute("data-running", "false");
  await expect(page.getByTestId("csu-flow-arrows")).toHaveCount(0);
  await expect(page.getByTestId("csu-trip")).toContainText("No Trip");
  await expect(page.getByTestId("csu-trip").locator("[data-state] span")).toHaveCSS("background-color", "rgb(10, 138, 38)");
  await expect(page.getByTestId("ahu-mode")).toContainText("MANUAL");
  await expect(page.getByTestId("csu-temp1").locator("[data-value]")).toHaveText("--");
  await expect(page.getByTestId("csu-delta").locator("[data-value]")).toHaveText("--");
  await expect(page.getByTestId("csu-flow").locator("[data-value]")).toHaveText(/^0 /);

  // Both mode sensors at once, and readings that are not valid.
  next = { run: 5, trip: 3, auto: 1, manual: 1, flow: null, temp1: 7, temp2: null };
  await page.getByTestId("ahu-close").click();
  await refresh("yesterday");
  await page.getByTestId("run-status-csu-open").click();
  await expect(page.getByTestId("ahu-mode")).toContainText("Invalid Mode", { timeout: 60_000 });
  await expect(toggle).toHaveAttribute("data-state", "unknown");
  await expect(page.getByTestId("ahu-status")).toContainText("Unknown");
  await expect(page.getByTestId("csu-trip")).toContainText("Unknown");
  await expect(page.getByTestId("csu-flow").locator("[data-value]")).toHaveText("--");
  await expect(page.getByTestId("csu-delta").locator("[data-value]")).toHaveText("--");

  // Neither mode sensor confirmed.
  next = { run: 0, trip: 0, auto: 0, manual: 0, flow: 0, temp1: 7, temp2: 7 };
  await page.getByTestId("ahu-close").click();
  await refresh("today");
  await page.getByTestId("run-status-csu-open").click();
  await expect(page.getByTestId("csu-delta").locator("[data-value]")).toHaveText(/^0\.00/, { timeout: 60_000 });
  await expect(page.getByTestId("ahu-mode")).toContainText("Unknown");
});

test("signed out, the CSU card opens and claims nothing", async ({ page }) => {
  await page.goto("/gurgaon");
  await expect(async () => {
    await page.getByTestId("run-status-csu-open").click();
    await expect(page.getByTestId("ahu-dialog")).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByTestId("csu-toggle")).toHaveAttribute("data-state", "unknown");
  await expect(page.getByTestId("ahu-dialog").locator("img[src*='unit-']")).toHaveCount(0);
  for (const id of ["csu-flow", "csu-temp1", "csu-temp2", "csu-delta"]) await expect(page.getByTestId(id).locator("[data-value]")).toHaveText("--");
});
