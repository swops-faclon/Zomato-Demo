import { expect, test } from "@playwright/test";
import { BUILT_IN_LISTS } from "../services/dashboard/floor5Config";
import type { DashboardData } from "../services/dashboard/types";

// EDIT LAYOUT of the 5th floor: the lists of its cards as saved changes over the built-in lists.
// The test server keeps the changes in its own file (FLOOR5_MAPPING_FILE), never the live one.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const SHOTS = process.env.E2E_SHOTS;

test("5th floor layout API: signed out, nothing is read or saved", async ({ request }) => {
  expect((await request.get("/api/floor5/layout")).status()).toBe(401);
  expect((await request.put("/api/floor5/layout", { data: { layout: BUILT_IN_LISTS } })).status()).toBe(401);
});

test("5th floor, signed in: EDIT LAYOUT adds, renames, reorders and removes elements; the page, the EDIT table and the 3D page follow; and it can be put back", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  type Lists = typeof BUILT_IN_LISTS;
  const putLayout = (layout: unknown) => page.request.put("/api/floor5/layout", { data: { layout } });
  const lists = async () => (await (await page.request.get("/api/floor5/layout")).json()).data as { lists: Lists; ownLists: number };
  const dashboard = async () => (await (await page.request.get("/api/dashboard")).json()).data as DashboardData;
  const mapping = async () => (await (await page.request.get("/api/floor5/mapping")).json()).data as { units: { id: string; name: string; devID: string }[]; changed: number };

  // Nothing of its own: the built-in lists, and the page's data as it always was.
  expect((await page.request.put("/api/floor5/mapping", { data: { mapping: { units: {}, clusters: {} } } })).ok()).toBe(true);
  expect((await putLayout(BUILT_IN_LISTS)).ok()).toBe(true);
  const start = await lists();
  expect(start.ownLists).toBe(0);
  expect(start.lists).toEqual(BUILT_IN_LISTS);
  const before = await dashboard();
  expect(before.vrv.map((u) => u.label)).toEqual(BUILT_IN_LISTS.vrv.map((i) => i.label));
  expect(before.ahuCsu.map((u) => u.label)).toEqual(["AHU(ST1)", "AHU(ST3)", "Cafeteria Csu"]);
  expect(before.vrv.every((u) => u.origin === undefined)).toBe(true);
  const unitCount = (await mapping()).units.length;

  // Lists that cannot be used are refused, and nothing is kept.
  const bad = (change: Partial<Lists>) => putLayout({ ...BUILT_IN_LISTS, ...change });
  expect((await bad({ vrv: [] })).status()).toBe(400);
  expect((await bad({ vrv: [...BUILT_IN_LISTS.vrv, { id: "", label: "A" }, { id: "", label: "B" }] })).status()).toBe(400);
  expect((await bad({ vrv: [{ id: "vrv-1", label: "Same" }, { id: "vrv-2", label: "same" }] })).status()).toBe(400);
  expect((await bad({ energyRows: [{ id: "meter-1", label: "" }] })).status()).toBe(400);
  // A new unit whose short name is a built-in unit's, or a UPS's.
  expect((await bad({ ahuCsu: [...BUILT_IN_LISTS.ahuCsu, { id: "", label: "AHU ST-1" }] })).status()).toBe(400);
  expect((await bad({ ahuCsu: [...BUILT_IN_LISTS.ahuCsu, { id: "", label: "UPS 1" }] })).status()).toBe(400);
  expect((await putLayout({ vrv: BUILT_IN_LISTS.vrv })).status()).toBe(400);
  expect((await lists()).ownLists).toBe(0);

  // The 3D page is open in another tab.
  const three = await page.context().newPage();
  three.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  three.on("pageerror", (e) => errors.push(String(e)));
  await three.goto("/test");
  const t3 = three.getByTestId("t3-page");
  await expect(t3).toHaveAttribute("data-live", "true", { timeout: 90_000 });
  const threeReads: string[] = [];
  three.on("request", (r) => { if (new URL(r.url()).pathname === "/api/dashboard") threeReads.push(r.url()); });

  // The panel opens with the lists as they are.
  await page.goto("/gurgaon");
  const root = page.getByTestId("dashboard");
  await expect(root).toHaveAttribute("data-live", "true");
  await page.getByTestId("f5-layout").click();
  const panel = page.getByTestId("f5-layout-panel");
  await expect(panel).toHaveAttribute("data-ready", "true");
  await expect(page.getByTestId("f5-layout-group-vrv")).toHaveAttribute("data-count", "7");
  await expect(page.getByTestId("f5-layout-name-ahuCsu-0")).toHaveValue("AHU(ST1)");
  // Rename a VRV unit and add one; move the first energy row down; remove BTU 1; add an AHU and a Yoga location.
  await page.getByTestId("f5-layout-name-vrv-0").fill("Server Room Main Unit");
  await page.getByTestId("f5-layout-add-vrv").click();
  await page.getByTestId("f5-layout-name-vrv-7").fill("Test Lab Unit");
  await expect(page.getByTestId("f5-layout-add-vrv")).toBeDisabled();
  await page.getByTestId("f5-layout-down-energyRows-0").click();
  await page.getByTestId("f5-layout-remove-btuMeters-0").click();
  await page.getByTestId("f5-layout-add-ahuCsu").click();
  await page.getByTestId("f5-layout-name-ahuCsu-3").fill("AHU Test Lab");
  await page.getByTestId("f5-layout-add-yoga").click();
  await page.getByTestId("f5-layout-name-yoga-2").fill("ST5 Location");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor5-layout-edit.png` });
  threeReads.length = 0;
  const generated = await root.getAttribute("data-generated-at");
  await page.getByTestId("f5-layout-save").click();
  await expect(panel).toHaveCount(0);
  // Both pages read the floor again at once.
  await expect.poll(() => threeReads.length, { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => root.getAttribute("data-generated-at"), { timeout: 30_000 }).not.toBe(generated);

  const saved = await lists();
  expect(saved.ownLists).toBe(5);
  const after = await dashboard();
  // The renamed unit reads what it read, under its new name; the new unit reads nothing.
  expect(after.vrv.map((u) => u.label)).toEqual(["Server Room Main Unit", ...BUILT_IN_LISTS.vrv.slice(1).map((i) => i.label), "Test Lab Unit"]);
  expect(after.vrv[0]).toMatchObject({ devID: before.vrv[0].devID, origin: "Server Room Unit 1", title: "Server Room Main Unit" });
  expect(after.vrv[0].roomTemperature).not.toBeNull();
  expect(after.vrv[7]).toMatchObject({ devID: "", roomTemperature: null, power: null, errorCode: null });
  // The same units in the same order. Their live readings are left out: a room temperature can change between the two reads.
  const fixed = (units: object[]) => units.map((u) => ({ ...u, roomTemperature: 0, power: 0, errorCode: 0 }));
  expect(fixed(after.vrv.slice(1, 7))).toEqual(fixed(before.vrv.slice(1)));
  // The energy rows in their new order, each with its own meter.
  expect(after.energy.rows.map((r) => [r.label, r.devID])).toEqual([before.energy.rows[1], before.energy.rows[0], ...before.energy.rows.slice(2)].map((r) => [r.label, r.devID]));
  expect(after.hvac.meters.map((m) => m.label)).toEqual(["BTU 2", "BTU 3"]);
  // The built-in boxes keep their state and their pop-up data; the new unit has none yet.
  expect(after.ahuCsu.map((u) => u.label)).toEqual(["AHU(ST1)", "AHU(ST3)", "Cafeteria Csu", "AHU Test Lab"]);
  expect(after.runStatus.slice(0, 3).map((u) => [u.label, u.devID, u.sensor, !!u.card, !!u.csu])).toEqual(before.runStatus.map((u) => [u.label, u.devID, u.sensor, !!u.card, !!u.csu]));
  expect(after.runStatus[3]).toMatchObject({ label: "AHU Test Lab", devID: "", value: null, status: null });
  expect(after.ahuCsu[3].state).toBeNull();
  expect(after.yoga.map((l) => l.label)).toEqual(["ST1 Location", "ST3 Location", "ST5 Location"]);
  expect(after.yoga[2].purifiers).toHaveLength(6);

  // The page shows the new and renamed elements, and their pop-ups open.
  await expect(page.getByTestId("vrv-unit-test-lab-unit")).toBeVisible();
  await expect(page.getByTestId("vrv-unit-server-room-main-unit")).toBeVisible();
  await expect(page.getByTestId("hvac-btu-1")).toHaveCount(0);
  await expect(page.getByTestId("run-status-ahu-test-lab")).toHaveAttribute("data-status", "unavailable");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/floor5-layout-page.png` });
  await page.getByTestId("run-status-ahu-test-lab-open").click();
  await expect(page.getByTestId("ahu-close")).toBeVisible();
  await page.getByTestId("ahu-close").click();
  await page.getByTestId("run-status-ahu-st-1-open").click();
  await expect(page.getByTestId("ahu-close")).toBeVisible();
  await page.getByTestId("ahu-close").click();
  await page.getByTestId("vrv-info-server-room-main-unit").click();
  await expect(page.getByTestId("unit-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  // An unmapped unit has no chart, and says why.
  const now = Date.now();
  expect((await page.request.get(`/api/ahu-trend?unit=ahu-test-lab&start=${now - 3_600_000}&end=${now}`)).status()).toBe(400);
  expect((await page.request.get(`/api/ahu-trend?unit=ahu-st-1&start=${now - 3_600_000}&end=${now}`)).ok()).toBe(true);
  expect((await page.request.get(`/api/yoga-off-history?location=st5-location&start=${now - 3_600_000}&end=${now}`)).status()).toBe(400);

  // The EDIT table lists the new units; one of them is mapped to a real device and reads it.
  const units = (await mapping()).units;
  expect(units.length).toBe(unitCount + 2);
  const added = units.find((u) => u.name === "Test Lab Unit")!;
  expect(added.devID).toBe("");
  const first = before.vrv[0];
  expect((await page.request.put("/api/floor5/mapping", { data: { mapping: { units: { [added.id]: { devID: first.devID, sensors: { room: "D12", power: "D0" } } }, clusters: {} } } })).ok()).toBe(true);
  const mapped = await dashboard();
  expect(mapped.vrv[7].devID).toBe(first.devID);
  expect(mapped.vrv[7].roomTemperature).toBe(mapped.vrv[0].roomTemperature);
  expect(mapped.vrv[7].errorCode).toBeNull();
  expect((await mapping()).changed).toBe(1);

  // Removing the unit takes its mapping away; the built-in lists put everything back.
  const without = { ...saved.lists, vrv: saved.lists.vrv.filter((i) => i.id !== added.id) };
  expect((await putLayout(without)).ok()).toBe(true);
  expect((await mapping()).changed).toBe(0);
  expect((await putLayout(BUILT_IN_LISTS)).ok()).toBe(true);
  expect((await lists()).ownLists).toBe(0);
  const back = await dashboard();
  expect(back.vrv.map((u) => [u.label, u.title, u.devID, u.origin])).toEqual(before.vrv.map((u) => [u.label, u.title, u.devID, u.origin]));
  expect(back.energy.rows.map((r) => [r.label, r.devID])).toEqual(before.energy.rows.map((r) => [r.label, r.devID]));
  expect(back.hvac.meters.map((m) => m.label)).toEqual(before.hvac.meters.map((m) => m.label));
  expect(back.ahuCsu.map((u) => u.label)).toEqual(before.ahuCsu.map((u) => u.label));
  expect(back.yoga.map((l) => l.label)).toEqual(before.yoga.map((l) => l.label));
  await three.close();
  expect(errors).toEqual([]);
});
