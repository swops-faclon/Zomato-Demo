import "server-only";
import { iosenseRequest } from "./client";

// functionId: validateSSOToken
// GET /api/retrieve-sso-token/{token}  (one-time use, expires ~60s after issue)

interface SSOResponse {
  success: boolean;
  token?: string; // "Bearer <JWT>"
  organisation?: string;
  userId?: string;
}

export interface SSOResult {
  /** JWT without the "Bearer " prefix. */
  token: string;
  userId?: string;
  organisation?: string;
}

/** Exchange a one-time IOsense SSO token for an access token (JWT). */
export async function validateSSOToken(ssoToken: string): Promise<SSOResult> {
  const res = await iosenseRequest<SSOResponse>(
    `/api/retrieve-sso-token/${encodeURIComponent(ssoToken)}`,
  );
  if (!res.token) throw new Error("IOsense returned no access token");
  return {
    token: res.token.replace(/^Bearer\s+/i, ""),
    userId: res.userId,
    organisation: res.organisation,
  };
}
