import "server-only";
import { iosenseRequest } from "./client";

// functionId: getUserDetails
// GET /api/account/getUserDetails

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  organisation: string;
  isSubUser: boolean;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** The profile comes either bare or wrapped in `data` / `data.user`; accept all. */
function unwrap(json: unknown): Obj {
  if (!isObj(json)) return {};
  if (isObj(json.data)) return isObj(json.data.user) ? json.data.user : json.data;
  return json;
}

export async function getUserDetails(token: string): Promise<UserProfile> {
  const body = unwrap(await iosenseRequest<unknown>("/api/account/getUserDetails", { token }));
  const idDoc = isObj(body.userID) ? body.userID : null;
  const detail = isObj(body.userDetail) ? body.userDetail : body;
  const personal = isObj(detail.personalDetails) ? detail.personalDetails : null;
  const name = personal && isObj(personal.name) ? personal.name : null;
  const org = isObj(body.organisation) ? body.organisation : null;

  return {
    userId: str(idDoc?._id) || str(body.userID) || str(body.id) || str(body._id),
    name: [str(name?.first), str(name?.last)].filter(Boolean).join(" "),
    email: str(body.email) || str(idDoc?.email),
    organisation: str(org?.orgName) || str(body.organisation),
    isSubUser: idDoc?.isSubUser === true,
  };
}
