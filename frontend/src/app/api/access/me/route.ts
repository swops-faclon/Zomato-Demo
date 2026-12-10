import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { viewerInfo, viewerOf } from "@/security/viewer";

/** GET /api/access/me: who is using this browser, as far as access goes (master user, sub-user with its grants, or nobody identified). */
export async function GET() {
  const store = await cookies();
  return NextResponse.json({ success: true, data: viewerInfo(viewerOf((name) => store.get(name)?.value)) }, { headers: { "Cache-Control": "no-store" } });
}
