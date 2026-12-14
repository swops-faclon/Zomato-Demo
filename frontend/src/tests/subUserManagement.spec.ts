import { createHmac } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

/**
 * SSO lock-in and sub-user management on the navigation page (2026-12-10).
 *
 * - Without IOsense: who an SSO sign-in makes (a master account is the master user; anybody else
 *   only as a sub-user the master set up), and that the new APIs refuse everybody but the master.
 * - With a real IOsense session (E2E_SESSION_COOKIE, the master account's): the account panel shows
 *   the account as IOsense gives it, and the sub-user list is the master account's own, live.
 * - With a fresh SSO token (IOSENSE_SSO_TOKEN, one use): the portal launch lands on the navigation
 *   page as the master account. No mock anywhere: every IOsense answer is the real one.
 */
const sessionCookie = process.env.E2E_SESSION_COOKIE;
const ssoToken = process.env.IOSENSE_SSO_TOKEN;
const NOBODY = { cookies: [], origins: [{ origin: `http://localhost:${process.env.E2E_PORT || 3100}`, localStorage: [{ name: "bms-loader", value: "off" }] }] };
// Screenshots only when E2E_SHOTS names a folder, as in the other specs.
const SHOTS = process.env.E2E_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/** A value signed as the server signs one (security/access.ts), with the tests' own key. */
function signed(kind: string, data: object, key = process.env.ACCESS_SECRET!): string {
  const body = Buffer.from(JSON.stringify({ ...data, kind, exp: Date.now() + 60 * 60 * 1000 })).toString("base64url");
  return `${body}.${createHmac("sha256", Buffer.from(key)).update(body).digest("base64url")}`;
}

function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

async function nobody(browser: Browser, baseURL: string): Promise<BrowserContext> {
  return browser.newContext({ baseURL, storageState: NOBODY });
}

test.describe("who an SSO sign-in makes", () => {
  test("an IOsense master account is the master user; anybody else only as a sub-user set up by the master", async ({ browser, baseURL }) => {
    const context = await nobody(browser, baseURL!);
    const me = async (value: string | null) => {
      await context.clearCookies();
      if (value) await context.addCookies([{ name: "iosense_user", value, url: baseURL!, httpOnly: true }]);
      return ((await (await context.request.get("/api/access/me")).json()) as { data: { kind: string; name: string; signIn?: string } }).data;
    };
    const who = { userId: "e2e0000000000000000000aa", email: "owner@e2e.example", organisation: "e2e-org", name: "E2E Owner" };

    // IOsense said: no master above this account.
    expect(await me(signed("iouser", { ...who, role: "master", masters: [] }))).toEqual({ kind: "master", name: "E2E Owner", signIn: "iosense", email: "owner@e2e.example" });
    // A sub-user nobody set up, a role IOsense did not give, and a cookie from before roles: not signed in.
    expect((await me(signed("iouser", { ...who, role: "sub", masters: ["e2e0000000000000000000bb"] }))).kind).toBe("open");
    expect((await me(signed("iouser", { ...who, role: "unknown", masters: [] }))).kind).toBe("open");
    expect((await me(signed("iouser", who))).kind).toBe("open");
    // A value the server did not sign is nothing.
    expect((await me(signed("iouser", { ...who, role: "master" }, "not-the-server-key"))).kind).toBe("open");
    await context.close();
  });

  test("the account and sub-user APIs answer the master user only", async ({ browser, baseURL }) => {
    const context = await nobody(browser, baseURL!);
    for (const path of ["/api/admin/account", "/api/admin/iosense-sub-users"]) {
      expect((await context.request.get(path)).status(), `${path} signed out`).toBe(401);
    }
    expect((await context.request.post("/api/admin/iosense-sub-users", { data: { userId: "e2e0000000000000000000cc" } })).status()).toBe(401);
    // A sub-user session that names nobody is nobody: refused the same way.
    await context.addCookies([{ name: "bms_sub", value: signed("sub", { id: "su0000000000" }), url: baseURL!, httpOnly: true }]);
    expect((await context.request.get("/api/admin/iosense-sub-users")).status()).toBe(401);
    await context.close();
  });

  test("signed out, the navigation page is not shown at all: the fresh SSO-token sign-in is, and nothing else", async ({ browser, baseURL }) => {
    const context = await nobody(browser, baseURL!);
    const page = await context.newPage();
    const errors = consoleErrors(page);
    await page.goto("/");
    await expect(page).toHaveURL(/\/signin$/);
    await expect(page.getByTestId("sso-signin-page")).toBeVisible();
    await expect(page.getByTestId("locations-page")).toHaveCount(0);
    await expect(page.getByTestId("account-panel")).toHaveCount(0);
    await expect(page.getByTestId("subuser-management")).toHaveCount(0);
    await expect(page.getByTestId("access-signin")).toHaveCount(0);
    // The sign-in is an IOsense SSO token only: no user ID, no password. The same on the Administration page.
    for (const path of ["/signin", "/admin"]) {
      await page.goto(path);
      await expect(page.getByTestId("sso-signin-page"), path).toBeVisible();
      await expect(page.getByTestId("sso-token"), path).toBeVisible();
      await expect(page.locator("input:not([type=hidden])"), path).toHaveCount(1);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/signin");
    await expect(page.getByTestId("sso-signin-page")).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/signin-sso-1280.png` });
    expect(errors).toEqual([]);
    await context.close();
  });
});

test.describe("the account and its sub-users, live from IOsense", () => {
  test.skip(!sessionCookie, "needs E2E_SESSION_COOKIE (the IOsense session of the master account)");

  test("the Administration page shows the account IOsense gives (Overview) and its own sub-users (User management); the locations page shows neither", async ({ page, context, baseURL }) => {
    test.setTimeout(180_000);
    const errors = consoleErrors(page);
    await context.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);

    // The account, as IOsense gives it for this token.
    const accountRes = await context.request.get("/api/admin/account");
    expect(accountRes.ok(), await accountRes.text()).toBeTruthy();
    const account = (await accountRes.json()).data as { role: string; name: string; email: string; devices: number; clusters: number | null; subUsers: number | null; devicesChecked: boolean; locations: { id: string; mapped: number; found: number; missingCount: number }[] };
    expect(account.role).toBe("master");
    expect(account.devices).toBeGreaterThan(0);
    expect(account.devicesChecked).toBe(true);
    expect(account.locations.map((l) => l.id)).toEqual(["gurgaon", "mumbai", "bangalore"]);
    for (const l of account.locations) expect(l.found + l.missingCount).toBe(l.mapped);
    console.log(`[account] role=${account.role} devices=${account.devices} clusters=${account.clusters} subUsers=${account.subUsers} mapped=${account.locations.map((l) => `${l.id}:${l.found}/${l.mapped}`).join(",")}`);

    // The master account's own sub-users, and nobody else.
    const listRes = await context.request.get("/api/admin/iosense-sub-users");
    expect(listRes.ok(), await listRes.text()).toBeTruthy();
    const list = (await listRes.json()).data as { master: { userId: string; email: string }; users: { userId: string; email: string; roleIds: string[]; configured: { id: string } | null }[]; roles: { id: string; name: string; people: number }[] };
    expect(list.master.email).toBe(account.email);
    expect(list.users.length).toBe(account.subUsers ?? list.users.length);
    for (const u of list.users) expect(u.userId || u.email).toBeTruthy();
    console.log(`[sub-users] ${list.users.length} under the master account`);

    // Somebody IOsense does not list under this master account is refused; so is a typed IOsense login.
    const stranger = await context.request.post("/api/admin/iosense-sub-users", { data: { userId: "000000000000000000000000" } });
    expect(stranger.status()).toBe(400);
    expect((await stranger.json()).error).toContain("not a sub-user of your IOsense master account");
    const typed = await context.request.post("/api/admin/sub-users", { data: { kind: "iosense", name: "Typed", email: "typed@e2e.example" } });
    expect(typed.status()).toBe(400);

    // The locations page: the locations and the Administration button, no account panel and no sub-user list.
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/");
    await expect(page.getByTestId("location-card-gurgaon")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("account-panel")).toHaveCount(0);
    await expect(page.getByTestId("subuser-management")).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/navigation-locations-1440.png`, fullPage: true });

    // Administration, Overview tab (the first): the account panel, with the numbers IOsense gave, and the locations.
    await page.getByTestId("admin-link").click();
    await page.getByTestId("admin-menu-overview").click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByTestId("admin-tab-overview")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("account-panel")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("account-role")).toHaveText("Master account");
    await expect(page.getByTestId("account-devices")).toHaveText(String(account.devices));
    await expect(page.getByTestId("account-email")).toHaveText(account.email);
    await expect(page.getByTestId("admin-locations")).toBeVisible();
    await expect(page.getByTestId("subuser-management")).toBeHidden();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-overview-1440.png`, fullPage: true });

    // User management tab: access by IOsense role. Every sub-user of the master account is listed, with a search,
    // and every IOsense role of the account (the IOsense sub-user table and the master user card were taken away on 2026-12-10).
    await page.getByTestId("admin-tab-users").click();
    await expect(page).toHaveURL(/\/admin\?tab=users$/);
    await expect(page.getByTestId("account-panel")).toBeHidden();
    await expect(page.getByTestId("admin-config")).toBeVisible();
    await expect(page.getByTestId("subuser-management")).toHaveCount(0);
    await expect(page.getByTestId("admin-master")).toHaveCount(0);
    await expect(page.getByTestId("subuser-add")).toHaveCount(0);
    // Not every sub-user at once: nobody is listed until a role is chosen or a search typed.
    const rows = page.getByTestId("subuser-list").locator("button[data-name]");
    const listed = async () => Number(await page.getByTestId("subuser-list").getAttribute("data-count"));
    await expect(page.getByTestId("role-select")).toBeEnabled({ timeout: 60_000 });
    expect(await listed()).toBeGreaterThanOrEqual(list.users.length);
    await expect(page.getByTestId("subuser-choose")).toBeVisible();
    await expect(rows).toHaveCount(0);
    // The roles are a drop-down: every IOsense role of the account (then "No IOsense role" when somebody has none).
    const options = await page.getByTestId("role-select").locator("option").evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value));
    expect(options.filter((v) => v && v !== "-")).toEqual(list.roles.map((r) => r.id));
    console.log(`[roles] ${list.roles.length} IOsense roles: ${list.roles.map((r) => `${r.name} (${r.people})`).join(", ")}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-user-management-1440.png`, fullPage: true });
    // A reload keeps the tab.
    await page.reload();
    await expect(page.getByTestId("admin-tab-users")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("role-select")).toBeEnabled({ timeout: 60_000 });
    await expect(page.getByTestId("subuser-choose")).toBeVisible();
    await expect(rows).toHaveCount(0);

    // One of the master's sub-users with an IOsense role, never set up here: found with the search, given access by their role.
    const person = list.users.find((u) => u.userId && u.email && u.roleIds.length && !u.configured);
    if (person) {
      const search = page.getByTestId("subuser-search");
      await search.fill(person.email.toUpperCase());
      await expect(page.getByTestId(`subuser-io-${person.userId}`)).toBeVisible();
      await expect(page.getByTestId("subuser-count")).toContainText(" of ");
      await search.fill("nobody-matches-this-e2e");
      await expect(page.getByTestId("subuser-no-match")).toBeVisible();
      await search.fill("");
      await expect(rows).toHaveCount(0);

      // The role chosen in the drop-down: only its people are listed, and its access opens. Gurgaon to view, for everybody in it.
      const roleId = person.roleIds[0];
      const inRole = list.users.filter((u) => u.roleIds.includes(roleId));
      await page.getByTestId("role-select").selectOption(roleId);
      await expect(page.getByTestId("subuser-list")).toHaveAttribute("data-role", roleId);
      await expect(rows).toHaveCount(inRole.length);
      await expect(page.getByTestId("subuser-count")).toHaveText(`${inRole.length} of ${await listed()}`);
      for (const member of inRole) await expect(page.getByTestId(member.configured ? `subuser-${member.configured.id}` : `subuser-io-${member.userId}`)).toBeVisible();
      const rolePanel = page.getByTestId("role-panel");
      await expect(rolePanel).toHaveAttribute("data-role", roleId);
      await rolePanel.getByTestId("access-gurgaon-all-view").check();
      await rolePanel.getByTestId("role-save").click();
      await expect(rolePanel.getByTestId("role-saved")).toBeVisible();
      await expect(page.getByTestId(`subuser-io-${person.userId}`)).toContainText("Gurgaon");
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-role-access-1440.png`, fullPage: true });

      // The person signs in (the signed cookie SSO sign-in leaves: IOsense named them and their master): Gurgaon, by their role.
      const organisation = (JSON.parse(sessionCookie!) as { organisation: string }).organisation;
      const them = await nobody(page.context().browser()!, baseURL!);
      await them.addCookies([
        { name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true },
        { name: "iosense_user", value: signed("iouser", { userId: person.userId, email: person.email, organisation, role: "sub", name: "Role Person", masters: [list.master.userId] }), url: baseURL!, httpOnly: true },
      ]);
      const view = await them.newPage();
      await view.goto("/");
      await expect(view.getByTestId("locations-page")).toHaveAttribute("data-viewer", "sub");
      await expect(view.getByTestId("location-card-gurgaon")).toBeVisible();
      await expect(view.getByTestId("location-card-mumbai")).toHaveCount(0);

      // The person: their role's access, shown only; Custom gives them Mumbai instead; the role is not changed.
      await page.getByTestId(`subuser-io-${person.userId}`).click();
      const panel = page.getByTestId("subuser-panel");
      await expect(panel.getByTestId("access-table")).toHaveAttribute("data-read-only", "true");
      await expect(panel.getByTestId("access-gurgaon-all-view")).toBeChecked();
      await panel.getByTestId("access-from-custom").check();
      await panel.getByTestId("access-gurgaon-all-view").uncheck();
      await panel.getByTestId("access-mumbai-all-view").check();
      await panel.getByTestId("access-save").click();
      await expect(panel.getByTestId("access-saved")).toBeVisible();
      const picked = page.getByTestId("subuser-list").locator('button[aria-current="true"]');
      await expect(picked).toHaveAttribute("data-from", "custom");
      await expect(picked).toContainText("Mumbai");
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-subuser-custom-1440.png`, fullPage: true });
      await view.goto("/");
      await expect(view.getByTestId("location-card-mumbai")).toBeVisible();
      await expect(view.getByTestId("location-card-gurgaon")).toHaveCount(0);

      // Back to the role's access, then the role is given nothing again: the person sees no location.
      await panel.getByTestId("access-from-role").check();
      await panel.getByTestId("access-save").click();
      await expect(picked).toHaveAttribute("data-from", "role");
      // The role is still chosen: Set access opens its access again.
      await page.getByTestId("role-open").click();
      await expect(rolePanel).toHaveAttribute("data-role", roleId);
      await rolePanel.getByTestId("access-gurgaon-all-view").uncheck();
      await rolePanel.getByTestId("role-save").click();
      await expect(rolePanel.getByTestId("role-saved")).toBeVisible();
      await view.goto("/");
      await expect(view.getByTestId("locations-none")).toBeVisible();
      await them.close();
    }

    // Nobody signed in in this browser, even with an IOsense session cookie: the fresh SSO-token sign-in, never the
    // locations page, and the account is not named.
    const stranger2 = await nobody(page.context().browser()!, baseURL!);
    await stranger2.addCookies([{ name: "iosense_session", value: sessionCookie!, url: baseURL!, httpOnly: true }]);
    const anon = await stranger2.newPage();
    await anon.goto("/");
    await expect(anon).toHaveURL(/\/signin$/);
    await expect(anon.getByTestId("sso-token")).toBeVisible();
    await expect(anon.getByTestId("locations-page")).toHaveCount(0);
    await expect(anon.locator("body")).not.toContainText(account.name);
    // Signed in with SSO as the master account: the header names it, its e-mail address and its role.
    await stranger2.addCookies([{ name: "iosense_user", value: signed("iouser", { userId: "e2e0000000000000000000dd", email: account.email, organisation: JSON.parse(sessionCookie!).organisation, role: "master", name: "Admin Account", masters: [] }), url: baseURL!, httpOnly: true }]);
    await anon.goto("/");
    await expect(anon.getByTestId("locations-page")).toBeVisible({ timeout: 30_000 });
    await expect(anon.getByTestId("viewer-chip")).toContainText("Admin Account");
    await expect(anon.getByTestId("viewer-email")).toHaveText(` · ${account.email}`);
    await expect(anon.getByTestId("viewer-chip")).toContainText("Master account");
    await anon.setViewportSize({ width: 1280, height: 400 });
    if (SHOTS) await anon.screenshot({ path: `${SHOTS}/header-signed-in-account.png` });
    // Sign out: straight to a fresh SSO-token sign-in, and the IOsense session and identity are gone from the browser.
    await anon.getByTestId("access-signout").click();
    await expect(anon).toHaveURL(/\/signin$/);
    await expect(anon.getByTestId("sso-token")).toBeVisible();
    await expect(anon.getByTestId("sso-token")).toHaveValue("");
    await expect(anon.getByTestId("locations-page")).toHaveCount(0);
    const left = (await stranger2.cookies()).map((c) => c.name);
    expect(left).not.toContain("iosense_session");
    expect(left).not.toContain("iosense_user");
    await anon.goto("/");
    await expect(anon).toHaveURL(/\/signin$/);
    await anon.setViewportSize({ width: 1280, height: 720 });
    await expect(anon.getByTestId("sso-signin-page")).toBeVisible();
    if (SHOTS) await anon.screenshot({ path: `${SHOTS}/signin-after-signout-1280.png` });
    await stranger2.close();

    // Phone width: nothing runs off the side, on either tab.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin");
    await expect(page.getByTestId("account-panel")).toBeVisible({ timeout: 60_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-overview-390.png`, fullPage: true });
    await page.getByTestId("admin-tab-users").click();
    await expect(page.getByTestId("admin-config")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-user-management-390.png`, fullPage: true });
    expect(errors).toEqual([]);
  });
});

test.describe("sign-in with a fresh SSO token", () => {
  test.skip(!ssoToken, "needs IOSENSE_SSO_TOKEN (one use, about 60 seconds)");

  test("the master account pastes its token, lands on the locations page, and its Administration is locked to its account", async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const context = await nobody(browser, baseURL!);
    const page = await context.newPage();
    const errors = consoleErrors(page);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/signin");
    await page.getByTestId("sso-token").fill(ssoToken!);
    await page.getByTestId("sso-submit").click();
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
    await expect(page.getByTestId("viewer-chip")).toContainText("Master account");
    await expect(page.getByTestId("location-card-gurgaon")).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/sso-navigation-page-1440.png`, fullPage: true });
    // The token was in no address. Administration: the account (Overview) and the sub-users (User management).
    expect(page.url()).not.toContain(ssoToken!);
    await page.getByTestId("admin-link").click();
    await page.getByTestId("admin-menu-overview").click();
    await expect(page.getByTestId("account-panel")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("account-panel")).toHaveAttribute("data-sign-in", "iosense");
    await page.getByTestId("admin-tab-users").click();
    await expect(page.getByTestId("admin-config")).toBeVisible();
    expect(errors).toEqual([]);
    await context.close();
  });
});
