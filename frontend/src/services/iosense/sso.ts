import "server-only";
import { DEFAULT_SITE } from "@/auth/iosenseSite";
import type { IOsenseSite } from "@/auth/iosenseSiteRules";
import { iosenseRequest, IOsenseError } from "./client";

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
  /** IOsense's id of the user's organisation. */
  organisation?: string;
  /** The IOsense site that accepted the token. */
  site: IOsenseSite;
}

/** Each site gets this long to answer, so three tries still fit in the token's minute. */
const SITE_TIMEOUT_MS = 12000;

/**
 * Exchange a one-time IOsense SSO token for an access token (JWT), at the first of `sites` where
 * IOsense answers (auth/iosenseSiteRules.ts). A site where nothing IOsense answered (no such
 * address, no answer, a page that is not IOsense's) is passed over; an answer from IOsense,
 * a refusal too, is final: the token goes no further.
 */
export async function validateSSOToken(ssoToken: string, sites: IOsenseSite[] = [DEFAULT_SITE]): Promise<SSOResult> {
  let missed: unknown = null;
  for (const site of sites) {
    try {
      const res = await iosenseRequest<SSOResponse>(`/api/retrieve-sso-token/${encodeURIComponent(ssoToken)}`, { site, timeoutMs: SITE_TIMEOUT_MS });
      if (!res.token) throw new Error("IOsense returned no access token");
      return {
        token: res.token.replace(/^Bearer\s+/i, ""),
        userId: res.userId,
        organisation: res.organisation,
        site,
      };
    } catch (e) {
      if (e instanceof IOsenseError && !e.fromIOsense) {
        console.error(`[auth] no IOsense answered at ${site.api}:`, e.message);
        missed = e;
        continue;
      }
      throw e;
    }
  }
  throw missed ?? new Error("No IOsense site answered");
}
