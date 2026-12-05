"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { INVALID_LOGIN_MESSAGE } from "@/security/message";
import { VISITOR_FLOOR } from "@/security/permissions";
import type { PublicUser, Role } from "@/security/users";
import { say, stopVoice, warmUpVoice } from "./voice";

/**
 * The sign-in journey of the 3D page (Security Mode ON): role → walk into the ground-floor lobby →
 * Jenny's greeting → the check of that role → walk into the lift → floor → the lift goes up.
 * - Admin: User ID and password; any floor.
 * - Employer: employee name, badge number and password; any floor.
 * - Visitor: their details and whom they meet, not verified; Floor 5 only. This hook is its order of steps; the 3D parts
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
  // Jenny is speaking between two steps: the conversation only, no dialog.
  | "talk"
  // The visitor's steps: details, confirmation.
  | "register"
  | "confirm"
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

/** What the screens on the reception counter show of the check: nothing yet, passed, or refused. */
export type DeskResult = "none" | "ok" | "fail";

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

/** What a user types at reception besides choosing the role. */
export interface Credentials {
  userId?: string;
  employeeName?: string;
  badge?: string;
  password: string;
}

/** The visitor's registration as far as it has come. */
export interface VisitorDraft {
  name: string;
  visitorId: string;
  host: string;
  /** The Admins a visitor can meet, from the server's account registry. */
  hosts: string[];
}

type Answer = { success?: boolean; error?: string; [key: string]: unknown } | null;
async function post(url: string, body: object): Promise<{ ok: boolean; json: Answer }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify(body) });
    const json = (await res.json().catch(() => null)) as Answer;
    return { ok: res.ok && !!json?.success, json };
  } catch {
    return { ok: false, json: { error: "Could not reach the server. Please try again." } };
  }
}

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
  submit: (credentials: Credentials) => Promise<string | null>;
  visitor: VisitorDraft | null;
  saveDetails: (details: { name: string; visitorId: string; host: string }) => void;
  confirmVisit: (yes: boolean) => Promise<string | null>;
  pickFloor: (n: number) => void;
  /** Called by the camera when the walk of a step has ended. */
  arrive: (phase: Phase) => void;
  cancel: () => void;
  /** The monitor and the tablet on the counter are on: from the moment Jenny asks for the details. */
  screens: boolean;
  deskResult: DeskResult;
  /** Jenny says a message that is shown in a dialog (an error), when the voices are on. */
  speak: (text: string) => void;
  /** A walk or lift movement is on that the user may skip. */
  canSkip: boolean;
  /** Ends the movement that is on now. It never skips a conversation, a check or the choice of the floor. */
  skip: () => void;
  /** Goes up by one at each skip: the camera then stands at once where the step ends. */
  jump: number;
}

/** The movements a user may skip: the way in to reception, and the way from reception to the floor. */
const TO_LIFT: Phase[] = ["walkToLift", "doorsOpen1", "enterLift"];
const TO_FLOOR: Phase[] = ["doorsClose2", "ride2", "doorsOpen3", "exitLift"];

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
  const [visitor, setVisitor] = useState<VisitorDraft | null>(null);
  const [jump, setJump] = useState(0);
  const [screens, setScreens] = useState(false);
  const [deskResult, setDeskResult] = useState<DeskResult>("none");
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
  const account = role && role !== "visitor" && accounts ? accounts[role] : null;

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
    setVisitor(null);
    setScreens(false);
    setDeskResult("none");
  };

  /** The user's own line: shown, and heard in the second voice. */
  const userSays = async (name: string, text: string, id: number) => {
    setChat((lines) => [...lines, { from: "user", name, text }]);
    const [ok] = await Promise.all([wait(900, id), soundRef.current ? say(text, "user") : Promise.resolve()]);
    return ok && run.current === id;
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
    if (role === "visitor") {
      // A visitor has no account: Jenny asks for their details and whom they meet.
      if (!(await jenny(`Hello, ${hello}! Welcome to our building.`, id))) return;
      if (!(await wait(500, id))) return;
      if (!(await userSays("Visitor", `${hello}.`, id))) return;
      // Jenny asks for the details: the monitor and the tablet on the counter power on.
      setScreens(true);
      if (!(await jenny("Welcome! May I have your details for today's visit, please?", id))) return;
      const { json } = await post("/api/access/visitor/start", {});
      if (run.current !== id) return;
      const hosts = Array.isArray(json?.hosts) ? (json.hosts as string[]) : [];
      setVisitor({ name: "", visitorId: "", hosts, host: hosts.length === 1 ? hosts[0] : "" });
      setPhase("register");
      return;
    }
    if (!account) {
      // No account is set up for this role: Jenny says so, and nothing opens.
      if (!(await jenny(`Hello, ${hello}.`, id))) return;
      if (!(await jenny(`${ROLE_LABEL[role]} access has not been set up yet. Please contact the administrator.`, id))) return;
      setPhase("noAccess");
      return;
    }
    const name = account.displayName;
    if (role === "employer") {
      if (!(await jenny(`Hello, ${hello}! Welcome to our building.`, id))) return;
      if (!(await wait(500, id))) return;
      if (!(await userSays(name, `${hello}.`, id))) return;
      // Jenny asks for the details: the monitor and the tablet on the counter power on.
      setScreens(true);
      if (!(await jenny(`Welcome, ${name} Sir. May I know your badge number, please?`, id))) return;
      if (!(await wait(500, id))) return;
      if (!(await userSays(name, `My badge number is ${account.badge ?? ""}.`, id))) return;
      if (!(await jenny("Thank you, Sir. Please enter your password to continue.", id))) return;
      setPhase("password");
      return;
    }
    if (!(await jenny(`Hello, ${hello} ${name} Sir.`, id))) return;
    if (!(await wait(500, id))) return;
    if (!(await userSays(name, `${hello}.`, id))) return;
    // Jenny asks for the details: the monitor and the tablet on the counter power on.
    setScreens(true);
    if (!(await jenny("Please enter your password, Sir.", id))) return;
    setPhase("password");
  };

  /** The lift goes to a floor: doors close, the indicator counts up, doors open, the user steps out. */
  const ride = async (n: number, id: number) => {
    setDest(n);
    destRef.current = n;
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
      if (role === "visitor") {
        // A visitor is not asked: the lift goes to their one floor by itself.
        void wait(900, id).then((ok) => {
          if (ok) void ride(VISITOR_FLOOR, id);
        });
        return;
      }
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

  const submit = async (credentials: Credentials): Promise<string | null> => {
    if (phase !== "password" || !role || role === "visitor") return INVALID_LOGIN_MESSAGE;
    const id = run.current;
    const { ok, json } = await post("/api/access/login", { role, ...credentials });
    if (run.current !== id) return null;
    if (!ok || !json?.user) {
      const problem = json?.error || INVALID_LOGIN_MESSAGE;
      setDeskResult("fail");
      speak(problem);
      return problem;
    }
    const user = json.user as PublicUser;
    onGranted(user);
    setDeskResult("ok");
    setPhase("thanks");
    void (async () => {
      if (user.role === "employer") {
        if (!(await jenny(`Thank you, ${user.displayName} Sir. Your access has been verified. Please proceed to the elevator.`, id, 900))) return;
      } else if (!(await jenny("Thank you, Sir.", id, 900))) return;
      if (!(await wait(400, id))) return;
      if (!(await jenny("Please proceed to the elevator, Sir.", id, 1100))) return;
      setPhase("walkToLift");
    })();
    return null;
  };

  const saveDetails = (details: { name: string; visitorId: string; host: string }) => {
    if (phase !== "register" || !visitor) return;
    const id = run.current;
    setVisitor({ ...visitor, ...details });
    setPhase("talk");
    void (async () => {
      if (!(await jenny(`Thank you, ${details.name}. You would like to meet ${details.host}, correct?`, id, 1000))) return;
      setPhase("confirm");
    })();
  };

  const confirmVisit = async (yes: boolean): Promise<string | null> => {
    if (phase !== "confirm" || !visitor) return null;
    if (!yes) {
      setPhase("register");
      return null;
    }
    const id = run.current;
    const { ok, json } = await post("/api/access/visitor/complete", { name: visitor.name, visitorId: visitor.visitorId, host: visitor.host });
    if (run.current !== id) return null;
    if (!ok || !json?.user) {
      const problem = json?.error || "Your visit could not be saved. Please try again.";
      setDeskResult("fail");
      speak(problem);
      return problem;
    }
    onGranted(json.user as PublicUser);
    setDeskResult("ok");
    setPhase("thanks");
    void (async () => {
      if (!(await jenny(`Thank you, ${visitor.name}. Your registration is complete. Please proceed to the elevator. Your destination is the 5th floor, where you will meet ${visitor.host}.`, id, 1000))) return;
      setPhase("walkToLift");
    })();
    return null;
  };

  const speak = (text: string) => {
    if (!soundRef.current) return;
    const id = run.current;
    setSpeaking(true);
    void say(text).then(() => {
      if (run.current === id) setSpeaking(false);
    });
  };

  const canSkip = !veil && (phase === "approach" || TO_LIFT.includes(phase) || TO_FLOOR.includes(phase));
  const skip = () => {
    if (!canSkip) return;
    if (phase === "approach") {
      // The camera stands at reception at once; Jenny's conversation then starts as always.
      setJump((j) => j + 1);
      return;
    }
    // The steps that were waiting for a door or the lift are dropped; nothing of them may still happen.
    run.current += 1;
    clearTimers();
    setMoving(0);
    if (TO_LIFT.includes(phase) && role !== "visitor") {
      // Admin and Employer still choose their floor, standing in the lift.
      setPhase("choose");
      setJump((j) => j + 1);
      return;
    }
    // The floor is known: the visitor's one floor, or the floor that was chosen.
    const floor = role === "visitor" ? VISITOR_FLOOR : destRef.current;
    if (floor === null) return;
    setDest(floor);
    destRef.current = floor;
    setLevel(String(floor));
    setVeil(true);
    setPhase("exitLift");
    setJump((j) => j + 1);
  };

  const pickFloor = (n: number) => {
    if (phase !== "choose" || role === "visitor" || !Number.isInteger(n) || n < 1 || n > 9) return;
    void ride(n, run.current);
  };

  return { phase, role, account, chat, typing, speaking, level, moving, dest, veil, sound, toggleSound, openRoles, chooseRole, submit, visitor, saveDetails, confirmVisit, pickFloor, arrive, cancel, screens, deskResult, speak, canSkip, skip, jump };
}
