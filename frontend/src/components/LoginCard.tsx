interface LoginCardProps {
  error?: string;
}

/**
 * Signed-out screen. Sign-in is by IOsense portal launch only, so this just
 * says how to get in, and shows the reason when a sign-in attempt failed.
 */
export function LoginCard({ error }: LoginCardProps) {
  return (
    <div className="flex w-full max-w-md flex-col items-center gap-4 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
      <img src="/dashboard/eternal-logo.png" alt="eternal" width={2678} height={880} className="h-10 w-auto" />
      {error ? (
        <p
          role="alert"
          data-testid="login-error"
          className="w-full rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}
      <p data-testid="signed-out-message" className="text-sm leading-6 text-[#646465]">
        You are not signed in. Open this dashboard from the IOsense portal to see it.
      </p>
    </div>
  );
}
