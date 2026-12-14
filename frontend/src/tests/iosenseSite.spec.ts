import { existsSync, rmSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { launchPortal, organisationKey, portalOrigin, siteCandidates, siteHostOfKey } from "../auth/iosenseSiteRules";

// Which IOsense site a sign-in is exchanged at (auth/iosenseSiteRules.ts, the rule of 2026-12-14).
// The sign-in tests talk to the real IOsense (no mocks): a made-up token is refused there.

const DEFAULT = { api: "https://connector.iosense.io", organisation: "https://iosense.io" };
const FAKE_TOKEN = "not-a-real-token";
const at = (location: string | undefined) => new URL(location ?? "", "http://app.test");

test("a portal is the https address of a DNS name, and nothing else", () => {
  expect(portalOrigin("https://iot.customer.com/apps/bms?x=1")).toBe("https://iot.customer.com");
  expect(portalOrigin("https://IOSENSE.io/")).toBe("https://iosense.io");
  for (const bad of ["http://iot.customer.com", "https://10.0.0.5", "https://[::1]", "https://user:pw@iot.customer.com", "https://iot.customer.com:8443", "https://localhost", "https://-bad.customer.com", "javascript:alert(1)", "", "null", "iot.customer.com"]) {
    expect(portalOrigin(bad), bad).toBeNull();
  }
});

test("the portal is the one the launch link names, else the page the browser came from, never this application", () => {
  expect(launchPortal("https://iot.customer.com", "https://iosense.io/", "app.example.com")).toBe("https://iot.customer.com");
  expect(launchPortal(null, "https://iot.customer.com/", "app.example.com")).toBe("https://iot.customer.com");
  expect(launchPortal("not an address", "https://iot.customer.com/", "app.example.com")).toBe("https://iot.customer.com");
  expect(launchPortal(null, "https://app.example.com/signin", "app.example.com:443")).toBeNull();
  expect(launchPortal("https://app.example.com", null, "App.Example.com")).toBeNull();
  expect(launchPortal(null, null, "app.example.com")).toBeNull();
});

test("iosense.io and its portals stay on IOsense's own site; another domain tries its own connectors first", () => {
  expect(siteCandidates(null, DEFAULT, false)).toEqual([DEFAULT]);
  expect(siteCandidates("https://iosense.io", DEFAULT, false)).toEqual([DEFAULT]);
  expect(siteCandidates("https://customer.iosense.io", DEFAULT, false)).toEqual([DEFAULT]);
  expect(siteCandidates("https://iot.customer.com", DEFAULT, false)).toEqual([
    { api: "https://connector.iot.customer.com", organisation: "https://iot.customer.com" },
    { api: "https://connector.customer.com", organisation: "https://iot.customer.com" },
    DEFAULT,
  ]);
  expect(siteCandidates("https://customer.com", DEFAULT, false)).toEqual([{ api: "https://connector.customer.com", organisation: "https://customer.com" }, DEFAULT]);
  // A domain that only ends in the same letters is another domain.
  expect(siteCandidates("https://notiosense.io", DEFAULT, false)[0].api).toBe("https://connector.notiosense.io");
  // The operator named the API (IOSENSE_BASE_URL): no other site is tried.
  expect(siteCandidates("https://iot.customer.com", DEFAULT, true)).toEqual([DEFAULT]);
});

test("an organisation of another site is kept apart from IOsense's own", () => {
  const other = { api: "https://connector.customer.com", organisation: "https://iot.customer.com" };
  expect(organisationKey("5b0d386f82d7525268dfbe06", DEFAULT, DEFAULT)).toBe("5b0d386f82d7525268dfbe06");
  expect(organisationKey("5b0d386f82d7525268dfbe06", other, DEFAULT)).toBe("5b0d386f82d7525268dfbe06@connector.customer.com");
  expect(siteHostOfKey("5b0d386f82d7525268dfbe06")).toBeNull();
  expect(siteHostOfKey("5b0d386f82d7525268dfbe06@connector.customer.com")).toBe("connector.customer.com");
  expect(siteHostOfKey("x@")).toBeNull();
  expect(siteHostOfKey(undefined)).toBeNull();
});

test("a launch from another domain's portal tries that domain's connectors, then IOsense's own site, which answers", async ({ request, page }) => {
  const sites = process.env.IOSENSE_SITES_FILE!;
  rmSync(sites, { force: true });
  // .invalid never resolves, so neither connector.iot.example.invalid nor connector.example.invalid answers.
  const portal = "https://iot.example.invalid";
  const launch = await request.get(`/?token=${FAKE_TOKEN}&portal=${encodeURIComponent(portal)}`, { maxRedirects: 0 });
  expect(launch.status()).toBe(307);
  const callback = at(launch.headers().location);
  expect(callback.pathname).toBe("/api/auth/sso");
  expect(callback.searchParams.get("portal")).toBe(portal);
  // The portal is not left in the address of the page opened after the sign-in.
  expect(callback.searchParams.get("next")).toBe("/");

  const signIn = await request.get(callback.pathname + callback.search, { maxRedirects: 0 });
  expect(signIn.status()).toBe(303);
  const back = at(signIn.headers().location);
  expect(back.pathname).toBe("/login");
  // The answer is IOsense's own refusal of the made-up token: its site was asked last and answered.
  expect(back.searchParams.get("error")).toContain("Invalid or expired token");
  // The next try, from the token box, goes to the same portal's site.
  expect(back.searchParams.get("portal")).toBe(portal);
  await page.goto(back.pathname + back.search);
  await expect(page.locator('input[name="portal"]')).toHaveValue(portal);
  // No site accepted the token, so none was written down.
  expect(existsSync(sites)).toBe(false);
});

test("the page the browser came from names the portal; iosense.io stays on IOsense's own site", async ({ request }) => {
  const fromIOsense = await request.get(`/api/auth/sso?token=${FAKE_TOKEN}`, { headers: { referer: "https://iosense.io/" }, maxRedirects: 0 });
  const back = at(fromIOsense.headers().location);
  expect(back.searchParams.get("portal")).toBe("https://iosense.io");
  expect(back.searchParams.get("error")).toContain("Invalid or expired token");

  const noPortal = await request.get(`/api/auth/sso?token=${FAKE_TOKEN}`, { maxRedirects: 0 });
  const plain = at(noPortal.headers().location);
  expect(plain.searchParams.get("portal")).toBeNull();
  expect(plain.searchParams.get("error")).toContain("Invalid or expired token");
});
