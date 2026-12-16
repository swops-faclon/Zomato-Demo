import { expect, test, type Page } from "@playwright/test";
import type { FloorRecord } from "../services/dashboard/floors";

// Every edit panel has a clear Close (X) in its top right corner and stays open until it is closed on purpose: a press
// outside it does nothing, the browser's Back does not take it away, and a panel with unsaved changes asks whether to save
// them, discard them or continue editing. Run on an added floor, the 5th floor and the locations page, with a real session.
// Nothing is recorded: no screenshot and no video.

const sessionCookie = process.env.E2E_SESSION_COOKIE;
const FLOOR_NAME = "Edit Panels Test";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

interface Panel {
  name: string;
  /** Opens the panel and waits until it can be used. */
  open: () => Promise<void>;
  /** Test ids of the panel, of what is around it, and of its X and Cancel. */
  panel: string;
  overlay: string;
  close: string;
  cancel: string;
  /** Changes something, without saving it. */
  change: () => Promise<void>;
  /** What the changed field shows. */
  shown: () => Promise<string>;
}

/** The whole behaviour of one panel's Close, with nothing saved. */
async function checkPanel(page: Page, p: Panel) {
  await test.step(p.name, async () => {
    const at = (id: string) => page.getByTestId(id);
    const panel = at(p.panel);
    const question = at("unsaved-question");
    /** Presses beside the panel, in two corners of the window, and drags out of it. */
    const pressOutside = async () => {
      const size = page.viewportSize()!;
      for (const [x, y] of [[4, 4], [size.width - 4, size.height - 4]]) {
        expect(await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.getAttribute("data-testid"), [x, y]), `${p.name}: what is at ${x}, ${y}`).toBe(p.overlay);
        await page.mouse.click(x, y);
        await page.mouse.dblclick(x, y);
      }
      await expect(panel).toBeVisible();
      await expect(question).toHaveCount(0);
    };

    await p.open();
    // The X: in the top right corner, large enough, and named.
    const close = at(p.close);
    await expect(close).toBeVisible();
    await expect(close).toHaveAccessibleName("Close");
    const [box, x] = [(await panel.boundingBox())!, (await close.boundingBox())!];
    expect([Math.round(x.width), Math.round(x.height)], `${p.name}: size of the X`).toEqual([32, 32]);
    expect(box.x + box.width - (x.x + x.width), `${p.name}: the X from the right edge`).toBeLessThanOrEqual(24);
    expect(x.y - box.y, `${p.name}: the X from the top edge`).toBeLessThanOrEqual(34);
    expect(await close.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), `${p.name}: nothing covers the X`).toBe(true);

    // Nothing is changed: a press outside does nothing, and the X closes at once.
    await pressOutside();
    await close.click();
    await expect(panel).toHaveCount(0);
    await expect(question).toHaveCount(0);

    // Something is changed: it stays through a press outside, and the X asks.
    await p.open();
    const before = await p.shown();
    await p.change();
    const after = await p.shown();
    expect(after, `${p.name}: the change shows`).not.toBe(before);
    await pressOutside();
    expect(await p.shown()).toBe(after);
    await close.click();
    await expect(question).toBeVisible();
    await expect(question.getByRole("button")).toHaveText(["Continue editing", "Discard changes", "Save changes"]);
    await expect(at("unsaved-continue")).toBeFocused();
    // A press beside the question answers nothing.
    await page.mouse.click(4, 4);
    await expect(question).toBeVisible();
    await at("unsaved-continue").click();
    await expect(question).toHaveCount(0);
    expect(await p.shown(), `${p.name}: continue editing keeps the change`).toBe(after);
    // Cancel and Escape ask too; Escape in the question is "Continue editing".
    await at(p.cancel).click();
    await expect(question).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(question).toBeVisible();
    expect(await p.shown()).toBe(after);
    // Discard: closed, and the panel opens as it was.
    await at("unsaved-discard").click();
    await expect(panel).toHaveCount(0);
    await p.open();
    expect(await p.shown(), `${p.name}: discarded`).toBe(before);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
  });
}

test("every edit panel: Close (X) at the top right, no closing by a press outside, and a question before changes are lost", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(600_000);
  page.setDefaultTimeout(45_000);
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const at = (id: string) => page.getByTestId(id);
  const json = async <T,>(url: string) => {
    const res = await page.request.get(url);
    expect(res.ok(), `${url}: ${res.status()}`).toBe(true);
    return (await res.json()).data as T;
  };
  const floors = async () => (await json<{ floors: FloorRecord[] }>("/api/floors")).floors;
  for (const f of (await floors()).filter((f) => f.name.startsWith(FLOOR_NAME))) expect((await page.request.delete(`/api/floors/${f.id}`)).ok()).toBe(true);
  const used = new Set([4, 5, ...(await floors()).map((f) => f.number)]);
  const number = Array.from({ length: 40 }, (_, i) => i + 6).find((n) => !used.has(n))!;
  const added = await page.request.post("/api/floors", { multipart: { name: FLOOR_NAME, number: String(number), image: { name: "plan.png", mimeType: "image/png", buffer: PNG } } });
  expect(added.ok()).toBe(true);
  const floor = ((await added.json()).data as { floor: FloorRecord }).floor;
  const api = `/api/floors/${floor.id}`;
  const root = at("dashboard-floor4");
  /** What is saved for a floor: nothing of it may change before a Save. */
  const saved = async () => JSON.stringify([await json(`${api}/layout`), await json(`${api}/mapping`), await json(`${api}/elements`), await json(`/api/floor-settings/${floor.id}`), await json("/api/floor5/layout"), await json("/api/floor5/mapping"), await json("/api/floor-settings/5"), await floors()]);
  try {
    expect((await page.request.post(`${api}/template`)).ok()).toBe(true);
    // A pop-up with one area, whose icon selector is checked below.
    const layout = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="360"><rect width="900" height="360" fill="#FFFFFF"/></svg>');
    expect((await page.request.post(`${api}/element-popup?element=kpi-consumption`, { multipart: { file: { name: "layout.svg", mimeType: "image/svg+xml", buffer: layout } }, timeout: 180_000 })).ok()).toBe(true);
    expect((await page.request.put(`${api}/element-popup`, { data: { element: "kpi-consumption", areas: [{ id: "pa0000000001", label: "Supply", box: { x: 20, y: 20, w: 260, h: 120 }, operator: null }] } })).ok()).toBe(true);
    const start = await saved();

    /** A panel with a text field that is changed. */
    const typed = (field: string, text: string) => ({ change: () => at(field).first().fill(text), shown: () => at(field).first().inputValue() });
    const opened = (button: string, panel: string) => async () => {
      await at(button).click();
      await expect(at(panel)).toBeVisible();
    };
    /** A list with a search: another choice is picked. */
    const picked = (list: string) => ({
      change: async () => {
        // A list closes when the table behind it scrolls: the row is brought into view first.
        await at(list).scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);
        await at(list).click();
        await page.getByRole("listbox").locator('button[role="option"][data-value][aria-selected="false"]').last().click();
      },
      shown: async () => (await at(list).getAttribute("data-value")) ?? "",
    });
    const ids = (base: string) => ({ overlay: `${base}-overlay`, close: `${base}-close`, cancel: `${base}-cancel` });

    // An added floor: its layout, its plan with the window of its picture, its mapping with the windows over it.
    await page.goto(`/gurgaon?floor=${floor.id}`);
    await expect(root).toHaveAttribute("data-floor", String(number), { timeout: 60_000 });
    await expect(root).toHaveAttribute("data-loading", "false", { timeout: 120_000 });
    await checkPanel(page, { name: "EDIT LAYOUT", open: opened("f4-layout", "f4-layout-panel"), panel: "f4-layout-panel", ...ids("f4-layout"), ...typed("f4-layout-name-energyRows-0", "Another name") });
    await checkPanel(page, { name: "EDIT FLOOR LAYOUT", open: opened("f4-plan-edit", "f4-plan-panel"), panel: "f4-plan-panel", ...ids("f4-plan"), ...typed("f4-plan-name-0", "Another zone") });
    await checkPanel(page, { name: "Global Time Picker", open: opened("time-settings", "time-settings-panel"), panel: "time-settings-panel", ...ids("time-settings"), change: async () => void (await at("time-settings-default").selectOption("previousMonth")), shown: () => at("time-settings-default").inputValue() });
    await checkPanel(page, { name: "Floor settings", open: opened("floor-settings", "floor-settings-panel"), panel: "floor-settings-panel", ...ids("floor-settings"), ...typed("floor-settings-name", "Another floor") });
    await checkPanel(page, { name: "Add New Floor", open: opened("floor-add", "floor-add-panel"), panel: "floor-add-panel", ...ids("floor-add"), ...typed("floor-add-name", "A new floor") });

    const openEdit = async () => {
      await at("f4-edit").click();
      await expect(at("f4-edit-panel")).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
      await at("f4-edit-tab-mapping").click();
    };
    const row = "zone-zoneA-temperature";
    const toggle = `f4-mode-cluster-${row}`;
    const toggled = { change: () => at(toggle).click(), shown: async () => String(await at(toggle).isChecked()) };
    await checkPanel(page, { name: "EDIT", open: openEdit, panel: "f4-edit-panel", ...ids("f4-edit"), ...toggled });

    // The windows over the EDIT table close alone: the table, and what was changed in it, stays.
    await openEdit();
    await toggled.change();
    const image = { change: () => at("f4-image-file").setInputFiles({ name: "plan.png", mimeType: "image/png", buffer: PNG }), shown: async () => (await at("f4-image-shown").getAttribute("data-new"))! };
    await checkPanel(page, { name: "Layout image", open: opened("f4-image-open", "f4-image-panel"), panel: "f4-image-panel", ...ids("f4-image"), ...image });
    await checkPanel(page, {
      name: "Pop-up readings",
      open: async () => {
        await at("f4-popup-ahu-st1").click();
        await expect(at("f4-popup-form")).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
      },
      panel: "f4-popup-form",
      ...ids("f4-popup-form"),
      ...picked("f4-popup-form-device"),
    });
    // The icon selector stands over Configure Pop-up, which stays open under it.
    await at("f4-element-popup-setup-kpi-consumption").click();
    await checkPanel(page, { name: "Icon", open: opened("pe-icon-pa0000000001", "ip-panel"), panel: "ip-panel", ...ids("ip"), change: () => at("ip-icon-zap").click(), shown: async () => (await at("ip-panel").getAttribute("data-icon")) ?? "" });
    await at("pe-close").click();
    await expect(at("pe-panel")).toHaveCount(0);
    await expect(at("f4-edit-panel")).toBeVisible();
    await expect(at("f4-edit-panel")).toHaveAttribute("data-ready", "true");
    expect(await toggled.shown()).toBe("true");

    // "Save changes" of a row that is not finished: the table stays open and says what is missing.
    await picked("f4-dev-zone-zoneB-temperature").change();
    await at("f4-edit-close").click();
    await at("unsaved-save").click();
    await expect(at("unsaved-question")).toHaveCount(0);
    await expect(at("f4-edit-error")).toBeVisible();
    await expect(at("f4-edit-panel")).toBeVisible();
    await at("f4-edit-close").click();
    await at("unsaved-discard").click();
    await expect(at("f4-edit-panel")).toHaveCount(0);
    expect(await saved(), "nothing is saved without Save").toBe(start);

    // "Save changes" saves with the panel's own Save and closes it.
    await at("f4-layout").click();
    await at("f4-layout-name-energyRows-0").fill("Main Incomer");
    await at("f4-layout-close").click();
    await at("unsaved-save").click();
    await expect(at("f4-layout-panel")).toHaveCount(0, { timeout: 30_000 });
    expect(JSON.stringify(await json(`${api}/layout`))).toContain("Main Incomer");

    // The 5th floor: its mapping, its layout and its plan.
    await page.goto("/gurgaon");
    await expect(at("dashboard")).toHaveAttribute("data-live", "true", { timeout: 60_000 });
    await checkPanel(page, {
      name: "5th floor: EDIT LAYOUT",
      open: async () => {
        await at("f5-layout").click();
        await expect(at("f5-layout-panel")).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
      },
      panel: "f5-layout-panel",
      ...ids("f5-layout"),
      ...typed("f5-layout-name-energyRows-0", "Another name"),
    });
    await checkPanel(page, { name: "5th floor: EDIT FLOOR LAYOUT", open: opened("f5-plan-edit", "f4-plan-panel"), panel: "f4-plan-panel", ...ids("f4-plan"), ...typed("f4-plan-name-0", "Another zone") });
    await checkPanel(page, {
      name: "5th floor: EDIT",
      open: async () => {
        await at("f5-edit").click();
        await expect(at("f5-edit-panel")).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
      },
      panel: "f5-edit-panel",
      ...ids("f5-edit"),
      // Another sensor of the zone's device.
      ...picked("f5-sen-zone-zoneA-temperature"),
    });

    // The locations page: a new location and a location that is there.
    await page.goto("/");
    await expect(at("location-add")).toBeVisible({ timeout: 60_000 });
    await checkPanel(page, { name: "Add location", open: opened("location-add", "location-form"), panel: "location-form", ...ids("location-form"), ...typed("location-form-name", "A new location") });
    await checkPanel(page, { name: "Edit location", open: opened("location-edit-gurgaon", "location-form"), panel: "location-form", ...ids("location-form"), ...typed("location-form-storeys", "12") });
    const refused = /Failed to load resource/;
    expect(errors.filter((e) => !refused.test(e))).toEqual([]);
  } finally {
    await page.request.delete(`/api/floors/${floor.id}`);
  }
});

test("the browser's Back and a reload do not take an open edit panel away", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(240_000);
  page.setDefaultTimeout(45_000);
  await page.setViewportSize({ width: 1780, height: 1000 });
  await page.context().addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
  const at = (id: string) => page.getByTestId(id);
  const back = () => page.evaluate(() => window.history.back());
  // A floor opened from another one, as a person does it: Back would go to the 4th floor.
  await page.goto("/gurgaon?floor=4");
  await expect(at("dashboard-floor4")).toHaveAttribute("data-floor", "4", { timeout: 60_000 });
  await at("floor-tab-5").click();
  await expect(at("f5-layout")).toBeVisible({ timeout: 60_000 });
  const here = page.url();
  await at("f5-layout").click();
  await expect(at("f5-layout-panel")).toHaveAttribute("data-ready", "true", { timeout: 30_000 });

  // Nothing is changed: Back leaves the panel open, with no question.
  await back();
  await page.waitForTimeout(700);
  expect(page.url()).toBe(here);
  await expect(at("f5-layout-panel")).toBeVisible();
  await expect(at("unsaved-question")).toHaveCount(0);

  // Something is changed: Back asks, and the change is still there.
  const name = at("f5-layout-name-energyRows-0");
  await name.click();
  await name.fill("Typed and not saved");
  await back();
  await expect(at("unsaved-question")).toBeVisible();
  expect(page.url()).toBe(here);
  await at("unsaved-continue").click();
  await expect(name).toHaveValue("Typed and not saved");

  // A reload (or closing the tab): the browser asks first. Answered with "stay", everything is as it was.
  const asked = page.waitForEvent("dialog");
  await page.evaluate(() => void setTimeout(() => window.location.reload(), 0));
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await expect(name).toHaveValue("Typed and not saved");

  // Closed on purpose, Back works as before, and the browser asks nothing.
  await at("f5-layout-close").click();
  await at("unsaved-discard").click();
  await expect(at("f5-layout-panel")).toHaveCount(0);
  await back();
  await expect(at("dashboard-floor4")).toHaveAttribute("data-floor", "4", { timeout: 60_000 });
});
