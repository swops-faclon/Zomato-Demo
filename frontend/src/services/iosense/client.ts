import "server-only";
import { IOSENSE_BASE_URL, IOSENSE_ORGANISATION } from "@/auth/config";

export class IOsenseError extends Error {
  constructor(
    message: string,
    readonly status: number,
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
}

/** One request to the IOsense connector API. Throws IOsenseError on any failure. */
export async function iosenseRequest<T>(
  path: string,
  { method = "GET", token, body, timeoutMs = 20000 }: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    organisation: IOSENSE_ORGANISATION,
    "ngsw-bypass": "true",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${IOSENSE_BASE_URL}${path}`, {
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
    throw new IOsenseError(errors || `IOsense answered HTTP ${res.status}`, res.status);
  }
  return json as T;
}
