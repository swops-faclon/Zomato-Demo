import "server-only";
import { siteOfToken } from "@/auth/iosenseSite";
import type { IOsenseSite } from "@/auth/iosenseSiteRules";

export class IOsenseError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** IOsense itself answered (a JSON answer). False: no answer, or a page that is not IOsense's. */
    readonly fromIOsense = false,
  ) {
    super(message);
    this.name = "IOsenseError";
  }
  /** IOsense rejected the token: the user has to sign in again. */
  get isAuthError() {
    return this.status === 401 || this.status === 403;
  }
}

interface RequestOptions {
  method?: "GET" | "PUT" | "POST";
  /** JWT without the "Bearer " prefix. Omit for the public SSO exchange. */
  token?: string;
  body?: unknown;
  timeoutMs?: number;
  /** The IOsense site to ask. Default: the site that issued the token (auth/iosenseSite.ts). */
  site?: IOsenseSite;
}

/** One request to the IOsense connector API. Throws IOsenseError on any failure. */
export async function iosenseRequest<T>(
  path: string,
  { method = "GET", token, body, timeoutMs = 20000, site }: RequestOptions = {},
): Promise<T> {
  const target = site ?? siteOfToken(token);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    organisation: target.organisation,
    "ngsw-bypass": "true",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${target.api}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new IOsenseError(
      `Could not reach IOsense (${(e as Error)?.message ?? "network error"})`,
      0,
    );
  }

  const json = (await res.json().catch(() => null)) as
    | { success?: boolean; errors?: unknown }
    | null;

  if (!res.ok || json === null || json.success === false) {
    const errors = Array.isArray(json?.errors) ? json.errors.join(", ") : "";
    throw new IOsenseError(errors || `IOsense answered HTTP ${res.status}`, res.status, json !== null);
  }
  return json as T;
}
