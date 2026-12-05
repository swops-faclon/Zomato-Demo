"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { INVALID_LOGIN_MESSAGE } from "@/security/message";
import type { PublicUser, Role } from "@/security/users";
import { say, stopVoice, warmUpVoice } from "./voice";

/**
 * The sign-in journey of the 3D page (Security Mode ON): role → walk into the ground-floor lobby →
 * Jenny's greeting → password → walk into the lift → floor choice → the lift goes up → floor. This hook is its order of steps; the 3D parts
 * (GroundLobby, Walker) and the dialogs (JourneyUI) only show the step they are given.
 *
 * Nothing here decides access: the password is checked by the server (/api/access/login), which
 * sets the access session. Without it the server gives no floor data, whatever this hook does.
 */
export type Phase =
  | "idle"
  | "roles"
  | "approach"
  | "greet"
  | "password"
  | "thanks"
  | "noAccess"
  | "walkToLift"
  | "doorsOpen1"
  | "enterLift"
  | "choose"
  | "doorsClose2"
  | "ride2"
  | "doorsOpen3"
  | "exitLift";

export interface ChatLine {
  from: "jenny" | "user";
  name: string;
  text: string;
}

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", employer: "Employer", visitor: "Visitor" };

/** The greeting for the local time of the user: morning, afternoon, and "Good Evening" for evening and night. */
export function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good Morning";
  if (hour >= 12 && hour < 17) return "Good Afternoon";
  return "Good Evening";
}

const DOOR_MS = 1600;
const FLOOR_MS = 1000;

/** True while the lobby is on screen and the camera is the user's eyes. */
export const inLobby = (phase: Phase) => phase !== "idle" && phase !== "roles";
/** The lift doors stand open in these steps. */
export const doorsOpen = (phase: Phase) => ["doorsOpen1", "enterLift", "choose", "doorsOpen3", "exitLift"].includes(phase);
/** The lift has left the ground floor: its doorway shows the shaft, or the light of the floor it stands at. */
export const liftAway = (phase: Phase) => ["ride2", "doorsOpen3", "exitLift"].includes(phase);

export interface Journey {
  phase: Phase;
  role: Role | null;
  /** The account the conversation is with: the default account of the chosen role. */
  account: PublicUser | null;
  chat: ChatLine[];
  typing: boolean;
  /** Jenny is saying a line right now (her mouth and hands move). */
  speaking: boolean;
  /** What the lift's indicator shows: "G" or a floor number. */
  level: string;
  /** +1 while the lift goes up, 0 while it stands. */
  moving: number;
  dest: number | null;
  /** Jenny's lines are spoken aloud (the user can switch the voice off). */
  sound: boolean;
  toggleSound: () => void;
  /** The light that covers the step out of the lift onto the chosen floor. */
  veil: boolean;
  openRoles: () => void;
  chooseRole: (role: Role) => void;
  submit: (userId: string, password: string) => Promise<string | null>;
  pickFloor: (n: number) => void;
  /** Called by the camera when the walk of a step has ended. */
  arrive: (phase: Phase) => void;
  cancel: () => void;
}

export function useJourney({ accounts, onGranted, onFinish }: { accounts: Record<Role, PublicUser | null> | null; onGranted: (user: PublicUser) => void; onFinish: (floor: number) => void }): Journey {
  const [phase, setPhase] = useState<Phase>("idle");
  const [role, setRole] = useState<Role | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [typing, setTyping] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [level, setLevel] = useState("G");
  const [moving, setMoving] = useState(0);
  const [dest, setDest] = useState<number | null>(null);
  const [veil, setVeil] = useState(false);
  const [sound, setSound] = useState(true);
  const soundRef = useRef(true);
  const toggleSound = () => {
    soundRef.current = !soundRef.current;
    setSound(soundRef.current);
    if (!soundRef.current) stopVoice();
  };
  // Each start or cancel gets a new number; a step that wakes up under an old number stops.
  const run = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const destRef = useRef<number | null>(null);
  const account = role && accounts ? accounts[role] : null;

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current.clear();
  };
  useEffect(
    () => () => {
      clearTimers();
      stopVoice();
    },
    [],
  );

  /** Waits, and says whether this run is still the current one. */
  const wait = (ms: number, id: number) =>
    new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        timers.current.delete(timer);
        resolve(run.current === id);
      }, ms);
      timers.current.add(timer);
    });

  /** Jenny types, then says a line. */
  const jenny = async (text: string, id: number, typingMs = 1400) => {
    setTyping(true);
    if (!(await wait(typingMs, id))) return false;
    setTyping(false);
    setChat((lines) => [...lines, { from: "jenny", name: "Jenny", text }]);
    setSpeaking(true);
    // Her mouth and hands move for as long as the line is heard (or, without sound, for as long as it takes to read).
    const [ok] = await Promise.all([wait(Math.min(3200, 900 + text.length * 45), id), soundRef.current ? say(text) : Promise.resolve()]);
    const current = ok && run.current === id;
    if (current) setSpeaking(false);
    return current;
  };

  const reset = () => {
    run.current += 1;
    clearTimers();
    stopVoice();
    setChat([]);
    setTyping(false);
    setSpeaking(false);
    setLevel("G");
    setMoving(0);
    setDest(null);
    destRef.current = null;
  };

  const openRoles = useCallback(() => {
    warmUpVoice();
    setPhase((p) => (p === "idle" ? "roles" : p));
  }, []);

  const chooseRole = (next: Role) => {
    reset();
    setVeil(false);
    setRole(next);
    setPhase("approach");
  };

  const cancel = () => {
    reset();
    setVeil(false);
    setRole(null);
    setPhase("idle");
  };

  const greet = async (id: number) => {
    const hello = greetingFor(new Date().getHours());
    if (!role) return;
    if (!account) {
      // No account is set up for this role: Jenny says so, and nothing opens.
      if (!(await jenny(`Hello, ${hello}.`, id))) return;
      if (!(await jenny(`${ROLE_LABEL[role]} access has not been set up yet. Please contact the administrator.`, id))) return;
      setPhase("noAccess");
      return;
    }
    if (!(await jenny(`Hello, ${hello} ${account.displayName} Sir.`, id))) return;
    if (!(await wait(500, id))) return;
    setChat((lines) => [...lines, { from: "user", name: account.displayName, text: `${hello}.` }]);
    // The user's own reply is heard too, in a second voice.
    const [answered] = await Promise.all([wait(900, id), soundRef.current ? say(`${hello}.`, "user") : Promise.resolve()]);
    if (!answered || run.current !== id) return;
    if (!(await jenny("Please enter your password, Sir.", id))) return;
    setPhase("password");
  };

  const arrive = (done: Phase) => {
    // Only the step that is on now can end.
    if (done !== phase) return;
    const id = run.current;
    if (done === "approach") {
      setPhase("greet");
      void greet(id);
    } else if (done === "walkToLift") {
      setPhase("doorsOpen1");
      void wait(DOOR_MS, id).then((ok) => ok && setPhase("enterLift"));
    } else if (done === "enterLift") {
      // Inside the lift: the floor is asked for at once. The lift starts after the choice.
      setPhase("choose");
    } else if (done === "exitLift") {
      const floor = destRef.current;
      reset();
      setRole(null);
      setPhase("idle");
      if (floor !== null) onFinish(floor);
      const timer = setTimeout(() => setVeil(false), 500);
      timers.current.add(timer);
    }
  };

  const submit = async (userId: string, password: string): Promise<string | null> => {
    if (phase !== "password" || !role) return INVALID_LOGIN_MESSAGE;
    const id = run.current;
    let user: PublicUser | null = null;
    try {
      const res = await fetch("/api/access/login", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify({ role, userId, password }) });
      const json = (await res.json().catch(() => null)) as { success?: boolean; error?: string; user?: PublicUser } | null;
      if (!res.ok || !json?.success || !json.user) return json?.error || INVALID_LOGIN_MESSAGE;
      user = json.user;
    } catch {
      return "Could not reach the server. Please try again.";
    }
    if (run.current !== id) return null;
    onGranted(user);
    setPhase("thanks");
    void (async () => {
      if (!(await jenny("Thank you, Sir.", id, 900))) return;
      if (!(await wait(400, id))) return;
      if (!(await jenny("Please proceed to the elevator, Sir.", id, 1100))) return;
      setPhase("walkToLift");
    })();
    return null;
  };

  const pickFloor = (n: number) => {
    if (phase !== "choose" || !Number.isInteger(n) || n < 1 || n > 9) return;
    const id = run.current;
    setDest(n);
    destRef.current = n;
    void (async () => {
      setPhase("doorsClose2");
      if (!(await wait(DOOR_MS, id))) return;
      setPhase("ride2");
      setMoving(1);
      for (let f = 1; f <= n; f++) {
        if (!(await wait(FLOOR_MS, id))) return;
        setLevel(String(f));
      }
      if (!(await wait(700, id))) return;
      setMoving(0);
      if (!(await wait(500, id))) return;
      setPhase("doorsOpen3");
      if (!(await wait(DOOR_MS, id))) return;
      setPhase("exitLift");
      // The step out of the lift ends in the light of the floor.
      if (!(await wait(1300, id))) return;
      setVeil(true);
    })();
  };

  return { phase, role, account, chat, typing, speaking, level, moving, dest, veil, sound, toggleSound, openRoles, chooseRole, submit, pickFloor, arrive, cancel };
}
