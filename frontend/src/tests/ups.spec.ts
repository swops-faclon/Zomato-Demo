import { expect, test } from "@playwright/test";
import { UPS_STATUS_SENSOR, UPS_UNITS } from "../services/dashboard/config";
import { runSlug, upsState } from "../services/dashboard/runStatus";

// ON / OFF of the four UPS units, from each unit's Network Strength sensor. The signed-in test reads the real IOsense API.

const sessionCookie = process.env.E2E_SESSION_COOKIE;

test("a Network Strength of 1 or more is ON, anything else is OFF; each UPS has its own device", () => {
  expect([1, 1.5, 20, 31].map((v) => upsState(v))).toEqual(["on", "on", "on", "on"]);
  expect([0, 0.99, -1, -70, null, undefined, Number.NaN].map((v) => upsState(v))).toEqual(["off", "off", "off", "off", "off", "off", "off"]);
  expect(UPS_STATUS_SENSOR).toBe("RSSI");
  expect(UPS_UNITS.map(({ id, label, devID }) => ({ id, label, devID }))).toEqual([
    { id: "ups-1", label: "UPS-1 (60KVA)", devID: "ZMGBMS_Z1" },
    { id: "ups-2", label: "UPS-2 (20KVA)", devID: "ZMGBMS_Z2" },
    { id: "ups-3", label: "UPS-3 (20KVA)", devID: "ZMGBMS_Z3" },
    { id: "ups-4", label: "UPS-4 (30KVA)", devID: "ZMGBMS_Z4" },
  ]);
});

test("signed out, the UPS cards show names only", async ({ page }) => {
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "false");
  for (const unit of UPS_UNITS) {
    const box = page.getByTestId(`ups-status-${runSlug(unit.label)}`);
    await expect(box).toContainText(unit.label);
    await expect(box.locator("img")).toHaveCount(0);
  }
});

test("signed in, each UPS card shows the ON or OFF image of its own live Network Strength", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  await page.goto("/gurgaon");
  await expect(page.getByTestId("dashboard")).toHaveAttribute("data-live", "true");

  // The same readings, asked from IOsense directly through the pass-through route.
  const answer = await page.request.post("/api/iosense/getLastDataPoints", {
    data: { devices: UPS_UNITS.map((u) => ({ devID: u.devID, sensor: UPS_STATUS_SENSOR })) },
  });
  const rows = ((await answer.json()).data ?? []) as { devID: string; sensor: string; value: number | null; time: string }[];
  const report: string[] = [];
  for (const unit of UPS_UNITS) {
    const box = page.getByTestId(`ups-status-${runSlug(unit.label)}`);
    await expect(box).toContainText(unit.label);
    await expect(box).toHaveAttribute("data-device", unit.devID);
    await expect(box).toHaveAttribute("data-sensor", "RSSI");
    const row = rows.find((r) => r.devID === unit.devID && r.sensor === UPS_STATUS_SENSOR);
    const value = row?.value ?? null;
    const expected = upsState(value);
    await expect(box).toHaveAttribute("data-status", expected);
    await expect(box.locator("img")).toHaveAttribute("alt", expected.toUpperCase());
    await expect(box.getByRole("link")).toHaveAttribute("href", `/ups/${unit.id}`);
    report.push(`${unit.label}  ${unit.devID}/RSSI = ${value ?? "no reading"} at ${row?.time ?? "-"} -> ${expected.toUpperCase()}`);
  }
  console.log("\nUPS status, straight from IOsense:\n" + report.join("\n") + "\n");
  await page.getByTestId("ups-card").screenshot({ path: "test-results/ups-card.png" });
  expect(errors).toEqual([]);
});
