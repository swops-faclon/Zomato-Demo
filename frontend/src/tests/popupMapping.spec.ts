import { expect, test, type Page } from "@playwright/test";
import { existsSync, utimesSync } from "node:fs";
import path from "node:path";
import type { ClusterOutputs, ClusterView, ElementPopup, ElementSettingsView, Operation, ParameterOperator, PopupArea } from "../services/dashboard/elementConfig";
import type { Floor4Value } from "../services/dashboard/floor4";
import type { FloorRecord } from "../services/dashboard/floors";
import { presetPeriod } from "../services/dashboard/period";

// Configure Pop-up: each area of the layout image is mapped as a row of the EDIT table is, Direct, Cluster or Image. Run on
// added floors of two locations (Bangalore has its own cluster panel) that start from the standard layout, with the
// account's own sensors and clusters. Nothing is recorded: no screenshot and no video.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const TEMP = { devID: "BMSINT_H6", sensor: "TEMP" };
const ELEMENT = "kpi-consumption";
const svg = (w: number, h: number, color: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${color}"/></svg>`);
const file = (name: string, buffer: Buffer) => ({ name, mimeType: "image/svg+xml", buffer });
const AREAS: PopupArea[] = [
  { id: "pa0000000001", label: "Direct area", box: { x: 20, y: 20, w: 260, h: 120 }, operator: { operation: "instant", inputs: [TEMP] } },
  { id: "pa0000000002", label: "Cluster area", box: { x: 320, y: 20, w: 260, h: 120 }, operator: null },
  { id: "pa0000000003", label: "Image area", box: { x: 620, y: 20, w: 260, h: 120 }, operator: null },
  { id: "pa0000000004", label: "Empty area", box: { x: 20, y: 200, w: 260, h: 120 }, operator: null },
];
const [DIRECT, CLUSTER, IMAGE, EMPTY] = AREAS.map((a) => a.id);

async function floorFor(page: Page, baseURL: string, location: string, name: string) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL, httpOnly: true }]);
  const json = async <T,>(url: string) => {
    const res = await page.request.get(url, { timeout: 120_000 });
    expect(res.ok(), `${url}: ${res.status()} ${await res.text()}`).toBe(true);
    return (await res.json()).data as T;
  };
  const mine = async () => (await json<{ floors: FloorRecord[] }>("/api/floors")).floors.filter((f) => f.name === name);
  const clear = async () => {
    for (const f of await mine()) expect((await page.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  };
  await clear();
  let added = null as Awaited<ReturnType<typeof page.request.post>> | null;
  for (let number = location === "gurgaon" ? 6 : 1; number <= 30 && !added?.ok(); number++) added = await page.request.post("/api/floors", { multipart: { name, number: String(number), location, image: file("plan.svg", svg(1200, 500, "#EAF0FF")) } });
  expect(added!.ok(), await added!.text()).toBe(true);
  const [floor] = await mine();
  const api = `/api/floors/${floor.id}`;
  expect((await page.request.post(`${api}/template`)).ok()).toBe(true);
  // The layout image of the pop-up, with its areas: one mapped to a sensor as before, the others empty.
  expect((await page.request.post(`${api}/element-popup?element=${ELEMENT}`, { multipart: { file: file("layout.svg", svg(900, 360, "#FFFFFF")) }, timeout: 180_000 })).ok()).toBe(true);
  const put = (areas: unknown) => page.request.put(`${api}/element-popup`, { data: { element: ELEMENT, areas } });
  const first = await put(AREAS);
  expect(first.ok(), await first.text()).toBe(true);
  const at = (id: string) => page.getByTestId(id);
  return {
    floor, api, json, clear, put, at,
    /** A cluster of temperatures of the account that has readings. */
    async warm(): Promise<ClusterView> {
      const { clusters } = await json<{ clusters: { id: string }[] }>(`${api}/options`);
      for (const c of clusters) {
        const view = await json<ClusterView>(`${api}/cluster?id=${c.id}`);
        if (view.units.join() !== "°C" || view.devices < 2) continue;
        const o = await json<ClusterOutputs>(`${api}/cluster-outputs?element=${ELEMENT}&cluster=${c.id}&parameter=mean&operator=max&period=today`);
        if (o.final.value !== null) return view;
      }
      throw new Error("the account has no cluster of temperatures with readings");
    },
    async openSetup() {
      await page.goto(`/${location}?floor=${floor.id}`);
      await expect(at("dashboard-floor4")).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
      await at("f4-edit").click();
      await expect(at("f4-edit-panel")).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
      await at("f4-edit-tab-mapping").click();
      await at(`f4-element-popup-setup-${ELEMENT}`).click();
      await expect(at("pe-panel")).toBeVisible();
    },
    /** (An open list closes when its panel moves: the scroll is over before the press.) */
    async choose(id: string, value: string) {
      await at(id).scrollIntoViewIfNeeded();
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      await at(id).click();
      await at(`${id}-list`).locator(`[data-value="${value}"]`).first().click();
    },
    saved: async () => (await json<ElementSettingsView>(`${api}/elements`)).settings[ELEMENT].popup!,
    shows: async () => {
      const { startTime, endTime } = presetPeriod("today", Date.now());
      return (await json<{ areas: Record<string, Floor4Value> }>(`${api}/element-popup?element=${ELEMENT}&start=${startTime}&end=${endTime}`)).areas;
    },
  };
}
const consoleErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
};
/** The parts of an area's card that stick out of it, or whose text is cut where a name must be read in full. */
const cut = (page: Page, id: string) =>
  page.getByTestId(`pe-area-${id}`).evaluate((card) => {
    const box = card.getBoundingClientRect();
    const out = [...card.querySelectorAll<HTMLElement>("button, input:not([type=file]), select, span, p, img")].filter((el) => el.offsetParent && (el.getBoundingClientRect().right > box.right + 0.5 || el.getBoundingClientRect().left < box.left - 0.5));
    const names = [...card.querySelectorAll<HTMLElement>("span.font-semibold, label")].filter((el) => el.scrollWidth > el.clientWidth + 1);
    return [...out, ...names].map((el) => `${el.tagName} ${el.textContent?.slice(0, 30)}`);
  });

test("Configure Pop-up: an area shows a device's sensor, a cluster or an image, set up as in the EDIT table", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(400_000);
  const errors = consoleErrors(page);
  const { api, floor, json, clear, put, at, warm, openSetup, choose, saved, shows } = await floorFor(page, baseURL!, "gurgaon", "Popup Mapping Test");
  try {
    const T = await warm();
    const upload = async (element: string) => ((await (await page.request.post(`${api}/element-image?element=${element}`, { multipart: { file: file("x.svg", svg(40, 20, "#123456")) } })).json()).data as { file: string }).file;
    const mean = { inputs: [], operation: "max", parameter: "mean" };

    // What cannot be shown is refused, and nothing of it is kept.
    const refused = async (change: object) => expect((await put(AREAS.map((a) => (a.id === CLUSTER ? { ...a, ...change } : a)))).status()).toBe(400);
    await refused({ cluster: { clusterID: "5f0000000000000000000000" }, operator: mean });
    await refused({ cluster: { clusterID: T.id }, operator: null });
    await refused({ cluster: { clusterID: T.id }, operator: { operation: "instant", inputs: [TEMP] } });
    await refused({ operator: mean });
    await refused({ image: { image: "nothing.svg", conditions: [] } });
    await refused({ image: { image: await upload("kpi-demand"), conditions: [] } });
    await refused({ image: { image: await upload(ELEMENT), conditions: [] }, operator: { operation: "instant", inputs: [TEMP] } });
    expect((await saved()).areas).toEqual(AREAS);

    await openSetup();
    // Every area has the choice of the table, and the area mapped before is as it was: Direct, with its input and operation.
    const modes = at("pe-areas").getByRole("radiogroup", { name: "Cluster / Image Mapping" });
    await expect(modes).toHaveCount(AREAS.length);
    for (const a of AREAS) await expect(at(`f4-mode-direct-${a.id}`)).toBeChecked();
    expect(await modes.first().locator("label").allTextContents()).toEqual(["Direct", "Cluster", "Image"]);
    await expect(at(`pe-in-${DIRECT}-dev-0`)).toHaveAttribute("data-value", TEMP.devID);
    await expect(at(`pe-in-${DIRECT}-sen-0`)).toHaveAttribute("data-value", TEMP.sensor);
    await expect(at(`pe-op-${DIRECT}`)).toHaveAttribute("data-operation", "instant");
    await expect(at(`pe-in-${DIRECT}-add`)).toBeVisible();
    await expect(at(`pe-status-${DIRECT}`)).toHaveText("Mapped");
    await expect(at(`pe-map-${EMPTY}`)).toBeVisible();

    // Cluster: the account's clusters and the two operators, with the names and the lists of the table.
    await at(`f4-mode-cluster-${CLUSTER}`).check();
    const panel = at(`f4-cluster-panel-${CLUSTER}`);
    expect(await panel.locator("button[data-value]").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")?.split(":")[0]))).toEqual(["Cluster", "Operator Parameter", "Cluster Operator"]);
    expect(await cut(page, CLUSTER)).toEqual([]);
    await choose(`f4-clu-${CLUSTER}`, T.id);
    await expect(panel).toHaveAttribute("data-cluster-state", "ready", { timeout: 60_000 });
    // Begun and not finished: it is named, and nothing is saved.
    await at("pe-save").click();
    await expect(at("pe-error")).toHaveText("Select a parameter for: Cluster area.");
    await choose(`f4-clupar-${CLUSTER}`, "mean");
    await choose(`f4-cluop-${CLUSTER}`, "sum");
    await expect(at(`f4-cluster-warning-${CLUSTER}`)).toContainText("are not added up");
    await expect(at(`pe-status-${CLUSTER}`)).toHaveText("Change the operator");
    await choose(`f4-cluop-${CLUSTER}`, "max");
    await expect(at(`pe-status-${CLUSTER}`)).toHaveText("Mapped");
    await expect(at(`f4-cluster-shows-${CLUSTER}`)).toContainText("Maximum of Mean from");
    expect(await cut(page, CLUSTER)).toEqual([]);
    // Another way looked at and back: what was picked is still there.
    await at(`f4-mode-direct-${CLUSTER}`).check();
    await expect(at(`pe-map-${CLUSTER}`)).toBeVisible();
    await at(`f4-mode-cluster-${CLUSTER}`).check();
    await expect(at(`f4-clu-${CLUSTER}`)).toHaveAttribute("data-value", T.id);

    // Image: the Default Image, and an image a condition gives.
    await at(`f4-mode-image-${IMAGE}`).check();
    await expect(at(`pe-status-${IMAGE}`)).toHaveText("Not mapped");
    await at(`f4-image-default-${IMAGE}-file`).setInputFiles(file("off.svg", svg(200, 100, "#D92D20")));
    await expect(at(`f4-image-default-${IMAGE}`)).not.toHaveAttribute("data-image", "", { timeout: 30_000 });
    await at(`f4-condition-add-${IMAGE}`).click();
    await expect(at(`pe-status-${IMAGE}`)).toHaveText("Complete the condition");
    await at(`f4-condition-dev-${IMAGE}-0`).scrollIntoViewIfNeeded();
    await choose(`f4-condition-dev-${IMAGE}-0`, TEMP.devID);
    await choose(`f4-condition-sen-${IMAGE}-0`, TEMP.sensor);
    await at(`f4-condition-op-${IMAGE}-0`).selectOption(">");
    await at(`f4-condition-value-${IMAGE}-0`).fill("-50");
    await at(`f4-condition-image-${IMAGE}-0-file`).setInputFiles(file("on.svg", svg(200, 100, "#00A251")));
    await expect(at(`f4-condition-image-${IMAGE}-0`)).not.toHaveAttribute("data-image", "", { timeout: 30_000 });
    await expect(at(`pe-status-${IMAGE}`)).toHaveText("Mapped");
    expect(await cut(page, IMAGE)).toEqual([]);
    // A condition has two lines in here: the device and its sensor, then what is compared and the image.
    const tops = await at(`f4-condition-${IMAGE}-0`).locator("[data-testid]").evaluateAll((all) => [...new Set(all.filter((e) => /-(dev|sen|op|value|image)-pa\d+-0$/.test(e.getAttribute("data-testid")!)).map((e) => Math.round((e.getBoundingClientRect().top + e.getBoundingClientRect().bottom) / 20)))].length);
    expect(tops).toBe(2);
    const [fallback, met] = [await at(`f4-image-default-${IMAGE}`).getAttribute("data-image"), await at(`f4-condition-image-${IMAGE}-0`).getAttribute("data-image")];
    await at("pe-save").click();
    await expect(at("pe-panel")).toHaveCount(0, { timeout: 60_000 });

    // What is kept: the direct area exactly as it was, the cluster by its id with the account's name of it, the images.
    const now = (await saved()).areas;
    expect(now[0]).toEqual(AREAS[0]);
    expect(now[1]).toEqual({ ...AREAS[1], operator: mean, cluster: { clusterID: T.id, name: T.name.trim() } });
    expect(now[2]).toEqual({ ...AREAS[2], image: { image: fallback, conditions: [{ ...TEMP, operator: ">", value: "-50", image: met }] } });
    expect(now[3]).toEqual(AREAS[3]);

    // Save mapping of the table leaves the pop-up as it is, and the images of its areas are in use: they are not swept away.
    const images = process.env.FLOOR_ELEMENTS_FILE ? path.join(path.dirname(process.env.FLOOR_ELEMENTS_FILE), "floor-element-images") : "";
    for (const name of [fallback!, met!]) if (existsSync(path.join(images, name))) utimesSync(path.join(images, name), new Date(Date.now() - 172_800_000), new Date(Date.now() - 172_800_000));
    await at("f4-save").click();
    await expect(at("f4-edit-panel")).toHaveCount(0, { timeout: 60_000 });
    expect((await saved()).areas).toEqual(now);
    for (const name of [fallback, met]) expect((await page.request.get(`${api}/element-image?file=${name}`)).status()).toBe(200);

    // The figures: the cluster as the table's own calculation gives it, the sensor's latest reading, and no figure for an image.
    const period = presetPeriod("today", Date.now());
    const figures = await shows();
    const card = await json<ClusterOutputs>(`${api}/cluster-outputs?element=${ELEMENT}&cluster=${T.id}&parameter=mean&operator=max&start=${period.startTime}&end=${period.endTime}`);
    expect(Math.abs((figures[CLUSTER].value as number) - (card.final.value as number))).toBeLessThan(0.1);
    expect(figures[CLUSTER].unit).toBe("°C");
    expect(typeof figures[DIRECT].value).toBe("number");
    expect(figures[IMAGE]).toMatchObject({ value: null });
    expect(figures[IMAGE].image).toContain(met!);
    expect(figures[EMPTY].value).toBeNull();

    // The pop-up of the page: the figures, and the image fitted inside its area.
    await page.goto(`/gurgaon?floor=${floor.id}`);
    await expect(at("dashboard-floor4")).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
    await at(ELEMENT).click();
    await expect(at("element-popup")).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
    // (The element follows the Global Time Picker: the figure is for the period picked on the page.)
    const [start, end] = (await at("element-popup").getAttribute("data-period"))!.split("/");
    const same = await json<ClusterOutputs>(`${api}/cluster-outputs?element=${ELEMENT}&cluster=${T.id}&parameter=mean&operator=max&start=${start}&end=${end}`);
    expect(Number(await at(`popup-area-${CLUSTER}`).getAttribute("data-value"))).toBeCloseTo(same.final.value as number, 1);
    await expect(at(`popup-area-${CLUSTER}`)).toHaveAttribute("title", new RegExp(`^Cluster area · Maximum of Mean, `));
    const picture = at(`popup-area-${IMAGE}`).getByTestId("element-image");
    await expect(picture).toHaveAttribute("src", new RegExp(met!.replace(".", "\\.")));
    await expect(picture).toHaveJSProperty("complete", true);
    const [inner, outer] = [(await picture.boundingBox())!, (await at(`popup-area-${IMAGE}`).boundingBox())!];
    expect(inner.height).toBeGreaterThan(outer.height * 0.5);
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
    expect(await picture.evaluate((i: HTMLImageElement) => [i.naturalWidth > 0, getComputedStyle(i).objectFit])).toEqual([true, "contain"]);
    await at("element-popup-close").click();

    // Opened again: as it was saved, so it closes with no question. With a condition that is not met, the Default Image.
    await openSetup();
    await expect(at(`f4-mode-cluster-${CLUSTER}`)).toBeChecked();
    await expect(at(`f4-cluster-panel-${CLUSTER}`)).toHaveAttribute("data-cluster-state", "ready", { timeout: 60_000 });
    await expect(at(`f4-mode-image-${IMAGE}`)).toBeChecked();
    await at("pe-close").click();
    await expect(at("pe-panel")).toHaveCount(0);
    await at(`f4-element-popup-setup-${ELEMENT}`).click();
    await at(`f4-condition-op-${IMAGE}-0`).selectOption("<");
    // Nothing mapped to the cluster area any more: Direct, with no input.
    await at(`f4-mode-direct-${CLUSTER}`).check();
    await at("pe-save").click();
    await expect(at("pe-panel")).toHaveCount(0, { timeout: 60_000 });
    expect((await saved()).areas[1]).toEqual(AREAS[1]);
    expect((await shows())[IMAGE].image).toContain(fallback!);
    expect(errors).toEqual([]);
  } finally {
    await clear();
  }
});

test("Configure Pop-up on a Bangalore floor: a cluster area has that location's own panel, with its outputs", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(400_000);
  const errors = consoleErrors(page);
  const { clear, at, warm, openSetup, choose, saved, shows } = await floorFor(page, baseURL!, "bangalore", "Popup Mapping Blr");
  try {
    const T = await warm();
    await openSetup();
    await at(`f4-mode-cluster-${CLUSTER}`).check();
    const panel = at(`f4-cluster-panel-${CLUSTER}`);
    await expect(panel).toHaveAttribute("data-panel", "outputs");
    expect(await panel.locator("button[data-value]").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")?.split(":")[0]))).toEqual(["Cluster", "Parameter Operator", "Cluster Operator"]);
    const picks: [ParameterOperator, Operation] = ["mean", "median"];
    await choose(`f4-clu-${CLUSTER}`, T.id);
    await choose(`f4-clupar-${CLUSTER}`, picks[0]);
    await choose(`f4-cluop-${CLUSTER}`, picks[1]);
    await expect(at(`f4-outputs-${CLUSTER}`)).toHaveAttribute("data-state", "ready", { timeout: 90_000 });
    const final = Number(await at(`f4-outputs-final-${CLUSTER}`).getAttribute("data-value"));
    expect(await cut(page, CLUSTER)).toEqual([]);
    await at("pe-save").click();
    await expect(at("pe-panel")).toHaveCount(0, { timeout: 60_000 });
    const popup: ElementPopup = await saved();
    expect(popup.areas[1]).toMatchObject({ cluster: { clusterID: T.id }, operator: { inputs: [], parameter: picks[0], operation: picks[1] } });
    expect(Number.isFinite(final)).toBe(true);
    expect(typeof (await shows())[CLUSTER].value).toBe("number");
    expect(errors).toEqual([]);
  } finally {
    await clear();
  }
});
