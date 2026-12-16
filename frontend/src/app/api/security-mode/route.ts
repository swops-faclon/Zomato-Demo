import { cookies } from "next/headers";
import { connection, NextResponse } from "next/server";
import { isSecurityModeOn } from "@/security/mode";
import { accessMark, viewerOf } from "@/security/viewer";

/**
 * The Security Mode setting, read-only, so an open page can notice a change made by the
 * administrator. There is no way to write the setting through the application.
 * `access`: the mark of what this browser's person may do now (accessMark), so an open page also notices
 * that the master user changed their access, suspended them or gave them another floor.
 */
export async function GET() {
  // Read at request time, never at build time.
  await connection();
  const store = await cookies();
  return NextResponse.json({ enabled: isSecurityModeOn(), access: accessMark(viewerOf((name) => store.get(name)?.value)) }, { headers: { "Cache-Control": "no-store" } });
}
