import { expect, type Page } from "@playwright/test";
import type { ClusterOutputs, ClusterView, ElementSettingsView, PopupArea } from "../services/dashboard/elementConfig";
import type { Floor4Value } from "../services/dashboard/floor4";
import type { FloorRecord } from "../services/dashboard/floors";
import { presetPeriod } from "../services/dashboard/period";

// An added floor with a pop-up of four areas, for the tests of Configure Pop-up.

export const sessionCookie = process.env.E2E_SESSION_COOKIE;
export const TEMP = { devID: "BMSINT_H6", sensor: "TEMP" };
export const ELEMENT = "kpi-consumption";
export const svg = (w: number, h: number, color: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${color}"/></svg>`);
export const file = (name: string, buffer: Buffer) => ({ name, mimeType: "image/svg+xml", buffer });
export const AREAS: PopupArea[] = [
  { id: "pa0000000001", label: "Direct area", box: { x: 20, y: 20, w: 260, h: 120 }, operator: { operation: "instant", inputs: [TEMP] } },
  { id: "pa0000000002", label: "Cluster area", box: { x: 320, y: 20, w: 260, h: 120 }, operator: null },
  { id: "pa0000000003", label: "Image area", box: { x: 620, y: 20, w: 260, h: 120 }, operator: null },
  { id: "pa0000000004", label: "Empty area", box: { x: 20, y: 200, w: 260, h: 120 }, operator: null },
];
export const [DIRECT, CLUSTER, IMAGE, EMPTY] = AREAS.map((a) => a.id);

export async function floorFor(page: Page, baseURL: string, location: string, name: string) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL, httpOnly: true }]);
  const json = async <T,>(url: string) => {
    // (An idle connection that the server closes as it is used again is tried once more.)
    const res = await page.request.get(url, { timeout: 120_000, maxRetries: 2 });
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
export const consoleErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
};
/** Opens the pop-up on the floor's page, with its figures read. */
export async function openPopup(page: Page, url: string) {
  // (Which pop-up a press opens is read by a request of its own.)
  const settings = page.waitForResponse((r) => /\/elements$/.test(new URL(r.url()).pathname) && r.ok(), { timeout: 120_000 });
  await page.goto(url);
  await (await settings).finished();
  await expect(page.getByTestId("dashboard-floor4")).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
  await page.getByTestId(ELEMENT).click();
  await expect(page.getByTestId("element-popup")).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
}
