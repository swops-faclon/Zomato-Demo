"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Role } from "@/security/users";
import { doorsOpen, inLobby, ROLE_LABEL, type Journey } from "./useJourney";

/** The dialogs and the conversation of the sign-in journey, over the 3D view. */

const ROLE_ICON: Record<Role, ReactNode> = {
  // Shield with a tick, a briefcase, a visitor's badge.
  admin: <path d="M12 3 5 6v5c0 4.4 2.9 8.3 7 9.5 4.1-1.2 7-5.1 7-9.5V6l-7-3Zm-3 9 2.2 2.2L15.5 10" />,
  employer: <path d="M4 8h16v11H4V8Zm5 0V5.5h6V8M4 13h16M11 13v1.6h2V13" />,
  visitor: <path d="M6 4h12v16H6V4Zm4-1.5h4V5h-4V2.5ZM12 12a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM8.5 16.5c.6-1.7 2-2.5 3.5-2.5s2.900.8 3.5 2.5" />,
};
const ROLE_NOTE: Record<Role, string> = { admin: "Building administration", employer: "Staff of the building", visitor: "Guests and visitors" };
const ROLES: Role[] = ["admin", "employer", "visitor"];

function Icon({ children, size = 34 }: { children: ReactNode; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function PasswordDialog({ journey }: { journey: Journey }) {
  const [userId, setUserId] = useState(journey.account?.userId ?? "");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const problem = await journey.submit(userId, password);
    if (problem) {
      // Wrong entry: the user stays at reception and may try again.
      setError(problem);
      setPassword("");
      setBusy(false);
      field.current?.focus();
    }
  };
  return (
    <div className="j-shade j-shade-side">
      <form className="j-card j-pass" role="dialog" aria-modal="true" aria-labelledby="j-pass-title" data-testid="j-password" onSubmit={onSubmit}>
        <div className="j-lock"><Icon size={26}><path d="M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13v-9ZM12 14.5v2.5" /></Icon></div>
        <h2 id="j-pass-title">{journey.role ? ROLE_LABEL[journey.role] : ""} sign-in</h2>
        <p className="j-sub">Please enter your password to continue.</p>
        <label>
          <span>User ID</span>
          <input data-testid="j-userid" value={userId} onChange={(e) => setUserId(e.target.value)} autoComplete="username" spellCheck={false} required />
        </label>
        <label>
          <span>Password</span>
          <span className="j-passrow">
            <input ref={field} data-testid="j-pass" type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            <button type="button" className="j-eye" data-testid="j-show" aria-pressed={show} aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((s) => !s)}>
              {show ? "Hide" : "Show"}
            </button>
          </span>
        </label>
        {error ? <p role="alert" className="j-error" data-testid="j-error">{error}</p> : null}
        <button type="submit" className="j-primary" data-testid="j-submit" disabled={busy}>{busy ? "Checking…" : "Submit"}</button>
      </form>
    </div>
  );
}

export function JourneyUI({ journey }: { journey: Journey }) {
  const { phase } = journey;
  const lines = useRef<HTMLDivElement>(null);
  const count = journey.chat.length;
  useEffect(() => {
    lines.current?.scrollTo({ top: lines.current.scrollHeight });
  }, [count, journey.typing]);
  const chatOn = ["greet", "password", "thanks", "noAccess", "walkToLift"].includes(phase);
  const liftOn = ["doorsOpen1", "enterLift", "choose", "doorsClose2", "ride2", "doorsOpen3", "exitLift"].includes(phase);
  const name = journey.account?.displayName ?? "";

  return (
    <>
      {phase === "roles" ? (
        <div className="j-shade">
          <div className="j-card j-roles" role="dialog" aria-modal="true" aria-labelledby="j-roles-title" data-testid="j-roles">
            <h2 id="j-roles-title">Sign in as</h2>
            <p className="j-sub">Choose your role to enter the building.</p>
            <div className="j-rolegrid">
              {ROLES.map((role) => (
                <button key={role} type="button" className="j-role" data-testid={`j-role-${role}`} onClick={() => journey.chooseRole(role)}>
                  <Icon>{ROLE_ICON[role]}</Icon>
                  <b>{ROLE_LABEL[role]}</b>
                  <small>{ROLE_NOTE[role]}</small>
                </button>
              ))}
            </div>
            <button type="button" className="j-plain" data-testid="j-roles-close" onClick={journey.cancel}>Cancel</button>
          </div>
        </div>
      ) : null}

      {inLobby(phase) ? (
        <>
          <div className="j-top" data-testid="j-place">
            <b>Ground Floor · Reception</b>
            <span>Drag to look around</span>
          </div>
          <button type="button" className="t3-btn j-cancel" data-testid="j-cancel" onClick={journey.cancel}>✕ Exit to building overview</button>
        </>
      ) : null}

      {chatOn ? (
        <section className="j-chat" aria-label="Conversation with Jenny" data-testid="j-chat">
          <header>
            <i aria-hidden="true">J</i>
            <b data-testid="j-chat-name">Jenny – Receptionist</b>
            <button type="button" className="j-sound" data-testid="j-sound" aria-pressed={journey.sound} title={journey.sound ? "Voices are on" : "Voices are off"} aria-label={journey.sound ? "Switch the voices off" : "Switch the voices on"} onClick={journey.toggleSound}>
              <Icon size={18}>{journey.sound ? <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4Zm11.5-.5a4 4 0 0 1 0 6m2.5-8.5a7.5 7.5 0 0 1 0 11" /> : <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4Zm11.5.5 5 5m0-5-5 5" />}</Icon>
            </button>
          </header>
          <div className="j-lines" ref={lines} aria-live="polite">
            {journey.chat.map((line, i) => (
              <p key={i} className={`j-line j-${line.from}`} data-testid="j-line" data-from={line.from}>
                <small>{line.name}</small>
                <span>{line.text}</span>
              </p>
            ))}
            {journey.typing ? (
              <p className="j-line j-jenny j-typing" data-testid="j-typing" aria-label="Jenny is typing">
                <small>Jenny</small>
                <span><i /><i /><i /></span>
              </p>
            ) : null}
          </div>
          {phase === "noAccess" ? <button type="button" className="j-primary" data-testid="j-return" onClick={journey.cancel}>Return to building overview</button> : null}
        </section>
      ) : null}

      {phase === "password" ? <PasswordDialog journey={journey} /> : null}

      {liftOn ? (
        <div className="j-lift" role="status" data-testid="j-lift" data-level={journey.level} data-doors={doorsOpen(phase) ? "open" : "closed"} data-moving={journey.moving ? "up" : "no"}>
          <span>Elevator</span>
          <b>{journey.moving ? "▲ " : ""}{journey.level === "G" ? "G" : `Floor ${journey.level}`}</b>
          <small>{journey.moving ? "Going up" : doorsOpen(phase) ? "Doors open" : "Doors closed"}</small>
        </div>
      ) : null}

      {phase === "choose" ? (
        <div className="j-shade j-shade-light">
          <div className="j-card j-floors" role="dialog" aria-modal="true" aria-labelledby="j-floors-title" data-testid="j-floors">
            <h2 id="j-floors-title">Which floor would you like to visit, {name} Sir?</h2>
            <div className="j-floorgrid">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <button key={n} type="button" className="j-floor" data-testid={`j-floor-${n}`} onClick={() => journey.pickFloor(n)}>
                  <b>{n}</b>
                  <small>Floor {n}</small>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <div className="j-veil" data-on={journey.veil} data-testid="j-veil" aria-hidden="true" />
    </>
  );
}
