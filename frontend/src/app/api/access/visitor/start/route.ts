import { connection, NextResponse } from "next/server";
import { adminNames } from "@/security/users";

/**
 * The start of a visit: the names of the Admins a visitor can meet, for the "Whom to Meet" list.
 * Names only: nothing else of the account registry leaves the server.
 */
export async function POST() {
  await connection();
  return NextResponse.json({ success: true, hosts: adminNames() }, { headers: { "Cache-Control": "no-store" } });
}
