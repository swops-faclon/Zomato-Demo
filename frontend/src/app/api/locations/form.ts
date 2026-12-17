import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { viewerOf } from "@/security/viewer";
import { LocationError } from "@/services/dashboard/locationStore";
import { LOCATION_IMAGE_MAX } from "@/services/dashboard/locations";

/** Adding, changing and deleting a location is the master user's only (proxy.ts says the same before the handler is reached). */
export async function onlyMaster(): Promise<NextResponse | null> {
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  return viewer?.kind === "master" ? null : NextResponse.json({ success: false, error: "Only the master user (Admin) can do this." }, { status: 403 });
}

/** The picture sent with a location's form, or null when none was chosen. */
export async function imageOf(form: FormData): Promise<Buffer | null> {
  const sent = form.get("image");
  if (!(sent instanceof Blob) || sent.size === 0) return null;
  if (sent.size > LOCATION_IMAGE_MAX) throw new LocationError("The image is larger than 5 MB.");
  return Buffer.from(await sent.arrayBuffer());
}
