import "server-only";
import { AccountPanel, AccountPanelError } from "./AccountPanel";
import { accountOverview, type AccountOverview } from "@/services/dashboard/accountOverview";
import { accountIdentity } from "@/services/iosense/account";
import { IOsenseError } from "@/services/iosense/client";

/**
 * The IOsense account the application is locked to, read on the server with the session's own token
 * (master user only): the Overview tab of the Administration page.
 */
export async function AccountSection({ token, organisation, signIn }: { token: string; organisation: string; signIn: "iosense" | "app" }) {
  let read: { account: AccountOverview } | { error: string };
  try {
    const identity = await accountIdentity(token);
    read =
      identity.role === "master"
        ? { account: await accountOverview(token, organisation, signIn) }
        : { error: identity.role === "sub" ? "The IOsense session in use is a sub-user's, not the master account's. Sign in with an SSO token of the master account." : "IOsense did not say whether this account is a master account. Reload the page in a moment." };
  } catch (e) {
    const expired = e instanceof IOsenseError && e.isAuthError;
    if (!expired) console.error("[admin] could not read the IOsense account:", (e as Error)?.message);
    read = { error: expired ? "The IOsense session has expired. Sign in again with a fresh SSO token." : `Could not read the IOsense account: ${(e as Error)?.message || "IOsense did not answer"}.` };
  }
  return "account" in read ? <AccountPanel account={read.account} /> : <AccountPanelError message={read.error} />;
}
