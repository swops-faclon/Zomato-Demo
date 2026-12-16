import { expect, test, type Page } from "@playwright/test";
import { PARAMETER_OPERATORS, type ClusterView, type ElementSettingsView } from "../services/dashboard/elementConfig";
import { FLOOR4_LAYOUT, type Floor4Mapping, type Floor4Values } from "../services/dashboard/floor4";
import type { FloorRecord } from "../services/dashboard/floors";
import { presetPeriod } from "../services/dashboard/period";

// Enable Cluster / Image Mapping in EDIT: a cluster of the account with its Operator Parameter (Sum, Mean, Median, …) and
// Cluster Operator, or an image with conditions. Run on an added floor that starts from the standard layout, with the account's own clusters
// and readings. Nothing is recorded: no screenshot and no video.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const FLOOR_NAME = "Cluster Mapping Test";
const TEMP = { devID: "BMSINT_H6", sensor: "TEMP" };
const METER = FLOOR4_LAYOUT.hvac.meters[0].id;
const AHU = FLOOR4_LAYOUT.ahuCsu[0].id;
const ROW = `${FLOOR4_LAYOUT.energy.rows[0].id}-eb`;
const picture = (color: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100" fill="${color}"/></svg>`);

test("cluster and element image API: signed out, nothing is read or changed", async ({ request }) => {
  for (const base of ["/api/floor4", "/api/floors/fl0123456789"]) {
    expect((await request.get(`${base}/cluster?id=5f0000000000000000000000`)).status()).toBe(401);
    expect((await request.get(`${base}/element-image?file=x.png`)).status()).toBe(401);
    expect((await request.post(`${base}/element-image?element=kpi-consumption`, { multipart: { file: { name: "a.svg", mimeType: "image/svg+xml", buffer: picture("#123456") } } })).status()).toBe(401);
  }
});

test("Cluster / Image Mapping on an added floor", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const json = async <T,>(url: string) => {
    const res = await page.request.get(url, { timeout: 120_000 });
    expect(res.ok(), `${url}: ${res.status()}`).toBe(true);
    return (await res.json()).data as T;
  };
  const floors = async () => (await json<{ floors: FloorRecord[] }>("/api/floors")).floors;
  for (const f of (await floors()).filter((f) => f.name === FLOOR_NAME)) expect((await page.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  const used = new Set([4, 5, ...(await floors()).map((f) => f.number)]);
  const number = Array.from({ length: 40 }, (_, i) => i + 9).find((n) => !used.has(n))!;
  const added = await page.request.post("/api/floors", { multipart: { name: FLOOR_NAME, number: String(number), image: { name: "plan.svg", mimeType: "image/svg+xml", buffer: picture("#EAF0FF") } } });
  expect(added.ok()).toBe(true);
  const floor = ((await added.json()).data as { floor: FloorRecord }).floor;
  const api = `/api/floors/${floor.id}`;
  try {
    expect((await page.request.post(`${api}/template`)).ok()).toBe(true);
    const period = presetPeriod("today", Date.now());
    const values = () => json<Floor4Values>(`${api}/values?start=${period.startTime}&end=${period.endTime}`);

    // The account's own clusters: two of energy meters and one of temperature sensors, found by the units of their readings.
    const { clusters } = await json<{ clusters: { id: string; name: string }[] }>(`${api}/options`);
    expect(clusters.length).toBeGreaterThan(0);
    // (Only clusters that have readings today: a cluster can be of meters that send nothing.)
    const energy: ClusterView[] = [];
    const warm: ClusterView[] = [];
    const reads = async (card: string, id: string) => {
      expect((await page.request.put(`${api}/mapping`, { data: { mapping: { [card]: { mode: "cluster", clusterID: id } } } })).ok()).toBe(true);
      const value = (await values())[card]?.value;
      return typeof value === "number" && value > 0;
    };
    for (const c of clusters) {
      if (energy.length > 1 && warm.length) break;
      const view = await json<ClusterView>(`${api}/cluster?id=${c.id}`);
      expect(view.id).toBe(c.id);
      expect(view.devices).toBeGreaterThan(0);
      if (view.units.length !== 1) continue;
      const [unit] = view.units;
      if (unit === "kWh" && energy.length < 2 && (await reads("kpi-consumption", c.id))) energy.push(view);
      else if (unit === "°C" && !warm.length && (await reads("kpi-temperature", c.id))) warm.push(view);
    }
    const [E, E2] = energy;
    const T = warm[0];
    expect(E && E2 && T, "the account has two energy clusters and a temperature cluster").toBeTruthy();
    expect((await page.request.get(`${api}/cluster?id=5f0000000000000000000000`)).status()).toBe(404);

    // As saved before this feature: clusters on two data cards with no operator, worked out by IOsense itself.
    const before: Floor4Mapping = { "kpi-consumption": { mode: "cluster", clusterID: E.id }, "kpi-temperature": { mode: "cluster", clusterID: T.id }, "zone-zoneF-temperature": { mode: "sensor", ...TEMP } };
    expect((await page.request.put(`${api}/mapping`, { data: { mapping: before } })).ok()).toBe(true);
    // A cluster the account does not have is not mapped, and nothing is chosen in its place.
    expect((await page.request.put(`${api}/mapping`, { data: { mapping: { ...before, [METER]: { mode: "cluster", clusterID: "5f0000000000000000000000" } } } })).status()).toBe(400);
    const old = await values();

    const root = page.getByTestId("dashboard-floor4");
    const edit = page.getByTestId("f4-edit-panel");
    const at = (id: string) => page.getByTestId(id);
    const openEdit = async (p: Page = page) => {
      await p.getByTestId("f4-edit").click();
      await expect(edit).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
      await at("f4-edit-tab-mapping").click();
    };
    // The table is scrolled to the box first, and its scroll is over before the press: an open list closes when the table
    // moves, so a press in the same instant as the scroll would open the list and lose it again.
    const choose = async (id: string, value: string) => {
      await at(id).scrollIntoViewIfNeeded();
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      await at(id).click();
      await at(`${id}-list`).locator(`[data-value="${value}"]`).first().click();
    };
    const openFloor = async () => {
      await page.goto(`/gurgaon?floor=${floor.id}`);
      await expect(root).toHaveAttribute("data-floor", String(number), { timeout: 60_000 });
      await expect(root).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
    };
    await openFloor();
    await openEdit();

    // Every row has the switch. Off: Device ID, Sensor ID and Parameter; the last two wait for a device.
    await expect(edit.locator('tbody [role="switch"][data-testid^="f4-cluster-"]')).toHaveCount(Number(await edit.getAttribute("data-rows")));
    await expect(at("f4-row-zone-zoneA-temperature")).toContainText("Off: direct mapping");
    await expect(at("f4-dev-zone-zoneA-temperature")).toBeEnabled();
    await expect(at("f4-sen-zone-zoneA-temperature")).toBeDisabled();
    await expect(at("f4-par-zone-zoneA-temperature")).toBeDisabled();
    // The sensor and its parameter are one choice.
    await expect(at("f4-sen-zone-zoneF-temperature")).toHaveAttribute("data-value", TEMP.sensor);
    await expect(at("f4-par-zone-zoneF-temperature")).toHaveAttribute("data-value", TEMP.sensor);

    // The cluster saved before shows what its card does with it.
    await expect(at("f4-cluster-kpi-consumption")).toHaveAttribute("aria-checked", "true");
    await expect(at("f4-clu-kpi-consumption")).toHaveAttribute("data-value", E.id);
    await expect(at("f4-cluop-kpi-consumption")).toHaveAttribute("data-value", "sum");
    await expect(at("f4-clupar-kpi-consumption")).toHaveAttribute("data-value", "consumption");
    await expect(at("f4-cluop-kpi-temperature")).toHaveAttribute("data-value", "average");
    await expect(at("f4-clupar-kpi-temperature")).toHaveAttribute("data-value", "mean");
    // Direct mapping has no Cluster Operator switch; the other switches of a row are there.
    await expect(edit.locator('[data-testid^="f4-operator-"]')).toHaveCount(0);
    expect(await at("f4-row-zone-zoneA-temperature").getByRole("switch").evaluateAll((all) => all.map((s) => s.getAttribute("aria-label")))).toEqual(["Connect to Global Time Picker", "Configure Pop-up", "Zone A · Temperature: Enable Cluster / Image Mapping"]);

    // Cluster: Cluster, Operator Parameter, Cluster Operator, in this order, and no device or sensor.
    const zone = "zone-zoneA-temperature";
    await at(`f4-cluster-${zone}`).click();
    await expect(at(`f4-row-${zone}`)).toHaveAttribute("data-mode", "cluster");
    await expect(at(`f4-dev-${zone}`)).toHaveCount(0);
    await expect(at(`f4-sen-${zone}`)).toHaveCount(0);
    expect(await at(`f4-cluster-panel-${zone}`).locator("button[data-value]").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")?.split(":")[0]))).toEqual(["Cluster", "Operator Parameter", "Cluster Operator"]);
    await expect(at(`f4-cluop-${zone}`)).toBeDisabled();
    await choose(`f4-clu-${zone}`, T.id);
    await expect(at(`f4-status-${zone}`)).toHaveText("Select a parameter");
    // The Operator Parameters are the nine functions, in their order, and no sensor.
    await at(`f4-clupar-${zone}`).click();
    await expect(at(`f4-clupar-${zone}-list`).getByRole("option")).toHaveText(["Sum", "Mean", "Median", "Mode", "Max", "Min", "Consumption", "First Data Point", "Last Data Point"]);
    await at(`f4-clupar-${zone}-list`).locator('[data-value="mean"]').click();
    await expect(at(`f4-status-${zone}`)).toHaveText("Select an operator");
    // An unfinished row is named, and nothing is saved.
    await at("f4-save").click();
    await expect(at("f4-edit-error")).toContainText("Select an operator for: Zone A · Temperature.");
    await at(`f4-cluop-${zone}`).click();
    await expect(at(`f4-cluop-${zone}-list`).getByRole("option")).toHaveText(["Summation", "Minimum", "Maximum", "Mean", "Median"]);
    await at(`f4-cluop-${zone}-list`).locator('[data-value="average"]').click();
    await expect(at(`f4-status-${zone}`)).toHaveText("Mapped");
    await expect(at(`f4-cluster-shows-${zone}`)).toContainText(`Mean of Mean from ${T.name.trim()} (${T.devices} device${T.devices === 1 ? "" : "s"}, °C)`);
    // The functions are the same for every cluster: another cluster keeps the picked one.
    await choose(`f4-clu-${zone}`, E.id);
    await expect(at(`f4-clupar-${zone}`)).toHaveAttribute("data-value", "mean");
    await choose(`f4-clu-${zone}`, T.id);
    await expect(at(`f4-status-${zone}`)).toHaveText("Mapped");
    // Temperatures have no sum and no consumption.
    for (const [parameter, why] of [["sum", "not added up"], ["consumption", "have no consumption"]]) {
      await choose(`f4-clupar-${zone}`, parameter);
      await expect(at(`f4-cluster-warning-${zone}`)).toContainText(why);
      await expect(at(`f4-status-${zone}`)).toHaveText("Change the parameter");
    }
    await choose(`f4-clupar-${zone}`, "mean");
    // Temperatures are not added up.
    await choose(`f4-cluop-${zone}`, "sum");
    await expect(at(`f4-cluster-warning-${zone}`)).toContainText("not added up: pick Minimum, Maximum, Mean or Median");
    await at("f4-save").click();
    await expect(at("f4-edit-error")).toContainText("Change the operator for: Zone A · Temperature.");
    await choose(`f4-cluop-${zone}`, "average");

    const map = async (id: string, cluster: ClusterView, parameter: string, operation: string) => {
      await at(`f4-cluster-${id}`).click();
      await choose(`f4-clu-${id}`, cluster.id);
      await choose(`f4-cluop-${id}`, operation);
      await choose(`f4-clupar-${id}`, parameter);
      await expect(at(`f4-status-${id}`)).toHaveText("Mapped");
    };
    await map(METER, E, "consumption", "sum");
    await map(ROW, E2, "consumption", "sum");
    await map("zone-zoneB-temperature", T, "min", "min");
    await map("zone-zoneC-temperature", T, "max", "max");
    await map("zone-zoneD-temperature", T, "mean", "median");
    // The zones read over today, the page's period in this test.
    for (const id of [zone, "zone-zoneB-temperature", "zone-zoneC-temperature", "zone-zoneD-temperature"]) await at(`f4-period-${id}`).selectOption("today");

    // Image: a Default Image, and a condition that is met by the sensor's latest reading.
    await at(`f4-cluster-${AHU}`).click();
    await at(`f4-mode-image-${AHU}`).click();
    await expect(at(`f4-status-${AHU}`)).toHaveText("Not mapped");
    await at(`f4-image-default-${AHU}-file`).setInputFiles({ name: "off.svg", mimeType: "image/svg+xml", buffer: picture("#D92D20") });
    await expect(at(`f4-image-default-${AHU}`)).not.toHaveAttribute("data-image", "", { timeout: 30_000 });
    await at(`f4-condition-add-${AHU}`).click();
    await expect(at(`f4-status-${AHU}`)).toHaveText("Complete the condition");
    await at(`f4-condition-dev-${AHU}-0`).click();
    await at(`f4-condition-dev-${AHU}-0-search`).fill(TEMP.devID);
    await at(`f4-condition-dev-${AHU}-0-list`).locator(`[data-value="${TEMP.devID}"]`).click();
    await choose(`f4-condition-sen-${AHU}-0`, TEMP.sensor);
    await at(`f4-condition-op-${AHU}-0`).selectOption(">");
    await at(`f4-condition-value-${AHU}-0`).fill("-50");
    await at(`f4-condition-image-${AHU}-0-file`).setInputFiles({ name: "on.svg", mimeType: "image/svg+xml", buffer: picture("#00A251") });
    await expect(at(`f4-condition-image-${AHU}-0`)).not.toHaveAttribute("data-image", "", { timeout: 30_000 });
    await expect(at(`f4-status-${AHU}`)).toHaveText("Mapped");
    const fallback = await at(`f4-image-default-${AHU}`).getAttribute("data-image");
    const met = await at(`f4-condition-image-${AHU}-0`).getAttribute("data-image");
    await at("f4-save").click();
    await expect(edit).toHaveCount(0, { timeout: 60_000 });

    // What is kept: the cluster's id (and its name, to say which one is missing), the operator and the parameter.
    const mapping = await json<Floor4Mapping>(`${api}/mapping`);
    expect(mapping[zone]).toMatchObject({ mode: "cluster", clusterID: T.id });
    expect(mapping["kpi-consumption"]).toMatchObject(before["kpi-consumption"]);
    expect(mapping["zone-zoneF-temperature"]).toEqual(before["zone-zoneF-temperature"]);
    expect(mapping[AHU]).toBeUndefined();
    const { settings } = await json<ElementSettingsView>(`${api}/elements`);
    expect(settings[zone]).toEqual({ period: "today", operator: { inputs: [], operation: "average", parameter: "mean" } });
    // The clusters that were not touched are kept as they were.
    expect(settings["kpi-consumption"]).toBeUndefined();
    expect(settings[AHU]).toEqual({ image: { image: fallback, conditions: [{ ...TEMP, operator: ">", value: "-50", image: met }] } });

    // The figures: the same as IOsense's own figures of the two clusters (the cards mapped as before).
    const now = await values();
    const near = (a: number | null | undefined, b: number | null | undefined, part: number) => {
      expect(typeof a).toBe("number");
      expect(typeof b).toBe("number");
      expect(Math.abs((a as number) - (b as number)), `${a} ≈ ${b}`).toBeLessThanOrEqual(Math.max(0.05, Math.abs(b as number) * part));
    };
    near(now["kpi-consumption"].value, old["kpi-consumption"].value, 0.02);
    near(now[METER].value, now["kpi-consumption"].value, 0.02);
    expect(now[METER].unit).toBe("kWh");
    near(now[zone].value, now["kpi-temperature"].value, 0.01);
    const low = now["zone-zoneB-temperature"].value as number;
    const high = now["zone-zoneC-temperature"].value as number;
    expect(low).toBeLessThanOrEqual(now[zone].value as number);
    expect(high).toBeGreaterThanOrEqual(now[zone].value as number);
    // The median lies between the lowest and the highest device, and its trend has a line.
    const middle = now["zone-zoneD-temperature"].value as number;
    expect(middle).toBeGreaterThanOrEqual(low);
    expect(middle).toBeLessThanOrEqual(high);
    const hours = await json<{ points: { values: Record<string, number | null> }[] }>(`${api}/trend?ids=zone-zoneD-temperature&start=${period.startTime}&end=${period.endTime}`);
    expect(hours.points.some((p) => typeof p.values["zone-zoneD-temperature"] === "number")).toBe(true);
    expect(now[AHU]).toMatchObject({ value: null });

    // Every Operator Parameter, saved and read: in the order it must have, and the same as from the readings themselves.
    const saved = (await json<ElementSettingsView>(`${api}/elements`)).settings;
    const figures: Record<string, number | null> = {};
    for (const { id } of PARAMETER_OPERATORS) {
      expect((await page.request.put(`${api}/elements`, { data: { elements: { ...saved, [zone]: { period: "yesterday", operator: { inputs: [], operation: "average", parameter: id } } } } })).ok()).toBe(true);
      const v = (await values())[zone];
      figures[id] = v.value;
      // The trend of the element is worked out in the same way: what has no figure has no line.
      const day = presetPeriod("yesterday", Date.now());
      const { points } = await json<{ points: { values: Record<string, number | null> }[] }>(`${api}/trend?ids=${zone}&start=${day.startTime}&end=${day.endTime}`);
      const line = points.flatMap((p) => (typeof p.values[zone] === "number" ? [p.values[zone] as number] : []));
      if (id === "sum" || id === "consumption") {
        expect(v.note).toContain("Operator Parameter");
        expect(line).toEqual([]);
      } else {
        expect(line.length, id).toBeGreaterThan(0);
        expect(Math.min(...line), id).toBeGreaterThan(-40);
        expect(Math.max(...line), id).toBeLessThan(80);
      }
    }
    expect(figures.sum).toBeNull();
    expect(figures.consumption).toBeNull();
    for (const id of ["mean", "median", "mode", "first", "last"]) {
      expect(figures[id], id).toBeGreaterThanOrEqual(figures.min as number);
      expect(figures[id], id).toBeLessThanOrEqual(figures.max as number);
    }
    // A row saved as Instantaneous, which can no longer be picked, keeps the latest reading and says so in EDIT.
    expect((await page.request.put(`${api}/elements`, { data: { elements: { ...saved, [zone]: { operator: { inputs: [], operation: "instant", parameter: "last" } } } } })).ok()).toBe(true);
    expect(typeof (await values())[zone].value).toBe("number");
    const second = await page.context().newPage();
    await second.goto(`/gurgaon?floor=${floor.id}`);
    await second.getByTestId("f4-edit").click();
    await expect(second.getByTestId("f4-edit-panel")).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
    await second.getByTestId("f4-edit-tab-mapping").click();
    await expect(second.getByTestId(`f4-cluop-${zone}`)).toHaveText(/Instantaneous/);
    await expect(second.getByTestId(`f4-cluster-shows-${zone}`)).toContainText("the latest reading, so the Operator Parameter does not change it", { timeout: 60_000 });
    await second.close();
    // What is not one of the nine is refused: a sensor is no Operator Parameter.
    expect((await page.request.put(`${api}/elements`, { data: { elements: { [zone]: { operator: { inputs: [], operation: "average", parameter: "TEMP" } } } } })).status()).toBe(400);
    expect((await page.request.put(`${api}/elements`, { data: { elements: saved } })).ok()).toBe(true);
    expect(now[AHU].image).toContain(met!);

    // The page shows them, and the image in the place of the AHU's value, not stretched.
    await expect(root).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
    await expect(page.getByTestId(`callout-zoneA`)).toContainText(/\d\s?°C/);
    const image = page.getByTestId(`f4-${AHU}`).getByTestId("element-image");
    await expect(image).toBeVisible({ timeout: 60_000 });
    await expect(image).toHaveAttribute("src", new RegExp(met!.replace(/\./g, "\\.")));
    expect(await image.evaluate((el: HTMLImageElement) => [getComputedStyle(el).objectFit, el.naturalWidth > 0])).toEqual(["contain", true]);
    const served = await page.request.get((await image.getAttribute("src"))!);
    expect(served.headers()["content-security-policy"]).toContain("sandbox");

    // A press on an element mapped to a cluster opens the trend of the cluster's parameter.
    await page.getByTestId("callout-zoneA").click();
    const trend = page.getByTestId("f4-trend-dialog");
    await expect(trend).toHaveAttribute("data-elements", zone);
    await expect(trend).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
    await expect(trend).toContainText(/\d/);
    await page.getByTestId("f4-trend-close").click();

    // Opened again after a reload: every choice is back.
    await openFloor();
    await openEdit();
    await expect(at(`f4-clu-${zone}`)).toHaveAttribute("data-value", T.id);
    await expect(at(`f4-cluop-${zone}`)).toHaveAttribute("data-value", "average");
    await expect(at(`f4-clupar-${zone}`)).toHaveAttribute("data-value", "mean");
    await expect(at(`f4-status-${zone}`)).toHaveText("Mapped", { timeout: 60_000 });
    await expect(at(`f4-mode-image-${AHU}`)).toHaveAttribute("aria-checked", "true");
    await expect(at(`f4-condition-value-${AHU}-0`)).toHaveValue("-50");
    // A condition that is not met: the Default Image.
    await at(`f4-condition-op-${AHU}-0`).selectOption("<");
    await at("f4-save").click();
    await expect(edit).toHaveCount(0, { timeout: 60_000 });
    expect((await values())[AHU].image).toContain(fallback!);

    // A saved cluster that the account no longer has (its answer is replaced here): a warning, nothing is chosen.
    await page.route(`**${api}/options`, async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      body.data.clusters = body.data.clusters.filter((c: { id: string }) => c.id !== T.id);
      await route.fulfill({ response: res, json: body });
    });
    await page.route(`**${api}/cluster?id=${T.id}`, (route) => route.fulfill({ status: 404, json: { success: false, error: "gone" } }));
    await openFloor();
    await openEdit();
    await expect(at(`f4-status-${zone}`)).toHaveText("Cluster missing", { timeout: 60_000 });
    await expect(at(`f4-clu-${zone}`)).toHaveText(new RegExp("\\(not available\\)"));
    await expect(at(`f4-clu-${zone}`)).toHaveAttribute("data-value", T.id);
    await expect(at(`f4-cluop-${zone}`)).toBeDisabled();
    await expect(at(`f4-cluster-warning-${zone}`)).toHaveText("The saved cluster is no longer in this account. Select another cluster. Nothing is chosen for you.");
    await at("f4-edit-cancel").click();
    await page.unroute(`**${api}/options`);
    await page.unroute(`**${api}/cluster?id=${T.id}`);

    // Switched off, the row is mapped to a device and sensor again, and its cluster and operator are gone.
    await openEdit();
    await at(`f4-cluster-${zone}`).click();
    await at(`f4-dev-${zone}`).click();
    await at(`f4-dev-${zone}-search`).fill(TEMP.devID);
    await at(`f4-dev-${zone}-list`).locator(`[data-value="${TEMP.devID}"]`).click();
    await choose(`f4-par-${zone}`, TEMP.sensor);
    await at(`f4-cluster-${AHU}`).click();
    await at("f4-save").click();
    await expect(edit).toHaveCount(0, { timeout: 60_000 });
    expect((await json<Floor4Mapping>(`${api}/mapping`))[zone]).toEqual({ mode: "sensor", ...TEMP });
    const last = (await json<ElementSettingsView>(`${api}/elements`)).settings;
    expect(last[zone]?.operator).toBeUndefined();
    expect(last[AHU]).toBeUndefined();
    await expect(page.getByTestId(`f4-${AHU}`).getByTestId("element-image")).toHaveCount(0);

    // The 4th floor has none of it: the settings and the images are this floor's own.
    expect((await json<ElementSettingsView>("/api/floor4/elements")).settings[zone]).toBeUndefined();
    expect((await page.request.get(`/api/floor4/element-image?file=${met}`)).status()).toBe(404);
    // The one request that was made to fail above is the browser's own message.
    expect(errors.filter((e) => !/404/.test(e))).toEqual([]);
  } finally {
    expect((await page.request.delete(`/api/floors/${floor.id}`)).ok()).toBe(true);
  }
});
