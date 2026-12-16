import { expect, test } from "@playwright/test";
import { designWidgets, itemName, type FloorDesign } from "../services/dashboard/design";
import { OUTPUT_OPERATORS, PARAMETER_OPERATORS, type ClusterOutputs, type ClusterView, type ElementSettingsView, type Operation, type ParameterOperator } from "../services/dashboard/elementConfig";
import type { Floor4Mapping, Floor4Values } from "../services/dashboard/floor4";
import type { FloorRecord } from "../services/dashboard/floors";
import { wholeDesignSvg } from "./fixtures/wholeDesign";

// The calculation panel of Bangalore's floors (EDIT): the rows are the elements of the floor's own design; a cluster of the
// account, its parameters by name, the Parameter Operator and the Cluster Operator, the output of each and the final one.
// Run on floors the test adds, with the account's own clusters and readings. Nothing is
// recorded: no screenshot and no video.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const FLOOR_NAME = "Panel Test";
const OTHER_NAME = "Panel Test Other";

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2;
};
/** The value that comes most often (the lowest of several); null: none comes twice. */
const mode = (v: number[]) => {
  const count = new Map<number, number>();
  for (const x of v) count.set(Number(x.toPrecision(12)), (count.get(Number(x.toPrecision(12))) ?? 0) + 1);
  const top = Math.max(...count.values());
  return top < 2 && v.length > 1 ? null : Math.min(...[...count].filter(([, n]) => n === top).map(([x]) => x));
};
const by: Partial<Record<Operation, (v: number[]) => number | null>> = {
  sum: (v) => v.reduce((a, b) => a + b, 0),
  min: (v) => Math.min(...v),
  max: (v) => Math.max(...v),
  average: (v) => v.reduce((a, b) => a + b, 0) / v.length,
  median,
  mode,
};

test("cluster outputs API: signed out, nothing is read", async ({ request }) => {
  for (const base of ["/api/floor4", "/api/floors/fl0123456789"]) expect((await request.get(`${base}/cluster-outputs?element=x&cluster=5f0000000000000000000000&parameter=mean&operator=max&name=Temperature&period=today`)).status()).toBe(401);
});

test("Bangalore: the panel has the elements of its own design, and works out a cluster's parameters one by one and together", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const { request } = page;
  const json = async <T,>(url: string) => {
    const res = await request.get(url, { timeout: 120_000 });
    expect(res.ok(), `${url}: ${res.status()} ${await res.text()}`).toBe(true);
    return (await res.json()).data as T;
  };
  const floors = async () => (await json<{ floors: FloorRecord[] }>("/api/floors")).floors;
  const clear = async () => {
    for (const f of (await floors()).filter((f) => f.name === FLOOR_NAME || f.name === OTHER_NAME)) expect((await request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  };
  await clear();
  const add = async (name: string, number: string, location?: string) => {
    const res = await request.post("/api/floors", { multipart: { name, number, ...(location ? { location } : {}), image: { name: "whole.svg", mimeType: "image/svg+xml", buffer: wholeDesignSvg() } } });
    expect(res.ok(), await res.text()).toBe(true);
    return (await floors()).find((f) => f.name === name)!;
  };
  const floor = await add(FLOOR_NAME, "3", "bangalore");
  const api = `/api/floors/${floor.id}`;
  try {
    const { design } = await json<{ design: FloorDesign }>(`${api}/design`);
    const elements = designWidgets(design);
    const root = page.getByTestId("dashboard-floor4");
    const edit = page.getByTestId("f4-edit-panel");
    const at = (id: string) => page.getByTestId(id);
    const open = async (path: string) => {
      await page.goto(path);
      await expect(root).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
      await at("f4-edit").click();
      await expect(edit).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
      await at("f4-edit-tab-mapping").click();
    };
    const choose = async (id: string, value: string) => {
      await at(id).click();
      await at(`${id}-list`).locator(`[data-value="${value}"]`).first().click();
    };
    await open(`/bangalore?floor=${floor.id}`);

    // The rows are the elements of this floor's design: each once, by its own name and type, and nothing else.
    // They stand under the headings of their cards, in the order the cards first come, by their names under that heading.
    const headings = [...new Set(elements.map((w) => w.group))];
    const ordered = headings.flatMap((g) => elements.filter((w) => w.group === g));
    expect(await edit.locator("tbody tr[data-group]").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-group")))).toEqual(headings);
    expect(await edit.locator("tbody tr[data-widget]").evaluateAll((rows) => rows.map((r) => [r.getAttribute("data-widget"), r.getAttribute("data-name"), r.querySelector("b")?.textContent, r.getAttribute("data-type")]))).toEqual(ordered.map((w) => [w.id, w.name, w.short, w.type]));
    expect(new Set(elements.map((w) => w.name)).size).toBe(elements.length);
    for (const w of elements) {
      await expect(at(`f4-status-${w.id}`)).toHaveText("Not mapped");
      await expect(at(`f4-global-${w.id}`)).toHaveCount(1);
      await expect(at(`f4-element-popup-toggle-${w.id}`)).toHaveCount(1);
    }

    // The account's clusters: one with several parameters of one unit and consumption, and one of temperatures.
    const { clusters } = await json<{ clusters: { id: string; name: string }[] }>(`${api}/options`);
    const outputs = async (element: string, c: ClusterView, names: string[], parameter: ParameterOperator, operation: Operation, time = "period=yesterday") => json<ClusterOutputs>(`${api}/cluster-outputs?${new URLSearchParams([["element", element], ["cluster", c.id], ["parameter", parameter], ["operator", operation], ...names.map((n) => ["name", n])])}&${time}`);
    const energyCard = elements.find((w) => w.name === "Site Consumption")!.id;
    const tempCard = elements.find((w) => w.name === "Mean Temperature")!.id;
    let meters: ClusterView | null = null;
    let warm: ClusterView | null = null;
    for (const c of clusters) {
      if (meters && warm) break;
      const view = await json<ClusterView>(`${api}/cluster?id=${c.id}`);
      expect(view.parameters.length).toBeGreaterThan(0);
      for (const p of view.parameters) expect(p.name).not.toMatch(/^D\d+$/);
      const read = async (element: string, parameter: ParameterOperator) => (await outputs(element, view, view.parameters.map((p) => p.name), parameter, "max")).each.filter((o) => o.value !== null).length;
      if (!meters && view.parameters.length > 1 && view.devices > 1 && view.units.join() === "kWh" && (await read(energyCard, "consumption")) > 2) meters = view;
      else if (!warm && view.parameters.length === 1 && view.devices > 2 && view.units.join() === "°C" && (await read(tempCard, "mean")) > 2) warm = view;
    }
    expect(meters && warm, "the account has a cluster of meters with several parameters, and one of temperatures").toBeTruthy();
    const [M, T] = [meters!, warm!];

    // Cluster: the cluster, its parameters, the two operators; no device and no sensor is asked for or shown.
    await at(`f4-mode-cluster-${energyCard}`).click();
    const panel = at(`f4-cluster-panel-${energyCard}`);
    await expect(panel).toHaveAttribute("data-panel", "outputs");
    expect(await panel.locator("button[data-value]").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")?.split(":")[0]))).toEqual(["Cluster", "Parameter", "Parameter Operator", "Cluster Operator"]);
    await expect(at(`f4-param-${energyCard}`)).toBeDisabled();
    await choose(`f4-clu-${energyCard}`, M.id);
    await expect(panel).toHaveAttribute("data-cluster-state", "ready", { timeout: 60_000 });
    await expect(panel).not.toContainText(/Device ID|Sensor ID|BMS_|\bD\d+\b/);
    await expect(at(`f4-status-${energyCard}`)).toHaveText("Select a parameter");
    // Its parameters, by name. The user picks one, several or all of them.
    await at(`f4-param-${energyCard}`).click();
    expect(await at(`f4-param-${energyCard}-option`).evaluateAll((all) => all.map((o) => o.getAttribute("data-value")))).toEqual(M.parameters.map((p) => p.name));
    await at(`f4-param-${energyCard}-all`).click();
    await expect(at(`f4-param-${energyCard}`)).toHaveAttribute("data-value", M.parameters.map((p) => p.name).join("|"));
    await at(`f4-param-${energyCard}-option`).first().click();
    const picked = M.parameters.slice(1).map((p) => p.name);
    await expect(at(`f4-param-${energyCard}`)).toHaveAttribute("data-value", picked.join("|"));
    await at(`f4-param-${energyCard}-option`).first().click();
    await page.keyboard.press("Escape");
    await expect(at(`f4-param-${energyCard}-list`)).toHaveCount(0);
    await expect(edit).toBeVisible();
    const names = M.parameters.map((p) => p.name);

    await expect(at(`f4-status-${energyCard}`)).toHaveText("Select a Parameter Operator");
    const listed = async (id: string) => {
      await at(id).click();
      const all = await at(`${id}-list`).locator('[role="option"]').allTextContents();
      await page.keyboard.press("Escape");
      return all;
    };
    expect(await listed(`f4-clupar-${energyCard}`)).toEqual(["Sum", "Mean", "Median", "Mode", "Max", "Min", "Consumption", "First Data Point", "Last Data Point"]);
    expect(await listed(`f4-cluop-${energyCard}`)).toEqual(["Summation", "Minimum", "Maximum", "Mean", "Median", "Mode"]);
    // Meters that count up are not added up reading by reading: the panel says so, and it cannot be saved like this.
    await choose(`f4-clupar-${energyCard}`, "sum");
    await choose(`f4-cluop-${energyCard}`, "sum");
    if (M.counts) {
      await expect(at(`f4-cluster-warning-${energyCard}`)).toContainText("pick Consumption as the Parameter Operator");
      await expect(at(`f4-status-${energyCard}`)).toHaveText("Change the Parameter Operator");
      await at("f4-save").click();
      await expect(at("f4-edit-error")).toContainText("Change the Parameter Operator for: Site Consumption");
    }
    await choose(`f4-clupar-${energyCard}`, "consumption");
    await expect(at(`f4-status-${energyCard}`)).toHaveText("Mapped");

    // The outputs are shown before it is saved: one for each parameter of each device by name, and the final one.
    const box = at(`f4-outputs-${energyCard}`);
    await expect(box).toHaveAttribute("data-state", "ready", { timeout: 90_000 });
    const each = async (id: string) => (await at(`f4-outputs-each-${id}`).locator("li").evaluateAll((all) => all.map((o) => o.getAttribute("data-value")))).filter((v): v is string => !!v).map(Number);
    const final = async (id: string) => Number(await at(`f4-outputs-final-${id}`).getAttribute("data-value"));
    const parts = await each(energyCard);
    expect(parts.length).toBeGreaterThan(2);
    expect(await final(energyCard)).toBeCloseTo(by.sum!(parts)!, 4);
    await expect(box).toContainText("Individual parameter outputs (Consumption)");
    await expect(box).toContainText("Final calculated output (Summation)");
    await expect(box).not.toContainText(/\bD\d+\b/);

    // Temperatures: a cluster with one parameter needs no choice of it. They are not added up.
    await at(`f4-mode-cluster-${tempCard}`).click();
    await choose(`f4-clu-${tempCard}`, T.id);
    await expect(at(`f4-param-${tempCard}`)).toHaveAttribute("data-value", T.parameters[0].name, { timeout: 60_000 });
    await choose(`f4-clupar-${tempCard}`, "mean");
    await choose(`f4-cluop-${tempCard}`, "sum");
    await expect(at(`f4-cluster-warning-${tempCard}`)).toContainText("pick Minimum, Maximum, Mean, Median or Mode");
    await choose(`f4-cluop-${tempCard}`, "median");
    await expect(at(`f4-outputs-${tempCard}`)).toHaveAttribute("data-state", "ready", { timeout: 90_000 });
    expect(await final(tempCard)).toBeCloseTo(median(await each(tempCard)), 6);
    // Its own time period or the page's: the outputs are for the one that counts.
    const own = await at(`f4-global-${tempCard}`).getAttribute("aria-checked");
    if (own === "true") await at(`f4-global-${tempCard}`).click();
    await at(`f4-period-${tempCard}`).selectOption("yesterday");
    await expect(at(`f4-outputs-open-${tempCard}`)).toContainText("Yesterday");
    await expect(at(`f4-outputs-${tempCard}`)).toHaveAttribute("data-state", "ready", { timeout: 90_000 });
    const yesterday = (await at(`f4-outputs-final-${tempCard}`).getAttribute("data-period"))!.split("/").map(Number);
    expect(Math.round((yesterday[1] - yesterday[0]) / 3_600_000)).toBe(24);
    await at(`f4-global-${tempCard}`).click();
    await expect(at(`f4-outputs-open-${tempCard}`)).toContainText("Global Time Picker");
    await at(`f4-global-${tempCard}`).click();
    await expect(at(`f4-outputs-${tempCard}`)).toHaveAttribute("data-state", "ready", { timeout: 90_000 });
    const shownMedian = await final(tempCard);

    // Saved: the cards show the same figures, also after the page is opened again.
    await at("f4-save").click();
    await expect(edit).toHaveCount(0, { timeout: 60_000 });
    const saved = (await json<ElementSettingsView>(`${api}/elements`)).settings;
    expect(saved[energyCard].operator).toEqual({ inputs: [], operation: "sum", parameter: "consumption", parameters: names });
    expect(saved[tempCard].operator).toEqual({ inputs: [], operation: "median", parameter: "mean", parameters: [T.parameters[0].name] });
    const values = async () => {
      const now = Date.now();
      return json<Floor4Values>(`${api}/values?start=${now - 86_400_000}&end=${now}`);
    };
    expect((await values())[tempCard].value).toBeCloseTo(shownMedian, 6);
    await open(`/bangalore?floor=${floor.id}`);
    for (const [card, c, parameter, operation] of [[energyCard, M, "consumption", "sum"], [tempCard, T, "mean", "median"]] as const) {
      await expect(at(`f4-status-${card}`)).toHaveText("Mapped", { timeout: 60_000 });
      await expect(at(`f4-clu-${card}`)).toHaveAttribute("data-value", c.id);
      await expect(at(`f4-clupar-${card}`)).toHaveAttribute("data-value", parameter);
      await expect(at(`f4-cluop-${card}`)).toHaveAttribute("data-value", operation);
      await expect(at(`f4-param-${card}`)).toHaveAttribute("data-value", c.parameters.map((p) => p.name).join("|"));
    }
    await expect(at(`f4-period-${tempCard}`)).toHaveValue("yesterday");
    await expect(at("f4-edit-count")).toContainText(`${elements.length} elements · 2 mapped`);

    // A press outside does not close the panel; a change that is not saved is asked about.
    await page.mouse.click(4, 4);
    await expect(edit).toBeVisible();
    await choose(`f4-cluop-${tempCard}`, "max");
    await at("f4-edit-close").click();
    await expect(at("unsaved-question")).toBeVisible();

    // Every Cluster Operator is made of the individual outputs, for every Parameter Operator the unit allows.
    for (const parameter of PARAMETER_OPERATORS.map((o) => o.id).filter((p) => p !== "sum" && p !== "consumption")) {
      let first: number[] | null = null;
      for (const { id: operation } of OUTPUT_OPERATORS.filter((o) => o.id !== "sum")) {
        const o = await outputs(tempCard, T, [T.parameters[0].name], parameter, operation);
        const known = o.each.flatMap((x) => (x.value === null ? [] : [x.value]));
        first ??= known;
        expect(known, `${parameter}, ${operation}`).toEqual(first);
        const want = by[operation]!(known);
        if (want === null) {
          expect(o.final.value).toBeNull();
          expect(o.final.note).toContain("no mode");
        } else expect(o.final.value, `${parameter}, ${operation}`).toBeCloseTo(want, 6);
        expect(o.unit).toBe("°C");
        // One reading each: it has its own time, inside the period.
        for (const x of o.each) if (["first", "last", "min", "max"].includes(parameter) && x.value !== null) expect(Date.parse(x.time!)).toBeGreaterThanOrEqual(o.period.startTime);
      }
    }
    // Only the picked parameters count.
    const all = await outputs(energyCard, M, names, "consumption", "sum");
    const one = await outputs(energyCard, M, [names[0]], "consumption", "sum");
    expect(new Set(one.each.map((o) => o.parameter))).toEqual(new Set([names[0]]));
    expect(one.each.length).toBe(all.each.filter((o) => o.parameter === names[0]).length);
    // What is not an operator, a parameter or an element of this floor is refused; a parameter the cluster does not have has no figure.
    const bad = async (q: string) => (await request.get(`${api}/cluster-outputs?${q}`)).status();
    expect(await bad(`element=${energyCard}&cluster=${M.id}&parameter=D67&operator=sum&name=x&period=today`)).toBe(400);
    expect(await bad(`element=${energyCard}&cluster=${M.id}&parameter=mean&operator=instant&name=x&period=today`)).toBe(400);
    expect(await bad(`element=${energyCard}&cluster=${M.id}&parameter=mean&operator=max&period=today`)).toBe(400);
    expect(await bad(`element=nothing&cluster=${M.id}&parameter=mean&operator=max&name=x&period=today`)).toBe(404);
    expect(await bad(`element=${energyCard}&cluster=5f0000000000000000000000&parameter=mean&operator=max&name=x&period=today`)).toBe(404);
    expect((await outputs(energyCard, M, ["No such parameter"], "mean", "max")).final).toMatchObject({ value: null });

    // The chart of an element follows its operators.
    const now = Date.now();
    const trend = await json<{ points: { values: Record<string, number | null> }[] }>(`${api}/trend?ids=${tempCard}&start=${now - 86_400_000}&end=${now}`);
    expect(trend.points.some((p) => p.values[tempCard] !== null)).toBe(true);

    // An element renamed in the design keeps its mapping, and one taken away takes only its own with it.
    const mapped = await json<Floor4Mapping>(`${api}/mapping`);
    expect(Object.keys(mapped).sort()).toEqual([energyCard, tempCard].sort());
    const edited = (drop: string, rename: string) => ({
      sections: design.sections.filter((s) => !s.items.some((i) => i.id === drop)).map((s) => ({ id: s.id, title: s.items.some((i) => i.id === rename) ? "Hall Temperature" : s.title, kind: s.kind, items: s.items.map((i) => ({ id: i.id, label: i.id === rename ? "Hall Temperature" : i.label })) })),
      areas: design.areas.map((a) => ({ id: a.id, name: a.name })),
    });
    const changed = await request.put(`${api}/design`, { data: edited(energyCard, tempCard) });
    expect(changed.ok(), await changed.text()).toBe(true);
    expect(await json<Floor4Mapping>(`${api}/mapping`)).toEqual({ [tempCard]: mapped[tempCard] });
    const after = (await json<{ design: FloorDesign }>(`${api}/design`)).design;
    expect(designWidgets(after).find((w) => w.id === tempCard)?.name).toContain("Hall Temperature");
    expect(after.sections.flatMap((s) => s.items).some((i) => i.id === energyCard)).toBe(false);
    expect(after.sections.flatMap((s) => s.items).filter((i) => !itemName(i))).toEqual([]);
    expect((await values())[tempCard].value).toBeCloseTo(shownMedian, 6);

    // A floor of another location has the panel it had: no parameter to pick, and its own Cluster Operators.
    const other = await add(OTHER_NAME, "8");
    await open(`/gurgaon?floor=${other.id}`);
    const card = (await edit.locator("tbody tr[data-widget]").first().getAttribute("data-widget"))!;
    await at(`f4-mode-cluster-${card}`).click();
    await expect(at(`f4-param-${card}`)).toHaveCount(0);
    await choose(`f4-clu-${card}`, T.id);
    await expect(at(`f4-cluster-panel-${card}`)).toHaveAttribute("data-cluster-state", "ready", { timeout: 60_000 });
    expect(await listed(`f4-cluop-${card}`)).toEqual(["Summation", "Minimum", "Maximum", "Mean", "Median"]);
    expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
  } finally {
    await clear();
  }
});
