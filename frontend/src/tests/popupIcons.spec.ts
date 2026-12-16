import { expect, test, type Locator } from "@playwright/test";
import { cleanIcon, findIcons, ICON_CATEGORIES, ICON_NAMES, NO_ICON } from "../services/dashboard/areaIcon";
import type { PopupArea } from "../services/dashboard/elementConfig";
import { AREAS, CLUSTER, consoleErrors, DIRECT, ELEMENT, EMPTY, file, floorFor, IMAGE, openPopup, sessionCookie, svg, TEMP } from "./popupFloor";

// The Icon of each card of a pop-up: the selector, its settings, and that an icon is the card's own and changes nothing of
// its data. Run on added floors of the three locations. Nothing is recorded: no screenshot and no video.

/** The names that were asked for, by category. */
const ASKED = {
  energy: "zap battery battery-charging plug power power-off activity gauge chart-line chart-column utility-pole cable circuit-board lightbulb sun solar-panel waves signal radio-tower server",
  hvac: "fan wind thermometer thermometer-sun thermometer-snowflake snowflake air-vent heater ventilation cloud gauge airflow house building factory rotate-cw refresh-cw",
  temperature: "thermometer thermometer-sun thermometer-snowflake droplets droplet cloud-drizzle cloud-rain cloud-fog waves gauge activity",
  equipment: "cog settings settings-2 wrench hammer fan factory construction drill box package workflow component monitor server database cpu hard-drive",
  water: "droplet droplets waves water glass-water pipette shower-head gauge activity move-down move-up arrow-down-up fuel",
  air: "wind cloud cloud-sun cloud-fog leaf tree sun moon thermometer droplets gauge biohazard scan radio",
  ups: "battery battery-charging battery-full battery-medium battery-low power plug zap shield-check shield-alert activity server power-off",
  security: "shield shield-check shield-alert lock unlock key camera cctv eye siren bell alert-triangle alert-circle octagon-alert fire-extinguisher flame door-open door-closed",
  monitoring: "layout-dashboard chart-line chart-column chart-pie activity gauge monitor monitor-check database list clipboard-list file-chart-line calendar clock history search info circle-help",
  status: "check-circle circle-check circle-x x-circle alert-circle alert-triangle circle-alert pause play power toggle-left toggle-right circle-dot clock refresh-cw loader-circle ban settings",
  building: "building building-2 house factory warehouse map-pin map navigation door-open door-closed stairs elevator panels-top-left layers columns",
  general: "user users calendar clock bell mail phone file-text download upload pencil trash-2 plus minus search filter menu more-horizontal more-vertical maximize minimize",
} as const;

test("the icon library: every icon asked for is found in its category, and only whole settings are kept", () => {
  expect(ICON_CATEGORIES.map((c) => c.id)).toEqual(Object.keys(ASKED));
  for (const [category, names] of Object.entries(ASKED)) for (const n of names.split(" ")) expect(findIcons(n, category as keyof typeof ASKED), `${category}: ${n}`).not.toEqual([]);
  expect(findIcons("thermo", "")).toEqual(["thermometer", "thermometer-sun", "thermometer-snowflake"]);
  expect(findIcons("humidity", "")).toContain("droplets");
  expect(findIcons("BATTERY charging", "")).toEqual(["battery-charging"]);
  expect(findIcons("nothing like this", "")).toEqual([]);
  expect(findIcons("", "")).toEqual(ICON_NAMES);

  const look = { iconSize: "md", iconColor: "default", iconBackground: "transparent", iconPosition: "before-title", iconEnabled: true };
  expect(cleanIcon({ icon: "zap" })).toEqual({ icon: "zap", ...look });
  expect(cleanIcon({ icon: "zap", iconColor: "#a1b2c3", iconBackground: "#ffffff", iconSize: 33 })).toEqual({ icon: "zap", ...look, iconColor: "#A1B2C3", iconBackground: "#FFFFFF", iconSize: 33 });
  // Without an icon there is nothing to keep, whatever else is sent.
  expect(cleanIcon({ iconSize: "xl", iconColor: "red" })).toEqual({});
  expect(cleanIcon(NO_ICON)).toEqual({});
  for (const bad of [{ icon: "no-such-icon" }, { icon: "constructor" }, { icon: 5 }, { icon: "zap", iconSize: 7 }, { icon: "zap", iconSize: 97 }, { icon: "zap", iconSize: 20.5 }, { icon: "zap", iconSize: "huge" }, { icon: "zap", iconColor: "url(x)" }, { icon: "zap", iconBackground: "red" }, { icon: "zap", iconPosition: "below" }, { icon: "zap", iconEnabled: "yes" }]) expect(cleanIcon(bad), JSON.stringify(bad)).toBeNull();
});

const centre = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, left: b.x, right: b.x + b.width, top: b.y, bottom: b.y + b.height };
};

test("the Icon of a pop-up's card: picked, seen before it is applied, saved for that card only, changed and taken away", async ({ page, baseURL, browser }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(400_000);
  const errors = consoleErrors(page);
  const { api, floor, clear, put, at, openSetup, saved } = await floorFor(page, baseURL!, "gurgaon", "Popup Icon Test");
  try {
    // What cannot be drawn is refused, with the card's name, and nothing is kept of it.
    for (const bad of [{ icon: "no-such-icon" }, { icon: "zap", iconSize: 500 }, { icon: "zap", iconColor: "red;background:url(x)" }, { icon: "zap", iconPosition: "below" }]) {
      const res = await put(AREAS.map((a) => (a.id === EMPTY ? { ...a, ...bad } : a)));
      expect(res.status()).toBe(400);
      expect(await res.text()).toContain("Empty area: the icon could not be used");
    }
    const picture = ((await (await page.request.post(`${api}/element-image?element=${ELEMENT}`, { multipart: { file: file("x.svg", svg(200, 100, "#00A251")) } })).json()).data as { file: string }).file;
    const base: PopupArea[] = AREAS.map((a) => (a.id === IMAGE ? { ...a, image: { image: picture, conditions: [] } } : a));
    expect((await put(base)).ok()).toBe(true);
    expect((await saved()).areas).toEqual(base);

    await openSetup();
    const heights = () => page.locator('[data-testid^="pe-area-"]').evaluateAll((all) => all.map((c) => Math.round(c.getBoundingClientRect().height)));
    const before = await heights();
    for (const a of AREAS) await expect(at(`pe-icon-${a.id}`)).toHaveAttribute("data-icon", "");

    // The selector of the first card: no icon yet, so there is nothing to set.
    await at(`pe-icon-${DIRECT}`).click();
    await expect(at("ip-panel")).toBeVisible();
    await expect(at("ip-search")).toBeFocused();
    await expect(at("ip-grid")).toHaveAttribute("data-count", String(ICON_NAMES.length));
    await expect(at("ip-size-md")).toBeDisabled();
    await expect(at("ip-card-icon")).toHaveCount(0);
    // Every icon is drawn: none is an empty place.
    expect(await at("ip-grid").locator("label").evaluateAll((all) => all.filter((l) => !l.querySelector("svg")?.children.length || !l.textContent).length)).toBe(0);
    // Categories and the search, alone and together.
    await at("ip-category-hvac").click();
    await expect(at("ip-grid")).toHaveAttribute("data-count", String(ICON_CATEGORIES[1].icons.length));
    await at("ip-search").fill("ventilation");
    await expect(at("ip-icon-wind-arrow-up")).toBeVisible();
    await at("ip-search").fill("qqq");
    await expect(at("ip-none")).toBeVisible();
    await at("ip-search").fill("thermo");
    await expect(at("ip-grid")).toHaveAttribute("data-count", "3");
    // One press picks; it is marked, and seen on the card.
    await at("ip-icon-thermometer").click();
    await expect(at("ip-grid").locator("[data-picked=true]")).toHaveCount(1);
    await expect(at("ip-card-icon")).toHaveAttribute("data-icon", "thermometer");
    await at("ip-size-lg").click();
    await at("ip-color-red").click();
    await at("ip-background-card").click();
    await at("ip-position").selectOption("left-of-value");
    await expect(at("ip-card-icon")).toHaveAttribute("data-background", "card");
    expect(await at("ip-card-icon").evaluate((e) => getComputedStyle(e).color)).toBe("rgb(217, 45, 32)");
    expect(await at("ip-card-icon").locator("svg").getAttribute("stroke-width")).toBe("2");
    const seen = await at("ip-card-icon").getAttribute("data-px");

    // A press outside does nothing; Escape asks, as something was changed, and does not close Configure Pop-up.
    await page.mouse.click(4, 4);
    await expect(at("ip-panel")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(at("unsaved-question")).toBeVisible();
    await at("unsaved-continue").click();
    await at("ip-apply").click();
    await expect(at("ip-panel")).toHaveCount(0);
    await expect(at("pe-panel")).toBeVisible();
    await expect(at(`pe-icon-${DIRECT}`)).toHaveAttribute("data-icon", "thermometer");
    for (const id of [CLUSTER, IMAGE, EMPTY]) await expect(at(`pe-icon-${id}`)).toHaveAttribute("data-icon", "");
    expect(await heights()).toEqual(before);

    // Cancel, with the changes discarded: nothing is changed.
    await at(`pe-icon-${EMPTY}`).click();
    await at("ip-icon-zap").click();
    await at("ip-cancel").click();
    await at("unsaved-discard").click();
    await expect(at(`pe-icon-${EMPTY}`)).toHaveAttribute("data-icon", "");

    // Another card, with its own size and colours; a size out of the limits cannot be applied.
    await at(`pe-icon-${EMPTY}`).click();
    await at("ip-category-temperature").click();
    await at("ip-icon-droplets").click();
    await at("ip-size-custom").click();
    await at("ip-size-px").fill("200");
    await expect(at("ip-apply")).toBeDisabled();
    await at("ip-size-px").fill("30");
    await at("ip-color-custom").fill("#123abc");
    await at("ip-background-custom").fill("#ffeeaa");
    await at("ip-position").selectOption("above-title");
    await at("ip-apply").click();
    // And the card with an image: the Default icon, beside its title.
    await at(`pe-icon-${IMAGE}`).click();
    await at("ip-default").click();
    await at("ip-position").selectOption("after-title");
    await at("ip-apply").click();
    await at("pe-save").click();
    await expect(at("pe-panel")).toHaveCount(0, { timeout: 60_000 });

    // Saved on each card; what the cards are mapped to is as it was, and a card with no icon has nothing of it.
    const thermometer = { icon: "thermometer", iconSize: "lg", iconColor: "red", iconBackground: "card", iconPosition: "left-of-value", iconEnabled: true };
    const droplets = { icon: "droplets", iconSize: 30, iconColor: "#123ABC", iconBackground: "#FFEEAA", iconPosition: "above-title", iconEnabled: true };
    const gauge = { icon: "gauge", iconSize: "md", iconColor: "default", iconBackground: "transparent", iconPosition: "after-title", iconEnabled: true };
    const icons: Record<string, object> = { [DIRECT]: thermometer, [EMPTY]: droplets, [IMAGE]: gauge };
    const expected = base.map((a) => ({ ...a, ...icons[a.id] }));
    expect((await saved()).areas).toEqual(expected);
    // Save mapping of the table leaves the icons as they are.
    await at("f4-save").click();
    await expect(at("f4-edit-panel")).toHaveCount(0, { timeout: 60_000 });
    expect((await saved()).areas).toEqual(expected);

    // The pop-up, in a browser that was never here: the icons on their cards, where they were put, and the figures read as before.
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const other = await context.newPage();
    await context.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
    await openPopup(other, `${baseURL}/gurgaon?floor=${floor.id}`);
    const icon = (id: string) => other.getByTestId(`popup-icon-${id}`);
    const text = (id: string, what: string) => other.getByTestId(`popup-area-${id}`).getByText(what, { exact: true });
    await expect(icon(DIRECT)).toHaveAttribute("data-icon", "thermometer");
    await expect(icon(DIRECT)).toHaveAttribute("data-px", seen!);
    await expect(icon(CLUSTER)).toHaveCount(0);
    expect(await other.getByTestId(`popup-area-${CLUSTER}`).evaluate((e) => e.innerHTML.replace(/ style="[^"]*"/g, ""))).toBe('<span class="max-w-full truncate text-[#646465] ">Cluster area</span>');
    const value = other.getByTestId(`popup-area-${DIRECT}`).locator(".font-semibold");
    expect(Number(await other.getByTestId(`popup-area-${DIRECT}`).getAttribute("data-value"))).toBeGreaterThan(-50);
    await expect(value).toContainText("°C");
    const [a, b] = [await centre(icon(DIRECT)), await centre(value)];
    expect(a.right).toBeLessThanOrEqual(b.left);
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    const [c, d] = [await centre(icon(EMPTY)), await centre(text(EMPTY, "Empty area"))];
    expect(c.bottom).toBeLessThanOrEqual(d.top + 1);
    const [e, f] = [await centre(icon(IMAGE)), await centre(text(IMAGE, "Image area"))];
    expect(e.left).toBeGreaterThanOrEqual(f.right);
    await expect(other.getByTestId(`popup-area-${IMAGE}`).getByTestId("element-image")).toBeVisible();
    await context.close();

    // Opened again: the saved settings are in the selector, and it closes with no question. Off: kept, and not shown.
    await openSetup();
    await at(`pe-icon-${DIRECT}`).click();
    await expect(at("ip-icon-thermometer")).toBeChecked();
    await expect(at("ip-size")).toHaveAttribute("data-value", "lg");
    await expect(at("ip-color")).toHaveAttribute("data-value", "red");
    await expect(at("ip-background")).toHaveAttribute("data-value", "card");
    await expect(at("ip-position")).toHaveValue("left-of-value");
    await page.keyboard.press("Escape");
    await expect(at("ip-panel")).toHaveCount(0);
    await expect(at("pe-panel")).toBeVisible();
    await at(`pe-icon-${EMPTY}`).click();
    await expect(at("ip-size-px")).toHaveValue("30");
    await at("ip-enabled").uncheck();
    await expect(at("ip-card-icon")).toHaveCount(0);
    await at("ip-apply").click();
    // Taken away from one card, and a card with its icon taken away with it: the others keep theirs.
    await at(`pe-icon-${DIRECT}`).click();
    await at("ip-remove").click();
    await expect(at("ip-card-icon")).toHaveCount(0);
    await at("ip-apply").click();
    await at(`pe-remove-${IMAGE}`).click();
    await at("pe-save").click();
    await expect(at("pe-panel")).toHaveCount(0, { timeout: 60_000 });
    expect((await saved()).areas).toEqual([base[0], base[1], { ...base[3], ...droplets, iconEnabled: false }]);
    expect(errors.filter((x) => !/status of 400/.test(x))).toEqual([]);
  } finally {
    await clear();
  }
});

test("the icons of the pop-ups of Mumbai and Bangalore floors are their own, and the selector fits every screen", async ({ page, baseURL }) => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE");
  test.setTimeout(400_000);
  const errors = consoleErrors(page);
  const floors: Awaited<ReturnType<typeof floorFor>>[] = [];
  try {
    for (const [location, name] of [["mumbai", "fan"], ["bangalore", "utility-pole"]] as const) {
      const f = await floorFor(page, baseURL!, location, `Popup Icon ${location}`);
      floors.push(f);
      await f.openSetup();
      for (const [w, h] of location === "mumbai" ? [[1920, 1080], [1366, 768], [820, 1180], [390, 780]] : [[1240, 700]]) {
        await page.setViewportSize({ width: w, height: h });
        await f.at(`pe-icon-${DIRECT}`).scrollIntoViewIfNeeded();
        await f.at(`pe-icon-${DIRECT}`).click();
        // Inside the window, nothing sideways, and Apply in reach.
        const fits = await f.at("ip-panel").evaluate((p) => {
          const b = p.getBoundingClientRect();
          const body = p.querySelector<HTMLElement>("[data-testid=ip-body]")!;
          const out = [...p.querySelectorAll<HTMLElement>("button, input, select, p, h2, label")].filter((e) => !e.closest("[data-testid=ip-categories], [data-testid=ip-grid]") && e.getBoundingClientRect().width && (e.getBoundingClientRect().right > b.right + 0.5 || e.getBoundingClientRect().left < b.left - 0.5)).map((e) => e.outerHTML.slice(0, 80));
          const grid = p.querySelector<HTMLElement>("[data-testid=ip-grid]")!;
          return { inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, sideways: body.scrollWidth > body.clientWidth || grid.scrollWidth > grid.clientWidth, out, gridHeight: grid.clientHeight > 110 };
        });
        expect(fits, `${w}x${h}`).toEqual({ inside: true, sideways: false, out: [], gridHeight: true });
        await expect(f.at("ip-apply")).toBeInViewport();
        await f.at("ip-close").click();
        await expect(f.at("ip-panel")).toHaveCount(0);
      }
      await page.setViewportSize({ width: 1920, height: 1080 });
      await f.at(`pe-icon-${DIRECT}`).click();
      await f.at(`ip-icon-${name}`).click();
      await f.at("ip-apply").click();
      await f.at("pe-save").click();
      await expect(f.at("pe-panel")).toHaveCount(0, { timeout: 60_000 });
    }
    const [mumbai, bangalore] = floors;
    expect((await mumbai.saved()).areas[0]).toMatchObject({ icon: "fan", operator: { operation: "instant", inputs: [TEMP] } });
    expect((await bangalore.saved()).areas[0]).toMatchObject({ icon: "utility-pole", operator: { operation: "instant", inputs: [TEMP] } });
    for (const [f, location, name] of [[mumbai, "mumbai", "fan"], [bangalore, "bangalore", "utility-pole"]] as const) {
      await openPopup(page, `/${location}?floor=${f.floor.id}`);
      await expect(page.getByTestId(`popup-icon-${DIRECT}`)).toHaveAttribute("data-icon", name);
      await expect(page.locator('[data-testid^="popup-icon-"]')).toHaveCount(1);
      // Before the title, on its line.
      const [a, b] = [await centre(page.getByTestId(`popup-icon-${DIRECT}`)), await centre(page.getByTestId(`popup-area-${DIRECT}`).getByText("Direct area"))];
      expect(a.right).toBeLessThanOrEqual(b.left);
      expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    }

    // Areas too low for their name and value (two alike, one with an icon): the icon stands beside them, inside the area,
    // and takes no height from them.
    const low = (id: string, x: number, icon: object) => ({ id, label: "Low", box: { x, y: 300, w: 120, h: 13 }, operator: AREAS[0].operator, ...icon });
    for (const [iconPosition, side] of [["above-title", "left"], ["right-of-value", "right"]] as const) {
      expect((await mumbai.put([low("pa0000000011", 20, {}), low("pa0000000012", 200, { icon: "zap", iconSize: "xl", iconBackground: "card", iconPosition })])).ok()).toBe(true);
      await openPopup(page, `/mumbai?floor=${mumbai.floor.id}`);
      const heights = (id: string) => page.getByTestId(`popup-area-${id}`).locator(".truncate").evaluateAll((all) => all.map((e) => e.clientHeight));
      expect(await heights("pa0000000012")).toEqual(await heights("pa0000000011"));
      const [mark, area, label] = [await centre(page.getByTestId("popup-icon-pa0000000012")), await centre(page.getByTestId("popup-area-pa0000000012")), await centre(page.getByTestId("popup-area-pa0000000012").getByText("Low"))];
      expect(mark.top >= area.top && mark.bottom <= area.bottom && mark.left >= area.left && mark.right <= area.right).toBe(true);
      expect(side === "left" ? mark.right <= label.left : mark.left >= label.right).toBe(true);
    }
    expect(errors).toEqual([]);
  } finally {
    for (const f of floors) await f.clear();
  }
});
