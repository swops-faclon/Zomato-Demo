import { connection, NextResponse } from "next/server";
import { isSecurityModeOn } from "@/security/mode";

/**
 * The Security Mode setting, read-only, so an open page can notice a change made by the
 * administrator. There is no way to write the setting through the application.
 */
export async function GET() {
  // Read at request time, never at build time.
  await connection();
  return NextResponse.json({ enabled: isSecurityModeOn() }, { headers: { "Cache-Control": "no-store" } });
}
