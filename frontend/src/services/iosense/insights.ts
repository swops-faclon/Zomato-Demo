import "server-only";
import { iosenseRequest } from "./client";

export interface UserInsight {
  _id?: string;
  insightID: string;
  insightName?: string;
  tags?: string[];
  [key: string]: unknown;
}

export interface InsightResult<TResult = Record<string, unknown>> {
  _id: string;
  insightID: string;
  resultName?: string;
  result: TResult;
  tags?: string[];
  invocationTime?: string;
  createdAt?: string;
  updatedAt?: string;
}

/** Bruce answers either a bare array or `{ data: [...] }`. */
function listOf<T>(response: unknown): T[] {
  if (Array.isArray(response)) return response as T[];
  const data = (response as { data?: unknown } | null)?.data;
  if (Array.isArray(data)) return data as T[];
  const nested = (data as { data?: unknown } | null)?.data;
  return Array.isArray(nested) ? (nested as T[]) : [];
}

// functionId: fetchUserInsights
// PUT /api/account/bruce/userInsight/fetch/paginated
/** The Bruce insights this user can read. */
export async function fetchUserInsights(
  token: string,
  page = 1,
  count = 100,
): Promise<UserInsight[]> {
  const res = await iosenseRequest<unknown>(
    "/api/account/bruce/userInsight/fetch/paginated",
    {
      method: "PUT",
      token,
      body: { pagination: { page, count }, sort: { createdAt: -1 } },
      timeoutMs: 30000,
    },
  );
  return listOf<UserInsight>(res);
}

export interface InsightResultQuery {
  page?: number;
  count?: number;
  filter?: Record<string, unknown>;
  projection?: Record<string, unknown>;
  sort?: Record<string, 1 | -1>;
}

// functionId: fetchInsightResult
// PUT /api/account/bruce/insightResult/fetch/paginated/{insightID}
/** One page of result documents of an insight, newest first by default. */
export async function fetchInsightResults<TResult = Record<string, unknown>>(
  token: string,
  insightID: string,
  { page = 1, count = 50, filter, projection, sort = { invocationTime: -1 } }: InsightResultQuery = {},
): Promise<InsightResult<TResult>[]> {
  const res = await iosenseRequest<unknown>(
    `/api/account/bruce/insightResult/fetch/paginated/${encodeURIComponent(insightID)}`,
    {
      method: "PUT",
      token,
      body: {
        pagination: { page, count },
        ...(filter ? { filter } : {}),
        ...(projection ? { projection } : {}),
        sort,
      },
      timeoutMs: 30000,
    },
  );
  return listOf<InsightResult<TResult>>(res);
}
