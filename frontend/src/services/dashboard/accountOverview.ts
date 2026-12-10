import "server-only";
import { accountDetails, type AccountRole } from "@/services/iosense/account";
import { mappedDevicesByLocation } from "./locationOverview";
import { readLocations } from "./locationStore";

/**
 * The account panel of the navigation page (master user only): the IOsense account this
 * application is locked to, as IOsense gives it with the session's own token, and a check of the
 * device IDs saved in this application against the devices of that account.
 */
export interface AccountLocationCheck {
  id: string;
  name: string;
  /** Device IDs saved in this application for the location. */
  mapped: number;
  /** Of those, the ones the account has. */
  found: number;
  /** Saved here, not in the account (at most 12 named). */
  missing: string[];
  missingCount: number;
}

export interface AccountOverview {
  name: string;
  email: string;
  userId: string;
  organisation: string;
  role: AccountRole;
  /** How the master user signed in to this application: IOsense SSO, or the Admin's password with the session the server keeps. */
  signIn: "iosense" | "app";
  devices: number;
  clusters: number | null;
  subUsers: number | null;
  /** False when IOsense did not give the device list: then nothing is compared. */
  devicesChecked: boolean;
  locations: AccountLocationCheck[];
  warnings: string[];
}

const MISSING_SHOWN = 12;

export async function accountOverview(token: string, organisation: string, signIn: "iosense" | "app"): Promise<AccountOverview> {
  const details = await accountDetails(token);
  const inAccount = new Set(details.deviceIds);
  const devicesChecked = !details.warnings.includes("the devices");
  const mapped = mappedDevicesByLocation(organisation);
  return {
    name: details.name,
    email: details.email,
    userId: details.userId,
    // The organisation of the session, which is what every saved setting is kept under.
    organisation,
    role: details.role,
    signIn,
    devices: details.devicesTotal,
    clusters: details.clusters,
    subUsers: details.subUsers,
    devicesChecked,
    locations: readLocations(organisation).map((location) => {
      const ids = mapped[location.id] ?? [];
      const missing = devicesChecked ? ids.filter((id) => !inAccount.has(id)) : [];
      return { id: location.id, name: location.name, mapped: ids.length, found: devicesChecked ? ids.length - missing.length : 0, missing: missing.slice(0, MISSING_SHOWN), missingCount: missing.length };
    }),
    warnings: details.warnings,
  };
}
