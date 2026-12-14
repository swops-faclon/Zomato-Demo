import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

// The application inside the IOsense portal: a frame on another site's page (security/embedding.ts).
// The deployed copy is opened that way from demo.iosense.io. While the cookies were SameSite=Lax, a sign-in
// there was accepted and forgotten at once, and the SSO token pasted again was refused as one already used.

const USER_ID = "FrameTest01";
const PASSWORD = `F-${randomBytes(9).toString("base64url")}$3`;

let usersBefore: string | null = null;
test.beforeAll(() => {
  const file = process.env.USERS_FILE!;
  usersBefore = existsSync(file) ? readFileSync(file, "utf8") : null;
  execFileSync("node", ["scripts/set-user.mjs", USER_ID, "admin", "Frame Test"], { env: { ...process.env, USER_PASSWORD: PASSWORD } });
});
test.afterAll(() => {
  const file = process.env.USERS_FILE!;
  if (usersBefore === null) rmSync(file, { force: true });
  else writeFileSync(file, usersBefore);
});

test("inside the IOsense portal's frame, a sign-in is kept for the next request", async ({ browser, baseURL }) => {
  // A portal of another site: a small server of the test's own whose page holds the application in a frame.
  // 127.0.0.1 is another site than localhost to the browser, and a local address, so Chrome lets it frame the test
  // server (a page Chrome takes for a public one is refused: ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS).
  const portal = createServer((_, res) => {
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><title>Portal</title><iframe id="app" src="${baseURL}/signin" style="width:900px;height:700px"></iframe>`);
  });
  await new Promise<void>((done) => portal.listen(0, "127.0.0.1", done));
  const PORTAL = `http://127.0.0.1:${(portal.address() as AddressInfo).port}/`;
  expect(new URL(PORTAL).hostname).not.toBe(new URL(baseURL!).hostname);
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto(PORTAL);
  await expect.poll(() => page.frames().some((f) => f.url().startsWith(`${baseURL}/signin`))).toBe(true);
  const app = page.frames().find((f) => f.url().startsWith(`${baseURL}/signin`))!;

  const answer = await app.evaluate(
    async ({ userId, password }) => {
      const login = await fetch("/api/access/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "admin", userId, password }) });
      const me = (await (await fetch("/api/access/me")).json()) as { data: { kind: string; name: string } };
      return { login: login.status, me: me.data };
    },
    { userId: USER_ID, password: PASSWORD },
  );
  expect(answer.login).toBe(200);
  // The next request knows who signed in: the browser kept the cookie inside the frame.
  expect(answer.me).toMatchObject({ kind: "master", name: "Frame Test" });
  const kept = (await context.cookies(baseURL)).find((c) => c.name === "bms_access");
  expect(kept).toMatchObject({ sameSite: "None", secure: true, httpOnly: true });
  await context.close();
  portal.close();
});

test("a request that changes anything is taken from this application's own pages only", async ({ request, baseURL }) => {
  // Another site's page, by what the browser says or by its Origin: refused, so cookies sent along with it change nothing.
  const fromElsewhere: Record<string, string>[] = [{ "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { origin: "https://evil.example" }];
  for (const headers of fromElsewhere) {
    const refused = await request.post("/api/access/logout", { headers });
    expect(refused.status(), JSON.stringify(headers)).toBe(403);
    expect((await refused.json()).error).toContain("own pages");
  }
  // This application's own page.
  const fromOwn: Record<string, string>[] = [{ "sec-fetch-site": "same-origin" }, { origin: baseURL! }];
  for (const headers of fromOwn) {
    const own = await request.post("/api/access/logout", { headers });
    expect(own.status(), JSON.stringify(headers)).toBe(200);
    // The cookies it clears carry the attributes they were set with, and are not partitioned: they clear the cookies a browser holds from before.
    const cleared = own.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie").map((h) => h.value);
    expect(cleared.length).toBeGreaterThan(0);
    for (const cookie of cleared) {
      expect(cookie).toMatch(/SameSite=none/i);
      expect(cookie).toMatch(/;\s*Secure/i);
      expect(cookie).not.toMatch(/Partitioned/i);
    }
  }
  // Reading stays open to links from anywhere (the portal opens the app with one).
  expect((await request.get("/api/access/me", { headers: { "sec-fetch-site": "cross-site" } })).status()).toBe(200);
});
