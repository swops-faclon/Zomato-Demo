// Server-side IOsense SDK calls. Every function takes the session token first.
export { IOsenseError } from "./client";
export { validateSSOToken } from "./sso";
export { getUserDetails, type UserProfile } from "./user";
export { getMasterAccounts, getSubUsers, listAccountSubUsers, type AccountRef, type IOsenseSubUser, type IOsenseSubUserList } from "./subUsers";
export { accountDetails, accountIdentity, accountDeviceIds, type AccountDetails, type AccountIdentity, type AccountRole } from "./account";
export { findUserDevices, type Device, type DevicePage, type DeviceSensor } from "./devices";
export {
  getLastDataPoints,
  getDataByTimeRange,
  getAutoDownSampledData,
  type DataPoint,
  type DataSeries,
  type DeviceSensorPair,
  type DownSampledQuery,
  type LastDataPoint,
} from "./deviceData";
export { getWidgetData, type WidgetConfig, type WidgetData, type WidgetDataRequest } from "./widget";
export {
  fetchUserInsights,
  fetchInsightResults,
  type InsightResult,
  type UserInsight,
} from "./insights";
