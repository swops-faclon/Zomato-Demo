import "server-only";
import { iosenseRequest } from "./client";

// functionId: findUserDevices
// PUT /api/account/devices/{skip}/{limit}   (skip is a 1-based page number)

export interface Device {
  devID: string;
  devName: string;
  devTypeName: string;
  tags: string[];
  sensorCount: number;
  /** Use sensorId as the `sensor` argument of the data functions. */
  sensors: DeviceSensor[];
}

export interface DeviceSensor {
  sensorId: string;
  sensorName: string;
}

export interface DevicePage {
  devices: Device[];
  totalCount: number;
}

interface RawDevice {
  devID?: string;
  devName?: string;
  devTypeName?: string;
  tags?: unknown;
  sensors?: unknown;
}

function sensorsOf(raw: unknown): DeviceSensor[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is { sensorId: string; sensorName?: string } => typeof s?.sensorId === "string")
    .map((s) => ({ sensorId: s.sensorId, sensorName: s.sensorName || s.sensorId }));
}

interface DevicesResponse {
  success: boolean;
  totalCount?: number;
  data?: RawDevice[] | { data?: RawDevice[]; totalCount?: number };
}

export async function findUserDevices(
  token: string,
  page = 1,
  limit = 10,
): Promise<DevicePage> {
  const res = await iosenseRequest<DevicesResponse>(
    `/api/account/devices/${page}/${limit}`,
    {
      method: "PUT",
      token,
      body: { search: { all: [] }, order: "default", sort: "AtoZ", isHidden: false },
      timeoutMs: 30000,
    },
  );
  const raw = Array.isArray(res.data) ? res.data : (res.data?.data ?? []);
  const nestedTotal = Array.isArray(res.data) ? undefined : res.data?.totalCount;
  const devices = raw
    .filter((d): d is RawDevice & { devID: string } => typeof d?.devID === "string")
    .map((d) => ({
      devID: d.devID,
      devName: d.devName || d.devID,
      devTypeName: d.devTypeName || "",
      tags: Array.isArray(d.tags) ? d.tags.filter((t): t is string => typeof t === "string") : [],
      sensorCount: Array.isArray(d.sensors) ? d.sensors.length : 0,
      sensors: sensorsOf(d.sensors),
    }));
  return { devices, totalCount: res.totalCount ?? nestedTotal ?? devices.length };
}
