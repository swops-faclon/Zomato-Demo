import "server-only";
import { IOsenseError, iosenseRequest } from "./client";

export interface DeviceSensorPair {
  devID: string;
  sensor: string;
}

export interface DataPoint {
  time: string; // ISO timestamp
  value: number;
}

export interface LastDataPoint extends DeviceSensorPair {
  /** ISO timestamp, or "N/A" when the sensor has never reported. */
  time: string;
  /** null when the sensor has never reported. */
  value: number | null;
  unit?: string;
}

// functionId: getLastDPsofDevicesAndSensorCalibrated
// PUT /api/account/deviceData/getLastDPsofDevicesAndSensorProcessed
/** Latest calibrated value of each device/sensor pair, in one request. */
export async function getLastDataPoints(
  token: string,
  devices: DeviceSensorPair[],
): Promise<LastDataPoint[]> {
  if (devices.length === 0) return [];
  const res = await iosenseRequest<{ data?: LastDataPoint[] }>(
    "/api/account/deviceData/getLastDPsofDevicesAndSensorProcessed",
    { method: "PUT", token, body: { devices } },
  );
  return Array.isArray(res.data) ? res.data : [];
}

// functionId: getDataByTimeRangeWithCalibration
// GET /api/account/deviceData/getDataCalibration/{devID}/{sensor}/{sTime}/{eTime}/{calibration}
/** Raw readings of one sensor between two epoch-ms timestamps. */
export async function getDataByTimeRange(
  token: string,
  devID: string,
  sensor: string,
  sTimeMs: number,
  eTimeMs: number,
  calibration = true,
): Promise<DataPoint[]> {
  const res = await iosenseRequest<{ data?: DataPoint[][] }>(
    `/api/account/deviceData/getDataCalibration/${encodeURIComponent(devID)}/${encodeURIComponent(
      sensor,
    )}/${sTimeMs}/${eTimeMs}/${calibration}`,
    { token, timeoutMs: 60000 },
  );
  return res.data?.[0] ?? [];
}

export interface DownSampledQuery extends DeviceSensorPair {
  sTime: number; // epoch ms
  eTime: number; // epoch ms
  /** Max data points per series. */
  downscale: number;
  calibration?: boolean;
}

export interface DataSeries extends DeviceSensorPair {
  points: DataPoint[];
}

const RETRY_DELAYS_MS = [500, 1500, 3000];
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// functionId: getDeviceAutoDownSampledData
// PUT /api/account/widget/getAutoDownSampledData
/**
 * Time series for many device/sensor pairs in one request, downsampled by the
 * server. The endpoint fails transiently (HTTP 200 with success:false), so
 * non-auth failures are retried a few times.
 */
export async function getAutoDownSampledData(
  token: string,
  devConfig: DownSampledQuery[],
): Promise<DataSeries[]> {
  if (devConfig.length === 0) return [];
  type Raw = DeviceSensorPair & { data?: Record<string, number> };

  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) await delay(RETRY_DELAYS_MS[attempt - 1]);
    try {
      const res = await iosenseRequest<{ data?: Raw[] }>(
        "/api/account/widget/getAutoDownSampledData",
        { method: "PUT", token, body: { devConfig }, timeoutMs: 60000 },
      );
      return (res.data ?? []).map((series) => ({
        devID: series.devID,
        sensor: series.sensor,
        points: Object.entries(series.data ?? {})
          .filter(([, value]) => Number.isFinite(value))
          .map(([time, value]) => ({ time, value })),
      }));
    } catch (e) {
      if (e instanceof IOsenseError && e.isAuthError) throw e;
      lastError = e;
    }
  }
  throw lastError;
}
