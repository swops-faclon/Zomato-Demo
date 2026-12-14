import type { AccountOverview } from "@/services/dashboard/accountOverview";
import { accent, chip, eyebrow, good, quiet, warnNote } from "./styles";

function Figure({ value, label, testid }: { value: number | string; label: string; testid: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 border-[#18223A] px-6 py-4 [&:not(:first-child)]:border-l max-lg:[&:nth-child(3)]:border-l-0 max-lg:[&:nth-child(n+3)]:border-t">
      <div data-testid={testid} className="text-[28px] font-bold leading-tight tracking-[-0.02em]">{value}</div>
      <div className="text-[12.5px] text-[#95A3BB]">{label}</div>
    </div>
  );
}

/**
 * The IOsense account this application is locked to, on the Overview tab of the Administration page (master user
 * only): who signed in, the organisation, what the account holds in IOsense, and whether the device
 * IDs saved for each location are devices of this account.
 */
export function AccountPanel({ account }: { account: AccountOverview }) {
  const mapped = account.locations.reduce((n, l) => n + l.mapped, 0);
  const found = account.locations.reduce((n, l) => n + l.found, 0);
  const th = "whitespace-nowrap px-6 py-2.5 text-left text-[11.5px] font-bold uppercase tracking-[0.07em] text-[#66758F]";
  const td = "border-t border-[#18223A] px-6 py-3";
  const n = (value: number) => (value === 0 ? "font-medium text-[#66758F]" : "font-semibold");
  return (
    <section data-testid="account-panel" data-role={account.role} data-sign-in={account.signIn} className="loc-box overflow-hidden !rounded-2xl">
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 pb-[18px] pt-5">
        <div className="min-w-0">
          <p className={eyebrow}>IOsense account</p>
          <h2 data-testid="account-name" className="mt-1.5 truncate text-[22px] font-bold leading-tight">{account.name || account.email || "IOsense account"}</h2>
          <p className="mt-1 break-words text-[13px] text-[#95A3BB]">
            <span data-testid="account-email">{account.email || "No e-mail address given by IOsense"}</span> · Organisation <span data-testid="account-organisation" className="font-semibold text-[#E8EDF7]">{account.organisation}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span data-testid="account-role" className={`${chip} ${account.role === "master" ? good : accent}`}>{account.role === "master" ? "Master account" : account.role === "sub" ? "Sub-user account" : "Role not given by IOsense"}</span>
          <span className={`${chip} ${quiet}`}>{account.signIn === "iosense" ? "Signed in with IOsense SSO" : "Admin sign-in · SSO session kept on the server"}</span>
        </div>
      </div>
      <div className="grid grid-cols-2 border-t border-[#18223A] lg:grid-cols-[1fr_1fr_1fr_1.35fr]">
        <Figure value={account.devices} label="Devices in the account" testid="account-devices" />
        <Figure value={account.clusters ?? "--"} label="Clusters in the account" testid="account-clusters" />
        <Figure value={account.subUsers ?? "--"} label="Sub-users in IOsense" testid="account-subusers" />
        <Figure value={account.devicesChecked ? `${found} / ${mapped}` : "--"} label="Device IDs mapped here, found in the account" testid="account-mapped" />
      </div>
      <div className="relative overflow-x-auto">
        <table data-testid="account-locations" className="w-full min-w-[640px] border-collapse text-[14px]">
          <thead>
            <tr className="border-t border-[#18223A] bg-[#0C1426]">
              <th className={th}>Location</th>
              <th className={`${th} !text-right`}>Device IDs mapped here</th>
              <th className={`${th} !text-right`}>Found in the account</th>
              <th className={th}>Check</th>
            </tr>
          </thead>
          <tbody>
            {account.locations.map((l) => (
              <tr key={l.id} data-testid={`account-location-${l.id}`} data-mapped={l.mapped} data-found={l.found}>
                <td className={`${td} font-semibold`}>{l.name}</td>
                <td className={`${td} text-right ${n(l.mapped)}`}>{l.mapped}</td>
                <td className={`${td} text-right ${account.devicesChecked ? n(l.found) : "text-[#66758F]"}`}>{account.devicesChecked ? l.found : "--"}</td>
                <td className={`${td} text-[13px]`}>
                  {!account.devicesChecked ? (
                    <span className="text-[#95A3BB]">Not checked: IOsense did not give the devices.</span>
                  ) : l.mapped === 0 ? (
                    <span className="text-[#95A3BB]">No device mapped yet.</span>
                  ) : l.missingCount === 0 ? (
                    <span className="font-semibold text-[#53C556]">Every device ID is in this account.</span>
                  ) : (
                    <span className="text-[#F97066]">
                      <b>{l.missingCount} not in this account:</b> {l.missing.join(", ")}
                      {l.missingCount > l.missing.length ? ` and ${l.missingCount - l.missing.length} more` : ""}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {account.warnings.length ? (
        <p role="status" data-testid="account-warning" className={`${warnNote} m-4 mt-1`}>IOsense did not give {account.warnings.join(", ")}. The rest is shown.</p>
      ) : null}
    </section>
  );
}

/** The panel when IOsense could not be read. */
export function AccountPanelError({ message }: { message: string }) {
  return (
    <section data-testid="account-panel-error" role="status" className="loc-box !rounded-2xl px-6 py-4 text-[14px] text-[#FBB315]">
      <p className={eyebrow}>IOsense account</p>
      <p className="mt-1.5">{message}</p>
    </section>
  );
}

/** The panel while IOsense is read. */
export function AccountPanelLoading() {
  return (
    <section role="status" data-testid="account-panel-loading" className="loc-box flex items-center gap-3 !rounded-2xl px-6 py-5 text-[14px] text-[#C7D3FF]">
      <span aria-hidden className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[rgba(169,186,255,0.25)] border-t-[#A9BAFF] motion-reduce:animate-none" />
      Reading the IOsense account…
    </section>
  );
}
