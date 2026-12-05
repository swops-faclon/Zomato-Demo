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

const LOCK = <path d="M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13v-9ZM12 14.5v2.5" />;
const BADGE = <path d="M6 4h12v16H6V4Zm4-1.5h4V5h-4V2.5ZM12 12a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM8.5 16.5c.6-1.7 2-2.5 3.5-2.5s2.9.8 3.5 2.5" />;

/** A dialog of the journey: to the side of the view, so Jenny stays in sight. */
function Dialog({ id, testId, icon, title, sub, onSubmit, children }: { id: string; testId: string; icon: ReactNode; title: string; sub?: string; onSubmit: (e: FormEvent) => void; children: ReactNode }) {
  return (
    <div className="j-shade j-shade-side">
      <form className="j-card j-pass" role="dialog" aria-modal="true" aria-labelledby={id} data-testid={testId} onSubmit={onSubmit} noValidate>
        <div className="j-lock"><Icon size={26}>{icon}</Icon></div>
        <h2 id={id}>{title}</h2>
        {sub ? <p className="j-sub">{sub}</p> : null}
        {children}
      </form>
    </div>
  );
}

/** The password check of an Admin (User ID) or an Employer (employee name and badge number). */
function PasswordDialog({ journey }: { journey: Journey }) {
  const employer = journey.role === "employer";
  const [userId, setUserId] = useState(journey.account?.userId ?? "");
  const [employeeName, setEmployeeName] = useState(journey.account?.displayName ?? "");
  const [badge, setBadge] = useState(journey.account?.badge ?? "");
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
    const problem = await journey.submit(employer ? { employeeName, badge, password } : { userId, password });
    if (problem) {
      // Wrong entry: the user stays at reception and may try again.
      setError(problem);
      setPassword("");
      setBusy(false);
      field.current?.focus();
    }
  };
  return (
    <Dialog id="j-pass-title" testId="j-password" icon={LOCK} title={`${journey.role ? ROLE_LABEL[journey.role] : ""} sign-in`} sub="Please enter your password to continue." onSubmit={onSubmit}>
      {employer ? (
        <>
          <label>
            <span>Employee Name</span>
            <input data-testid="j-employee" value={employeeName} onChange={(e) => setEmployeeName(e.target.value)} autoComplete="off" spellCheck={false} required />
          </label>
          <label>
            <span>Badge Number</span>
            <input data-testid="j-badge" value={badge} onChange={(e) => setBadge(e.target.value)} autoComplete="off" inputMode="numeric" spellCheck={false} required />
          </label>
        </>
      ) : (
        <label>
          <span>User ID</span>
          <input data-testid="j-userid" value={userId} onChange={(e) => setUserId(e.target.value)} autoComplete="username" spellCheck={false} required />
        </label>
      )}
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
    </Dialog>
  );
}

/** A searchable list in a small pop-up: the Admins a visitor can meet, as the server gives them. */
function HostPicker({ hosts, value, onChange }: { hosts: string[]; value: string; onChange: (host: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const shown = hosts.filter((h) => h.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="j-pick">
      <button type="button" className="j-pick-btn" data-testid="j-host" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>{value || "Select a person"}</span>
        <i aria-hidden="true">▾</i>
      </button>
      {open ? (
        <div className="j-pick-pop" data-testid="j-host-pop">
          <input data-testid="j-host-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name" autoFocus spellCheck={false} aria-label="Search by name" />
          <ul role="listbox" aria-label="Whom to meet">
            {shown.map((h) => (
              <li key={h} role="option" aria-selected={h === value}>
                <button
                  type="button"
                  data-testid="j-host-option"
                  onClick={() => {
                    onChange(h);
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  {h}
                </button>
              </li>
            ))}
            {shown.length === 0 ? <li className="j-pick-none">No match</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Visitor: name, Visitor ID and whom to meet. */
function RegisterDialog({ journey }: { journey: Journey }) {
  const draft = journey.visitor!;
  const [name, setName] = useState(draft.name);
  const [visitorId, setVisitorId] = useState(draft.visitorId);
  const [host, setHost] = useState(draft.host);
  const [error, setError] = useState("");
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const problem = !name.trim() ? "Please enter your full name." : !visitorId.trim() ? "Please enter your Visitor ID." : !host ? "Please choose whom you would like to meet." : "";
    if (problem) {
      setError(problem);
      journey.speak(problem);
      return;
    }
    setError("");
    journey.saveDetails({ name: name.trim(), visitorId: visitorId.trim(), host });
  };
  return (
    <Dialog id="j-reg-title" testId="j-register" icon={BADGE} title="Visitor registration" sub="Please fill in your details for today's visit." onSubmit={onSubmit}>
      <label>
        <span>Visitor Name</span>
        <input data-testid="j-visitor-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} placeholder="Full name" required />
      </label>
      <label>
        <span>Visitor ID</span>
        <input data-testid="j-visitor-id" value={visitorId} onChange={(e) => setVisitorId(e.target.value)} autoComplete="off" maxLength={60} placeholder="Identification number" spellCheck={false} required />
      </label>
      <div className="j-field">
        <span>Whom to Meet</span>
        <HostPicker hosts={draft.hosts} value={host} onChange={setHost} />
      </div>
      {error ? <p role="alert" className="j-error" data-testid="j-error">{error}</p> : null}
      <button type="submit" className="j-primary" data-testid="j-continue">Continue</button>
    </Dialog>
  );
}

export function JourneyUI({ journey }: { journey: Journey }) {
  const { phase } = journey;
  const lines = useRef<HTMLDivElement>(null);
  const count = journey.chat.length;
  useEffect(() => {
    lines.current?.scrollTo({ top: lines.current.scrollHeight });
  }, [count, journey.typing]);
  const chatOn = ["greet", "password", "thanks", "noAccess", "walkToLift", "talk", "register", "confirm"].includes(phase);
  // The conversation can be made small, and opened again.
  const [small, setSmall] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const answer = async (yes: boolean) => {
    if (confirming) return;
    setConfirming(true);
    setConfirmError("");
    const problem = await journey.confirmVisit(yes);
    if (problem) setConfirmError(problem);
    setConfirming(false);
  };
  const visitorRole = journey.role === "visitor";
  const liftOn = ["doorsOpen1", "enterLift", "choose", "doorsClose2", "ride2", "doorsOpen3", "exitLift"].includes(phase);
  const name = journey.account?.displayName ?? "";
  const last = journey.chat[journey.chat.length - 1];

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
          <div className="j-top" data-testid="j-place" data-screens={journey.screens ? "on" : "off"} data-result={journey.deskResult}>
            <b>Ground Floor · Reception</b>
            <span>Drag to look around</span>
          </div>
          <button type="button" className="t3-btn j-cancel" data-testid="j-cancel" onClick={journey.cancel}>✕ Exit to building overview</button>
          {journey.canSkip ? <button type="button" className="t3-btn j-skip" data-testid="j-skip" title="Skip this walk. The conversation and the checks at reception are not skipped." onClick={journey.skip}>Skip Animation »</button> : null}
        </>
      ) : null}

      {chatOn ? (
        <section className="j-chat" aria-label="Conversation with Jenny" data-testid="j-chat" data-small={small}>
          <header>
            <i aria-hidden="true">J</i>
            <b data-testid="j-chat-name">Jenny – Receptionist</b>
            <button type="button" className="j-sound" data-testid="j-sound" aria-pressed={journey.sound} title={journey.sound ? "Voices are on" : "Voices are off"} aria-label={journey.sound ? "Switch the voices off" : "Switch the voices on"} onClick={journey.toggleSound}>
              <Icon size={18}>{journey.sound ? <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4Zm11.5-.5a4 4 0 0 1 0 6m2.5-8.5a7.5 7.5 0 0 1 0 11" /> : <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4Zm11.5.5 5 5m0-5-5 5" />}</Icon>
            </button>
            <button type="button" className="j-sound" data-testid="j-minimize" aria-expanded={!small} title={small ? "Open the conversation" : "Minimize the conversation"} aria-label={small ? "Open the conversation" : "Minimize the conversation"} onClick={() => setSmall((v) => !v)}>
              <Icon size={18}>{small ? <path d="M6 14l6-6 6 6" /> : <path d="M6 10l6 6 6-6" />}</Icon>
            </button>
          </header>
          {small ? (
            <p className="j-last" data-testid="j-last">{journey.typing ? "Jenny is typing…" : last ? `${last.name}: ${last.text}` : ""}</p>
          ) : (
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
          )}
          {phase === "confirm" ? (
            <div className="j-confirm" data-testid="j-confirm">
              {confirmError ? <p role="alert" className="j-error" data-testid="j-error">{confirmError}</p> : null}
              <button type="button" className="j-primary" data-testid="j-yes" disabled={confirming} onClick={() => answer(true)}>Yes, Continue</button>
              <button type="button" className="j-second" data-testid="j-no" disabled={confirming} onClick={() => answer(false)}>No, Change Details</button>
            </div>
          ) : null}
          {phase === "noAccess" ? <button type="button" className="j-primary" data-testid="j-return" onClick={journey.cancel}>Return to building overview</button> : null}
        </section>
      ) : null}

      {phase === "password" ? <PasswordDialog journey={journey} /> : null}
      {phase === "register" && journey.visitor ? <RegisterDialog journey={journey} /> : null}

      {liftOn ? (
        <div className="j-lift" role="status" data-testid="j-lift" data-level={journey.level} data-doors={doorsOpen(phase) ? "open" : "closed"} data-moving={journey.moving ? "up" : "no"}>
          <span>Elevator</span>
          <b>{journey.moving ? "▲ " : ""}{journey.level === "G" ? "G" : `Floor ${journey.level}`}</b>
          <small>{journey.moving ? "Going up" : doorsOpen(phase) ? "Doors open" : "Doors closed"}{visitorRole ? " · Destination: Floor 5" : ""}</small>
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
