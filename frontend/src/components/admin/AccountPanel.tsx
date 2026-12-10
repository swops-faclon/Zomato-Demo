import type { AccountOverview } from "@/services/dashboard/accountOverview";

const chip = "whitespace-nowrap rounded-full border px-3 py-1 text-[12px] font-semibold";
const ok = "border-[#008542] bg-[#F3FBF4] text-[#008542]";
const quiet = "border-[#CBD5E2] bg-[#F1F5FA] text-[#40566D]";
const warn = "border-[#F2D58A] bg-[#FFF8E1] text-[#7A5600]";

function Stat({ value, label, testid }: { value: number | string; label: string; testid: string }) {
  return (
    <div className="min-w-0 rounded border border-[#CBD5E2] bg-[#F7F9FC] px-4 py-3">
      <div data-testid={testid} className="text-[24px] font-bold leading-tight text-[#192839]">{value}</div>
      <div className="text-[12.5px] text-[#40566D]">{label}</div>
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
  const th = "whitespace-nowrap px-4 py-2 text-left text-[12px] font-bold";
  const td = "border-t border-[#CBD5E2] px-4 py-2.5";
  return (
    <section data-testid="account-panel" data-role={account.role} data-sign-in={account.signIn} className="flex flex-col gap-4 rounded-lg border-2 border-[#2F55D4] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">IOsense account</p>
          <h2 data-testid="account-name" className="mt-1 truncate text-[22px] font-bold leading-tight text-[#192839]">{account.name || account.email || "IOsense account"}</h2>
          <p className="mt-0.5 break-words text-[13px] text-[#40566D]">
            <span data-testid="account-email">{account.email || "No e-mail address given by IOsense"}</span> · Organisation <span data-testid="account-organisation" className="font-semibold text-[#192839]">{account.organisation}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span data-testid="account-role" className={`${chip} ${account.role === "master" ? ok : warn}`}>{account.role === "master" ? "Master account" : account.role === "sub" ? "Sub-user account" : "Role not given by IOsense"}</span>
          <span className={`${chip} ${quiet}`}>{account.signIn === "iosense" ? "Signed in with IOsense SSO" : "Admin sign-in · SSO session kept on the server"}</span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat value={account.devices} label="Devices in the account" testid="account-devices" />
        <Stat value={account.clusters ?? "--"} label="Clusters in the account" testid="account-clusters" />
        <Stat value={account.subUsers ?? "--"} label="Sub-users in IOsense" testid="account-subusers" />
        <Stat value={account.devicesChecked ? `${found} / ${mapped}` : "--"} label="Device IDs mapped here, found in the account" testid="account-mapped" />
      </div>
      <div className="overflow-x-auto rounded border border-[#CBD5E2]">
        <table data-testid="account-locations" className="w-full min-w-[560px] border-collapse text-[14px] text-[#192839]">
          <thead>
            <tr className="bg-[#E6EBFA]">
              <th className={th}>Location</th>
              <th className={`${th} text-right`}>Device IDs mapped here</th>
              <th className={`${th} text-right`}>Found in the account</th>
              <th className={th}>Check</th>
            </tr>
          </thead>
          <tbody>
            {account.locations.map((l) => (
              <tr key={l.id} data-testid={`account-location-${l.id}`} data-mapped={l.mapped} data-found={l.found}>
                <td className={`${td} font-semibold`}>{l.name}</td>
                <td className={`${td} text-right`}>{l.mapped}</td>
                <td className={`${td} text-right`}>{account.devicesChecked ? l.found : "--"}</td>
                <td className={`${td} text-[13px]`}>
                  {!account.devicesChecked ? (
                    <span className="text-[#40566D]">Not checked: IOsense did not give the devices.</span>
                  ) : l.mapped === 0 ? (
                    <span className="text-[#40566D]">No device mapped yet.</span>
                  ) : l.missingCount === 0 ? (
                    <span className="font-semibold text-[#008542]">Every device ID is in this account.</span>
                  ) : (
                    <span className="text-[#B42318]">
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
        <p role="status" data-testid="account-warning" className="rounded border border-[#F2D58A] bg-[#FFF8E1] px-4 py-2.5 text-[13px] text-[#7A5600]">IOsense did not give {account.warnings.join(", ")}. The rest is shown.</p>
      ) : null}
    </section>
  );
}

/** The panel when IOsense could not be read. */
export function AccountPanelError({ message }: { message: string }) {
  return (
    <section data-testid="account-panel-error" role="status" className="rounded-lg border border-[#F2D58A] bg-[#FFF8E1] px-5 py-4 text-[14px] text-[#7A5600]">
      <p className="text-[12px] font-bold uppercase tracking-[0.08em]">IOsense account</p>
      <p className="mt-1">{message}</p>
    </section>
  );
}
