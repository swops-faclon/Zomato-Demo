import "server-only";
import { iosenseRequest } from "./client";

// functionId: getWidgetData
// PUT /api/account/ioLensWidget/getWidgetData

export interface WidgetConfig {
  type: "device" | "cluster" | "compute";
  devID?: string;
  clusterID?: string;
  sensor?: string;
  /**
   * Aggregation per time bucket. Verified live: "mean", "min", "max", "lastDP",
   * "consumption" (last − first). "avg", "last" and "first" return "N/A".
   */
  operator: "mean" | "min" | "max" | "sum" | "lastDP" | "consumption" | (string & {});
  /** Verified live: "sum" and "mean" work; "avg" answers "N/A". */
  clusterOperator?: "sum" | "mean" | "avg" | "min" | "max";
  /** Your own label for this series; echoed back on every data point. */
  key: string;
  downscale?: number;
  dataPrecision?: string;
}

export interface WidgetDataRequest {
  startTime: number; // epoch ms
  endTime: number; // epoch ms
  timezone: string; // e.g. "Asia/Kolkata"
  timeBucket: string[]; // e.g. ["year", "month", "day", "hour"]
  timeFrame: string; // e.g. "day", "hour", "month"
  type: string; // e.g. "combinedBarLineChartV2"
  cycleTime: string; // e.g. "00:00"
  config: WidgetConfig[];
}

export interface WidgetDataPoint {
  type: string;
  devID?: string;
  clusterID?: string;
  sensor?: string;
  operator: string;
  key: string;
  /** The aggregated value, or "N/A" when the bucket has no data. */
  data: string | number;
}

export interface WidgetData {
  /** timeFrame → "startMs-endMs" bucket → one point per config entry. */
  data: Record<string, Record<string, WidgetDataPoint[]>>;
  /** timeFrame → bucket → display label, e.g. "03 Dec". */
  labelConfig: Record<string, Record<string, string>>;
}

/** Aggregated (sum/avg/min/max…) values per time bucket: charts and KPIs. */
export async function getWidgetData(
  token: string,
  request: WidgetDataRequest,
): Promise<WidgetData> {
  const res = await iosenseRequest<{ data?: Partial<WidgetData> }>(
    "/api/account/ioLensWidget/getWidgetData",
    { method: "PUT", token, body: request, timeoutMs: 60000 },
  );
  return { data: res.data?.data ?? {}, labelConfig: res.data?.labelConfig ?? {} };
}
