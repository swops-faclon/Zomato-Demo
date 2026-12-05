import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * Security Mode: one setting for the whole application, kept on the server in
 * config/security-mode.json ({ "enabled": true | false }).
 *
 * - It is changed only by editing that file on the server (an administrator's change). Nothing in
 *   the browser can change it: there is no API that writes it, and the switch on the page only
 *   shows it.
 * - It is read again on every request, so a change takes effect without a new build or a restart,
 *   and it stays as set across browser refreshes and restarts of the application.
 * - No file: Security Mode is OFF. A file that cannot be read or understood: ON (the safe side).
 */
export { RESTRICTED_MESSAGE } from "./message";

/** The tests point this at a file of their own, so they never touch the real setting. */
const file = () => process.env.SECURITY_MODE_FILE || path.join(process.cwd(), "config", "security-mode.json");

export function isSecurityModeOn(): boolean {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return false;
    const value = (JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { enabled?: unknown }).enabled;
    if (typeof value === "boolean") return value;
    console.error("[security] config/security-mode.json has no true/false \"enabled\": Security Mode is treated as ON");
    return true;
  } catch (e) {
    console.error("[security] could not read the Security Mode setting, treated as ON:", (e as Error)?.message);
    return true;
  }
}
