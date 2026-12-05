import { NextResponse } from "next/server";

/**
 * Redirect with a relative Location. `request.url` carries the host the server is
 * bound to (e.g. 0.0.0.0 or an internal address behind a reverse proxy), so absolute
 * redirects built from it can send the browser to the wrong origin.
 */
export function redirectTo(path: string, status: 303 | 307 = 307): NextResponse {
  return new NextResponse(null, { status, headers: { Location: path } });
}
