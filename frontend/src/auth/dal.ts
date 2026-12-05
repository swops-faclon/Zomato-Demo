import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getSession, type Session } from "./session";

/** Session or redirect to /login. Call from Server Components behind <Suspense>. */
export const requireSession = cache(async (): Promise<Session> => {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
});

/** Ends a session IOsense no longer accepts (expired / revoked JWT). */
export function endExpiredSession(): never {
  redirect("/api/auth/logout?reason=expired");
}
