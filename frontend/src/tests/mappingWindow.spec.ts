import { expect, test, type Page } from "@playwright/test";
import type { FloorRecord } from "../services/dashboard/floors";
import { wholeDesignSvg } from "./fixtures/wholeDesign";

// The one layout of the Edit data mapping window on the floors of every location: the same window, columns, headings and
// footer; a Direct element on one line; nothing cut or drawn over something else. Positions are measured in the page.
// Nothing is recorded: no screenshot and no video.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const NAME = "Mapping Window Test";

/** What the window of a floor looks like, measured. */
const measure = (page: Page, base: "f4-edit" | "f5-edit") =>
  page.getByTestId(`${base}-panel`).evaluate((panel, base) => {
    const box = (el: Element) => el.getBoundingClientRect();
    const part = (id: string) => panel.querySelector(`[data-testid="${base}-${id}"]`)!;
    const p = box(panel);
    const scroll = panel.querySelector("table")!.parentElement!;
    const rows = [...panel.querySelectorAll("tbody tr[data-widget], tbody tr[data-unit]")];
    const footer = box(panel.querySelector("footer")!);
    const close = box(part("close"));
    const title = getComputedStyle(panel.querySelector("h2")!);
    const tab = getComputedStyle(panel.querySelector('[role="tab"][aria-selected="true"]')!);
    // Texts wider than their box, with the boxes that are allowed to shorten theirs (a picked name) left out.
    const cut = [...panel.querySelectorAll("th, td, b, small, label, [role=radiogroup] label, button:not([aria-haspopup=listbox])")].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline").map((el) => `${el.tagName} ${el.textContent?.slice(0, 40)}`);
    const heads = [...panel.querySelectorAll("thead th")].map((th) => th.textContent);
    return {
      look: { width: Math.round(p.width), radius: getComputedStyle(panel).borderRadius, title: [title.fontSize, title.fontWeight, title.color], tab: [tab.color, tab.borderBottomColor], headings: [...new Set([...panel.querySelectorAll("tbody tr[data-group] th")].map((th) => `${getComputedStyle(th.parentElement!).backgroundColor} ${getComputedStyle(th).fontSize}`))], close: [Math.round(p.right - close.right), Math.round(close.top - p.top)], save: getComputedStyle(panel.querySelector("footer button:last-of-type")!).backgroundColor },
      heads,
      cut,
      wide: scroll.scrollWidth - scroll.clientWidth,
      /** Whole rows between the column names and the footer. */
      whole: rows.filter((r) => box(r).bottom <= footer.top + 0.5).length,
      heights: rows.map((r) => Math.round(box(r).height)),
    };
  }, base);

test("Edit data mapping: one layout on the floors of every location", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(420_000);
  page.setDefaultTimeout(30_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  // The window of the chosen design: 1180 px wide and 916 px high.
  await page.setViewportSize({ width: 1212, height: 948 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const at = (id: string) => page.getByTestId(id);
  const floors = async () => ((await (await page.request.get("/api/floors")).json()).data as { floors: FloorRecord[] }).floors;
  const clear = async () => {
    for (const f of (await floors()).filter((f) => f.name.startsWith(NAME))) expect((await page.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  };
  await clear();
  const add = async (location: string, number: string) => {
    const res = await page.request.post("/api/floors", { multipart: { name: `${NAME} ${location}`, number, location, image: { name: "whole.svg", mimeType: "image/svg+xml", buffer: wholeDesignSvg() } } });
    expect(res.ok(), await res.text()).toBe(true);
    return (await floors()).find((f) => f.name === `${NAME} ${location}`)!.id;
  };
  const open = async (path: string, base: "f4-edit" | "f5-edit") => {
    // (The 5th floor reads all its meters before it is drawn: IOsense can take its time.)
    await page.goto(path, { timeout: 120_000 });
    await expect(at(base)).toBeVisible({ timeout: 90_000 });
    await at(base).click();
    await expect(at(`${base}-panel`)).toHaveAttribute("data-ready", "true", { timeout: 90_000 });
    if (base === "f4-edit") await at("f4-edit-tab-mapping").click();
    await expect(at(`${base}-tab-mapping`)).toHaveAttribute("aria-selected", "true");
  };
  try {
    const places = [
      { path: "/gurgaon?floor=4", base: "f4-edit" as const },
      { path: `/gurgaon?floor=${await add("gurgaon", "7")}`, base: "f4-edit" as const },
      { path: `/mumbai?floor=${await add("mumbai", "1")}`, base: "f4-edit" as const },
      { path: `/bangalore?floor=${await add("bangalore", "3")}`, base: "f4-edit" as const },
      { path: "/gurgaon", base: "f5-edit" as const },
    ];
    const seen = [];
    for (const p of places) {
      await open(p.path, p.base);
      if (p.base === "f4-edit") await expect(at("f4-edit-panel").locator("tbody [role=switch]")).toHaveCount(2 * Number(await at("f4-edit-panel").getAttribute("data-rows")));
      const m = await measure(page, p.base);
      seen.push({ ...p, ...m });
      expect(m.cut, `${p.path}: no text is cut`).toEqual([]);
      expect(m.wide, `${p.path}: no scroll to the side`).toBe(0);
      if (p.base === "f4-edit") {
        // The field names are in the head, once for the whole table.
        expect(m.heads, p.path).toEqual(["Element", "Cluster / Image Mapping", "Device IDSensor IDParameter", "Connect to Global Time Picker", "Configure Pop-up", "Status"]);
        await expect(at("f4-edit-panel").getByText("Device ID", { exact: true })).toHaveCount(1);
        await expect(at("f4-edit-panel").getByText("Connect to Global Time Picker", { exact: true })).toHaveCount(1);
      }
      await at(`${p.base}-close`).click();
      await expect(at(`${p.base}-panel`)).toHaveCount(0);
    }
    for (const s of seen) expect(s.look, `${s.path} has the same window`).toEqual(seen[0].look);
    console.log(seen.map((s) => `${s.path.replace(/fl[0-9a-f]{10}/, "added")}: ${s.whole} whole rows of ${s.heights.length}, heights ${Math.min(...s.heights)} to ${Math.max(...s.heights)}`).join("\n"));
    // A design's elements are one line each: at least 14 whole rows in this window (there were 7).
    for (const s of seen.slice(1, 4)) {
      expect(Math.max(...s.heights.slice(0, s.whole)), s.path).toBeLessThanOrEqual(48);
      expect(s.whole, s.path).toBeGreaterThanOrEqual(14);
    }

    // The head's names stand over their boxes, and the switches under theirs.
    await open(places[3].path, "f4-edit");
    const row = at("f4-edit-panel").locator("tbody tr[data-widget]").first();
    const id = (await row.getAttribute("data-widget"))!;
    const left = async (l: ReturnType<typeof at>) => Math.round((await l.boundingBox())!.x);
    const head = (name: string) => at("f4-edit-panel").locator("thead").getByText(name, { exact: true });
    for (const [name, box] of [["Device ID", `f4-dev-${id}`], ["Sensor ID", `f4-sen-${id}`], ["Parameter", `f4-par-${id}`]]) expect(Math.abs((await left(head(name))) - (await left(at(box)))), name).toBeLessThanOrEqual(1);

    // Everything of a Direct row stands on one line.
    const middle = async (l: ReturnType<typeof at>) => { const b = (await l.boundingBox())!; return b.y + b.height / 2; };
    const line = await middle(at(`f4-dev-${id}`));
    // (The name and the ID under it are taken together.)
    expect(Math.abs(((await middle(row.locator("b"))) + (await middle(row.locator("small").first()))) / 2 - line)).toBeLessThanOrEqual(2);
    for (const part of [`f4-mode-${id}`, `f4-global-${id}`, `f4-element-popup-toggle-${id}`, `f4-status-${id}`]) expect(Math.abs((await middle(at(part))) - line), part).toBeLessThanOrEqual(1.5);

    // The sizes are those of the chosen design, and the same on every screen: the dashboard's own spaces grow with the screen.
    const sizes = () => at("f4-edit-panel").evaluate((panel) => {
      const p = panel.getBoundingClientRect();
      const r = panel.querySelector("tbody tr[data-widget]")!;
      const x = (el: Element) => Math.round(el.getBoundingClientRect().x - p.x);
      return { columns: [r.querySelector("b")!, r.querySelector("[role=radiogroup]")!, r.querySelector("[aria-haspopup=listbox]")!, ...r.querySelectorAll("[role=switch]"), r.querySelector("[data-tone]")!].map(x), width: Math.round(p.width), row: Math.round(r.getBoundingClientRect().height), title: Math.round(panel.querySelector("h2")!.getBoundingClientRect().y - p.y), save: Math.round(panel.querySelector("footer button:last-of-type")!.getBoundingClientRect().height) };
    });
    const chosen = { columns: [24, 234, 412, 844, 962, 1052], width: 1180, row: 42, title: 16, save: 34 };
    for (const [width, height] of [[1280, 800], [1920, 1080], [2560, 1440], [1212, 948]]) {
      await page.setViewportSize({ width, height });
      expect(await sizes(), `${width} x ${height}`).toEqual(chosen);
    }

    // The keyboard: one stop for the row's choice, and the arrow keys change it. The other rows do not move sideways.
    const before = await left(at(`f4-mode-${id}`));
    await at(`f4-mode-direct-${id}`).focus();
    await page.keyboard.press("ArrowRight");
    await expect(at(`f4-mode-cluster-${id}`)).toBeChecked();
    await expect(row).toHaveAttribute("data-mode", "cluster");
    await expect(at(`f4-cluster-panel-${id}`)).toBeVisible();
    expect((await measure(page, "f4-edit")).cut, "Cluster").toEqual([]);
    await page.keyboard.press("ArrowRight");
    await expect(row).toHaveAttribute("data-mode", "image");
    await at(`f4-condition-add-${id}`).click();
    expect((await measure(page, "f4-edit")).cut, "Image").toEqual([]);
    // The conditions are drawn from the second column to the end of the row.
    expect(Math.abs((await left(at(`f4-image-panel-${id}`))) - before)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Tab");
    await at(`f4-mode-direct-${id}`).click();
    await expect(at(`f4-image-panel-${id}`)).toHaveCount(0);
    expect(await left(at(`f4-mode-${id}`))).toBe(before);

    // An element with its own time period: the period is under the switch, in its column.
    const timed = at("f4-edit-panel").locator('tbody tr[data-global="true"]').first();
    const timedId = (await timed.getAttribute("data-widget"))!;
    await at(`f4-global-${timedId}`).click();
    await at(`f4-period-${timedId}`).selectOption("previous12Months");
    expect(Math.abs((await left(at(`f4-period-${timedId}`))) - (await left(at(`f4-global-${timedId}`))))).toBeLessThanOrEqual(1);
    const [own, next] = [(await at(`f4-period-${timedId}`).boundingBox())!, (await at(`f4-element-popup-toggle-${timedId}`).boundingBox())!];
    expect(own.x + own.width, "the period stays in its column").toBeLessThan(next.x);
    expect((await measure(page, "f4-edit")).cut, "own time period").toEqual([]);

    // A search keeps the headings of what it finds, and only those. The heading's own word finds its rows too.
    const rowsOf = at("f4-edit-panel").locator("tbody tr[data-widget]");
    const all = await rowsOf.count();
    await at("f4-edit-filter").fill("no such element");
    await expect(at("f4-edit-panel").locator("tbody")).toHaveText("No element of the layout matches the search.");
    await at("f4-edit-filter").fill("zones");
    await expect(at("f4-edit-panel").locator("tbody tr[data-group]")).toHaveText(/^Zones/);
    const zones = await rowsOf.evaluateAll((rows) => rows.map((r) => r.getAttribute("data-name")));
    expect(zones.length).toBeGreaterThan(0);
    expect(zones.every((n) => / · (Temperature|Humidity)$/.test(n!))).toBe(true);
    await at("f4-edit-filter").fill("");
    await expect(rowsOf).toHaveCount(all);

    // A narrow screen: the window fits it, and the table scrolls to the side inside it.
    await page.setViewportSize({ width: 900, height: 700 });
    const small = (await at("f4-edit-panel").boundingBox())!;
    expect(small.x).toBeGreaterThanOrEqual(0);
    expect(small.x + small.width).toBeLessThanOrEqual(900);
    expect((await measure(page, "f4-edit")).wide).toBeGreaterThan(0);
    await expect(at("f4-save")).toBeInViewport({ ratio: 1 });
    await expect(at("f4-edit-close")).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 1212, height: 948 });
    await at("f4-edit-close").click();
    // The condition that was begun is a change: it is asked what to do with it, and nothing of it is saved.
    await at("unsaved-discard").click();
    await expect(at("f4-edit-panel")).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await clear();
  }
});
