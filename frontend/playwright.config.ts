import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT || 3100);
// The tests switch Security Mode in a file of their own, never in config/security-mode.json.
process.env.SECURITY_MODE_FILE ||= path.join(os.tmpdir(), `e2e-security-mode-${PORT}.json`);
// The same for the account registry and the key of the access cookie: the tests have their own.
process.env.USERS_FILE ||= path.join(os.tmpdir(), `e2e-users-${PORT}.json`);
// Visitors: a registry of the tests' own.
process.env.VISITORS_FILE ||= path.join(os.tmpdir(), `e2e-visitors-${PORT}.json`);
// The tests check the signed-out pages, so the session kept on the server is off for them.
process.env.IOSENSE_SESSION_FILE ||= "off";
// The 4th floor's mapping: a file of the tests' own, never data/floor4-mapping.json.
process.env.FLOOR4_MAPPING_FILE ||= path.join(os.tmpdir(), `e2e-floor4-mapping-${PORT}.json`);
process.env.FLOOR4_EQUIPMENT_FILE ||= path.join(os.tmpdir(), `e2e-floor4-equipment-${PORT}.json`);
// The 4th floor's own layout and picture: files of the tests' own, never data/floor4-layout.json.
process.env.FLOOR4_LAYOUT_FILE ||= path.join(os.tmpdir(), `e2e-floor4-layout-${PORT}`, "layout.json");
// The 5th floor's saved mapping changes: a file of the tests' own, never data/floor5-mapping.json.
process.env.FLOOR5_MAPPING_FILE ||= path.join(os.tmpdir(), `e2e-floor5-mapping-${PORT}.json`);
// The floors added with the + button: a file of the tests' own, never data/floors.json.
// The tests never read a picture with the paid image reader: the test server has no key for it.
process.env.ANTHROPIC_API_KEY = "";
process.env.ANTHROPIC_AUTH_TOKEN = "";
process.env.FLOORS_FILE ||= path.join(os.tmpdir(), `e2e-floors-${PORT}.json`);
process.env.FLOOR_SETTINGS_FILE ||= path.join(os.tmpdir(), `e2e-floor-settings-${PORT}.json`);
// The sub-users of the tests: never the real ones.
process.env.SUBUSERS_FILE ||= path.join(os.tmpdir(), `e2e-sub-users-${PORT}.json`);
process.env.ACCESS_SECRET ||= `e2e-${PORT}-${Date.now()}-${Math.random()}`;

export default defineConfig({
  testDir: "./src/tests",
  outputDir: "./test-results",
  timeout: 60_000,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    screenshot: "only-on-failure",
    // The 4-second loading screen is switched off for the tests of the other features;
    // loading.spec.ts switches it back on.
    storageState: {
      cookies: [],
      origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: "bms-loader", value: "off" }] }],
    },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: /security\.spec\.ts/ },
    // Security Mode is one setting for the whole server, so its tests run alone, after the others.
    { name: "security", use: { ...devices["Desktop Chrome"] }, testMatch: /security\.spec\.ts/, dependencies: ["chromium"] },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
