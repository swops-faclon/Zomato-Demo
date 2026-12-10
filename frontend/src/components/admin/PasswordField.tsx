"use client";

import { useState, type InputHTMLAttributes } from "react";

/** What a new sub-user password must hold; the server checks the same (security/subUsers.ts). */
export const PASSWORD_RULE = "At least 8 characters, with an upper-case letter, a number and a special character.";

/**
 * A password box with an eye button: pressed, the typed password is shown; pressed again, it is
 * hidden. It shows only what is typed in this box now; a saved password is never sent to the browser.
 */
export function PasswordField({ className = "", ...input }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [shown, setShown] = useState(false);
  const testId = (input as { "data-testid"?: string })["data-testid"];
  return (
    <span className="relative block">
      <input {...input} type={shown ? "text" : "password"} className={`${className} pr-11`} />
      <button
        type="button"
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        title={shown ? "Hide password" : "Show password"}
        data-testid={testId ? `${testId}-eye` : undefined}
        onClick={() => setShown((v) => !v)}
        className="absolute bottom-0 right-0 flex h-[38px] w-[40px] cursor-pointer items-center justify-center rounded text-[#40566D] hover:text-[#2F55D4]"
      >
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {shown ? null : <path d="M4 4l16 16" />}
        </svg>
      </button>
    </span>
  );
}
