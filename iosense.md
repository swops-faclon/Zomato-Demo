# IOsense API tracking

All calls go to the IOsense site the signed-in user's sign-in came from, from the server only: `https://connector.iosense.io` for IOsense's own portals, the organisation's own connector for a portal on another domain (see "Any IOsense site, no address set" below). `IOSENSE_BASE_URL` pins one.
The browser never holds the IOsense token: it lives in the httpOnly `iosense_session` cookie.

Common headers: `organisation: https://iosense.io` (another site: its portal's address), `ngsw-bypass: true`,
`Content-Type: application/json`, and `Authorization: Bearer <JWT>` on every call except the SSO exchange.

## Authentication (SSO)

| functionId | Method | Endpoint | Code |
|---|---|---|---|
| `validateSSOToken` | GET | `/api/retrieve-sso-token/{token}` | `frontend/src/services/iosense/sso.ts` |

- The SSO token is one-time and expires about 60 seconds after it is generated.
- The response `token` already starts with `Bearer `; it is stripped before it is stored.
- Flow: portal opens the app with `?token=<sso>` → `src/proxy.ts` forwards to
  `GET /api/auth/sso` → exchange → cookie set → redirect to the clean URL.
  The login page has no token or password field; sign-in is only by portal launch.
- A 401/403 from any IOsense call ends the session (`/api/auth/logout?reason=expired`).

## Data

| functionId | Method | Endpoint | Code | Status |
|---|---|---|---|---|
| `getUserDetails` | GET | `/api/account/getUserDetails` | `services/iosense/user.ts` | Ready, no screen yet |
| `findUserDevices` | PUT | `/api/account/devices/{page}/{limit}` (page starts at 1) | `services/iosense/devices.ts` | Ready, no screen yet |
| `getLastDPsofDevicesAndSensorCalibrated` | PUT | `/api/account/deviceData/getLastDPsofDevicesAndSensorProcessed` | `services/iosense/deviceData.ts` `getLastDataPoints` | Used by the dashboard (latest values) |
| `getDataByTimeRangeWithCalibration` | GET | `/api/account/deviceData/getDataCalibration/{devID}/{sensor}/{sTime}/{eTime}/{calibration}` | `deviceData.ts` `getDataByTimeRange` | Used by Operations: the time of a MIN / MAX, and the readings of an interval meter added up (`operations.ts`) |
| `getDeviceAutoDownSampledData` | PUT | `/api/account/widget/getAutoDownSampledData` | `deviceData.ts` `getAutoDownSampledData` | Ready, no screen yet |
| `getWidgetData` | PUT | `/api/account/ioLensWidget/getWidgetData` | `services/iosense/widget.ts` | Used by the dashboard (today's consumption) |
| `fetchUserInsights` | PUT | `/api/account/bruce/userInsight/fetch/paginated` | `services/iosense/insights.ts` | Ready, no screen yet |
| `fetchInsightResult` | PUT | `/api/account/bruce/insightResult/fetch/paginated/{insightID}` | `insights.ts` `fetchInsightResults` | Ready, no screen yet |

Client components reach the same functions through `POST /api/iosense/{functionId}`
(helper: `frontend/src/services/iosenseApi.ts` `pullIOsenseData`).

## Dashboard (home page)

The home page is a live dashboard of the Gurgaon 5th floor. The server builds it in
`frontend/src/services/dashboard/data.ts` with two IOsense requests, and the browser
refreshes it every 60 seconds through `GET /api/dashboard`.

- `getLastDPsofDevicesAndSensorCalibrated`: one call for every "latest value" below.
- Global time picker (top left), default Current Month: Today, Yesterday, Current Week, Previous Week, Previous 7 Days, Current Month, Previous Month, Previous 3 Months, Previous 12 Months, Current Year, Previous Year, or a custom start/end date and time (up to 400 days). Dates are site time (Asia/Kolkata); weeks run Monday to Sunday. It sets the period of the consumption figures only (`GET /api/dashboard?start=<epoch ms>&end=<epoch ms>`, sent to `getWidgetData` as startTime/endTime); every other box shows the latest value.
- `getWidgetData` with operator `consumption`, from midnight (Asia/Kolkata) of the first picked day to the end of the last picked day (or now), daily buckets added up:
  today's kWh of each energy meter and BTU meter.

The device mapping lives in `frontend/src/services/dashboard/config.ts`.

| Dashboard box | Device (devID) | Sensors |
|---|---|---|
| Zone A / B / C / D / E / F | `BMSINT_PP6` / `PP1` / `PP2` / `PP3` / `PP4` / `PP5` | `TEMP`, `HMD` |
| Server Room, UPS Room, Battery Room | `BMSINT_PP7`, `BMSINT_PP8`, `BMSINT_PP9` | `TEMP`, `HMD` |
| Battery Room hydrogen (H) | `BMSINT_PP12_N` | `D0` gas concentration |
| Server WLD, UPS WLD | `BMSINT_PP10`, `BMSINT_PP11` | `D0`–`D3` status of leak zones 1–4 |
| Energy table, Total Consumption, Today's EB | `ZMGBMS_T1`, `T2`, `T3`, `T4`, `T8`, `T9` | `D30` active energy import (kWh) |
| Peak Demand (Now) | same six meters | `D1` total active power (kW), summed |
| Average Temperature | the six zone devices | `TEMP`, averaged |
| Total HVAC Consumption, BTU 3 | `BMSINT_PP29` | `D6` cooling energy (kWh), today's consumption |
| VRV Server Room Unit 1 / 2 | `ZMGBMS_Y1` | see "VRV unit pop-ups" below |
| VRV UPS Room Unit 1 / 2, Battery Room Unit 1 / 2 | `ZMGBMS_Y5` | see "VRV unit pop-ups" below |
| VRV Meeting Room-13 | `ZMGBMS_AE6` | room `D20`, error `D19` |
| Yoga ST1 / ST3 Location | none (was `BMSINT_PP41` / `BMSINT_PP42`, `D22`, `D21`, `D20`) | values removed 2026-12-04 at the user's request; the card and its rows stay, empty, and the sensors are no longer requested |
| AHU(ST1), AHU(ST3), Cafeteria Csu | `BMSINT_PP40` | `D5`/`D6` ST1 auto/manual, `D7`/`D8` ST3 auto/manual, `D2`/`D3`/`D4` on/off/trip |
| UPS-1 … UPS-4 | `ZMGBMS_Z1` … `ZMGBMS_Z4` | `RSSI` (Network Strength): ON / OFF of the card |

Mapping notes (checked against live values on 2026-12-04):

- The `ZMGBMS_R*` 5th-floor climate and leak devices stopped reporting on 2026-10-16.
  The `BMSINT_PP*` devices carry the same numbering and report now, so the dashboard uses those.
- Chosen by name and sensor layout, not confirmed by the site team: which `ZMGBMS_Y5` block is
  which UPS / Battery room unit, the Meeting Room-13 block of `ZMGBMS_AE6`, AHU(ST1)/(ST3) =
  the CSU panel's SS1/SS3 selector, Cafeteria Csu = the 5th-floor CSU, and the UPS order Z1–Z4.
- Not available in IOsense: a generator (DG) energy sensor on the meters, so every DG box
  shows "—"; a device for BTU 2 and BTU 3; the meaning of the leak-zone status codes
  (shown as raw codes, e.g. `1 · 3 · 3 · 3`) and of VRV error codes (shown as `Code 661`).

## Verification status (2026-12-04, live account)

Signed in with a real SSO token and ran every function through `/api/iosense/{functionId}`:

| Function | Result |
|---|---|
| `validateSSOToken` | Signed in; session cookie set |
| `getUserDetails` | Returned the account profile. Body is the bare user (no `success` wrapper); `userID.organisation` is an id, not a name |
| `findUserDevices` | 279 devices. Shape: `{ success, data: { totalCount, order, sort, data: [...] } }`; each sensor is `{ sensorId, sensorName, globalName }` |
| `getLastDataPoints` | 279 pairs in one call. A sensor that never reported answers `time: "N/A", value: null` |
| `getDataByTimeRange` | Returned 1-minute readings, newest first |
| `getAutoDownSampledData` | Returned a downsampled series, oldest first |
| `getWidgetData` | Shape: `{ data: { [timeFrame]: { "startMs-endMs": [...] } }, labelConfig }`. Operators that returned values: `mean`, `min`, `max`, `lastDP`, `consumption`. `avg`, `last`, `first` return `"N/A"`. `sum` and `count` returned values that do not look like a sum or a count; treat as unverified |
| `fetchUserInsights` | Call succeeds; this account has 0 insights. Shape: `{ data: { data: [], totalCount, pagination } }` |
| `fetchInsightResult` | Not run: the account has no insight to read |

The Playwright signed-in dashboard test needs a real session: either
`IOSENSE_SSO_TOKEN=<fresh one-time token>` or `E2E_SESSION_COOKIE=<iosense_session cookie value>`,
then `npm run test:e2e` in `frontend/`. Run on 2026-12-04 with a live session: 8 of 8 passed.

### Total Consumption comparison card

- Source: cluster `Gurgoan 5th floor Total Consumption` (id `69cf8c8568be9480195bb430`): meters ZMGBMS_T1…T10, grid energy (D30) plus generator energy (D66). Found with `PUT /api/account/load-entities-gen/{page}/{limit}` (search by name).
- Values: `getWidgetData` with `type: "cluster"`, `operator: "consumption"`, `clusterOperator: "sum"`, `timeFrame: "month"`; called twice per refresh, once for the period of the global time picker and once for the earlier period.
- Earlier period (always the equivalent stretch): whole calendar months → the same number of whole months just before (Nov → Oct, 2025 → 2024); up to 31 days → the same number of days from the same date one month earlier (1–4 Dec → 1–4 Nov), "Last Month"; from 1 January within one year → the same dates one year earlier, "Last Year"; anything else → the period of the same length just before.
- The cluster answers 0 (not "N/A") for a time before its meters existed; the card shows that as "No data".
- Change: ((current − earlier) / earlier) × 100; no percentage when the earlier value is missing or zero.

### Peak Demand and Average Temperature comparison cards (added 2026-12-04)

Same card and same comparison rules as Total Consumption; both follow the global time picker. Code: `clusterValue` in `frontend/src/services/dashboard/data.ts`.

| Card | Cluster | Id | Members | `operator` | `clusterOperator` | Unit |
| --- | --- | --- | --- | --- | --- | --- |
| Peak Demand | `gurgoan 5th floor kw insight` | `6a7ec4102354935e842cb741` | ZMGBMS_T1, T2, T3, T4, T8, T9; D1 (Total Active Power). Members changed in IOsense on 2026-12-04 (was T1…T10); the dashboard reads the cluster by id, so no code change was needed | `mean` | `mean` | kW |
| Average Temperature | `5th Floor Average Temp` | `6ad34e024073936c04e345e0` | BMSINT_PP1…PP9, TEMP | `mean` | `mean` | °C |

- Both use `getWidgetData` with `type: "cluster"` and `timeFrame: "month"`, twice per refresh (picked period and earlier period).
- Peak Demand (changed 2026-12-04 on request, was `max`/`sum`): IOsense gives each month the mean of the six meters' mean kW; the card shows the mean of those monthly figures, weighted by the length of each month's part of the period. This is an average per meter, not a peak.
- Average Temperature is the mean of the monthly means, weighted by the length of each month's part of the period.
- `clusterOperator: "avg"` answers "N/A"; `"mean"` works.
- A point for the running month can come from a short-lived IOsense cache and then carries the `key` of the request that filled the cache, so the code reads the single point of each bucket and does not look it up by key.
- Known bad readings: ZMGBMS_T1 D1 has 5,850 kW in Jan 2026 and 4,660 kW in Mar 2026 (normal peak 11–18 kW). Ranges that include those months (Previous 12 Months, Current Year) show about 545 kW instead of about 8 kW. The dashboard does not filter them.
- No temperature data before Sep 2026 and no power data before Jan 2026; those periods show "No data".

### "Total" box of the Total Energy Consumption card (changed 2026-12-04)

- Source: cluster `Gurgoan 5th  floor Total Consumption` (id `69cf8c8568be9480195bb430`), `operator: "consumption"`, `clusterOperator: "sum"`, `timeFrame: "month"`.
- Today, 00:00 to now (changed from the running calendar month on 2026-12-08). It does not follow the global time picker and has no comparison.
- The EB/DG boxes and the source table below it still follow the time picker and come from the six incomer meters.

### "Today's EB (Grid)" and "Today's DG (Generator)" boxes (changed 2026-12-04)

| Box | Cluster | Id | Members |
| --- | --- | --- | --- |
| Today's EB (Grid) | `Gurgoan 5th  floor Total Consumption` | `69cf8c8568be9480195bb430` | ZMGBMS_T1…T10, D30 + D66 |
| Today's DG (Generator) | `Bangalore 5th Floor DG Total Comsumption` | `6abd6830b04de94b0611ea83` | ZMGBMS_T1…T10, D66 (the name says Bangalore; the members are this floor's meters) |

- `getWidgetData`, `type: "cluster"`, `operator: "consumption"`, `clusterOperator: "sum"`, `timeFrame: "month"`; two requests per cluster: today (00:00 to now) and the whole previous day.
- Under the value: arrow, difference and percentage against the whole previous day (more = red, up; less = green, down; no change = "0").
- They do not follow the global time picker. An answer of 0 is shown as 0 here (for example, the generator did not run).

### Source table of the Total Energy Consumption card (changed 2026-12-04)

- Rows: ZMGBMS_T1, T2, T3, T4, T8, T9. EB column = sensor D30, DG column = sensor D66, both `operator: "consumption"` (`type: "device"`, `timeFrame: "month"`).
- "Total Consumption" row (changed again 2026-12-04): today's consumption (00:00 to now) of the two clusters behind the "Today's EB / DG" boxes, not the sum of the rows.
- Always today, 00:00 to now (changed from the running month on 2026-12-04); it does not follow the global time picker.
- A meter with no D66 reading today shows 0 in the DG column (IOsense answers "N/A" for it); a real reading is shown as it is.
- Only the three headline cards still follow the time picker.

### Total HVAC Consumption card (changed 2026-12-04)

- The reading of `BMSINT_PP29` `D6` moved from the BTU 1 box to the BTU 3 box; BTU 1 and BTU 2 have no device.
- **Dummy data (asked for by the user, 2026-12-04):** BTU 1 shows a fixed 18.5 kWh and BTU 2 a fixed 22.3 kWh (`placeholderKwh` in `config.ts`), not IOsense measurements. Remove them when the meters exist. No device named "BTU" exists in IOsense; `BMSINT_PP29` ("CSU BTU Meter 5th Floor New") is the 5th-floor BTU meter.
- Daily: today's consumption, 00:00 to now (`operator: "consumption"`); it does not follow the global time picker. "Total" is the sum of the boxes, so it is today's figure too.

### Zone and room pop-ups (added 2026-12-04)

Clicking a zone (anywhere inside its coloured boundary, or its box) or the box of a room or leak detector opens its pop-up. One component for all eleven, driven by `ZONE_DETAILS` in `frontend/src/services/dashboard/config.ts`. Code: `frontend/src/components/dashboard/ZoneDetail.tsx`, `TrendChart.tsx`, `ChartMenu.tsx`, `chartExport.ts`, `frontend/src/services/dashboard/zoneTrend.ts`; route `GET /api/zone-trend?zone=<id>&start=<epoch ms>&end=<epoch ms>`.

| Pop-up | Device used (live) | Device named in the request | Sensors |
| --- | --- | --- | --- |
| Zone-A | `BMSINT_PP6` | `ZMGBMS_R6` | `HMD` %, `TEMP` °C |
| Zone-B | `BMSINT_PP1` | `ZMGBMS_R1` | `HMD`, `TEMP` |
| Zone-C | `BMSINT_PP2` | `ZMGBMS_R2` | `HMD`, `TEMP` |
| Zone-D | `BMSINT_PP3` | `ZMGBMS_R3` | `HMD`, `TEMP` |
| Zone-E | `BMSINT_PP4` | `ZMGBMS_R4` | `HMD`, `TEMP` |
| Zone-F (Cafeteria) | `BMSINT_PP5` | `ZMGBMS_R5` | `HMD`, `TEMP` |
| Server Room | `BMSINT_PP7` | `ZMGBMS_R7` ("5th Floor Hub Room") | `HMD`, `TEMP` |
| UPS Room | `BMSINT_PP8` | `ZMGBMS_R8` | `HMD`, `TEMP` |
| Battery Room | `BMSINT_PP9` + hydrogen `BMSINT_PP12_N` | `ZMGBMS_R9` + `ZMGBMS_R12_N` | `HMD`, `TEMP`; hydrogen `D0` (Gas Concentration Value, % vol) |
| Server WLD | `BMSINT_PP10` | `ZMGBMS_R10` | `D0` (Status Zone-1) |
| UPS WLD | `BMSINT_PP11` | `ZMGBMS_R11` | `D0` (Status Zone-1) |

- Why the BMSINT_PP devices: every ZMGBMS_R device has the same sensors but stopped reporting on 16 Oct 2026 (R5 on 3 Sep, R12_N on 10 Aug), so it would show an old value and an empty chart. The BMSINT_PP devices report now and already feed the floor plan's boxes. To use a ZMGBMS_R device, change its id in `ZONE_DETAILS`.
- Latest values: `getLastDPsofDevicesAndSensorCalibrated`, one request per pop-up for all its sensors.
- Trend: `getWidgetData`, `type: "device"`; `operator: "mean"` for `HMD` and `TEMP`, `operator: "lastDP"` for a leak detector's `D0`; `timeFrame` `hour` (range up to 2 days), `day` (up to 93 days) or `month`. Hydrogen is a card only, not charted.
- Temperature status (rooms and zones) from the latest temperature: below 22 °C Cold, 22 to 24 °C (both included) Normal, above 24 °C Hot. Images `frontend/public/dashboard/status-{normal,hot,cold}.svg`.
- WLD boxes on the floor plan (changed 2026-12-04): only `D0` is read (D1 to D3 are no longer requested); the box shows the status picture for its value and no zone-status numbers.
- Leak status (WLD) from the latest `D0`: 1 Healthy, 2 Isolate, 3 Disable, 4 Alarm; any other value "Unknown", no reading "Unavailable". Images `frontend/public/dashboard/leak-{healthy,isolate,disable,alarm}.svg`.
- Each pop-up has its own time picker (eleven ready-made ranges, default Today each time it opens). It sets the period of that pop-up's chart only; it is not linked to the dashboard's picker or to another pop-up.
- Refreshes every 60 s while open.
- Chart menu (three-line button): View In full Screen, and Download SVG / PNG / JPEG / CSV / XLSX / PDF. The files are built in the browser from the readings already on screen; no extra IOsense request and no added library.

### How consumption is read for a time range (checked 2026-12-04)

- `getWidgetData` takes `startTime` / `endTime` in epoch milliseconds and `timezone: "Asia/Kolkata"`. The first and last bucket are cut to the requested range (bucket times are whole seconds), so no day is dropped or added.
- Energy table and BTU: read per calendar month (`timeFrame: "month"`, operator `consumption`). IOsense returns "N/A" for a month in which a meter only started reporting part-way (the 5th-floor meters started in March–June 2026), so those months are read again per day and added up. Reading everything per day was wrong in the other direction: it misses days a meter did not report (for example 7–18 July 2026) and took 20–40 s for a year.
- The cluster's value for the running month can lag by a few minutes on the IOsense side.
- No data exists before March 2026, so Previous Year (2025) is empty.

### Server Room Unit 1 pop-up (added 2026-12-04)

- Opens from the "Server Room Unit 1" tile of the VRV System Status card; no other tile opens one. Device `ZMGBMS_Y1` ("5th Floor Server Room VRV").
- No new request: the readings come with the dashboard's latest values (`getLastDPsofDevicesAndSensorProcessed`, refreshed every 60 s). `D0` was added to that request for this unit.

| Shown | Sensor | Rule |
|---|---|---|
| ON / OFF badge beside the title | `D0` "ON/OFF Command" | 1 = ON, 0 = OFF, anything else or no reading = Unknown |
| Temperature (°C) | `D12` "ROOM TEMPERATURE" | the reading as it is |
| Normal / Malfunction | `D11` "ERROR" | 0 = Normal, any other number = Malfunction, no reading = Unknown |

- The D11 rule was chosen by the user on 2026-12-04. IOsense holds no value mapping for D11; in the 30 days before, it read only 0, 661 and 1055, and D0 read 1, 0 and at times 20737 (shown as Unknown).
- Images: `unit-normal.svg`, `unit-malfunction.svg`, `unit-off.svg` are the uploaded files. No ON file was uploaded, so `unit-on.svg` was made to match the OFF badge (user's choice); replace it when the real one arrives.
- Automation widget (`AutomationWidget.tsx`): a static demonstration. No device, sensor or request; its switch changes only its own picture.
- Layout: provisional, in the style of the zone pop-ups; the user's reference image had not arrived.

### VRV card: Set Point Temperature row (changed 2026-12-04)

- The "Error" row of every VRV tile was replaced by "Set Point Temperature" with a pencil to edit it (asked for by the user).
- Custom automation for demonstration: mapped to no device and no sensor, and no request is made. Every unit starts at 20 °C; an edit (16 to 30 °C) is kept on that screen only and is lost on reload.
- The real set point sensors (`D10`, `D18`, …) and error sensors are still read with the latest values but are not shown in the card; `D11` still drives Normal / Malfunction in the Server Room Unit 1 pop-up.

### VRV unit pop-ups, all units (added 2026-12-04)

Every tile of the VRV card opens its unit's pop-up (same component as Server Room Unit 1, with the same demonstration Automation widget, which is mapped to no device or sensor). Readings come with the dashboard's latest values; no new request.

| Tile | Pop-up title | Device | ON/OFF | Room temperature | Error | Error rule |
|---|---|---|---|---|---|---|
| Server Room Unit 1 | Server Room Unit 1 | `ZMGBMS_Y1` | `D0` | `D12` | `D11` | 0 Normal, else Malfunction |
| Server Room Unit 2 | Server Room – Unit 2 | `ZMGBMS_Y1` | `D4` | `D20` | `D19` | 0 Normal, 1 Malfunction, else Unknown |
| UPS Room Unit 1 | UPS Room – Unit 1 | `ZMGBMS_Y5` | `D0` | `D20` | `D19` | same |
| UPS Room Unit 2 | UPS Room – Unit 2 | `ZMGBMS_Y5` | `D8` | `D36` | `D35` | same |
| Battery Room Unit 1 | Battery Room – Unit 1 | `ZMGBMS_Y5` | `D4` | `D28` | `D27` | same |
| Battery Room Unit 2 | Battery Room – Unit 2 | `ZMGBMS_Y5` | `D12` | `D44` | `D43` | same |
| Meeting Room-13 | Meeting Room-13 | `ZMGBMS_AE6` | `D4` | `D20` | `D19` | same |

- The card tiles of UPS Room Unit 2 and Battery Room Unit 1 were on `D28` and `D36`; they now follow the table (`D36` and `D28`), so tile and pop-up agree (user's choice).
- `ZMGBMS_AE6` was asked for as "Battery Room – Unit 1 (ZMGBMS_AE6)" with temperature `D19` and status `D20`. In IOsense `D19` is "ERROR" and `D20` is "ROOM TEMPERATURE" of "5th Floor Meeting Room-13 VRV", so the IOsense meaning and the name Meeting Room-13 are used (user's choice).
- The error sensors often read 661, which the 0/1 rule shows as Unknown (user's choice).
- Saving a set point with the tick (or Enter) shows a green "Set Point Temperature Updated Successfully" message for 4 s; it is still a screen-only value.

### EB / DG pop-up of the source table (added 2026-12-04)

- Every row of the source table (the six incomers) has an info icon (`public/dashboard/info.svg`, the uploaded file). It opens a pop-up with a line chart of that incomer.
- Route: `GET /api/energy-trend?meter=<devID>&source=eb|dg&start=<ms>&end=<ms>` → `services/dashboard/energyTrend.ts` → `getWidgetData` (`PUT /api/account/ioLensWidget/getWidgetData`), one device and one sensor per request, `operator: "consumption"`, `timeFrame` hour (up to 2 days), day (up to 93 days) or month.

| Source | Sensor | Meters |
|---|---|---|
| EB (default) | `D30` | `ZMGBMS_T1`, `T2`, `T3`, `T4`, `T8`, `T9` |
| DG | `D66` | the same six |

- Parameter: one per feed, "Energy Consumption (kWh)", the counter the table already reads. No other parameter is mapped for these panels in the dashboard, and no parameter list was supplied, so none was invented.
- Settings menu (gear): "Link to Global Time Picker" (off by default), Data Points (on), Data Labels (off), Legends (on), Gradient (off).
  - Linked: the chart uses the dashboard's time picker and follows it; no second picker is shown.
  - Not linked: the chart has its own picker (Today … Previous Year, eleven ranges), starting on Today.
- Each incomer, and each of its two feeds, keeps its own settings and period while the page is open (they reset on reload).
- Three-line menu: full screen and SVG / PNG / JPEG / CSV / XLSX / PDF, as on the zone pop-ups.
- DG reads 0 in every hour checked (no generator running); EB hourly values matched a direct IOsense query.

### Line charts restyled (2026-12-04)

- `TrendChart.tsx` (zone, room, leak and EB / DG pop-ups): smooth lines that never overshoot the readings (monotone cubic), ringed points, dashed grid, a card-style tooltip and pill legend. The values plotted are unchanged.
- EB / DG pop-up: Source and Parameter are styled like the time picker; the kWh axis does not go below 0.

### YOGA card: Total / ON / OFF (changed 2026-12-04)

- Each location (ST1, ST3) shows Total, ON and OFF counts with the uploaded info icon beside Total and OFF, and the ON / OFF badges.
- **Dummy data (asked for by the user):** Total 6, ON 6, OFF 0 were fixed figures at both locations; since the section below this applies to ST3 only. They are fixed figures in `config.ts` (`YOGA_LOCATIONS[].placeholder`). No IOsense device or sensor is mapped to them. Replace them when the real counts are available.

### YOGA card: ST1 live ON / OFF counts (added 2026-12-04)

- Read with the dashboard's latest values (`getLastDPsofDevicesAndSensorProcessed`), refreshed every 60 s. Device `BMSINT_PP41`.

| Purifier | Sensor | IOsense name |
|---|---|---|
| 5th Floor ST-1 AHU Yoga Air Purifier-1 | `D0` | Yoga Device-1 RMS Current (mA) |
| Purifier-2 | `D2` | Yoga Device-2 RMS Current |
| Purifier-3 | `D4` | Yoga Device-3 RMS Current |
| Purifier-4 | `D6` | Yoga Device-4 RMS Current |
| Purifier-5 | `D8` | Yoga Device-5 RMS Current |
| Purifier-6 | `D10` | Yoga Device-6 RMS Current |

- Rule (`services/dashboard/yoga.ts`): ON when the reading is above 60, OFF at 60 or below. Total is the six mapped purifiers. If any reading is missing, ON and OFF show "N/A" rather than a count.
- Requested device was `ZMGBMS_R41`; it has the same sensors but last reported on 2026-10-16, so `BMSINT_PP41` is used. One-line switch in `YOGA_LOCATIONS`.
- Requested sensor for Purifier-4 was `D5`, which IOsense names "Yoga Device-3 Power" (Watt); `D6` is Device-4's current and is used.
- ST3 (added later the same day): the same rule and sensor tags (`D0`, `D2`, `D4`, `D6`, `D8`, `D10`) on `BMSINT_PP42`. Requested device was `ZMGBMS_R42`, which last reported on 2026-09-23. No placeholder figures remain on the YOGA card.

### YOGA card: list of each purifier (added 2026-12-05)

- The info icon beside "Total" (ST1 and ST3) opens a list of the location's six purifiers: exact name, latest reading in mA, and the ON or OFF image. The icon beside OFF lists only the purifiers that are off.
- Same readings and same rule as the counts (`purifierStatus` in `services/dashboard/yoga.ts`: above 60 ON, 60 or below OFF), so list and counts always agree. A purifier with no reading shows "Unavailable" with no image.
- No new request: the readings come with the dashboard's latest values and refresh every 60 s.
- Not yet checked signed in: on 2026-12-05 the IOsense session had expired and the SSO token supplied was rejected ("Invalid or expired token"). The signed-in tests in `src/tests/yoga.spec.ts` are written and need a fresh one-time token to run.

### YOGA card: devices switched to ZMGBMS_R41 / ZMGBMS_R42 (2026-12-05)

- The user chose the named devices: ST1 reads `ZMGBMS_R41`, ST3 reads `ZMGBMS_R42` (same sensor tags `D0`, `D2`, `D4`, `D6`, `D8`, `D10`; Purifier-4 stays on `D6`, also the user's choice).
- When checked on 2026-12-04 these devices had last reported on 2026-10-16 (R41) and 2026-09-23 (R42). The counts and the list show those last readings. When the newest reading is older than 30 minutes, the purifier list says "<device> last sent data on <time>…" and the ON / OFF rows carry the same text as a hover note.
- `BMSINT_PP41` / `BMSINT_PP42` carry the same sensors and were reporting; switching back is the `devID` in `YOGA_LOCATIONS`.
- Verified signed in on 2026-12-05 (31 of 31 tests): both devices answer with their last readings (R41: 2026-10-16 11:34 UTC, R42: 2026-09-23 14:28 UTC), all twelve purifiers above 60 mA, so each location shows Total 6, ON 6, OFF 0 with the "last sent data" note.

### YOGA card: real-time rule, N/A after 5 minutes (2026-12-05)
- Asked for by the user: a data point with no reading for more than 5 minutes shows "N/A".
- `YOGA_REALTIME_MS` (5 minutes) in `services/dashboard/config.ts`. In `data.ts` a purifier reading older than that is dropped: the purifier shows "N/A" in the list (no ON / OFF image), and the location's ON and OFF counts show "N/A". Total stays 6 (the number of mapped purifiers).
- No new API call: the reading time comes from the same `getLastDataPoints` answer.
- Effect today: `ZMGBMS_R41` (last data 2026-10-16) and `ZMGBMS_R42` (last data 2026-09-23) are not reporting, so both locations show N/A. Checked signed in, 31 tests passed.
- Applies to the YOGA card only.

### YOGA card: devices changed to BMSINT_PP41 / BMSINT_PP42 (2026-12-05)
- Asked for by the user: ST1 reads `BMSINT_PP41`, ST3 reads `BMSINT_PP42`. Sensors (`D0`, `D2`, `D4`, `D6`, `D8`, `D10`), the ON above 60 rule and the 5-minute N/A rule are unchanged. Only `devID` in `YOGA_LOCATIONS` changed.

### YOGA card: OFF event history pop-up (added 2026-12-05)
- The info icon beside each location's OFF count opens a pop-up with one red bar per purifier: the number of separate OFF events in a period. It replaces the short list of purifiers that are off (the Total icon still lists all six with their status).
- Devices and sensors: the ones already in `YOGA_LOCATIONS` (`BMSINT_PP41` for ST1, `BMSINT_PP42` for ST3; `D0`, `D2`, `D4`, `D6`, `D8`, `D10`). The request text named `ZMGBMS_R41` and `D5` for Purifier-4; the mapping the user confirmed earlier the same day was kept, as the request also says not to change mappings.
- App route: `GET /api/yoga-off-history?location=st1-location|st3-location&start=&end=` (`services/dashboard/yogaHistory.ts`).
- IOsense call: functionId `getDataByTimeRangeWithCalibration`, `GET /api/account/deviceData/getDataCalibration/{devID}/{sensor}/{sTime}/{eTime}/true`, once per sensor per 10 days of the period, plus one call for the hour before the period (the preceding reading). Readings arrive every 30 seconds.
- Rule (`countOffEvents` in `services/dashboard/yoga.ts`): readings in time order; an OFF event starts when a reading is 60 or below and the one before it was not; it ends with a reading above 60. An OFF period already running before the period is not counted as a new event. A gap is taken for neither ON nor OFF. No readings in the period shows "N/A", not 0.
- The pop-up has its own time picker (default Current Month); each location keeps its own period, apart from the dashboard's picker.
- No dummy data. Checked signed in on 2026-12-05 against the raw readings: 1 Dec to 5 Dec, ST1 Purifier-5 had 1 OFF event, every other purifier 0.

### BMS loading screen (2026-12-05)
- `components/loading/BmsLoadingScreen.tsx` with the picture in `components/loading/BmsScene.tsx`: a general animation of a building management system (a building, ventilation, air handling, cooling, power, water, temperature and humidity signs, sensors, a control hub). No names, no readings, no IOsense call.
- Shown over the home page from the first paint of an open or refresh. It stays at least 2.5 seconds (the length of the animation) and until the dashboard has mounted (`components/loading/ready.ts`), then fades out. After 30 seconds without a dashboard it offers Retry. Background refreshes, period changes and pop-ups never show it again.
- History of the same day: a first loading screen (title "BMS – Building Management System", progress bar, 4 seconds) and a separate equipment overview were removed at the user's request; this animation is the only one.
- Tests of the other features switch it off with localStorage `bms-loader` = `off` (set in `playwright.config.ts`); `src/tests/loading.spec.ts` runs with it on.

### YOGA OFF history: purifier drop-down and monthly view (added 2026-12-05)
- Asked for by the user: a drop-down of all purifiers in the OFF pop-up, each one shown individually on a monthly basis, without affecting the others.
- Drop-down "Air Purifier": "All Air Purifiers" (the comparison chart, default Current Month) and each of the six. One purifier shows its OFF events per month (default Current Year). Each choice keeps its own period; ST1 and ST3 stay apart.
- Route: `GET /api/yoga-off-history?...&sensor=<D0|D2|D4|D6|D8|D10>`. Same IOsense call as before (`getDataByTimeRangeWithCalibration`), for that sensor only, four 10-day pieces at a time. An OFF event is counted in the month it starts in; a month with no readings shows "N/A".
- Checked signed in on 2026-12-05: ST1 Purifier-5 in 2026 had 1 OFF event in Oct, 5 in Nov, 1 in Dec; `BMSINT_PP41` has no readings before Oct 2026.

### AHU ST-1 / AHU ST-3 / CSU run status, ON / OFF (added 2026-12-05)
- Mapping given by the user:

| Equipment | Device | Sensor |
|---|---|---|
| AHU ST-1 | `ZMGBMS_AC1` | `D39` |
| AHU ST-3 | `ZMGBMS_AC1` | `D55` |
| CSU | `BMSINT_PP40` | `D9` |

- Rule (`services/dashboard/runStatus.ts`): 1 = ON, 0 = OFF, anything else (missing or another value) = "Unavailable". No other threshold.
- Read with the dashboard's existing latest-value call (functionId `getLastDPsofDevicesAndSensorCalibrated`); three pairs added to the same request. Served as `runStatus` in `/api/dashboard`; refreshed every 60 seconds with the rest.
- Shown inside the three boxes of the "AHU / CSU Status" card (`components/dashboard/AhuCsuCard.tsx`), as in the user's reference picture: ON / OFF image, name, and an arrow. The arrow opens the details: status, actual reading, device / sensor, time of the reading, and the operating mode (AHU) or panel state (CSU) from `D2`–`D8` that the box showed as text before. A reading that is neither 1 nor 0 shows a grey "N/A" in the box and "Unavailable" in the details.
- Checked signed in on 2026-12-05 07:45 UTC: all three read 0 (OFF).

### AHU / CSU pop-up dashboard (added 2026-12-05)
- The arrow in each box of the "AHU / CSU Status" card opens a pop-up dashboard (`components/dashboard/AhuDetail.tsx`), laid out after the user's reference picture: title card, parameter list, unit diagram, "Supply And Return Air Temperature" chart, its own time picker (Today).
- Asked for by the user: no parameters configured. Only two rows carry values, both already read by the dashboard: Status (run status, `D39` / `D55` / `D9`) and Control Mode (AHU mode or CSU panel state from `BMSINT_PP40` `D2`–`D8`).
- NOT mapped, shown as "—" with no value (nothing is made up): Return Air Temp, Supply Air Temp, ΔT, Filter Status-1/2, Fire Damper Open Status-1/2, Indoor CO2 Level, Chilled Water Valve Feedback, Fresh Air Damper Feedback, Return Air Temp Setpoint, CO2 Setpoint, and both lines of the chart. They need device and sensor IDs from the owner.
- No new IOsense call. Titles are mine and need the owner's confirmation: "AHU 1 / 5th Floor (ST-01)" (from the picture), "AHU 2 / 5th Floor (ST-03)", "CSU / 5th Floor (Cafeteria)".

### AHU 1 pop-up card: live parameters (added 2026-12-05)
- Mapping given by the user, device `ZMGBMS_AC1`:

| Parameter | Sensor | Rule |
|---|---|---|
| Status | `D39` (the run status already used for AHU(ST1) on the main page) | 0 = OFF, 1 = ON |
| Control Mode | `D56` | 0 = MANUAL, 1 = AUTO; anything else "--" |
| Return Air Temp | `D48` | actual reading, °C |
| Supply Air Temp | `D49` | actual reading, °C |
| ΔT | calculated | `D48 - D49`; "--" unless both are read |

- Rules in `services/dashboard/ahu.ts`. Read with the dashboard's existing latest-value call (three pairs added); served in `runStatus[0].card` of `/api/dashboard`; refreshed every 60 seconds, also while the pop-up is open.
- The Control Mode of AHU 1's pop-up now comes from `D56`. The CSU panel sensors `D5`/`D6` are still read for the dashboard API but are no longer shown for AHU 1.
- AHU 2 (ST-03) and CSU pop-ups: unchanged, their card rows are not mapped.
- Status badge: the existing images are kept (grey OFF, green ON). The request text also said "1 = Red indicator"; not applied, pending the owner's word.
- Checked signed in on 2026-12-05: OFF, AUTO, 22.95 °C, 21.71 °C, ΔT 1.24 °C.

### AHU 1 pop-up: parameter list (added 2026-12-05)
- Mapping given by the user, device `ZMGBMS_AC1` (sensor names in IOsense match):

| Row | Sensor | Shown as |
|---|---|---|
| Indoor CO2 Level | `D50` | ppm |
| Chilled Water Valve Feedback | `D51` | % |
| Fresh Air Damper Feedback | `D52` | % |
| Return Air Temp Setpoint | `D53` | °C |
| CO2 Setpoint | `D54` | ppm |
| Filter Status-1 | `D57` | 0 = Clean, 1 = Dirty |
| Filter Status-2 | `D58` | 0 = Clean, 1 = Dirty |
| Fresh Air Damper Status-1 | `D59` | 0 = Close, 1 = Open |
| Fresh Air Damper Status-2 | `D60` | 0 = Close, 1 = Open |

- The two damper rows were named "Fire Damper Open Status-1/2" in the reference picture; for AHU 1 they now carry the user's (and IOsense's) name "Fresh Air Damper Status-1/2". The AHU 2 and CSU pop-ups keep the picture's names and are still not mapped.
- Rules in `services/dashboard/ahu.ts`; a reading that is missing or not 0 / 1 shows "--". Read with the dashboard's existing latest-value call (nine pairs added); served in `runStatus[0].parameters` of `/api/dashboard`; refreshed every 60 seconds.
- Still not mapped: the two lines of the "Supply And Return Air Temperature" chart.
- Checked signed in on 2026-12-05: 385 ppm, 2.1 %, 0.3 %, 20 °C, 500 ppm, Clean, Clean, Close, Close.

### AHU 1 (ST-01) moved to sensors D0–D12; fan animation; temperature chart (changed 2026-12-05)
- Asked for by the user. **This replaces the earlier mapping of AHU 1** (`D39` run status, `D48`–`D60` card and list). The tables above for AHU 1 are kept as history only. AHU ST-3 (`D55`) and CSU (`BMSINT_PP40` `D9`) are not changed.
- Device `ZMGBMS_AC1`, read with `getLastDataPoints` in the dashboard's one request:

| Shown as | Sensor | Rule |
|---|---|---|
| Return Air Temp | `D0` | °C |
| Supply Air Temp | `D1` | °C |
| ΔT | calculated | `D0 - D1`; "--" unless both are read |
| Indoor CO2 Level | `D2` | ppm |
| Chilled Water Valve Feedback | `D3` | % |
| Fresh Air Damper Feedback | `D4` | % |
| Return Air Temp Setpoint | `D5` | °C |
| CO2 Setpoint | `D6` | ppm |
| Status (also the AHU(ST1) box on the main page, and the fan) | `D7` | 0 = OFF, 1 = ON, anything else Unavailable |
| Control Mode | `D8` | 0 = MANUAL, 1 = AUTO |
| Filter Status-1 / -2 | `D9` / `D10` | 0 = Clean, 1 = Dirty |
| Fresh Air Damper Status-1 / -2 | `D11` / `D12` | 0 = Close, 1 = Open |

- Fan and airflow in the pop-up's picture: `D7` = 1 → the fan turns and air arrows move left to right; 0, missing or any other value → still, no arrows. No extra request (same reading as Status).
- Chart "Supply And Return Air Temperature": app route `GET /api/ahu-trend?unit=ahu-st-1&start=&end=` → `getWidgetData` (`type: "combinedBarLineChartV2"`, `cycleTime: "00:00"`, timezone `Asia/Kolkata`), operator `mean` of `D1` (supply) and `D0` (return) per hour, day or month of the pop-up's own period (default Today). Both lines share one axis scale. Refreshed every 60 s. Units without mapped temperature sensors (AHU 2, CSU) get 400 from the route and an empty chart.
- Readings are shown as IOsense gives them. On 2026-12-05 `D3` read -24.94 % and `D4` read -0.1 %: negative feedback values come from the device, not from the app.
- Checked 2026-12-05 on the live account: 24 hourly points of yesterday, all 48 values equal to a direct `getWidgetData` read; card and list values equal to a direct `getLastDataPoints` read.
- Code: `src/services/dashboard/config.ts` (`RUN_STATUS_UNITS`), `ahuTrend.ts`, `src/app/api/ahu-trend/route.ts`, `src/components/dashboard/AhuDetail.tsx`; tests in `src/tests/runStatus.spec.ts`.

### AHU 1 (ST-01) sensor mapping corrected to D32–D44 (2026-12-05)
- Corrected by the user. **This is the current mapping of AHU 1 / ST-1 and replaces the D0–D12 mapping above** (kept as history only). Nothing else changed: same names, units, rules, layout, routes and calls. AHU ST-3 (`D55`) and CSU (`BMSINT_PP40` `D9`) are not changed.
- Device `ZMGBMS_AC1`:

| Sensor | Parameter | Where it is used |
|---|---|---|
| `D32` | Return Air Temperature (°C) | card, ΔT, chart line |
| `D33` | Supply Air Temperature (°C) | card, ΔT, chart line |
| `D34` | Indoor CO2 (ppm) | parameter list |
| `D35` | Chilled Water Feedback (%) | parameter list |
| `D36` | Fresh Air Damper Feedback (%) | parameter list |
| `D37` | Return Air Temperature Setpoint (°C) | parameter list |
| `D38` | CO2 Setpoint (ppm) | parameter list |
| `D39` | Run Status (0 OFF, 1 ON) | AHU(ST1) box on the main page, pop-up Status, fan and airflow |
| `D40` | Mode (0 MANUAL, 1 AUTO) | pop-up Control Mode |
| `D41` / `D42` | Filter Status-1 / -2 (0 Clean, 1 Dirty) | parameter list |
| `D43` / `D44` | Fresh Air Damper Status-1 / -2 (0 Close, 1 Open) | parameter list |

- ΔT = `D32 - D33`. Chart: `getWidgetData` mean of `D33` (supply) and `D32` (return).
- The only code change is the AHU ST-1 entry of `RUN_STATUS_UNITS` in `src/services/dashboard/config.ts`; every card, list row, status, fan and chart reads its sensor from there.
- Checked 2026-12-05 on the live account: all 13 values on screen equal a direct `getLastDataPoints` read of `D32`–`D44`; 24 hourly chart points of yesterday equal a direct `getWidgetData` read.

### AHU 2 (ST-03) pop-up: live sensors D48–D60 (added 2026-12-05)
- Given by the user. Before this, AHU ST-3 had only its run status (`D55`); its pop-up was empty. Now it has the same card, parameter list, fan and chart as AHU 1, with the same names, units and rules. AHU 1 (`D32`–`D44`) and CSU are not changed.
- Device `ZMGBMS_AC1`:

| Sensor | Parameter | Where it is used |
|---|---|---|
| `D48` | Return Air Temperature (°C) | card, ΔT, chart line |
| `D49` | Supply Air Temperature (°C) | card, ΔT, chart line |
| `D50` | Indoor CO2 (ppm) | parameter list |
| `D51` | Chilled Water Feedback (%) | parameter list |
| `D52` | Fresh Air Damper Feedback (%) | parameter list |
| `D53` | Return Air Temperature Setpoint (°C) | parameter list |
| `D54` | CO2 Setpoint (ppm) | parameter list |
| `D55` | Run Status (0 OFF, 1 ON) | AHU(ST3) box on the main page (as before), pop-up Status, fan and airflow |
| `D56` | Mode (0 MANUAL, 1 AUTO) | pop-up Control Mode |
| `D57` / `D58` | Filter Status-1 / -2 (0 Clean, 1 Dirty) | parameter list |
| `D59` / `D60` | Fresh Air Damper Status-1 / -2 (0 Close, 1 Open) | parameter list |

- ΔT = `D48 - D49`. Chart: `GET /api/ahu-trend?unit=ahu-st-3&start=&end=` → `getWidgetData` mean of `D49` (supply) and `D48` (return). The route still answers 400 for the CSU.
- The Control Mode of this pop-up now comes from `D56`, not from the CSU panel sensors `D7`/`D8` of `BMSINT_PP40`.
- The only code change is the AHU ST-3 entry of `RUN_STATUS_UNITS` in `src/services/dashboard/config.ts`.
- Checked 2026-12-05 on the live account: all 13 values on screen equal a direct `getLastDataPoints` read of `D48`–`D60`; 24 hourly chart points of yesterday equal a direct `getWidgetData` read.

### AHU / CSU pop-up: card look while the unit runs (2026-12-05)
- Asked for by the user, from a supplied design. No new sensor and no new request: the look follows the run status already read (`ZMGBMS_AC1` `D39` for ST-1, `D55` for ST-3, `BMSINT_PP40` `D9` for CSU).
- Run status 1: the unit card of the pop-up gets a red frame (`#FF8080`) and a pale red heading (`#FFF1F1`), its fan icon turns red and rotates, Status shows ON, and the unit picture runs its fan and airflow. Run status 0 or no reading: grey frame and heading, grey still fan, OFF or Unavailable.
- Code: `src/components/dashboard/AhuDetail.tsx`.

### AHU 1 / AHU 2 pop-up: new layout (2026-12-05)
- Asked for by the user after a layout proposal. Only the pop-ups of AHU ST-1 and AHU ST-3 changed; the CSU pop-up keeps the first layout. **No sensor, mapping, rule or request changed**: the same readings (`D32`–`D44`, `D48`–`D60` of `ZMGBMS_AC1`) are placed differently.
- Heading: name, place, run status, control mode, "Updated hh:mm" (the time of the run-status reading, site time), the pop-up's time picker. Run status 1: red frame, pale red ground, red turning fan mark.
- Four key numbers: Return Air Temp (with its set point and the difference, return minus set point), Supply Air Temp, ΔT, Indoor CO2 (with its set point and the difference). The differences are plain numbers; no warning limit is applied because none was given.
- Unit picture: damper states and feedback under the damper, filter states under the filters, chilled water valve feedback under the coil, run status under the fan, return and supply temperature at the two ends.
- Chart: one axis for both lines; the return air set point is a dashed line when it is read. `TrendChart` got two optional settings for this (`sharedAxis`, `reference`), off by default, so the other charts are unchanged.
- Code: `src/components/dashboard/AhuUnitView.tsx` (new layout), `AhuParts.tsx` (shared pieces), `AhuDetail.tsx` (pop-up shell, CSU layout, chart).

### CSU pop-up: status, control mode, flow rate and BTU temperatures (added 2026-12-05)
- Asked for by the user. The pop-up of the "Cafeteria Csu" box was an empty layout; it now shows two sections. **Read only: the app sends no command and writes to no device.** The ON / OFF switch is a picture of the feedback (no handler, no focus, no pointer).
- All values come with the dashboard's one `getLastDataPoints` request; no new route, no extra request.

| Function | Device | Sensor | Rule |
|---|---|---|---|
| Static ON / OFF switch, Run Status, Equipment Feedback | `BMSINT_PP40` | `D9` (one reading, read once) | 0 = OFF, 1 = ON, anything else Unknown |
| Trip Indication | `BMSINT_PP40` | `D4` | 1 = TRIP (red), 0 = No Trip (green), anything else Unknown |
| Control Mode | `BMSINT_PP40` | `D7` auto, `D8` manual | `D7` = 1 → AUTO; `D8` = 1 → MANUAL; both 1 → Invalid Mode; neither → Unknown |
| Flow Rate | `BMSINT_PP29` | `D1` | unit from IOsense (`l/h` on 2026-12-05) |
| BTU Temperature 1 | `BMSINT_PP29` | `D4` | unit from IOsense (`°C`) |
| BTU Temperature 2 | `BMSINT_PP29` | `D5` | unit from IOsense (`°C`) |
| ΔT | calculated | `D5 - D4` | "--" unless both are read |

- `BMSINT_PP29` is named "CSU BTU Meter 5th Floor" in IOsense (`D1` Flow Rate, `D4` Temp-1, `D5` Temp-2). Units are taken from the reading, not written in the code.
- The CSU pop-up has no chart and no period picker: its values are the latest readings.
- Note: `D7`/`D8` of `BMSINT_PP40` were first recorded here as "ST3 auto/manual" (`CSU.st3Auto`/`st3Manual`, still read for the dashboard API). The owner now gives them as the CSU's control mode; the CSU pop-up uses them that way.
- Checked 2026-12-05 on the live account: `D9` = 0 (OFF), `D4` = 0 (No Trip), `D7` = 0 and `D8` = 1 (MANUAL), flow 0 l/h, Temp-1 19.74 °C, Temp-2 19.82 °C, ΔT 0.08 °C; each equal to a direct read. The page sends no non-GET request while the card is open and used.
- Code: `src/services/dashboard/csu.ts` (rules), `config.ts` (`CSU_MONITOR`), `data.ts`, `src/components/dashboard/CsuUnitView.tsx`; tests in `src/tests/csu.spec.ts`.

### CSU pop-up in the layout of the AHUs; shorter red highlight (2026-12-05)
- Asked for by the user. **No sensor, mapping or rule changed.**
- CSU pop-up: same layout as AHU 1 / AHU 2, built from the CSU's own readings. Heading: name, place, run status (`BMSINT_PP40` `D9`), control mode (`D7` / `D8`), "Updated hh:mm", the pop-up's time picker. Four key numbers from the BTU meter `BMSINT_PP29`: Flow Rate (`D1`), BTU Temperature 1 (`D4`), BTU Temperature 2 (`D5`), ΔT (`D5 - D4`). Unit picture: BTU meter with the flow, the CSU with the read-only ON / OFF switch (`D9`) and Trip Indication (`D4` of `BMSINT_PP40`).
- The separate "Equipment Feedback" row is removed (it repeated `D9`). `D9` is still shown as the run status and the switch.
- New for the CSU: a chart of BTU Temperature 1 and 2 over the pop-up's own period (default Today). `GET /api/ahu-trend?unit=csu&start=&end=` → `getWidgetData` mean of `BMSINT_PP29` `D4` and `D5` per hour, day or month; in the answer `sensors.supply` is `D4` and `sensors.return` is `D5`. Still read only.
- Heading of all three pop-ups: while the unit runs, the red frame and pale red ground go around the fan mark, name, place and ON mark only; the rest of the line (mode, time, picker, logo) stays white.
- Code: `src/components/dashboard/CsuUnitView.tsx`, `AhuUnitView.tsx` (`UnitHeader`), `AhuDetail.tsx`, `src/services/dashboard/ahuTrend.ts`.

### AHU 1, AHU 2 and CSU pop-ups: control-room layout, chart tabs (2026-12-05)
- Asked for by the user after a second layout proposal. **No sensor mapping or status rule changed**; the same readings are arranged differently. The CSU card stays read only.
- Layout of all three pop-ups: heading (name, place, run status, control mode, updated time, time picker); a side column of small panels; at its right the process view (unit picture with a value tag joined to each part) over the chart.
  - AHU side column: Setpoint tracking (Return Air Temp and Indoor CO2, each with its set point, the difference and a bar marked at the set point), Air temperatures (Supply, Return, ΔT), Component status (Filter 1 / 2, Fresh Air Damper 1 / 2).
  - CSU side column: BTU meter (Flow Rate, BTU Temperature 1 / 2, ΔT), Equipment status (read-only ON / OFF switch, Trip Indication, Control Mode).
- Colours: green only for good, amber for a warning, grey for a neutral state. Filter clean = good, dirty = warning. A damper open or closed is neutral (grey; it was red before). **Default limits, chosen with the layout and not given by the owner** (`AHU_LIMITS` in `config.ts`): return air within 1 °C of its set point is good, further away is a warning; indoor CO2 at or under its set point is good, over it is a warning.
- Chart tabs, new reads on sensors already mapped. Route: `GET /api/ahu-trend?unit=<slug>&metric=<metric>&start=&end=` → `getWidgetData` (`type: "combinedBarLineChartV2"`, operator `mean`, per hour / day / month). `metric` defaults to `temperature`; one a unit does not have gets 400.

| Unit | Tab (`metric`) | Device | Sensors |
|---|---|---|---|
| AHU ST-1 | Temperature (`temperature`) | `ZMGBMS_AC1` | `D33` supply, `D32` return; set point `D37` as a dashed line with a ±1 °C band |
| AHU ST-1 | CO₂ (`co2`) | `ZMGBMS_AC1` | `D34`; set point `D38` as a dashed line |
| AHU ST-1 | Valve & Damper (`valve`) | `ZMGBMS_AC1` | `D35` chilled water valve feedback, `D36` fresh air damper feedback |
| AHU ST-3 | Temperature / CO₂ / Valve & Damper | `ZMGBMS_AC1` | `D49`, `D48` (set point `D53`) / `D50` (set point `D54`) / `D51`, `D52` |
| CSU | Temperature (`temperature`) | `BMSINT_PP29` | `D4` BTU temperature 1, `D5` BTU temperature 2 |
| CSU | Flow (`flow`) | `BMSINT_PP29` | `D1` |

- Checked 2026-12-05 on the live account: every value on screen equals a direct read; the CO2 trend of AHU 1 equals a direct `getWidgetData` read.
- Code: `src/components/dashboard/AhuUnitView.tsx`, `CsuUnitView.tsx`, `AhuParts.tsx`, `AhuDetail.tsx`; `src/services/dashboard/ahuTrend.ts`; `src/app/api/ahu-trend/route.ts`.

### UPS Status cards: ON / OFF (added 2026-12-05)

| Card | Device | Sensor |
|---|---|---|
| UPS-1 (60KVA) | `ZMGBMS_Z1` | `RSSI` (Network Strength) |
| UPS-2 (20KVA) | `ZMGBMS_Z2` | `RSSI` (Network Strength) |
| UPS-3 (20KVA) | `ZMGBMS_Z3` | `RSSI` (Network Strength) |
| UPS-4 (30KVA) | `ZMGBMS_Z4` | `RSSI` (Network Strength) |

- Function: `getLastDataPoints`, in the dashboard's one request for all latest values.
- Rule (user's): a reading of 1 or more is ON; anything else, or no reading, is OFF (`upsState` in `services/dashboard/runStatus.ts`). The age of the reading is not checked.
- The card no longer shows the output load (`D56`–`D58`); those sensors are no longer requested.
- Read only: no write. The arrow of each card opens the UPS's own page (see "UPS pages").
- Component `components/dashboard/UpsCard.tsx`; test `tests/ups.spec.ts`.

### UPS pages (added 2026-12-05)

One page per UPS at `/ups/<id>` (`ups-1` … `ups-4`), opened by the arrow of its card; "Back" returns to the main dashboard. Read only. Signed out, the page asks for sign-in (as every page except the home page).

Latest values: `getLastDataPoints`, one request per page; route `GET /api/ups?unit=<id>` for the one-minute refresh (401 signed out, 400 unknown unit, 502 IOsense failure).
Charts: `getWidgetData` through `GET /api/ahu-trend?unit=<id>&metric=power|outputCurrent|battery`; hourly / daily / monthly mean of each line over the chart's own period (default Today), site timezone Asia/Kolkata.

#### UPS-1 (`ZMGBMS_Z1`): electrical monitoring layout (user's spec and reference image, 2026-12-05)

| Section | Kind | Parameter | Sensor |
|---|---|---|---|
| Alarm Status | indicator | Input Power Mode | `D60` |
| Alarm Status | indicator | Inverter Supply | `D61` |
| Alarm Status | indicator | UPS On Bypass | `D62` |
| Alarm Status | indicator | Rectifier Fault | `D63` |
| Alarm Status | indicator | Inverter Fault | `D64` |
| Alarm Status | indicator | Over Load | `D65` |
| Alarm Status | indicator | Battery Low | `D66` |
| Alarm Status | indicator | Mains Frequency Abnormal | `D67` |
| Alarm Status | indicator | Mains Voltage Abnormal | `D68` |
| Alarm Status | indicator | Over Temperature | `D69` |
| Input Voltage | gauges, 0–500 V | Phase R / Y / B | `D0` / `D1` / `D2` |
| Input Current | gauges, 0–500 A | Phase R / Y / B | `D12` / `D13` / `D14` |
| Output Power | line chart (kW) | Phase R / Y / B | `D40` / `D41` / `D42` |
| Output Voltage | gauges, 0–500 V | Phase R / Y / B | `D4` / `D5` / `D6` |
| Output Load % | gauges, 0–100 % | Phase R / Y / B | `D56` / `D57` / `D58` |
| Output Current | line chart (A) | Phase R / Y / B | `D16` / `D17` / `D18` |
| Bypass Voltage | gauges, 0–500 V | Phase R / Y / B | `D8` / `D9` / `D10` |
| Battery Voltage | line chart (V) | +ve / −ve | `D24` / `D25` |

- Alarm rule (user's): 1 = red "Alarm", 0 = green "Normal", missing or any other value = grey "Unknown" (`alarmState` in `services/dashboard/ups.ts`). Each alarm has its own indicator.
- Gauge scales are those of the user's reference image; IOsense holds no range for these sensors.
- One time picker in the page header sets the period of all three charts. Gauges and alarms always show the latest reading.
- Look (user's second reference, a card dashboard, 2026-12-05): five key numbers (Output Load = mean of `D56`–`D58`, Output Power = sum of `D40`–`D42`, Input Voltage = mean of `D0`–`D2`, Output Voltage = mean of `D4`–`D6`, Battery Voltage `D24`), a side rail that jumps to Input / Output / Bypass / Battery / Alarms, average / highest / lowest under each gauge group, the latest readings over each chart, and the alarm list with each alarm's datapoint. All derived from the same live readings; no new sensor.
- Every sensor name was checked against the IOsense metadata of `ZMGBMS_Z1`.
- Code: `components/ups/UpsMonitoring.tsx`, `components/ups/shared.tsx`, `config.ts` (`UPS_PAGE.alarms`, `UPS_PAGE.gauges`).

#### All four UPS pages share this layout (user's request, 2026-12-05)

- UPS-2 (`ZMGBMS_Z2`), UPS-3 (`ZMGBMS_Z3`) and UPS-4 (`ZMGBMS_Z4`) now use the same page and the same datapoints as UPS-1, each on its own device. The earlier summary layout is removed.
- On `ZMGBMS_Z2`–`Z4`, `D61`–`D69` have no data in IOsense and `D60` reads 4 (a running-status code, not 0 / 1), so all ten alarms show grey "Unknown" there.
- The time picker at the top of the page is removed. Each line chart (Output Power, Output Current, Battery Voltage) has its own time picker (default Today) and its own period; changing one does not change the others. This replaces "one time picker for all three charts" above.
- Chart metrics of `GET /api/ahu-trend` for a UPS are now `power`, `outputCurrent`, `battery`. Frequency (`D20`–`D22`) and power factor (`D52`–`D54`) are no longer requested or shown.
- Code: `components/ups/UpsMonitoring.tsx`, `components/ups/shared.tsx`; tests `tests/upsPage.spec.ts`.

#### UPS line charts: settings and downloads (added 2026-12-05)

- Each of the three line charts of a UPS page (Output Power, Output Current, Battery Voltage) has a gear and a three-line menu, the same components as the other charts of the app (`ChartSettings`, `ChartMenu`, `chartExport.ts`).
- Gear, "Chart Control": Data Points, Data Labels, Legends, Gradient. Each chart keeps its own switches; they start as the chart was drawn before (points on, labels off, legends on, gradient on). There is no "Link to Global Time Picker" switch here, because each chart has its own time picker.
- Three-line menu: View In full Screen, and Download SVG / PNG / JPEG / CSV / XLSX / PDF. The data files hold the points on the chart (time, one column per line); file name `<ups id>-<metric>-<start>_<end>`.
- No new IOsense request: the downloads are made in the browser from the chart already loaded.

#### UPS pages: gauges together, larger; chart lines hidden from the legend (added 2026-12-05)

- The five gauge sections now sit together, before the charts: Input Voltage, Input Current / Output Voltage, Output Load % / Bypass Voltage, with the Alarm Status list beside all three rows. The gauges are larger. Same datapoints and scales as before.
- The charts follow: Output Power and Output Current side by side, then Battery Voltage across the page.
- A press on a name in a line chart's legend hides that line (the name is struck through and the axis fits the lines that remain); another press shows it again. The last visible line cannot be hidden. The choice is kept only while the page is open: after a refresh every line is shown. A download holds the visible lines.
- `TrendChart` got two optional props for this (`legendSeries`, `onLegendToggle`); charts that do not pass them are unchanged.

#### UPS tab page (added 2026-12-05)

- The UPS Status card of the main dashboard has a "Tab Page" button. It opens `/ups`: the four UPS dashboards on one page, as tabs named UPS-1 (60KVA), UPS-2 (20KVA), UPS-3 (20KVA), UPS-4 (30KVA) (user's names).
- Each tab shows the same dashboard as that UPS's own page (`/ups/<id>`), on its own device (`ZMGBMS_Z1` … `Z4`); nothing new is read. A tab's readings are fetched when it is first opened (`GET /api/ups?unit=<id>`), then follow IOsense every minute.
- The address keeps the open tab (`/ups?unit=<id>`), so a refresh returns to it. "Back" returns to the main dashboard. Signed out, the page asks for sign-in.
- The four boxes and arrows of the card, and the single-UPS pages, are unchanged.
- Code: `app/ups/page.tsx`, `components/ups/UpsTabs.tsx`, `components/dashboard/UpsCard.tsx`; test `tests/upsTabs.spec.ts`.

### 3D test page `/test` (added 2026-12-05)

- The main dashboard's top bar has a "Test" button. It opens `/test`, a separate page with the 5th floor in 3D (three.js, React Three Fiber). The main dashboard's layout is unchanged; new layout work is done on `/test` only. Signed out, the page asks for sign-in.
- **No new IOsense request and no new mapping.** The page reads what the main dashboard reads: `GET /api/dashboard` (same time picker, every minute) and `GET /api/ups?unit=<id>` for each of the four UPS (load, power, battery, alarms). Nothing is written to any device.
- Things on the page (43): 6 zones, Server / UPS / Battery Room, 2 water-leak detectors, 6 energy meters (`ZMGBMS_T1`–`T4`, `T8`, `T9`), 7 VRV units, 4 UPS, AHU ST-1, AHU ST-3, CSU, 12 Yoga purifiers. Each uses the device, sensors and status rules already listed in this file.
- Status colours: green ON / Healthy, red Malfunction / Trip / Alarm, grey OFF, orange leak detector Isolate or Disable, slate "no status reading" (the energy meters have no status sensor). Blue marks the selected thing.
- A click selects a thing: the view moves to it and a card shows its live readings. "Open details and charts" opens the main dashboard's own pop-up for it (zone, VRV unit, energy incomer, AHU / CSU, Yoga OFF history); a UPS links to its page `/ups/<id>`.
- The three cards: Overall Energy (total consumption of the period, today's EB and DG), Building Electrical (peak demand, sum of the UPS output powers, UPS ON count), HVAC / Utility (HVAC consumption, average temperature, BTU meters).
- Places in 3D:
  - Floor, zone outlines: the main dashboard's floor plan drawing and zone outlines.
  - Server Room, UPS Room, Battery Room, the two AHU rooms, MR 13, the cafeteria and the corridors: read from the names on the plan drawing.
  - Assumption to confirm: the plan has two AHU rooms but does not say which is ST-1; the left one is drawn as ST-1 and the right one as ST-3 (AHUs and their Yoga purifiers).
  - Exact spots inside a room (UPS cabinets, VRV units, leak detectors, CSU in the cafeteria) are not on the plan; they are drawn inside the right room only.
  - The six energy meters have no place on the plan; they stand on a strip in front of the floor until their places are known.
- The walking people are decoration on the plan's corridors. They read no sensor and change nothing.
- Only the 5th floor has data, so the floor list has one entry. No building shell or other floors are drawn, because there are no drawings or data for them.
- Code: `app/test/page.tsx`, `components/test3d/` (`TestDashboard.tsx`, `Scene.tsx`, `model.ts`, `test3d.css`); test `tests/test3d.spec.ts`. `FloorPlan.tsx` and `Dashboard.tsx` only export values they already had; `DashboardHeader.tsx` has the new button.

#### 3D test page: nine floors, construction floors, dark pop-ups (added 2026-12-05)

- All of this is on `/test` only. The main dashboard, the UPS pages and every IOsense request are unchanged; nothing new is read and nothing is written.
- **Building overview.** The page now opens on a nine-floor building. A floor is opened by a click on it, from the list at the left, or from the "Floor" box at the top (Building Overview, Floor 1 to Floor 9). The camera takes about 2.5 seconds; a pick made during a move is ignored, so moves never overlap. "Back to Building Overview" returns to the whole building.
- **Floor 5** shows "Loading Floor 5 Monitoring..." during the move and then the monitoring floor exactly as before (same data, cards, pop-ups, time picker).
- **Floors 1 to 4 and 6 to 9** show "FLOOR n – UNDER DEVELOPMENT" and "Construction and infrastructure development in progress." with a construction site: bare slab, columns, part-built walls, scaffold, ladders, cable tray, stored materials, site lights, and thirteen workers in helmets and reflective jackets (walking, carrying, inspecting, hammering, drilling, working overhead, laying floor, pulling cable). This is decoration: only Floor 5 has drawings and data. The building shell and the other floors are drawn from Floor 5's outline, not from drawings of those floors.
- **Colours.** Opened from `/test`, the time picker, every pop-up (zone, VRV, energy, AHU, CSU, Yoga) and their line charts use the page's dark colours (`components/test3d/test3d-dark.css`: rules under `.t3-dark` only, so the same components stay light on the main dashboard). The floor plan is drawn as light lines on dark teal, and two people walk on each corridor (14 in all).
- **UPS.** "Open UPS dashboard" now opens the UPS dashboard inside `/test`, in the dark colours, with one tab for each UPS (same `UpsMonitoring` component, same `GET /api/ups` and `GET /api/ahu-trend` requests). The pages `/ups` and `/ups/<id>` are unchanged.
- Code: `components/test3d/Building.tsx`, `figures.tsx`, `tags.tsx`, `UpsOverlay.tsx`, `test3d-dark.css`; test `tests/test3d.spec.ts`.

### Loading animation moved to the 3D test page (2026-12-05)

- Asked for by the user: the main dashboard opens with no loading animation; the animation shows when the Test button is pressed.
- `BmsLoadingScreen` is now on `/test` only (`src/app/test/page.tsx`): it comes on at the press of the Test button (or an open / refresh of `/test`), stays at least 2.5 seconds and until the 3D page is on screen, then fades out.
- No API call is involved; no IOsense function or mapping changed.

### 3D test page: people on Floor 5 in the building overview (2026-12-05)

- Asked for by the user: in the view of the whole building, people are seen on Floor 5 through the facade.
- `frontend/src/components/test3d/OfficePeople.tsx`: 20 office people (walking, standing, talking, working on a tablet), drawn only while the whole building is shown. Decoration only: no API call, no sensor, no click.
- The building, its colours, the camera and the other floors are unchanged. No desks or furniture were added, because the plan does not give their places.

### 3D test page: campus round the building (2026-12-05)

- Asked for by the user: an outdoor environment round the nine-floor building in the building overview.
- `frontend/src/components/test3d/Campus.tsx`: public road with footpaths and crossing, boundary wall, gate with security cabin and barriers, driveway, inner road, forecourt and entrance canopy, car park with parked cars, gardens with paths, seating circle, benches, flower beds, trees, shrubs, street lights, bins, sign boards and people. Shown only in the building overview; it fades out when a floor is opened.
- Decoration only: no API call, no sensor, no click. The building, the Floor 5 people, the camera and the floor selection are unchanged.
- There is no site drawing, so the campus is a general office campus, not a survey of the real site.

### 3D test page: moving vehicles, sky, clouds and birds (2026-12-05)

- Asked for by the user: living surroundings in the building overview.
- `frontend/src/components/test3d/traffic.ts`: routes and movement of nine vehicles (sedans, SUVs, a van, a truck). Left-hand traffic; two of them visit the site through the gate (the barriers rise for them), stop at the entrance, and give way when they rejoin the public road. A 30-minute run of this logic showed no contact between vehicles and no jam.
- `CampusLife.tsx`: the vehicles, nine drifting clouds, twelve birds (one group of five, one of three, one pair, two alone) and a daylight sky dome. `Merged.tsx` draws the still parts of the campus as a few merged shapes, to keep the page light.
- Shown in the building overview only; everything stands still and fades out while a floor is open.
- Decoration only: no API call, no sensor, no click. The building, its lights, the Floor 5 people, the camera and the floor selection are unchanged.
- Small changes to the campus that the traffic needed: the car that stood at the entrance now drives, three walking people keep off the driveway and the inner road, and the kerb is open where the driveway joins the inner road.

### 3D test page: furniture and people in the Floor 5 zones (2026-12-05)

- Asked for by the user: workstations and staff in Zones A to D, meetings in Zone E, a cafeteria in Zone F.
- `frontend/src/components/test3d/floor5Furniture.ts`: 105 tables and 524 chairs at the places the floor plan picture draws them. Zones A to E were read from the picture by the outline of each table and chair; the cafeteria's eleven tables and two counters were read off the drawing by hand.
- `Floor5Life.tsx`: desks with screens and keyboards, meeting tables with a display and sometimes a presenter, cafeteria tables with plates and cups, and people who type, read, talk, listen, eat and drink, each on a different rhythm. About two thirds of the chairs are taken.
- The plan also has meeting rooms inside Zones A to D; meetings are shown there too. The open tables of Zone E hold team meetings (laptops, no desktop screens), as the user asked for Zone E.
- Decoration only: no API call, no sensor, no click. Zones, rooms, equipment, colours, camera and all monitoring are unchanged. The corridor walkers are now drawn at the same size as the seated people (smaller than before), to fit the furniture of the plan.

### 3D test page: humidity on the zone tags (2026-12-05)

- Asked for by the user: each zone's tag on Floor 5 shows its humidity under its temperature (for example "22.7 °C" and "65.5 %").
- No new API call or mapping: the value is the zone's existing `humidity` reading of the dashboard data (`callouts.<zone>.humidity`), the same one the zone's info card and the main dashboard already show. A zone with no humidity reading shows the temperature only.

### 3D test page: live updates, refresh button and first-load animations (2026-12-05)

- Asked for by the user. Done on the 3D test page (`/test`) and the pop-ups and UPS dashboards opened from it; the main dashboard looks and behaves as before.
- Live data: the app has no WebSocket; every part already reads IOsense by polling every 60 s (`/api/dashboard`, `/api/ups`, and each pop-up's trend API). That is kept. Added on the test page: one read at a time (a timed read is skipped while another is on its way), and an immediate catch-up read when the connection returns or the tab is looked at again. No API, device, sensor or calculation changed.
- Refresh button (`t3-refresh`, tooltip "Refresh Dashboard"), beside the time picker: reads the dashboard data and the four UPS again, and tells the open pop-up or UPS dashboard to read its own data again (`src/components/dashboard/refresh.ts`, a window event the pop-ups listen for). The icon turns while a read is on its way, a press during a read starts nothing new, and a tick shows for 2 s when the read succeeded. Floor, selection, time range and page stay as they are.
- Animations (CSS in `test3d.css`, this page only): panels, cards, rows and tags fade or rise in when first shown; chart lines are drawn left to right when first shown; UPS gauge arcs sweep to their reading and then glide to each new one; the three headline values count up and then glide (`useTween.ts`). A new reading does not replay an entrance animation. With "reduce motion" set on the device, none of this moves.
- Missing readings are still shown as "--" / "N/A", never as 0; a failed read keeps the last values and shows the existing "Live refresh failed" note.

### 3D test page: Floor 1 reception and Security Mode (2026-12-05)

- Asked for by the user. No new IOsense API call, functionID or datapoint mapping.
- Floor 1 (`frontend/src/components/test3d/Reception.tsx`): reception desk with two computers and two seated receptionists, two visitor waiting areas (sofas, couches, centre tables, visitor chairs, plants, pictures), a security desk with a computer and a four-view monitoring screen, a seated security officer, a guard by the main entrance, and visitors walking in. Same slab size and column grid as the other floors; entrance at the front centre, where the campus canopy is. Decoration only: it reads no data and takes no click. There is no drawing of Floor 1, so the arrangement is a general reception, not a survey.
- Security Mode is one server setting: `frontend/config/security-mode.json` (`{ "enabled": true | false }`, OFF as delivered). It is read on every request (`frontend/src/security/mode.ts`), so a change needs no build and no restart, and it stays as set across refreshes and restarts. No file: OFF. Unreadable file: ON.
- To change it: edit that file on the server. There is no API that writes it (`/api/security-mode` is read-only: GET only), and the SECURITY switch in the header of `/test` is a display only.
- OFF: everything as before. The Login button is disabled, with the hover text "Please contact admin to enable the Security Mode."
- ON, enforced in `frontend/src/proxy.ts` before any page or API code runs:
  - every API except `/api/auth/*` and `/api/security-mode` answers 403 `{ success: false, error: "Floor monitoring access is currently restricted. Please contact the administrator.", restricted: true }`, signed in or not, so no IOsense reading leaves the server;
  - every page except `/test` and `/login` redirects to `/test` (main dashboard and UPS pages included);
  - `/test` asks IOsense for nothing and shows the building overview only; a click on a floor (building, list or Floor box) shows the message above; "Live data: Not accessible"; the refresh button re-reads the overview only;
  - the Login button is enabled and opens the existing `/login` page. Signing in does not open the floors.
- An open page notices a change within about 15 s (`frontend/src/security/SecurityWatch.tsx`, in the root layout) and loads itself again.
- Sign-in is unchanged: `/test` still needs a session in both states.
- Tests: `frontend/src/tests/security.spec.ts` (both states; they use their own setting file through `SECURITY_MODE_FILE`, never the real one).

### 3D test page: Admin, Employer and Visitor sign-in at the Ground Floor reception (2026-12-05)

- Asked for by the user. No new IOsense API call, functionID or datapoint mapping. With Security Mode ON this section replaces two lines of the section above: the Login button now opens the role choice (Admin, Employer, Visitor), and a verified role opens floors as listed below. Security Mode is ON on the live server.
- Ground Floor reception (`frontend/src/components/test3d/journey/`): a separate scene with Jenny at the desk and a lift. It is not Floor 1 and it is not in the Floors 1 to 9 list. The conversation is shown as text and spoken with the browser's own speech (Web Speech API; no outside service). First-person walk to the lift, then the floor.
- Accounts: `frontend/config/users.json` on the server (not in git, readable by the server user only). Passwords are stored as salted scrypt hashes; no password is in the code, the page or any API answer. Managed with `frontend/scripts/set-user.mjs` (`--list` shows the registry with passwords masked; it refuses a second account with the same User ID or the same badge number and does not change an existing account without `--update`).
- Three separate checks, all on the server:
  - Admin: User ID + password, `POST /api/access/login` `{ role: "admin", userId, password }`.
  - Employer: employee name + badge number + password, `POST /api/access/login` `{ role: "employer", employeeName, badge, password }`. Wrong details: "Invalid Employee Details or Password. Please try again."
  - Visitor: no check. Email verification was built and then removed on the user's instruction (2026-12-05). `POST /api/access/visitor/start` gives the names for "Whom to Meet"; `POST /api/access/visitor/complete` `{ name, visitorId, host }` saves the visit and opens Floor 5 as a place. No email, no phone number, no code. Twenty registrations in ten minutes from one address: 429.
  - Five wrong sign-ins a minute from one address: 429.
- Session: signed, httpOnly cookie `bms_access` (8 hours; secret from `ACCESS_SECRET`, or made once in `frontend/config/.access-secret`, not in git). `POST /api/access/logout` ends it.
- What each role may do while Security Mode is ON (`frontend/src/proxy.ts`, `frontend/src/security/access.ts`, `permissions.ts`):

| Role | Floors on `/test` | Data APIs | Other pages |
|---|---|---|---|
| Admin | 1 to 9 | yes | yes |
| Employer | 1 to 9 | yes | no (sent to `/test`) |
| Visitor | 5 only, as a place | no (403) | no |
| No role | overview only | no (403) | no |

- Visitor Registry: `frontend/data/visitors.json` (not in git), one record for each Visitor ID, capitals ignored (name, visitor ID, registration date, last visit date) and a separate list of visits (date, host, floor). The same Visitor ID again brings the one record up to date. Nothing deletes a record. The details are what the visitor typed; nothing proves them.
- "Whom to Meet" lists the Admin accounts by name only.
- Tests: `frontend/src/tests/security.spec.ts` runs the Admin, Employer and Visitor journeys with test accounts, and a test registry (`USERS_FILE`, `VISITORS_FILE` set in `playwright.config.ts`), never the real files.

### 3D test page: spoken conversations and the Skip Animation button (2026-12-05)

- Asked for by the user. No new IOsense API call, functionID or datapoint mapping; no account, permission, floor rule or dashboard function changed.
- Voices (`frontend/src/components/test3d/journey/voice.ts`): every line of the Admin, Employer and Visitor conversations is spoken as it appears, one at a time, with the text kept on screen. Jenny has one female voice in all three journeys, Indian English (`en-IN`) when the device has such a voice, otherwise the best female English voice of the device. The messages of a failed sign-in or an incomplete visitor form are now spoken too. The voices are the browser's own (Web Speech API): no outside service, and what they sound like depends on the device. The speaker button in the conversation switches them off; nothing waits for sound.
- Skip Animation (`j-skip`, bottom right, shown only while a skippable movement is on):
  - during the way in from the overview: the camera stands at reception at once, and Jenny's conversation starts as always;
  - after reception, on the way to the lift: Admin and Employer stand in the lift at once and are asked for the floor; the Visitor goes to Floor 5 at once;
  - after the floor is chosen: the ride is skipped, to that floor.
  - It is not shown during a conversation, a dialog or the choice of the floor, and it sets no access: the server decides that as before.
- The request also named a reception tablet, a physical ID verification and an Admin approval for visitors. The application has none of these, and none was added.

### 3D test page: tablet and monitor on the reception counter, steady camera at the desk (2026-12-05)

- Asked for by the user. No new IOsense API call, functionID or datapoint mapping; no sign-in rule changed.
- `frontend/src/components/test3d/journey/DeskScreens.tsx` (Ground Floor reception of the journey only; Floor 1 and the room's furniture are unchanged): a desktop monitor and a tablet in a holder stand on the counter beside Jenny, both turned to the person at the desk. Dark at first; they power on when Jenny asks for the details and stay on. The monitor shows the reception status ("Awaiting sign-in" / "Access verified" / "Invalid details", for a visitor "Awaiting details" / "Registration complete" / "Details not accepted"); the tablet shows the form of the chosen role as labels and empty boxes. Nothing the user types, and no password, is drawn in the 3D scene: the fields are in the dialog beside it.
- Camera fix (`Walker.tsx`): in the steps "Jenny speaks between two steps", "visitor form" and "confirmation" the camera turned to the lift on the right. In every step at the desk it now stays where it stands, on Jenny. Typing, opening a dialog or a message moves nothing; the user can still look around by dragging.

### 3D test page: energy card shows EB + DG for the day (2026-12-05)

- Asked for by the user. The two rows of the "Overall Energy Monitoring" card on `/test` that showed "Today's EB (Grid)" and "Today's DG (Generator)" now show the two added together: "Today's EB + DG" (00:00 to now), "Yesterday" (the whole previous day) and the difference in kWh and percent.
- No new API call or mapping: the four values are the existing `energy.today.ebKwh` and `energy.today.dgKwh` readings (`current` and `previous`) of `/api/dashboard`. A missing reading gives "--", not a partial sum.
- To know: the cluster behind "Today's EB" is listed above with members D30 + D66, and the DG cluster with D66. If that is so, generator energy is counted twice in the sum on a day the generator runs.
- The card's main value, its comparison line, the time picker, the refresh and the main dashboard are unchanged.
- Later the same day, on the user's request: the rows "Today's EB (Grid)" and "Today's DG (Generator)" are shown again, above the two comparison rows. The card is two rows taller.

### Logo removed; name board on the roof of the 3D building (2026-12-05)

- Asked for by the user. No API call, mapping or data changed.
- The "eternal" logo is removed from every page: main dashboard header, 3D page header, UPS pages, AHU pop-up and sign-in page. The image file stays in `frontend/public/dashboard/`, unused.
- `frontend/src/components/test3d/RoofSign.tsx`: a name board "Building Management System" with a small building mark, on posts at the front edge of the roof. Shown in the building overview only; it is gone when a floor is open. Decoration only: no data, no click, and the building, camera and floor tags are as before.

### 3D test page: day, afternoon, evening and night in the building overview (2026-12-06)

- Asked for by the user. No API call, mapping or data; only the look of the building overview on `/test`.
- `frontend/src/components/test3d/daytime.ts`: the mode from the real clock in India (Asia/Kolkata): Day 06:00–12:00, Afternoon 12:00–16:00, Evening 16:00–19:00, Night 19:00–06:00. Checked every 20 s, so the scene changes without a reload. The mode is on the page root as `data-daytime`.
- `frontend/src/components/test3d/DayNight.tsx`: sky colours, sun and moon, stars, the colour and strength of the scene's three lights, the far land, the light of the street lights on the ground, four lamps (entrance, car park, garden, road) and warm light inside the storeys. A change of mode glides over several seconds. "Day" is the scene exactly as it was before.
- Only the overview follows the time of day. An open floor (Floor 5 monitoring, Floor 1, the floors under development) and the Ground Floor reception are lit exactly as before.
- Not done: cast shadows (the scene has no shadow rendering; adding it would change how every floor is drawn). The trees' ground shades are as before.
- To look at another time of day: `/test?daytime=day|afternoon|evening|night`. Without it the clock decides.

## 3D test page: Floor 5 warm white light at night (2026-12-05)

- Visual only. No IOsense API call, device, sensor or reading is added or changed.
- At night (and partly in the evening) only Floor 5, the live floor, is lit from inside with a warm white light. All other floors stay dark.
- Files: `frontend/src/components/test3d/nightLight.ts` (shared light level), `DayNight.tsx` (interior light of Floor 5), `Building.tsx` (glass of Floor 5 turns warm).
- Day and afternoon look the same as before. The opened Floor 5 view is not changed.

## 3D test page: new look of the reception (2026-12-05)

- Visual only. No IOsense API call, device, sensor or reading is added or changed.
- The reception room (Floor 1, and the ground lobby of the sign-in journey) has: a concrete feature wall with the name "Building Management System" lit from behind, line lights hanging over the desk, a longer desk with a concrete front and a warm light at its foot, two round benches with a tree, warm stone floor tiles with a dark runner, and spot-light rails with warm pools of light on the floor.
- Files: `frontend/src/components/test3d/ReceptionDecor.tsx` (new parts), `Reception.tsx` (room).
- Not changed: Jenny, the tablet and monitor, the lift, the security desk, the waiting areas, the people and their walking lanes, the sign-in steps.

## 3D test page: ventilation plant on the roof (2026-12-05)

- Visual only. No IOsense API call, device, sensor or reading is added or changed. The units stand for no real device and show no data.
- In the building overview the roof has: a lift and stair room, two fresh-air units with louvres joined by ducts, four outdoor cooling units with fans that turn, four exhaust fans and two turbine ventilators that spin.
- There is no drawing of the real roof: the count and the positions are a general arrangement.
- Files: `frontend/src/components/test3d/RoofVents.tsx` (new), `RoofSign.tsx` (shares the roof height), `Scene.tsx` (one line, overview only).

## Session kept on the server (2026-12-07)

- Decision of the owner on 2026-12-07: the application stays signed in to IOsense when it is opened again, in any browser. With Security Mode OFF, anyone who has the address then sees live data without a sign-in of their own.
- No new IOsense API call. `validateSSOToken` is used as before; its result is now also saved on the server.
- `frontend/src/auth/sharedSession.ts`: the session is written to `frontend/data/iosense-session.json` (out of git, mode 600) at each successful SSO sign-in, and used for a request whose browser has no session cookie. A browser's own cookie comes first.
- It is removed when IOsense refuses its token (`/api/auth/logout?reason=expired`). Then one new SSO sign-in is needed: open the app with `?token=<sso>`.
- Security Mode ON still closes the data as before. `IOSENSE_SESSION_FILE=off` turns the saved session off (the tests use this).
- Limit: the lifetime of the IOsense token is set by IOsense and is not known here.

## Main dashboard: status cards (2026-12-07)

- No new IOsense API call and no new reading. The three cards show the same data as before, in a new arrangement.
- YOGA, AHU / CSU and UPS cards: a summary at the top right ("12 of 12 ON"), computed from the states already on the card. A unit with no usable reading is counted as N/A, not guessed.
- YOGA card: the ON count is the main number, with a bar for the share that is ON; Total and OFF, the purifier list and the OFF history stay.
- A unit that is OFF has an amber tile. The whole tile opens the pop-up or the UPS page. "Tab Page" is renamed "View all UPS" (same link, `/ups`).
- Not shown, because the card data does not hold them: the time a unit went OFF, and the load of each UPS.

## More than one organisation (2026-12-07)

Checked with two real organisations signed in (the live copy and the deployed copy).

- **What limited the data to one organisation:** the fixed cluster ids. A cluster belongs to the organisation that made it; the second organisation has clusters with the same names and other ids, so IOsense answered "N/A" for the configured ids. The `organisation` request header was not the limit: IOsense gave the same answers with it and without it, for both users.
- **Clusters:** `frontend/src/services/dashboard/clusters.ts` finds each cluster in the signed-in user's own list: by the configured id when the user can read it, or else by its name (letter case and repeated spaces ignored). New call: `loadEntitiesGen`, `PUT /api/account/load-entities-gen/{page}/{limit}` (`frontend/src/services/iosense/clusters.ts`), kept 10 minutes per signed-in token. A cluster the organisation does not have gives "No data"; nothing is taken from another organisation.
- **Names looked for:** `Gurgoan 5th floor Total Consumption`, `gurgoan 5th floor kw insight`, `5th Floor Average Temp`, `Bangalore 5th Floor DG Total Comsumption`. The second organisation has the first three; it has no DG cluster, so its "Today's DG" box has no data until that cluster is made there.
- **Organisation of a user:** the one IOsense names in the SSO answer. A sign-in whose answer names no organisation is refused with a clear message.
- **Saved sessions:** one per organisation (`frontend/src/auth/sharedSession.ts`). A browser picks its organisation's session by a signed, httpOnly cookie `iosense_org` set at SSO sign-in. A browser without it gets a saved session only while a single organisation is saved on that server; with two or more it must sign in. A forged or unknown organisation gets none.
- **Not changed:** device ids, sensor ids, calculations, layout, Security Mode. Device readings were already returned to both organisations.
- **Limit:** the dashboard is the dashboard of one building (fixed device and sensor ids). An organisation sees values only for the devices IOsense shares with it.

## 3D Model Dashboard: Energy Meters follow the time picker (2026-12-07)

- New route `GET /api/energy-meters?start=<epoch ms>&end=<epoch ms>` (`frontend/src/app/api/energy-meters/route.ts`, service `frontend/src/services/dashboard/energyMeters.ts`).
- It returns, for each of the six incomers (`ENERGY_METERS`: `ZMGBMS_T1`, `T2`, `T3`, `T4`, `T8`, `T9`), the EB energy (sensor `D30`) and DG energy (sensor `D66`) over the asked period.
- Same IOsense call and calculation as the source table of the Main Dashboard (`periodConsumption` in `data.ts`: `getWidgetData`, type `device`, operator `consumption`, per calendar month, days added for part months). Only the period differs: the table is always "today"; this route takes the range of the 3D page's time picker (Current Month at first).
- Used by the 3D page only (`TestDashboard.tsx`): the Energy Meters list, the meter's card and "Energy by incomer". A meter's pop-up chart follows the same time picker (the existing "linked" setting of `EnergyDetail`, read from `/api/energy-trend`).
- The Main Dashboard does not call this route; its source table and its data are unchanged.
- Security Mode: the route is under `/api/`, so the proxy refuses it like the other data routes while Security Mode is ON and nobody is verified.

## Main dashboard: UPS pages use the standard layout (2026-12-07)

- The UPS pages opened from the Main Dashboard (`/ups` and `/ups/<id>`) use the standard layout (`components/ups/UpsDashboard.tsx`, `data-layout="standard"`): four KPI tiles, the three-phase table, one line chart, and the Battery, Status and Alarm Status panels.
- The card and gauge layout (`components/ups/UpsMonitoring.tsx`, `data-layout="monitoring"`) is used only by the UPS dashboard inside the 3D Model Dashboard (`components/test3d/UpsOverlay.tsx`). It is not changed.
- No new API or sensor. Same `GET /api/ups?unit=<id>` readings and the same `GET /api/ahu-trend` request; the one chart shows metric `power` (D40–D42) or `outputCurrent` (D16–D18), default period Today.
- Not on the standard layout: gauges, the battery chart, chart settings and chart downloads. Those stay on the 3D page.
- Tests: `tests/upsPage.spec.ts`, `tests/upsTabs.spec.ts`.

## 3D Model Dashboard: zone readings in a pop-up after a click (2026-12-07)

- A zone or a room shows no reading until it is clicked (on the floor or in the zone bar). The click opens the small pop-up over it: name, temperature, humidity (Battery Room: also hydrogen). The card on the left keeps the name and "Open details and charts".
- Same readings as before: `data.callouts[<id>]` of `GET /api/dashboard` (temperature, humidity, hydrogen). No new API, device or sensor.
- Removed: the notes "Energy meters: their places are not on the floor plan yet" and "Drag to turn · scroll to zoom · …". The Live text of the three cards is green and bold.
- Code: `components/test3d/model.ts`, `Scene.tsx`, `TestDashboard.tsx`, `test3d.css`; test `tests/test3d.spec.ts`. The Main Dashboard is not changed.
- Floor Overview (later the same day): a zone or a room opens no card on the left. A press on its pop-up over the floor opens its details and charts (the same pop-up of the main dashboard as before). In the Zones & Rooms option the card on the left stays.

## 4th floor: layout only, nothing mapped (2026-12-08)

- **No IOsense call, no functionID, no cluster, device or sensor ID** is used for the 4th floor. The mapping IDs are to come from the customer; until then every value of the 4th floor is empty.
- Main dashboard: two pages with a tab each in the top bar. `/` is the 5th floor (unchanged); `/?floor=4` is the 4th floor (`components/floor4/`). The 4th-floor page follows its layout drawing: KPI tiles, the plan with six zones (A to F), Total Energy Consumption, Total HVAC Consumption, AHU / CSU Status, VRV System Status, YOGA devices. It makes no `/api/` request and opens no pop-up.
- 3D Model Dashboard: Floor 4 opens with the same panels as Floor 5 (systems, zone options, cards, bottom strip), with `--` in place of values. The six zones are drawn from the 4th-floor plan; the equipment named on the drawing stands on the strip in front of the floor, because its places are not on the drawing. Nothing on Floor 4 opens a details pop-up.
- Names on the 4th floor are the ones written on the drawing (`services/dashboard/floor4.ts`): SDB S-1 / S-2 incomers, BTU 1 to 3, AHU(ST1), AHU(ST3), Cafeteria Csu, Meeting Room-12, Board Room Unit 1 to 3, ST1 / ST3 Location. To be confirmed with the mapping.
- Plan picture: `public/dashboard/floorplan-4.svg`, cut from the supplied drawing (`Frame 1000004644 (13).svg`).
- To map the floor later: give `floor4Data` real readings (or a data function of its own) and the items of `buildFloor4Items` their devices.
- Floor tabs (2026-12-08): the main dashboard has a tab strip of its own over the top bar (4th Floor, 5th Floor; a later floor is one more line in `components/dashboard/FloorTabs.tsx`). Each floor's page has its own global time picker (`useFloorSelection`): the range is kept per floor for the browser tab, so one floor's range never changes another's. The 4th floor's picker reads nothing yet. The 3D Model Dashboard is not changed.

## 4th floor: EDIT data mapping (2026-12-08)

Main dashboard only (`/?floor=4`). The 5th floor and the 3D Model Dashboard are not changed.

- **Source of the rows:** `FLOOR4_LAYOUT` in `frontend/src/services/dashboard/floor4.ts`. The page is drawn from it and the EDIT table lists its elements (`floor4Widgets`). An element added to, removed from or renamed in the layout changes the page and the table together. Each element has a stable id; the mapping is saved under the id, never under the name.
- **Saved mapping:** `frontend/data/floor4-mapping.json` on the server (out of git), apart for every organisation. `FLOOR4_MAPPING_FILE` names another file (the tests use their own). No device, sensor or cluster ID is in the code.
- **API routes** (all need a signed-in IOsense session; closed by Security Mode like the other data routes):

| Route | IOsense functionID | Use |
| --- | --- | --- |
| `GET /api/floor4/options` | `findUserDevices` (all pages), `loadEntitiesGen` | Devices with their sensors, and clusters with their full names, of the user's own account |
| `GET /api/floor4/mapping` | none | The saved mapping of the user's organisation |
| `PUT /api/floor4/mapping` | `findUserDevices`, `loadEntitiesGen` (to check) | Saves the mapping. A device, sensor or cluster that is not in the user's own account is refused. Writes this app's file only; nothing is sent to a device |
| `GET /api/floor4/values?start&end` | `getLastDPsofDevicesAndSensorCalibrated`, `getWidgetData` | Live values of the mapped elements |

- **What a mapped element shows:**
  - Device and sensor: the sensor's latest reading, with the sensor's own unit where the element shows a unit.
  - Cluster (data cards, toggle ON): Total Consumption = energy of the cluster over the picked range; Peak Demand and Average Temperature = average of the cluster over the picked range (the same reading as the 5th floor's cards); Energy Total, Today’s EB / DG, HVAC Total and BTU 1 to 3 = energy of today.
  - AHU / CSU: ON image for 1, OFF for 0, N/A for anything else.
- With nothing mapped the page asks IOsense for nothing. Mapped values refresh every minute and when the floor's time picker changes.
- No LAYOUT button was built: the page had none, and background upload was not part of this request.

## 4th floor: EDIT LAYOUT and LAYOUT image (2026-12-08)

Main dashboard only (`/?floor=4`). The 3D page and the 5th floor are not changed.

- **EDIT LAYOUT** (button beside EDIT): the elements of each card can be added, renamed, moved up or down, or removed. Lists: energy meter rows (at most 6), BTU meters (6), headline cards (4), AHU / CSU units (8), VRV units (8), YOGA locations (4); at least one in each. An added headline card is "Reading / average" or "Energy (kWh)".
- An element that stays keeps its ID, and so its mapping. A new element gets a new ID from the server (for example `energy-row-x…`). The mapping of a removed element is removed with it.
- The page and the EDIT table are drawn from the saved layout, so a new row is at once a new row to map.
- **LAYOUT** (button in the head of the EDIT table): a PNG, JPG or SVG of at most 5 MB as the picture behind the zones. The kind is read from the bytes of the file. "Reset to the first image" brings back `floorplan-4.svg`. The zone boxes are not moved.
- Saved per organisation on the server, out of git: `frontend/data/floor4-layout.json` (env `FLOOR4_LAYOUT_FILE`) and the pictures in `floor4-images/` beside it. A user whose organisation is not known cannot save.
- API (all need a signed-in session; no new IOsense function is called): `GET/PUT /api/floor4/layout`, `GET/POST/DELETE /api/floor4/image`. The picture is served to its own organisation only, with `nosniff` and a sandbox policy.
- Nothing is sent to a device.

## 4th floor: EDIT FLOOR LAYOUT on the floor plan (2026-12-08)

Main dashboard only (`/?floor=4`). The 3D page and the 5th floor are not changed.

- **EDIT FLOOR LAYOUT** (button on the floor plan card): change the picture, drag each zone's box to its place (or use the arrow keys), and rename, recolour, add or remove zones. At most 12 zones, at least one.
- A zone that stays keeps its ID, and so the mapping of its Temperature and Humidity. A new zone gets a new ID from the server (`zx…`) and two new rows in the EDIT table. The mapping of a removed zone is removed with it.
- The coloured areas and the zone names drawn on the plan are part of the picture; a changed floor needs a new picture ("Change image").
- Saved per organisation in `frontend/data/floor4-layout.json` (`zones`). API: `PUT /api/floor4/plan { zones }` (signed-in session; no IOsense function is called; nothing is sent to a device).

## 4th floor: zone boundaries, zone pop-up charts, and the 3D page following the layout (2026-12-08)

- **Zone boundary** (EDIT FLOOR LAYOUT): each zone has a boundary of 3 to 80 corners, or none. "Draw boundary" / "Draw again" sets it corner by corner; then a corner can be dragged, added on a side, or taken away. Saved with the zone (`area`) in `frontend/data/floor4-layout.json`. A boundary that is not the first-drawn one is drawn over the picture.
- **Zone pop-up** (main dashboard, `/?floor=4`): a press on a zone's box or inside its boundary opens the same pop-up as the 5th floor (status, latest readings, Temperature & Humidity trend, own time picker). Its sensors are the ones mapped to the zone's Temperature and Humidity in EDIT. API: `GET /api/floor4/zone-trend?zone=&start=&end=`; IOsense functions: `getLastDPsofDevicesAndSensorCalibrated` and `getWidgetData` (the same read as `/api/zone-trend`). An unmapped zone reads nothing.
- **3D page, Floor 4**: reads `GET /api/floor4/layout`, `/api/floor4/mapping` and `/api/floor4/values` when the floor is opened and every 60 s. Zones (names, colours, boundaries), the picture, and the energy rows, BTU meters, headline values, AHU / CSU, VRV and YOGA elements are the main dashboard's; mapped elements show their values, and a mapped zone opens its pop-up. With nothing mapped it asks IOsense for nothing and says "Floor 4: no data mapped yet".

## 4th floor: earlier-period comparison and a trend chart for every data card and element (2026-12-08)

Main dashboard only (`/?floor=4`). The 5th floor and the 3D page are not changed.

- **Comparison**: a card mapped to a **cluster** also shows the figure of the earlier period and the change, as on the 5th floor. Headline cards and BTU meters: the equivalent earlier range of the page's time picker. Today's EB / Today's DG: the whole of yesterday. Read by `GET /api/floor4/values` (`previous` beside `value`); IOsense function: `getWidgetData` (the same cluster read, on the earlier range). A card mapped to a **device and sensor** shows the latest reading and has no earlier-period figure.
- **Trend pop-up**: a press on a headline card, a Today's box, the info button of an energy row (EB and DG lines), a BTU meter, or an AHU / CSU, VRV or YOGA element opens a pop-up with the value now and a line chart of the mapped source, with its own time picker (starts at Today), full screen and download. API: `GET /api/floor4/trend?ids=<element>[,<element>]&start=&end=` (signed-in session; at most 2 elements; an element that is not on the layout or is not mapped is refused). IOsense function: `getWidgetData` (sensor: mean of each hour, day or month; cluster: consumption or average of each hour, day or month).
- An element with nothing mapped opens the pop-up with "Nothing is mapped" and asks IOsense for nothing. Nothing is sent to a device.
- **Energy card "Total"** (both floors, by the user's instruction of 2026-12-08): the Total Consumption cluster's energy **today** (00:00 to now), not the running month. 5th floor: the same `getWidgetData` read as Today's EB (`/api/dashboard`, `energy.totalKwh`). 4th floor: the cluster mapped to "Total Energy Consumption · Total", read for today.
- **Energy table rows, EB and DG** (both floors, by the user's instruction of 2026-12-08): the energy each meter used **today** (00:00 to now). 5th floor: as before (`periodConsumption`, `getWidgetData`, type `device`, operator `consumption`). 4th floor: a row mapped to a device and sensor is now read the same way, not as the meter's running reading; its trend pop-up gives the energy used in each hour, day or month.

## 4th floor: calculated Totals and daily consumption of energy elements (2026-12-08)

Main dashboard, 4th floor only. The 5th floor is not changed.

- **Total Energy Consumption · Total** = Today's EB + Today's DG (each counted once; empty while neither is known). It is not mapped and not read on its own; an older saved mapping of `energy-total` is ignored. It does not follow the global time picker.
- **Total HVAC Consumption · Total** = the BTU meters of the card added up (BTU 1 + BTU 2 + BTU 3; empty while none is known). It is not mapped; an older saved mapping of `hvac-total` is ignored. VRV is not part of it.
- **Energy elements mapped to a device and sensor** (Today's EB, Today's DG, BTU meters, rows of the energy table): the energy the meter used today, 00:00 to now (`periodConsumption`: `getWidgetData`, type `device`, operator `consumption`), not the meter's running reading. Today's EB / DG and the BTU meters also carry the whole of yesterday (`previous`). Mapped to a cluster, they are read as before (cluster consumption today and yesterday).
- **Pop-ups**: the Total Energy box draws Today's EB and Today's DG; the Total HVAC box draws every BTU meter. `GET /api/floor4/trend` takes 1 to 8 element ids.
- **Not done yet, waiting for the owner's Device IDs and Sensor IDs**: the 5th floor's full AHU, CSU, UPS and Yoga Air Purifier functions on the 4th floor (item 6 to 8 of the owner's specification of 2026-12-08). No ID was guessed.
- **Energy table row pop-up (info icon), 4th floor** (2026-12-08): the same pop-up as the 5th floor's source table (Source EB / DG, Parameter, own time picker, settings, full screen, download). API: `GET /api/floor4/energy-trend?meter=<row id>&source=eb|dg&start=&end=` (signed-in session; reads only the device and sensor the organisation mapped to that row and feed; an unmapped feed is refused and the page does not ask for it). IOsense function: `getWidgetData`, type `device`, operator `consumption` (the same read as `/api/energy-trend`).

## 4th floor: equipment pop-up dashboards, set by hand in EDIT (2026-12-08)

Main dashboard, 4th floor only. The 5th floor, the 3D page and every other element are not changed.

- **EDIT → "Configure pop-up"** on each AHU, the CSU, each VRV unit and each Yoga location: a form for that one unit with its device, picked once, and the sensor of each reading. Two units can use one device with different sensors. "Value now" beside a picked sensor is read only (`getLastDPsofDevicesAndSensorCalibrated`).
  - **AHU** (12 readings): return air, supply air, CO2, chilled water valve, fresh air damper, return set point, CO2 set point, control mode, filter 1 and 2, fire damper 1 and 2. "Fill the rest" fills them from the first sensor of the unit's block in the 5th floor's order (the 5th floor's AHU 1 is D32 to D44). The run status stays the unit's own row of the EDIT table.
  - **CSU**: the panel's device with trip, auto and manual; the BTU meter's device with flow rate and two temperatures. The run status stays the unit's own row. A unit of the AHU / CSU card can be set as either type.
  - **VRV unit**: the device and sensor of on / off, and how the error reading is taken (0 Normal, 1 Malfunction; or 0 Normal, any other number Malfunction). Room temperature and error stay the unit's own rows.
  - **Yoga location**: the device and, for each air purifier (at most 24), a name and its current sensor. "Fill" makes a number of purifiers from the first sensor, a number of places apart (the 5th floor: D0, D2, D4 …).
  - "Copy from": another unit of the same type, each sensor moved by a number of places (16 between the 5th floor's two AHUs).
- **Saved** per organisation in `frontend/data/floor4-equipment.json` (out of git; env `FLOOR4_EQUIPMENT_FILE`). No device or sensor ID is written in the code. Only devices and sensors of the user's own IOsense account are accepted.
- **API** (all need a signed-in session; nothing is sent to a device):
  - `GET /api/floor4/equipment`: the settings and the latest readings of every unit that has them, in one request (`getLastDPsofDevicesAndSensorCalibrated`). `PUT /api/floor4/equipment { unit, config | null }` saves one unit.
  - `GET /api/floor4/ahu-trend?unit=&metric=temperature|co2|valve|flow&start=&end=`: the chart of an AHU's or the CSU's pop-up (`getWidgetData`, type `device`, operator `mean`; the same read as `/api/ahu-trend`).
  - `GET /api/floor4/yoga-off-history?location=&start=&end=[&sensor=]`: the OFF history of a Yoga location (`getDataByTimeRange`; the same count as `/api/yoga-off-history`).
- **Page**, with the 5th floor's own components and rules:
  - An AHU or CSU with settings opens the 5th floor's AHU / CSU pop-up (1 ON / 0 OFF; AHU: 1 AUTO / 0 MANUAL, Delta T = return air minus supply air; CSU: 1 trip, mode from the auto and manual sensors, Delta T = BTU temperature 2 minus 1).
  - **VRV card (2026-12-09, by the user's request "exactly like 5th floor")**: the 4th floor's VRV System Status card is the 5th floor's own card (`VrvCard`): room temperature, the info icon, and the Set Point Temperature that is edited on screen (a demonstration, sent to no device). Every unit opens the 5th floor's VRV pop-up (`UnitDetail`): on / off, Room Temperature, Normal / Malfunction, and the sample Automation widget (tied to no unit; nothing is sent). Room temperature and error are the unit's rows of the EDIT table; on / off, and the error rule, are its pop-up settings. A unit without pop-up settings shows on / off as Unknown and reads the error as 0 Normal, any other number Malfunction. No new IOsense request.
  - With settings on a Yoga location, the card is the 5th floor's: ON and OFF counts (ON above 60 mA; a reading older than 5 minutes counts as none), the list of purifiers, and the OFF history pop-up.
  - An AHU, CSU or Yoga location without settings is as before (the plain trend pop-up; a Yoga location's mapped Total).

## VRV set point shown in the unit's pop-up (2026-12-09)

Both floors. The Set Point Temperature edited on a tile of the VRV System Status card is the value in the unit's pop-up: the Automation widget's Action reads "Set temperature to <set point> °C" (20 °C until it is edited). The page keeps the value on screen only; it is saved nowhere and is lost on reload. No IOsense request, and nothing is sent to a device.

## 3D page, Floor 4: the main dashboard's mapping and the 5th floor's functions (2026-12-09)

The 3D page (`/test`) has no mapping of its own for Floor 4. When Floor 4 is open it reads, every minute, what the 4th-floor page of the main dashboard uses: `GET /api/floor4/layout`, `GET /api/floor4/mapping`, `GET /api/floor4/values` and now also `GET /api/floor4/equipment` (the pop-up settings made in EDIT → Configure pop-up, with the latest readings of the units that have them). A change saved on the main dashboard is on the 3D page at the next read. Nothing is saved from the 3D page, and no new IOsense function is used.

In the 5th floor's format:
- **AHU / CSU**: ON / OFF from the unit's run-status row; with pop-up settings the card also shows device, control mode, return air, supply air and Delta T (CSU: trip, mode, flow rate, two BTU temperatures, Delta T; a tripped CSU counts as a fault). "Open details and charts" opens the 5th floor's AHU / CSU pop-up (`/api/floor4/ahu-trend`); without settings, the trend chart of the run status (`/api/floor4/trend`).
- **VRV**: Malfunction from the error row, or else ON / OFF from the pop-up settings; the card shows device, power, room temperature and fault. It opens the 5th floor's VRV pop-up.
- **Yoga**: with pop-up settings each air purifier is a thing of its own (ON above 60 mA), counted in Equipment health, and opens the OFF history (`/api/floor4/yoga-off-history`); without settings the location is one thing with its mapped Total and its trend chart.
- **Energy meter**: opens the 5th floor's EB / DG pop-up (`/api/floor4/energy-trend`), following the page's time picker.
- A thing with nothing mapped and no pop-up settings shows "No data mapped" and has nothing to open, as before. Floor 5 and the zones of Floor 4 are not changed.

## 3D page, Floor 4: complete floor in the 5th floor's format, with no UPS (2026-12-09)

By the user's specification "4th Floor – Complete 3D BMS Dashboard Implementation". No new IOsense function and no new API; Floor 4 still reads only the 4th floor's own layout, mapping and pop-up settings (see the section above). Floor 5 is not changed.

- **Scope of Floor 4**: zones, energy meters (EB and DG), AHU, CSU, VRV and Yoga air purifiers. **No UPS**: the Systems list, the Equipment health rows, the bottom panel and the Building Electrical Monitoring card show no UPS entry for Floor 4, and no UPS is drawn. Water leak detection is not listed either (the floor has none). The card's peak demand stays; a press on it shows the energy meters.
- **Furniture and people**: the tables and chairs of the 4th floor's own plan picture (`public/dashboard/floorplan-4.svg`), read from the picture once into `frontend/src/components/test3d/floor4Furniture.ts`: 129 tables and 652 chairs. Workstations in the open office (people at work), the tables of the meeting rooms and the board room (meetings), the cafeteria's tables (lunch), and people walking the two corridors the picture marks. The 5th floor's own drawing code is used (`FloorLife`), so the look and the movements are the same. Decoration only: no reading, no click. With a plan picture of the user's own (EDIT → LAYOUT), no furniture is drawn, because its places are not known.
- **Equipment places**: drawn in the room the unit's name gives on the first picture: "Cafeteria" in the cafeteria, "Meeting Room-N" in MR N, "Board Room" in the board room (MR 6), and "ST1" / "ST3" beside the left / right staircase (the same assumption as on the 5th floor; the card says "Please confirm"). A name that gives no room, and every energy meter, stands on the strip in front of the floor, as before.

## 3D page: walking people on Floor 4 and its label (2026-12-09)

Decoration and wording only; no reading and no API. In the building overview Floor 4 has the same people at its windows as Floor 5. With Floor 4 open, two people walk each of the five corridors its plan picture marks (as on Floor 5). Floor 4's label in the overview is "Live BMS monitoring" and in the floor list "Live BMS", in place of "BMS layout · no data mapped".

## 3D page: Floor 4's energy meters follow the time picker; no note line on the cards (2026-12-09)

- `GET /api/floor4/values?start=&end=&rows=period`: with `rows=period`, a row of the 4th floor's energy table that is mapped to a meter gives the energy used over the asked range (`getWidgetData`, operator `consumption`, the same read as before with another range). The 3D page sends it, so Floor 4's energy meters (the "Energy by incomer" list, the meter's card and its tag) follow the page's time picker, as Floor 5's do. Without the parameter (the main dashboard's 4th-floor page) a row still gives what the meter used today. Today's EB / DG cards are not changed.
- The yellow note line of a selected thing's card is removed on both floors of the 3D page.

## 3D page, building overview: Floor 4 looks and behaves as Floor 5 (2026-12-09)

Decoration only; no reading and no API. In the overview the 4th floor has the same glass, edges and tag colour as the 5th, the same warm light inside in the evening and at night (lit floor, far walls, ceiling lights), and its glass takes the warm colour together with the 5th floor's, driven by the one time-of-day value. Its people are of the same kind as the 5th floor's, in an arrangement of their own. The opened floors, the other floors, the facade and the surroundings are not changed.

## 3D page follows the main dashboard's saved edits at once (2026-12-09)

- One shared configuration per floor: the main dashboard and the 3D page (`/test`) both read Floor 4 from `/api/floor4/layout`, `/api/floor4/mapping`, `/api/floor4/equipment` and `/api/floor4/values`. No second copy and no new IOsense function.
- Signal: `frontend/src/components/floorSync.ts`, `announceFloorChange(floor)` and `onFloorChange(floor, listener)`, sent on the browser channel `bms-floor-config` (other tabs) and as a window event (same tab). The message is only the floor number.
- Sent by `Floor4Dashboard.tsx` after each successful save: mapping, layout or plan, plan picture, pop-up settings.
- Received by `TestDashboard.tsx`: reads Floor 4 again at once; the refresh button also reads it. A signal for another floor is ignored.
- If a read fails, the 3D page keeps the last full configuration and shows the line `t3-f4-error`.
- Checked on the live page without saving: read again 455 ms after the signal; floor 5 signal caused 0 Floor 4 reads; no console errors.
- Not built yet: Edit buttons on the 5th floor (its configuration is fixed in `src/services/dashboard/config.ts`).

## 5th floor: EDIT data mapping, as saved changes over the built-in configuration (2026-12-09)

- The built-in 5th-floor configuration (`frontend/src/services/dashboard/config.ts`) is not changed. `floor5Config.ts` puts an organisation's saved changes over it. With nothing saved, the services read the built-in configuration itself, so every device, sensor and cluster is the same as before.
- Saved file: `frontend/data/floor5-mapping.json` (out of git; `FLOOR5_MAPPING_FILE` sets another path). One entry per organisation; only what differs from the built-in configuration is kept. A user whose organisation is not known has no changes and cannot save.
- API: `GET /api/floor5/mapping` (40 units with their device and sensors now, 4 clusters, number changed), `PUT /api/floor5/mapping { mapping: { units, clusters } }`. Sign-in needed (401 without); Security Mode rules apply as for every `/api/` path.
- Validation on save: a changed device, sensor or cluster must be in the user's own IOsense lists (`findUserDevices`, cluster list: the same lists as the 4th floor's EDIT, `/api/floor4/options`). A new device must carry every reading of the unit. Anything else is refused with 400 and nothing is kept.
- Units (40): 9 zones (temperature, humidity), Battery Room hydrogen, 2 water-leak detectors, 6 energy meters (EB, DG, power), 3 BTU meters, 7 VRV units (on/off, room, set point, error), 2 Yoga locations (6 purifiers each), AHU & CSU status card (7), AHU ST-1 and ST-3 (run, mode, return air, supply air, 9 parameters), CSU run status, CSU pop-up (3), CSU pop-up BTU (3), 4 UPS (device). Clusters (4): Total Consumption, DG Consumption, Peak Demand, Average Temperature.
- Not editable yet: the UPS page's sensor list (one list for all four UPS), names, and the 5th floor's layout and plan picture.
- Readers of the configuration (all take the signed-in user's organisation): `/api/dashboard`, `/api/energy-meters`, `/api/energy-trend`, `/api/zone-trend`, `/api/ahu-trend`, `/api/yoga-off-history`, `/api/ups`, the main page, `/test` and the UPS pages. The main dashboard and the 3D page use these same APIs, so one saved change shows on both.
- Sync: after a save the page sends the `bms-floor-config` signal with floor 5; the main dashboard and the 3D page read the floor again at once.
- UI: `frontend/src/components/floor5/Floor5Edit.tsx`, opened by the EDIT button of the 5th-floor page (signed in only). "Changed · put back" returns a unit to the built-in values.
- IOsense functions: no new one. Nothing is sent to a device.
- Test: `frontend/src/tests/floor5Edit.spec.ts` (test server, own file). Zone-A temperature pointed at sensor HMD of BMSINT_PP6, read by `/api/dashboard` and `/api/zone-trend`, 3D page read again within 15 s, then put back; refused: unknown device, unknown sensor, unknown cluster.

## 5th floor: EDIT LAYOUT, lists of the cards as saved changes over the built-in lists (2026-12-09)

- Lists that can be changed: energy meter rows (max 6), BTU meters (max 6), AHU / CSU units (max 8), VRV units (max 8), Yoga locations (max 4). Each list keeps at least one element. Add, rename, reorder, remove.
- Saved in the same file as the mapping changes (`frontend/data/floor5-mapping.json`, key `layout`, per organisation). A list equal to the built-in list is not kept. With nothing saved the floor is the built-in configuration itself.
- API: `GET /api/floor5/layout` (the lists now), `PUT /api/floor5/layout { layout }` (all five lists). 401 when not signed in; 400 with a message for an empty list, too many elements, an empty or repeated name, or a name too much like another unit's (AHU / CSU and UPS share one name space for the trend API, Yoga locations another).
- A built-in element keeps its id (`meter-1`…, `btu-1`…, `run-1`…, `vrv-1`…, `yoga-1`…), its device and sensors, and its place on the 3D plan when it is renamed (the data carries its built-in name as `origin`).
- An added element gets a new id and reads nothing: no device, no sensor, no value. It is listed in EDIT (`/api/floor5/mapping`) and shows values after a real device and sensors are mapped there. An added Yoga location starts with 6 purifier places; an added AHU / CSU unit is an AHU whose box shows its own control mode.
- Removing an element also removes its saved mapping change. Sending the built-in lists puts everything back.
- No request is made to IOsense for an unmapped reading (`getLastDPsofDevicesAndSensorCalibrated` and `getWidgetData` get only pairs with a device and a sensor). `/api/ahu-trend`, `/api/yoga-off-history` and `/api/energy-trend` answer 400 for a unit that is not mapped.
- The 3D page draws Floor 5 from the same data lists: an added element stands on the strip of unplaced items until it has a place on the plan.
- UI: `frontend/src/components/floor5/Floor5LayoutEdit.tsx`, opened by EDIT LAYOUT on the 5th-floor page (signed in only). After a save the `bms-floor-config` signal (floor 5) makes both pages read again.
- Not in these lists: the three headline cards and the UPS units. The zones and the plan picture are in EDIT FLOOR LAYOUT (next section).
- Test: `frontend/src/tests/floor5Layout.spec.ts` (test server, own file).

## 5th floor: EDIT FLOOR LAYOUT, zones and picture of the plan as saved changes over the built-in plan (2026-12-09)

- The same window as the 4th floor's (`Floor4PlanEdit` with a `floor` setting), opened by EDIT FLOOR LAYOUT on the 5th-floor plan (signed in only). Zones, rooms and leak detectors can be moved, renamed, given another colour, given a boundary, removed, or added (max 16). The picture can be replaced by a PNG, JPG or SVG of at most 5 MB, and put back.
- Saved in the same file as the other 5th-floor changes (`frontend/data/floor5-mapping.json`, keys `zones` and `image`, per organisation); the picture file is in `frontend/data/floor5-images/`. Zones equal to the built-in zones are not kept. With nothing saved the plan is the built-in drawing itself (`frontend/src/services/dashboard/floor5Plan.ts`).
- API: `GET /api/floor5/plan`, `PUT /api/floor5/plan { zones }`, `GET | POST | DELETE /api/floor5/image`. 401 when not signed in; 400 with a message for zones or a file that cannot be used. The picture is served with a sandbox content security policy and only ever drawn as an image.
- A built-in zone keeps its id, and so its device and sensors, when it is moved or renamed. A removed zone is not read any more (no IOsense request for it) and its saved mapping change is removed. An added zone gets a new id (`zx…`) and reads nothing until a real device and its temperature and humidity sensors are mapped in EDIT (`/api/floor5/mapping`, unit `zone-<id>`).
- `/api/dashboard` adds `plan` (zones with `mapped`, picture address) and `zoneDetails` (each zone's pop-up: name, device, sensors) only when the organisation has saved changes. `/api/zone-trend` answers 400 for a removed zone and for a zone that is not mapped.
- No new IOsense function: the same `getLastDPsofDevicesAndSensorCalibrated` and `getWidgetData` calls, for the mapped pairs only.
- 3D page, Floor 5: zones, rooms and leak detectors come from the same `plan`. A removed one is not drawn, a renamed one has its new name, a changed or added boundary is drawn as saved (an added zone without a boundary as its box). With a picture of the organisation's own, that picture is the floor and the built-in furniture and people are not drawn. Equipment keeps its built-in place, because the picture does not say where it stands.
- After a save the `bms-floor-config` signal (floor 5) makes the main page and the 3D page read again at once.
- Test: `frontend/src/tests/floor5Plan.spec.ts` (test server, own file).

## Added floors: the + button, each new floor with the 4th floor's complete dashboard and its own configuration (2026-12-09)

- **No new IOsense function.** An added floor reads with the functions of the 4th floor: `findUserDevices` and `loadEntitiesGen` (choices in EDIT), `getLastDPsofDevicesAndSensorCalibrated`, `getWidgetData` and `getDataByTimeRange` (values and trends).
- **List of floors:** `frontend/data/floors.json` (env `FLOORS_FILE`), one list per organisation. A record is `{ id, number, name }`: `id` is `fl` + 10 hex characters made on the server, `number` is the level in the 3D building (2, 3, 6, 7, 8 or 9; level 1 is the reception, 4 and 5 are the built-in floors), `name` is at most 30 characters and is used once within a location (capital and small letters are the same). Another location can use the same name, "4th Floor" and "5th Floor" too: only Gurgaon has those two built in, so only Gurgaon refuses them (2026-12-15, `floorNameTaken` in `locations.ts`, used by the window and by the server). No new IOsense call.
- **Own configuration:** an added floor uses the 4th floor's stores under the key `<organisation>::floor:<id>` (layout and picture, mapping, equipment pop-ups). It starts with the headline cards only: no zone, no equipment and no mapped device or sensor. Nothing is copied from another floor, and no device ID, sensor ID or reading is made up: a value shows only after a device and a sensor are mapped in **EDIT**.
- **APIs (signed-in session, guarded by Security Mode as every `/api/` path):**
  - `GET /api/floors` lists the organisation's added floors; `POST /api/floors` (form: `name`, `number`, `image` PNG / JPG / JPEG / SVG, at most 5 MB; the kind is read from the bytes of the file, and an SVG is served with a sandbox policy so nothing inside it can run) adds one.
  - `GET | PATCH { name } | DELETE /api/floors/<id>` reads, renames or removes one. Removal also deletes that floor's layout, picture, mapping and equipment pop-ups.
  - `/api/floors/<id>/<what>` (`layout`, `image`, `plan`, `mapping`, `options`, `values`, `trend`, `zone-trend`, `energy-trend`, `ahu-trend`, `equipment`, `yoga-off-history`) runs the 4th floor's own handler for that floor's key. An unknown floor, or a floor of another organisation, gives 404.
- **Screens:** the main dashboard's floor tabs have a **+** button (**Add New Floor**: name, level, picture with preview) and **Floor settings** (rename, remove) on an added floor. The page of an added floor is `/?floor=<id>`. **EDIT LAYOUT**, **EDIT** and **EDIT FLOOR LAYOUT** are the 4th floor's editors. A card (HVAC, AHU / CSU, VRV, Yoga) shows only when the floor has equipment of that kind.
- **3D page:** an added floor is a monitored level of the building and opens with its picture as the floor, its zones and its equipment. A save on the main dashboard is followed at once, for that floor only.
- **Limits:** the picture is not analysed automatically, so zones are drawn by hand in **EDIT FLOOR LAYOUT**; equipment of an added floor stands in a row beside the floor in the 3D view (no position editor); six levels are free, so at most six floors can be added per organisation.

## Every floor: settings of the Global Time Picker, and Delete Dashboard (2026-12-09)

- **No new IOsense function.** The settings and the deletion are this app's own saved configuration. Nothing is sent to IOsense: no device, sensor, tag or cluster is changed or removed.
- **Store:** `frontend/data/floor-settings.json` (env `FLOOR_SETTINGS_FILE`), apart for every organisation and, inside it, for every floor: `4`, `5` or the id of an added floor. One floor's record is `{ timePicker?, dashboardDeleted? }`.
- **Time picker settings** (`timePicker`): `defaultPreset` (the duration selected when the floor's dashboard opens), `enabled` (the durations offered; without `custom` the date fields and the calendar are not shown), `customDays` (with Custom Date Range as the default: the last 1 to 400 days, up to now), `remember` (off: after a visit to another floor, the floor opens with its default again). With nothing saved: Current Month, all durations, remember on, as before.
- **Where they are used:** the server reads the floor's default for the first values of its page; the picker of the floor's page offers the enabled durations; the 3D page uses the open floor's settings and the same picked range as that floor's page (kept for the browser tab under `bms-time-floor-<level>`). The IOsense reads, calculations, comparison periods and mappings are the same as before: only the period sent to them changes. Live status values (run status, alarms, live temperatures) are not given a date filter.
- **Delete Dashboard** (button on every floor's page, with a confirmation window): removes what belongs to that floor's dashboard only: the saved lists of its cards, its data mapping, its equipment pop-up settings and its time picker settings. On the 5th floor that is the saved changes over the built-in configuration. The floor stays, with its picture and zones, and is marked `dashboardDeleted`. Its page then asks for no reading, and the 3D page shows the floor with no monitoring ("No dashboard"). **Create New Dashboard** on that page starts the floor's first configuration again (5th floor: the built-in one; 4th floor: the first-drawn layout with nothing mapped; added floor: headline cards only).
- **Delete Floor** is a different action (Floor settings → Remove floor, added floors only): it removes the floor with its picture, zones, dashboard and settings.
- **APIs (signed-in session, guarded by Security Mode as every `/api/` path):**
  - `GET /api/floor-settings`: the saved settings of the organisation's floors.
  - `GET | PUT { timePicker } /api/floor-settings/<4 | 5 | id>`: one floor's settings. A PUT that cannot be used (no duration offered, default not offered, days out of range) gives 400; an unknown floor gives 404.
  - `DELETE | POST /api/floor-settings/<4 | 5 | id>/dashboard`: deletes the floor's dashboard, or starts a new one.

## Every 4th-floor-type floor: the uploaded picture as the layout, equipment places, floor information, reading the picture (2026-12-09)

No new IOsense API call. These parts keep layout information only (names, kinds, places, zones): they read, show and change no device ID, sensor ID, tag or mapping.

| What | Where | Notes |
| --- | --- | --- |
| An added floor's page | `frontend/src/components/floor4/Floor4Dashboard.tsx` | The uploaded picture is the Floor Layout and fills the page. A card is drawn only for what the floor has: headline cards when one is mapped, the energy card when it has a row or a mapped figure, the other cards when they have equipment. The 4th and 5th floors are as before. |
| Equipment places and other equipment | `PUT /api/floor4/places`, `PUT /api/floors/<id>/places` `{ places, extras? }` | Saved in `frontend/data/floor4-layout.json` under the organisation (4th floor) or the floor's own key (added floor): `places` = `{ <equipment id>: { x, y, zone? } }`, `extras` = equipment with no dashboard card `{ id, label, category }`. Only equipment that is on that floor keeps a place. |
| EDIT FLOOR LAYOUT · Equipment | `frontend/src/components/floor4/Floor4PlanEdit.tsx`, `planEquipment.ts` | Add, rename, remove, place (drag) and assign to a zone. A piece of a card's list is saved through the existing `PUT …/layout` (the same rules as EDIT LAYOUT: removing a piece removes its own mapping). Replacing the picture keeps the zones and the equipment. |
| EDIT · Floor information | `frontend/src/components/floor4/Floor4Info.tsx` | Floor name, level, picture, zones, and equipment by kind with counts, zone and place. No ID is shown. The data mapping is the second tab of the same window (first tab on the 4th floor, as before). |
| Reading the picture | `GET|POST /api/floor4/detect`, `/api/floors/<id>/detect`; `frontend/src/services/dashboard/floorDetect.ts` | Sends the floor's picture from the server to the Anthropic API (Claude vision, `claude-opus-5-5`, structured output) and returns rooms/zones with boxes and equipment (EB, DG, AHU, CSU, VRV, Yoga, other) with names and places. A line that is not certain is marked "Needs review"; one with no readable name is "Unidentified" and is not used until the user names it. Nothing is applied by the server: the user checks the list in EDIT FLOOR LAYOUT and saves. Needs `ANTHROPIC_API_KEY` in `frontend/.env.local` (server only, never sent to the browser); without it the routes answer "not set up" and nothing is guessed. The last reading is kept with the floor (`detected`). |
| 3D page | `frontend/src/components/test3d/model.ts` (`buildFloor4Items`) | A piece with a saved place stands there on the 3D floor (else as before: by its name on the first drawing, or on the strip). A BTU meter or a piece with no card is drawn only when it has a place. Zone walls are built from the zone boundaries, as before. |
| Standard dashboard layout | `POST /api/floors/<id>/template`; `startFloorFromStandard` in `frontend/src/services/dashboard/floor4Layout.ts` | An added floor that is still empty (button **Use the standard dashboard layout**) gets the six zones with their boundaries, the lists of the cards and the standard plan drawing in place of its uploaded picture. No device, sensor or mapping is copied: every element starts unmapped. Refused for the 4th floor and for a floor that has zones or equipment. An added floor always shows the whole dashboard (headline cards, plan, side cards). |

## Delete Dashboard: complete removal (2026-12-09)

- **No IOsense call.** Nothing is sent to IOsense: no device, sensor, tag or cluster is changed or removed.
- `DELETE /api/floor-settings/<4 | 5 | id>/dashboard` now removes the dashboard from the whole application.
  - **Added floor:** the floor goes whole (its record in `floors.json`, its layout, picture, zones, mapping, equipment pop-up settings and time picker settings). Its tab, page and 3D view go with it, and its level is free again. A second request answers 404.
  - **4th or 5th floor:** the saved dashboard configuration is deleted and the floor is marked `dashboardDeleted`. It has no tab and no page (its address opens the first dashboard that is left), and on the 3D page it is in no list of floors and does not open. Nothing of it is read.
- When every dashboard is deleted the main page shows "No dashboard" with the + button.
- The page has no button that brings a deleted dashboard back. `POST /api/floor-settings/<4 | 5>/dashboard` (kept for support and the tests) starts a 4th or 5th floor dashboard again from its first configuration.
- This replaces the earlier behaviour (the floor kept its tab with a "has no dashboard" page and a Create New Dashboard button).

## Locations (Gurgaon, Mumbai, Bangalore), locations page, Administration and sub-users (2026-12-10)

**Locations.** Three locations of the same IOsense account, fixed in `frontend/src/services/dashboard/locations.ts`: Gurgaon (the existing building: 4th floor, 5th floor and its added floors), Mumbai (a building of one level) and Bangalore (a building of three levels). An added floor carries `location` in the floors registry (`data/floors.json`; no value = Gurgaon). Floor names and levels are unique inside one location.

| Address | Page |
|---|---|
| `/` | Locations page (navigation): one card for each location with its floors, devices mapped and equipment |
| `/gurgaon`, `/gurgaon?floor=4`, `/gurgaon?floor=<id>` | Gurgaon dashboards (before: `/`, `/?floor=4`, `/?floor=<id>`; the old `?floor=` addresses redirect) |
| `/mumbai`, `/bangalore` (+ `?floor=<id>`) | Dashboards of that location |
| `/test`, `/test?location=mumbai`, `/test?location=bangalore` | 3D building of the location: as many storeys as the location has levels, its own floors only |
| `/admin` | Administration (master user only; signed out it is the sign-in form) |

**No device or sensor is assigned to a new location.** A location with no dashboard (Mumbai, Bangalore, or one whose dashboards were all deleted) has the button **Add Dashboard** (2026-12-14). It opens Add New Floor: the floor's name, its level and the picture of its layout; Save adds that one floor through `POST /api/floors`, with an empty mapping. No floor is made for the other levels (the one-step setup, `POST /api/locations/<id>/setup`, which made a floor on every level with the standard layout, is removed). Device IDs and sensor IDs are entered by hand in EDIT, as on every added floor; nothing of Gurgaon is reused. No IOsense call is made.

**New IOsense call.** At SSO sign-in (`/api/auth/sso`), after the token exchange, the user's details are read once to know who signed in (name and e-mail address). The server keeps the name and e-mail address in the list of people seen (`data/sub-users.json`, out of git) so the master user can pick them as a sub-user, and sets a signed httpOnly cookie (`iosense_user`) that names the user. No token is stored there.

| Function | Use |
|---|---|
| `getUserDetails` (`GET /api/account/getUserDetails`, `frontend/src/services/iosense/user.ts`) | name and e-mail address of the signed-in IOsense user |

**Master user and sub-users.**
- Master user: the Admin account of the account registry (`config/users.json`, scrypt hash, checked on the server by `/api/access/login`). Full access, and the only one who opens `/admin` and `/api/admin/*`.
- Sub-user, two kinds: an IOsense login (matched by e-mail address at SSO; the password stays in IOsense) or an app account (the person's e-mail address as the login + password; `/api/access/sub-login`, scrypt hash, five wrong tries a minute at most). A new password needs at least 8 characters with an upper-case letter, a number and a special character (checked on the server); the password boxes have an eye button that shows what is being typed, never a saved password. Store: `data/sub-users.json` (env `SUBUSERS_FILE`), kept for each organisation. An existing sub-user is never written over; a password is never shown, logged or sent to the browser.
- Access: for each location, and for each floor when it differs, **View** (dashboards and 3D view), **Edit** (layout, equipment, device mapping, time settings) and **Delete** (Delete Dashboard). Edit and Delete include View. No box = the location or floor is not shown.
- Enforcement is on the server (`frontend/src/proxy.ts` with `security/viewer.ts`): every `/api/floor5/*`, `/api/floors/*`, `/api/locations/*` call of a sub-user is checked against the access given (403 otherwise); floor lists are filtered; pages not given lead to the locations page; a suspended sub-user gets nothing. Adding a floor (Add Dashboard, the + button) and Administration are for the master user.
- An app-account sub-user has no IOsense login: their pages read with the IOsense session the server keeps for their own organisation (`data/iosense-session.json`), never another organisation's. When that session has expired, the master user signs in through IOsense again.
- Security Mode is unchanged. With Security Mode OFF a browser nobody signed in on sees the application as before; sub-user limits apply to a signed-in sub-user in both settings.

| API | Who | Use |
|---|---|---|
| `GET /api/locations` | signed in | locations with floors, devices mapped, equipment, zones (filtered for a sub-user) |
| `POST /api/access/sub-login` | anyone | app-account sign-in of a sub-user |
| `GET /api/access/me` | anyone | who this browser is signed in as (kind and name) |
| `GET, POST /api/admin/sub-users`, `PUT, DELETE /api/admin/sub-users/<id>` | master user | sub-users and their access |

Tests: `frontend/src/tests/locations.spec.ts` (locations page, setup, 3D of each location, Administration, sub-user limits on pages and APIs).

## Sign-in before Open dashboards and 3D view; Dashboard and 3D View given one by one (2026-12-10)

No new IOsense call. No device ID, sensor ID, mapping or calculation is changed.

- **Sign-in first (Security Mode OFF).** A browser nobody is signed in on (no master user, no sub-user) gets the locations page (`/`) with the three cards and nothing saved for them, and the sign-in. Every other page (`/gurgaon`, `/mumbai`, `/bangalore`, `/test`, `/ups…`) leads to `/signin?next=<that page>`; after the sign-in the server opens that very page (`next` is a path of this application only). Every data API answers 401. With Security Mode ON its own rules stay (reception on the 3D page).
- **Who is signed in.** The master user (Admin, `/api/access/login`) or a sub-user (app account, `/api/access/sub-login`, or their IOsense login matched by e-mail address at SSO). An IOsense login that the master user has not added as a sub-user is not signed in to the application.
- **Two ways into a location, given one by one** for each sub-user and location: `dashboard` (Open dashboards) and `threeD` (3D view), next to View / Edit / Delete of the floors. Saved in `data/sub-users.json` with the access; a setting saved before these ticks opens both, as it did.
- **Checked on the server**: `/<location>` needs `dashboard`, `/test?location=<id>` needs `threeD` (pages), and every data API is checked against the floor's grant (`proxy.ts`). The data APIs serve both views, so they are checked against the floors given, not against the view. Refused: "You do not have permission to access this section. Please contact your administrator." (page: `/?denied=1`; API: 403). Access is read from the store on every request, so a change by the master user holds at the next request.
- **Sign out** (`/api/access/logout`) clears the application's session; the next view asks for the sign-in again.
- Tests: `frontend/src/tests/locations.spec.ts`; the other feature tests run as the signed-in master user (`frontend/playwright.config.ts`).

## SSO lock-in, account panel and sub-user management on the navigation page (2026-12-10)

**Flow, start to end.** An SSO token is pasted on `/signin` (or the application is opened with `?token=<sso>`) → `/api/auth/sso` exchanges it (`validateSSOToken`) → IOsense is asked who owns the token and whether that user has a master account above it → the browser lands on the navigation page (`/`).

- **Master account** (IOsense names no master above it): the master user of its organisation in this application (chip "Master account"), with the Administration page. Its session is the one the server keeps for the organisation (`data/iosense-session.json`). The organisation notes it as its master account (`data/sub-users.json`, `master`).
- **Sub-user** of a master account: signed in here only when the master user has set them up, and only while IOsense still names that master account as theirs (checked at their SSO sign-in, kept in the signed `iosense_user` cookie). Their browser reads with their own IOsense session, so IOsense still decides which devices they see. Their session is never kept for the organisation.
- **IOsense did not say** (the master check failed): held as a sub-user, never as a master; their session is kept only when the organisation has none yet.
- The user id is the one of the token's own profile (`getUserDetails`). The SSO answer names the master account even when a sub-user signs in, so it is used for a master account only.
- Sign-in is by IOsense SSO only (see the next section). The Admin password is left only at the 3D page's reception, which is reached with Security Mode ON; such an Admin is a master user ("Admin sign-in · SSO session kept on the server") and uses the kept master session.
- Sign out (`/api/access/logout`) now also ends an SSO identity (master account or sub-user); the next one comes from a fresh SSO token (next section).
- Security Mode is unchanged: with it ON, an SSO master account is held to its rules like anybody without the reception-verified Admin session.

**New IOsense calls** (`connector.iosense.io`, the signed-in user's own token, read only):

| functionId | Method | Endpoint | Code | Use |
|---|---|---|---|---|
| `getMasterUserList` | GET | `/api/account/subuser/getMasterUserList` → `data [{ _id, email }]` | `services/iosense/subUsers.ts` `getMasterAccounts` | Empty: the caller is a master account. At SSO sign-in and before any sub-user list is read. |
| `getSubUsers` | GET | `/api/account/subuser/getSubUsers` → `data [{ _id, email }]` | `subUsers.ts` `getSubUsers` | The master account's own sub-users: the list. |
| `fetchSubUserRoles` | PUT | `/api/account/subuser/fetchRole/1/200` body `{ search: {} }` → `data { data: [{ _id, roleName, subUsers: [ids] }], totalCount, totalSubUsersCount }` | `subUsers.ts` | Roles of each sub-user. |
| `fetchRoleSubUsers` | PUT | `/api/account/subuser/child/{roleID}/1/500` body `{}` → `data { data: [{ _id, email, userDetail.personalDetails.name, status }] }` | `subUsers.ts` | Name and status of each sub-user. A role that cannot be read leaves its people without a name, never out of the list. |
| `getUserDetails` | GET | `/api/account/getUserDetails` | `services/iosense/user.ts` (as before) | Who owns the token. |
| `findUserDevices` | PUT | `/api/account/devices/{page}/100`, every page | `services/iosense/account.ts` `accountDeviceIds` | Every device id of the account. |
| `loadEntitiesGen` | PUT | `/api/account/load-entities-gen/{page}/200` | `services/iosense/clusters.ts` (as before) | How many clusters the account has. |

Response shapes were checked on 2026-12-10 against the IOsense catalogue (`subuser_list`, `subuser_list_master_users`, `subuser_role_list`). Identity and account answers are kept 5 minutes per token in server memory (`services/iosense/account.ts`).

**Navigation page (`/`), master user only:**
- **IOsense account** panel: name, e-mail address, organisation, Master account, how the master signed in; devices in the account, clusters, sub-users in IOsense; and for each location the device IDs saved in this application checked against the account's own devices ("Every device ID is in this account" or the IDs that are not). Nothing is changed by the check.
- **Sub-user management**: the sub-users of the signed-in master account, read live from IOsense (name, e-mail address, IOsense role, IOsense status), each with the access set up here. "Set up access" adds the person here with no access; "Edit access" opens the same View / Edit / Delete, Dashboard and 3D View ticks as the Administration page. Nobody but the master account's own sub-users is listed or accepted: the server reads the IOsense list again on every set-up and refuses anybody else. An IOsense login can no longer be typed by e-mail address (the Administration page's "IOsense login" option now picks from the same list). People set up before who are not under this master account in IOsense are named in a note; they cannot sign in through IOsense.

| API | Who | Use |
|---|---|---|
| `GET /api/admin/account` | master user | the account panel's data |
| `GET /api/admin/iosense-sub-users` | master user | the master account's sub-users from IOsense, with the access set up here |
| `POST /api/admin/iosense-sub-users { userId }` | master user | sets up one of them (no access yet); 400 for anybody IOsense does not list under the master account |

Both answer 409 when the IOsense session in use is a sub-user's, and 401 (`expired: true`) when IOsense refuses the token.

Tests: `frontend/src/tests/subUserManagement.spec.ts` (sign-in rules and refusals without IOsense; the account and its sub-users with `E2E_SESSION_COOKIE`; the sign-in with a fresh token in `IOSENSE_SSO_TOKEN`).

## Sign-in by IOsense SSO only (2026-12-10)

No new IOsense call. The user's rule: "remove this sign in, it will be based on SSO".

- `/signin`, `/login` and `/admin` (for anybody but the master user) show "Sign in with an SSO token": one box for the SSO token, no user ID, no password, no portal link. The box posts a form to `POST /api/auth/sso` (body `token`, `next`), so the token is never put in an address; IOsense validates it (`validateSSOToken`) and the previous section's checks decide who it is. A form from another site is refused before IOsense is asked (`Sec-Fetch-Site` must be same-origin). A launch with `?token=<sso>` (`GET /api/auth/sso`) still works.
- Removed: the password form (Master user (Admin) / Sub-user), `POST /api/access/sub-login`, app accounts with a password (`POST /api/admin/sub-users` answers 400; no password can be set), and the reading of their session cookie (`bms_sub`, still cleared at sign-out). An app account saved before is listed on the Administration page as "App account · cannot sign in", so the master user can remove it.
- Kept: the 3D page's reception sign-in with Security Mode ON (`/api/access/login`, Admin / Employer / Visitor), which is that feature's own.
- Tests: `frontend/src/tests/subUserManagement.spec.ts` and `frontend/src/tests/sso.spec.ts` (the sign-in pages take an SSO token and nothing else), `frontend/src/tests/locations.spec.ts` (the Administration journey as the IOsense master account and an IOsense sub-user tied to it).

## Header account, and a fresh SSO-token sign-in after sign-out (2026-12-10)

No new IOsense call. The user's rules: "show me the account that you have logged in" and "after sign out it should show me the fresh login again, do not show me this page".

- The header names who is signed in: name, e-mail address and role ("Master account", or "Sub-user"), from the identity `/api/auth/sso` took from IOsense at sign-in (`getUserDetails`, `getMasterUserList`). A browser nobody is signed in on is never told which account the application is connected to.
- Sign out (`POST /api/access/logout`) clears the browser's identity (`iosense_user`), its own IOsense session (`iosense_session`) and the reception cookie, then opens `/signin`, an empty SSO-token box. The session the server keeps for the organisation stays, and opens nothing without a new sign-in.
- A browser nobody is signed in on (Security Mode OFF) never sees the locations page: `/` goes to `/signin`, any other page to `/signin?next=<that page>`, and every data API answers 401 (`frontend/src/proxy.ts`). The sign-in card has no link back to the locations page.
- Tests: `frontend/src/tests/subUserManagement.spec.ts` (signed out → `/signin`; the master account named in the header; Sign out → a fresh `/signin`, both cookies gone), `frontend/src/tests/locations.spec.ts` (the journey, sign out included).

## Administration page in two tabs: Overview and User management (2026-12-10)

Changed on 2026-12-17, the user's rule: the **Overview** is taken away, with the account panel, the list of locations and floors, and its item in the header's drop-down. `/admin` is User management (an address with `?tab=users` opens it too), and it no longer reads the account's devices and clusters from IOsense. `GET /api/admin/account` is still there, for the master user only. In the header of the navigation page and of `/admin` the master account is shown as "Master account" alone, with no name and no e-mail address; a sub-user's name and address are shown as before. What follows is how it was before.

No new IOsense call. The user's rule: take the account panel and the sub-user management off the locations page and put them on a page with two tabs, Overview and User management, with the Administration configuration in User management.

- The locations page (`/`) shows the locations only. The master user's **Administration** button in the header opens `/admin`.
- `/admin` (master user only, as before) has two tabs. The tab is kept in the address (`/admin?tab=users`).
  - **Overview** (first): the IOsense account panel, read on the server with the session's own token (`getUserDetails`, `getMasterUserList`, `findUserDevices`, `listClusters`, `getSubUsers`; as in "SSO lock-in" above), then the locations and floors, as information.
  - **User management**: the sub-users of the master account, read live from IOsense (`GET /api/admin/iosense-sub-users`: `getSubUsers`, `fetchRole`, `child`), with Set up access and Edit access. Under it is the Administration configuration: the master user, the sub-users set up here, + Add sub-user, and the access editor (Suspend, Remove, Dashboard / 3D View, View / Edit / Delete for each location and floor). Edit access in the IOsense list opens that person in the configuration, so there is one access editor.
- Code: `frontend/src/components/admin/` (`AdminPage.tsx` tabs, `AccountSection.tsx` and `AccountPanel.tsx` for Overview, `LocationsInfo.tsx`, `UserManagement.tsx`, `SubUserPanel.tsx`, `adminClient.ts`).
- Tests: `frontend/src/tests/subUserManagement.spec.ts` (with `E2E_SESSION_COOKIE`: the locations page has neither panel; Overview shows the account with the numbers IOsense gave; User management lists the same sub-users; a person is set up, given Gurgaon and removed; phone width), `frontend/src/tests/locations.spec.ts` (the Administration journey through both tabs).

## Location cards: Add location, edit with the pencil, building drawing and picture (2026-12-10)

No new IOsense call: a location is this application's own setting. The user's rules: an Add location option on the right of the location cards (name, total floors, a picture that is not required); an edit icon after the status chip for the name and the building's floors; the floor chips taken away, the floors of the building drawing open their dashboard; the drawing scrolls above ten floors; the picture (or a blank one) on the right of the drawing; the counts right above Open dashboards and 3D view, the same layout on every card.

- Locations are kept for each organisation in `data/locations.json` (`LOCATIONS_FILE`), pictures in `data/location-images/` (out of git). Gurgaon, Mumbai and Bangalore are the start of every organisation's list; a changed or added location is saved. A location's id (its address, `/pune`) is made from its name when it is added and never changes, also on a rename, so its floors, grants and links stay.
- `POST /api/locations` (form: `name`, `storeys`, optional `image`) adds a location; `PATCH /api/locations/<id>` (form: `name`, `storeys`, optional `image`, or `removeImage=1`) changes one. Master user only (`proxy.ts` and the handler). A building cannot be made lower than its highest floor with a dashboard; Gurgaon keeps at least 5 floors (reception on level 1, built-in 4th and 5th floor). At most 50 floors. Pictures: PNG, JPG or WebP, up to 5 MB, checked by their bytes.
- `GET /api/locations/<id>/image`: the picture, for a person who may see the location.
- Gurgaon's 3D building follows its number of floors (nine as before unless changed); another location's 3D building had its own levels already.
- Code: `frontend/src/services/dashboard/locations.ts` (model), `locationStore.ts` (saved list and pictures), `frontend/src/components/locations/LocationsPage.tsx` (cards), `LocationEditor.tsx` (Add location, pencil, dialog).
- Tests: `frontend/src/tests/locationCards.spec.ts` (with `E2E_SESSION_COOKIE`: same height of the counts and buttons on every card; Add location on the right; add with 14 floors and a picture, the drawing scrolls; the pencil renames, lowers to 6 floors and takes the picture away; Gurgaon refused below 5 floors; a floor of the drawing opens its dashboard; phone width; only the master user may add or change).

### Delete location (2026-12-17)

No IOsense call: no device, sensor, tag or cluster is changed or removed in IOsense. The user's rule: a delete option for every location, in its edit window.

- **Delete location** stands in the foot of the edit window (pencil) of every location, Gurgaon, Mumbai and Bangalore too. A question names the location and its floors with a dashboard; nothing is deleted before **Confirm Delete**. It cannot be undone.
- `DELETE /api/locations/<id>`: the master user only, in their own organisation (`proxy.ts` and the handler; a sub-user is refused also with Delete ticked on the location). A location that is not in the list gives 404.
- What goes (`frontend/src/services/dashboard/locationRemoval.ts`): every floor of the location as Delete Floor removes it (dashboard, layout, pictures, zones, device mapping, pop-ups, 3D model, time settings), the location's picture, and the access of sub-users and roles to it. The location goes last, so a deletion that failed part-way can be done again. Other locations and other organisations are not touched.
- The deletion is written down in `data/locations.json` (`deleted: true`, with the location's id, name and number of floors): Gurgaon, Mumbai and Bangalore are the start of every organisation's list, and the old address of any deleted location leads to the locations page. An address that never was a location still says that it could not be found.
- A new location of the same name starts empty, with nobody's access. It gets the same address, except Gurgaon's: `/gurgaon` is the building with the built-in 4th and 5th floor, so a new Gurgaon is `/gurgaon-2`, a building with every level free.
- The addresses of a deleted location (its pages, 3D view, and the UPS pages for Gurgaon) lead to the locations page. With Security Mode ON the reception page stays, also without Gurgaon.
- Code: `LocationDelete.tsx` (button and question), `LocationEditor.tsx`, `locationStore.ts` (`forgetLocation`), `security/subUsers.ts` (`forgetLocationAccess`).
- Tests: `frontend/src/tests/locationDelete.spec.ts`, no screenshots.

## User management: the IOsense sub-user table and the Master user card taken away (2026-12-10)

The user's rule: remove the "Sub-user management · Sub-users of <account>" table and the "Master user" card. User management now holds the Administration configuration only. A sub-user is added with **+ Add sub-user**, which still offers only the master account's sub-users read live from IOsense (`GET /api/admin/iosense-sub-users`: `getSubUsers`, `fetchRole`, `child`); the server checks the person against IOsense again when they are added (`POST /api/admin/iosense-sub-users`).

## User management: access by IOsense role, every sub-user listed, a search (2026-12-10)

The user's rule: set a sub-user's access by role, show all the rows by default, and give a search on the sub-user list. The user chose "From the IOsense role": access is set once for each IOsense role, and a person gets the access of their own IOsense roles.

- IOsense calls (no new functionID): the master account's sub-users and roles, read with its own token (`getSubUsers`, `fetchRole` = fetchSubUserRoles, `child` = fetchRoleSubUsers), at the page's load and with **Refresh**. The reading (who has which role, and every role of the account) is saved for the organisation in the sub-users file (`SUBUSERS_FILE`) as the *roster*.
- At a sub-user's SSO sign-in (`/api/auth/sso`), the roster is read again with the master account's session kept on the server (only when that session is the master account's), so a role given or changed in IOsense counts from the person's next sign-in. When IOsense cannot be read, the last reading stays.
- Who is let in: the master account; a person the roster lists under the master account (their access is the union of their roles' access, or Custom); a person set up here as Suspended is refused. Somebody with no role access and no Custom access sees no location.
- `PUT /api/admin/roles/<roleId> { access }` (master user only): the access of one IOsense role (Dashboard / 3D View, View / Edit / Delete for each location and floor). The role must be in the account's saved reading.
- `PUT /api/admin/sub-users/<id>`: `{ access }` gives the person Custom access, `{ accessFrom: "role" }` gives them their roles' access again, `{ suspended }` suspends or resumes. A person never set up here is set up first (`POST /api/admin/iosense-sub-users`, checked against the saved reading of the account, or else against IOsense).
- After a change made here, the list is rebuilt from the saved reading (`GET /api/admin/iosense-sub-users?saved=1`) without asking IOsense again: a change here changes nothing in IOsense. Refresh reads IOsense again.
- The page: on the left the IOsense roles (people in each, access given) and the sub-user list, all rows shown, with a search by name, e-mail or role ("N of M" shown); on the right the role or person picked. A person's panel shows their roles and "From IOsense roles" (read only) or "Custom for this person". + Add sub-user is gone: every sub-user of the master account is listed.
- The locations page fills the whole width of the screen (no 1240 px limit); the cards share the width.
- Code: `frontend/src/security/subUsers.ts` (roster, role access, `resolveIosensePerson`), `grants.ts` (`unionAccess`), `iosenseSubUsers.ts`, `viewer.ts`, `frontend/src/app/api/admin/roles/[role]/route.ts`, `frontend/src/components/admin/UserManagement.tsx`, `SubUserPanel.tsx`.
- Tests: `frontend/src/tests/subUserManagement.spec.ts` (with `E2E_SESSION_COOKIE`: every sub-user and role listed; search by e-mail, no match; a role given Gurgaon → a person of that role signs in and sees Gurgaon only; Custom gives them Mumbai only; back to the role; the role given nothing → no location), `frontend/src/tests/locationCards.spec.ts` (full width at 1920 px).
- Update (2026-12-10, user: "give me a drop down of roles and when i select the roles show me the sub users present in the roles"): the roles list is replaced by an **IOsense role** drop-down on the sub-user list ("All sub-users", then each role with its number of people). Choosing a role lists only the sub-users in it ("N of M"), shows the role's access, and opens it on the right; **Set access** opens it again after a person was picked. The search works inside the chosen role. No new IOsense call.
- Update (2026-12-10, user: "donot show all the sub users at once"): the sub-user list starts empty ("Choose a role…"). It lists only the sub-users of the role chosen in the drop-down, or those a search finds among everybody. "All sub-users" is gone from the drop-down; "No IOsense role (N)" lists the people with no role (and those set up here that IOsense does not list). No new IOsense call.

## Added floor drawn from the uploaded dashboard design (2026-12-10)

The user's rule: when the picture of a dashboard design is uploaded, its elements, design and layout are read from it, and the floor's page follows that picture, not the fixed standard layout (Zones A–F and the standard cards), as had happened for Mumbai's "Temperature" floor.

- No new IOsense call. A mapped element reads what the other floors read: a reading or a name on the plan (temperature) its sensor's latest value (`getLastDataPoints`, through `getFloor4Values`); a meter of a card named like "Total Consumption" its consumption over the time picker's period (the same period-consumption call as the energy rows); the trend pop-up the same history as before (`floor4Trend`).
- The picture is read on this server (`frontend/src/services/dashboard/designReader.ts`), with no outside service: it is drawn at twice its size (`sharp`), its boxes are found from its pixels (header bands, cards, tiles, the plan, the legend's dots), and its words are read with `tesseract.js` and the English data of `@tesseract.js-data/eng` (in `node_modules`, nothing downloaded). Read: each card with its title, header colour, icon and tiles (their names and places); the plan (cropped, the legend taken off it); the legend ("Temp Status: Normal / Cool / Hot" and their colours); the names written on the plan (each becomes a place with a temperature). A card is a *reading* card (Flow Rate, Totaliser, …), an *energy* card (its title says consumption, energy, kWh or meter) or a card of *units* (AHU 1, UPS 1, …).
- A picture with no card and no name (a plain floor plan) is the floor plan alone: the page says so, and **Build it by hand** (`DELETE …/design`) goes back to the zone and equipment editors, as before. The standard layout can still be chosen for such a floor.
- `POST /api/floors` (Add New Floor): the picture is read when the floor is saved. `GET /api/floors/<id>/design`: the design and the picture's address. `POST /api/floors/<id>/design` (form: `file`, PNG/JPG/WebP/SVG up to 5 MB): reads a new picture (UPLOAD DESIGN / EDIT DESIGN); cards and tiles with the same names keep their ids, so their mapping stays. `PUT /api/floors/<id>/design { sections, areas }`: renames cards, tiles and names, changes a card's kind, takes elements away. `DELETE /api/floors/<id>/design`: the floor goes back to being built by hand. Edit access on the floor (`proxy.ts`); added floors only.
- The page (`frontend/src/components/floor4/DesignedFloor.tsx`) draws the design in its own places and colours, scaled to the screen; each tile shows its live value (— when not mapped), a press opens its trend. EDIT maps the design's elements (not Zone A or Peak Demand). EDIT DESIGN (`DesignEdit.tsx`) reads a new picture or corrects names. The standard layout, zones, plan edits and card lists are refused on a floor drawn from a design with cards.
- Code: `frontend/src/services/dashboard/design.ts` (model, `designWidgets`), `designReader.ts`, `floor4Layout.ts` (`saveFloorDesign`, `editFloorDesign`, `dropFloorDesign`), `floorStore.ts` (`createFloor` reads the picture), `frontend/src/app/api/floor4/design/route.ts`, `Floor4Dashboard.tsx`, `AddFloorDialog.tsx`.
- Tests: `frontend/src/tests/floorDesign.spec.ts` (signed out: 401 on every call; with `E2E_SESSION_COOKIE`: a designed picture added with Add New Floor gives its 4 cards, 9 tiles, legend and 4 names in their places, no standard card; three elements mapped to a real device sensor show live values; a trend opens; EDIT DESIGN renames and removes, the mapping stays; a new reading keeps the ids; a plain plan is the plan alone and Build it by hand opens the old editors), `floors.spec.ts` and `floorTools.spec.ts` (a floor added with a plain plan).

## Administration drop-down in the header (2026-12-10)

(Since 2026-12-17 it has one item, User management: see "Administration page in two tabs" above.)

No new IOsense call. The user's rule: the header's Administration button is a drop-down with Overview and User management, with an icon that shows it is a drop-down. The button carries a shield icon and a chevron that turns when the menu is open; the menu's two items (each with its icon and a line on what it holds) open that tab of the Administration page (`/admin`, `/admin?tab=users`). Keyboard: Enter, Space or ↓ open it, ↑ ↓ Home End move, Escape closes it. The Administration page now takes its tab from the address each time it is opened, so the menu always opens the tab chosen.

- Code: `frontend/src/components/locations/AdminMenu.tsx`, `AccessButtons.tsx`, `frontend/src/components/admin/AdminPage.tsx`.
- Tests: `frontend/src/tests/locations.spec.ts` (the menu by press and keyboard, Escape, a press outside, both items open their tab), `subUserManagement.spec.ts`.

## Location cards: floors active out of the building's floors (2026-12-10)

No new IOsense call. The user's rule: the card's floor count shows how many floors are active out of the building's floors (Gurgaon: 9 floors, 3 active). The user chose the look "● 3 / 9" (the active number in green with a green dot, the total in grey, label "Floors active") and that a floor is active when it has a dashboard (the floors lit in the card's building drawing).

- Code: `frontend/src/components/locations/LocationsPage.tsx` (`FloorsStat`). Test: `frontend/src/tests/locationCards.spec.ts`.

## Locations page: Equipment by type, for each login (2026-12-10)

No new IOsense call. The user's rule: the Equipment card gives the total number of zones, devices, AHU, CSU, VRV and the other equipment, and the counts follow the login (the master account and each sub-user see their own).

- The Equipment card shows the total and chips: Zones and Devices (blue), then each type with its count: AHU, CSU, VRV, BTU meter, Energy meter, UPS, Air purifier, Water meter, then any other type (an extra's own category, a design card's title). Each location card's Equipment count shows the same split when the pointer rests on it.
- Counted from what each floor keeps: the 4th floor's kind of lists (energy sources, BTU meters, AHU/CSU, VRV, yoga purifiers, extras), the 5th floor's configuration (energy meters, BTU meters, VRV, yoga, run-status AHU/CSU, UPS) and a floor drawn from its design (its tiles, typed by their names or their card's title; a card of readings such as Flow Rate and Totaliser is one water meter).
- Only the floors the login may view are counted (`locationsOverview(organisation, viewer)`): a sub-user's totals hold only the locations and floors they were given.
- Update (2026-12-10, user: "water average temperature fire alaram remove that"): water (flow meters, totalisers) is no type of equipment, and from an uploaded design only equipment is counted (`designKinds`): a card such as Average Temperature, Fire Alarm or Peak Demand (Now) is left out. A card of readings is typed by its title first, so a "BTU" card of Flow Rate, Volume… is a BTU meter; any other card of water readings is water ("AHU No.3": the water meter at an AHU). Test: `frontend/src/tests/equipmentKinds.spec.ts`.
- Code: `frontend/src/services/dashboard/equipmentKinds.ts`, `locationOverview.ts` (`kinds`, `zones`), `frontend/src/components/locations/LocationsPage.tsx` (`EquipmentTotal`). Tests: `frontend/src/tests/locationTotals.ts` (the total is the sum of the cards shown, the types add up to it), used in `locationCards.spec.ts` (master account) and `locations.spec.ts` (a sub-user: fewer than the master account).

## Locations page, dark, drawn from the data (2026-12-14)

No new IOsense call. The page reads what it read before (`locationsOverview(organisation, viewer)`: this application's own settings, filtered by the login's access); everything on it is worked out from those locations in the browser. The user's rules: "make the page dynamic: if the floor count increases the information should adjust automatically", and "when a floor in the Portfolio is clicked, the top cards show its devices mapped and its equipment by type".

- **Totals** (`LocationsKpis.tsx`): Locations (live / no device / no floor), Floors active (active / all floors, one block for each floor of each building, grouped by location), Devices mapped (by location) and Equipment (the most numerous types). A floor picked in the Portfolio drawing or on a card's floor meter turns Devices mapped and Equipment to that floor: its devices (of its location, of all), its zones, and its equipment by type; the same floor again, the cross or Escape shows every floor again.
- **Portfolio** (`PortfolioView.tsx`): one isometric building for each location, one slab for each of its floors (green: a dashboard with devices; amber: a dashboard, no device; dark: no dashboard), all on one scale. Floors are 24 px up to ten floors; a taller building makes every floor thinner (`floorHeightFor`, 6 px at least for 50) so the tallest still fits; more buildings than the width holds scroll sideways.
- **Needs attention** (`NeedsAttention.tsx`, `attentionItems`): floors whose dashboard has no device, locations with no floor, floors with no dashboard (the master user's), each with its button.
- **Location cards** (`LocationCard.tsx`): the picture or a banner in the state's colour; a floor meter with one cell for each floor; Devices, Equipment, Live floors; the floors with a dashboard (they scroll past four) and an Add a floor dashboard line; the buttons. **Equipment by type** (`EquipmentByType.tsx`): one bar split by type and a tile for each type, with Zones and Devices. Fixed colours for the usual types (checked for colour-blind separation and contrast on the dark cards); other types join Other.
- Search ("/") and the All / Live / No device filter keep the matching locations, in the drawing and the cards. Add location is in the title row.
- Replaces `FloorsStat` and `EquipmentTotal` of the earlier notes. Code: `frontend/src/components/locations/` (`LocationsPage.tsx`, `locationsModel.ts`, `locationIcons.tsx` and the files above), styles `.loc-*` in `frontend/src/app/globals.css`.
- Tests: `frontend/src/tests/locationsBoard.spec.ts` (every building has its floors; a picked floor's devices and equipment are the server's own counts; card meter, cross, Escape, search and filter; no overflow at 390 px), `locationCards.spec.ts` (a 14-floor location grows the drawing, the meter and the totals; back to 6 floors), `locations.spec.ts`, `subUserManagement.spec.ts`, `sso.spec.ts`.
- The IOsense session was renewed on 2026-12-14 with a new SSO token, through `GET /api/auth/sso` on port 4999 (the token is not kept here).

## Any IOsense site, no address set (2026-12-14)

No new IOsense call: `validateSSOToken` (`GET /api/retrieve-sso-token/{token}`) and every other call are the same, sent to another address. The user's rule: "the deployment will be on any organization instead of iosense.io, so make it dynamic so that there is no need to change the url on config". Their organisations can have their own IOsense portal and API on their own domain.

- **The portal** that opens the app is the launch link's `?portal=`, else the page the browser came from (Referer), never a page of this app; it must be `https://` and a DNS name (no IP address, port or user name). A portal that sends no Referer can be named in its app link: `https://<this app>/?portal=https://iot.customer.com` (IOsense adds `&token=`).
- **The sites tried** for the SSO token (`siteCandidates`): a portal under iosense.io, or none: `https://connector.iosense.io` with `organisation: https://iosense.io`, as before. A portal on another domain, e.g. `https://iot.customer.com`: `https://connector.iot.customer.com`, then `https://connector.customer.com` (header: the portal), then IOsense's own site. A site is passed over only when nothing IOsense answered there (no such address, no answer, a page that is not IOsense's JSON); an answer from IOsense, a refusal too, ends the search. Each site gets 12 s.
- **After the sign-in**, a site other than IOsense's own is written down (`data/iosense-sites.json`, out of git) and every call of that session goes there (`siteOfToken`, bound when the session is read). Its organisation is kept as `<IOsense id>@<API host>` (e.g. `5b0d…@connector.customer.com`), so a site can never stand in for an organisation of another; IOsense's own organisations keep their plain id, so nothing saved before changes.
- The sign-in page keeps the portal (`/login?portal=…`, a hidden field of the token box); without it, a browser signs in at the site it used before (its organisation cookie), else at IOsense's own.
- `IOSENSE_BASE_URL` set: that API for every sign-in, no search. Neither the 4999 server nor the deployed copy sets it.
- Code: `frontend/src/auth/iosenseSiteRules.ts` (rules), `iosenseSite.ts` (default site, sites written down, token → site), `services/iosense/client.ts`, `sso.ts`, `app/api/auth/sso/route.ts`, `proxy.ts`. Test: `frontend/src/tests/iosenseSite.spec.ts` (the rules; a launch from `https://iot.example.invalid` passes over its two connectors and IOsense's own site refuses the made-up token; nothing written down).
- Not tested: a sign-in that IOsense on another domain accepts (no such site was at hand).

## A sign-in inside the IOsense portal is kept (2026-12-14)

No new IOsense call. The user: "when the SSO token is given on the deployed project it shows invalid or expired, but the same token works on port 4999".

- **What happened** (pm2 and nginx logs): the deployed copy (`8a15f8e8-….iocompute.ai`, port 9002) is opened inside the IOsense portal's page (`frame-ancestors https://demo.iosense.io` in its nginx). Each sign-in there was accepted by IOsense (`POST /api/auth/sso` → `/`), but the next request came with no cookie (`/` → 307 → `/signin`): a frame of another site keeps no `SameSite=Lax` cookie. The same token pasted again a few seconds later was refused by IOsense as used ("Invalid or expired token."). 4999 (`zomatodemo.iocompute.ai`) is opened in a tab of its own, so its cookies were kept.
- **Fix** (`frontend/src/security/embedding.ts`): served by `next start`, every cookie is `SameSite=None; Secure` (`next dev`: lax; `SESSION_SAME_SITE` still decides when set). Not `Partitioned`: a partitioned cookie is another cookie than the one a browser already holds, so it could neither replace nor clear it (sign-out kept the earlier one; three tests caught it). A browser that refuses every other site's cookie (Safari, Chrome incognito) still keeps no sign-in inside the portal.
- **Guard**: such cookies go along with other sites' requests, so `proxy.ts` takes a request that changes anything (POST, PUT, PATCH, DELETE under `/api/`) only from this application's own pages (`Sec-Fetch-Site: same-origin`, else a matching `Origin`; a request with neither is no browser page's). Before, Lax cookies did that; it also shuts out other `*.iocompute.ai` sites, which Lax let through. The SSO token box keeps its own check and message.
- Sign-out clears the cookies with the attributes they were set with.
- Test: `frontend/src/tests/embedded.spec.ts`: a page on 127.0.0.1 (another site than localhost, and local, so Chrome lets it frame the test server) holds the app in a frame; a reception sign-in made inside it is known on the next request; with `SESSION_SAME_SITE=lax` the same test fails with nobody signed in (checked by hand). Requests that change something from another site, or with another site's Origin, are refused 403.

## The 5th floor's functions on every floor and location (2026-12-14)

The user's rule: "Replicate Gurgaon 5th Floor functionalities across all locations and floors", without a redesign: every floor keeps its own layout, cards, colours and design picture, and Gurgaon 5th Floor is unchanged. Nothing is hard-coded: a floor reads only the devices and sensors its organisation maps to it (EDIT, pop-up settings); an element that is not mapped stays empty and reads nothing.

- **Headline cards mapped to one sensor** (standard layout, any floor): read over the page's range and compared with the earlier range, as the 5th floor's cards (until now: the sensor's latest reading, no comparison). Total Consumption: `periodConsumption` (`getWidgetData`, type `device`, operator `consumption`, per calendar month). Peak Demand, Average Temperature and other average cards: new `sensorAverage` in `data.ts` (`getWidgetData`, type `device`, operator `mean`, per calendar month, weighted by each month's length, as `clusterValue`). Cards mapped to a cluster are read as before.
- **AHU / CSU card** (standard layout): the 5th floor's "N of M ON" count over the mapped units, and amber tiles for units that are OFF (`runState`: 1 ON, 0 OFF, else N/A). No new read.
- **Floors drawn from a design picture**:
  - AHU, CSU and UPS tiles (known by the tile's name or the card's title) show ON / OFF by the 5th floor's rules (UPS: ON from 1, `upsState`), OFF tiles are lit amber, and the card's header counts them. No new read (the tile's own mapping).
  - AHU, CSU, VRV and Yoga tiles can have the 5th floor's pop-up settings (EDIT → Configure pop-up), the same as the standard layout: `GET/PUT /api/floors/<id>/equipment`, `GET /api/floors/<id>/ahu-trend` (`getLastDPsofDevicesAndSensorCalibrated`, `getWidgetData`). A VRV tile opens the VRV pop-up; a Yoga location with settings shows its ON / OFF purifiers and opens the OFF history (`GET /api/floors/<id>/yoga-off-history`, `getDataByTimeRangeWithCalibration`).
  - A name on the plan opens the 5th floor's zone pop-up: `GET /api/floors/<id>/zone-trend?zone=<area id>` (`getLastDPsofDevicesAndSensorCalibrated`, `getWidgetData`). Each name has a new optional **Humidity** element in EDIT beside its Temperature; when mapped it is shown beside the temperature on the plan.
  - A meter of an energy card opens the 5th floor's energy pop-up with its one feed ("Energy Consumption", no EB / DG choice): `GET /api/floors/<id>/energy-trend?meter=<tile id>` (`getWidgetData`, type `device`, operator `consumption`, the sensor mapped to the tile). Each meter (and the card's total) is compared with the earlier range in its tooltip: `periodConsumption` over the earlier range.
- Code: `frontend/src/services/dashboard/design.ts` (`designUnitKind`, `areaHumidityWidget`), `floor4Equipment.ts` (`popupUnits`, `designVrvUnit`), `floor4Values.ts`, `floor4Zone.ts`, `floor4ZoneTrend.ts`, `data.ts` (`sensorAverage`), `frontend/src/app/api/floor4/energy-trend`, `yoga-off-history`; `frontend/src/components/floor4/DesignedFloor.tsx`, `Floor4Dashboard.tsx`, `Floor4Cards.tsx`, `frontend/src/components/dashboard/EnergyDetail.tsx` (`feed`).
- Tests: `frontend/src/tests/floorDesign.spec.ts` (ON / OFF and counts, zone, energy and AHU pop-ups on a design floor), `floor4.spec.ts` (a sensor headline card has its earlier figure; the AHU count).

## Zones, names and reading boxes read from a floor's picture (2026-12-14)

No new IOsense call. The user: "no zone edit layout is available; added temperature and humidity card but not placed on the card; analyze the image yourself and make the layout when the image is provided".

- **Reading the picture** (on this server, no outside service): `frontend/src/services/dashboard/planZones.ts` finds the plan's coloured zones by their pixels (light tints, neighbours of the same colour joined; a tint over most of the plan, or the one tint of every room, is the floor's fill, not zones), the boundary of each (its corners), and the white boxes in them with a drop (humidity) or a thermometer (temperature), with where the value starts after the icon. `designReader.ts` (`planAreas`) names each zone from the plan's words: a name beside it in a colour like the zone's, else the longest name in it, else its own part of the picture read again on its own; a lone "Zone" takes its letter from the word after it or from a short label in the zone ("ZD": Zone D). Short labels that stand for a zone's name are not areas of their own. A name read before keeps its id, and so its mapping.
- OCR (Tesseract, local) reads the picture twice: as it is, and in grey with its light tints made white, because one threshold for the whole picture could hide words written on large tints. Words of the first reading stay; the second adds what the first missed.
- **On upload** (`POST /api/floors/<id>/design`) the zones and boxes are read with the rest. For a floor uploaded before: **EDIT FLOOR LAYOUT** (design floors) reads them at once when the floor has no zone yet: `POST /api/floors/<id>/design-zones` (read only, nothing saved); the user checks them and saves with `PUT /api/floors/<id>/design-zones` (`saveDesignZones` in `floor4Layout.ts`: names, boundaries of 3 to 200 corners, `#RRGGBB` colours and boxes inside the design are checked; a zone left out goes with its mapping).
- **On the page** (`DesignedFloor.tsx`): each zone's temperature and humidity (EDIT: `<area>-temperature`, `<area>-humidity`, as before) are written in their boxes, the temperature in its status colour; a press anywhere in a zone, or on its boxes, opens its zone pop-up; a zone's outline is drawn under the pointer. The editor (`DesignZonesEdit.tsx`) moves corners, adds and removes them, draws a zone again, adds a zone, renames it, and places, moves, resizes or removes its boxes.
- Mumbai floor "qwdfe" (`flc008a10b6f`): its picture reads as Zone A to Zone F with both boxes each, and the earlier ids of Zone A to F. Not saved by the tests: open EDIT FLOOR LAYOUT on that floor, check, then Save.
- Test: `frontend/src/tests/floorDesign.spec.ts` ("a design whose plan is painted in zones …"): a design with three coloured zones (one L-shaped) and six boxes; zones, names and boxes read on upload; live values in Zone A's boxes; a press in Zone C opens its pop-up; EDIT FLOOR LAYOUT renames, removes a box, moves a corner, draws a fourth zone with a box, saves; read again and cancelled; wrong zones refused (400).

### The same zone layout as the 5th floor (2026-12-14)

No new IOsense call. The user: the hover of a design floor's zones and its EDIT FLOOR LAYOUT should be the 5th floor's.

- **Hover**: a zone takes its own colour at 15 % under the pointer (or on its name or boxes), with no outline, as the 5th floor's zones; it can be reached with Tab and opened with Enter. A zone's colour is the zone palette's colour of its tint (`zoneColors.ts`: Zone F orange, E amber, D blue, C green, B purple, A red on the user's plan).
- **Place**: the plan is in the 5th floor's panel: "Zones:" and their names at the top left (`ZoneLegend`, shared with the 5th floor), EDIT FLOOR LAYOUT at the right of them (no longer in the header). The row is over the floor plan only: it starts at the plan's left edge and the button ends at the plan's right edge, not over the cards beside the plan (`onPlanPlace` in `DesignedFloor.tsx`).
- **EDIT FLOOR LAYOUT** works as the 5th floor's: Change image (the new picture's zones are read at once), each zone's boundary drawn corner by corner, a corner dragged, added on a side or pressed twice to take it away, a zone's name and boxes dragged or moved with the arrow keys, the zone palette, + Add zone (NEW; its name and both boxes are placed and drawn by the page, with their icons), Remove, Save floor layout; and, for a design floor, Read zones from picture and its temperature and humidity boxes added, resized or removed.

### A design floor fills the screen and is never stretched (2026-12-14)

No new IOsense call. The user: "the layout is clearly stretched", then "now it looks compact: when the image is uploaded the layout should fit the screen but should not look stretched".

- First a wide screen stretched the design picture to the space under the header (one scale across, another down: the plan and the texts looked stretched); then one scale for all left empty room (compact). Now (`fitTo` in `DesignedFloor.tsx`) the design fills the space, width and height, with no scrolling, and nothing is stretched: the plan, its zones, names and reading boxes, and every text, icon and badge are drawn at one scale (the same across and down); the cards, tiles and legend are boxes and take the rest of the room: when the screen is wider than the picture, the cards beside the plan are made wider; when it is taller, the cards above and under the plan are made taller. Boxes keep their order, so none comes over another or over the plan. A plan with almost nothing beside it (under 10 % of the picture) is centred instead. A phone is as before (the width, and the page scrolls). The Zones row with EDIT FLOOR LAYOUT still starts at the plan's left edge and ends at its right edge.
- The user's floor pukj (picture 1780 × 764, plan 1240 × 514): on 1920 × 1080, 1536 × 864, 1366 × 768, 2560 × 1440 and 1280 × 1024 screens it fills its space and the plan keeps the picture's proportions (2.413), worked out with the page's own `fitTo`.
- Test: `frontend/src/tests/floorDesign.spec.ts`: at 1920 × 1080 and 1366 × 768 the design fills its space, the plan picture has its proportions, no text is stretched (each drawn at one scale across and down), no card is over another or over the plan, no scrolling; the zones floor fills its panel with its plan in proportion; on a phone one scale, the width.

## Element settings in EDIT: Global Time Picker, Cluster Operator, Operations, Configure Pop-up (2026-12-14)

The user asked for two toggles on every element of the Edit data mapping table, then for a Cluster Operator with an Operations block, on every location and floor (the common floor system: Gurgaon 4th floor and every added floor of every location). The Gurgaon 5th floor has its own fixed pipeline and is not changed.

- **Connect to Global Time Picker** (beside each element's name): ON, the element reads over the period picked on the page and follows it (its value, its comparison and its trend). OFF, it reads over its own Time period (a list under the name; Today for the daily elements, the floor's default period otherwise). An element's defaults are what it did before: the headline cards over a period and the period energy follow the picker; the rest do not. A card that is not connected shows its own period and compares with the earlier one (Yesterday for Today). Its trend opens on its own period.
- **Cluster Operator** (its switch was taken out of the table on 2026-12-15; what was saved with it is still read) with **Operations**: the element's figure is worked out from its inputs (its own device and sensor, plus up to 19 more; or its cluster) by Instantaneous, Average, Consumption, MIN or MAX. Inputs of different units are refused when saved (400: temperature, power and energy are never combined).
  - Instantaneous: the latest readings, added up (power, energy) or averaged (temperature, humidity, voltage and other levels). `getLastDPsofDevicesAndSensorCalibrated`.
  - Average: each input's mean of each month of the period (`getWidgetData` operator `mean`, timeFrame `month`), weighted by how much of the period each month covers.
  - Consumption, per meter, then added up. A register that counts up (found from its last 14 days: `getWidgetData` `min` and `max` per day): `consumption` (last − first) per month, and a month with no figure or a negative one (reset, rollover) read again per day without the negative days. An interval meter: its readings added up (`getDataByTimeRangeWithCalibration`, one site day at a time, a finished day kept 6 hours).
  - MIN / MAX: the lowest / highest reading and **when** it was: month → day → hour (`getWidgetData` `min` / `max`) and then the raw readings of that hour (`getDataByTimeRangeWithCalibration`).
  - Checked on 2026-12-14 against raw readings: IOsense's widget `sum` and `count` are **not** the sum and count of the readings (a day of 2,880 temperature readings: sum 80, count 80; a meter: sum 100000). `mean` is exact. So nothing uses `sum` or `count` of a device.
  - A cluster with the Cluster Operator: Average and Consumption as the dashboard reads clusters (`getWidgetData` `type: "cluster"`), Instantaneous by `lastDP`, MIN / MAX as above.
- **Configure Pop-up** (under the element's settings): ON asks for a dashboard layout image (PNG, JPG or SVG, at most 5 MB). Its cards, tiles and names are read on this server (the floor design reader, Tesseract OCR) as the pop-up's areas, and more are drawn, moved and sized by hand. Each area is named and mapped to inputs with an operation. A press on the element opens that pop-up: the image at one scale, never stretched, each area with its figure, read again every minute, for the page's period or the element's own. OFF: the press works as before.
- **Kept** in `data/floor-elements.json` (`FLOOR_ELEMENTS_FILE`) by floor key (the organisation for the 4th floor, `org::floor:<id>` for an added floor), and pop-up images in `data/floor-element-images/`. EDIT keeps only what differs from an element's defaults. The mapping, device IDs and sensor IDs are not changed; an element whose settings are not changed is read as before.
- **API** (writes need "edit", reads "view", as the rest of the floor's API; `/api/floor4/...` and `/api/floors/<id>/...`):
  - `GET` / `PUT /elements` (`{ elements: { <id>: { global?, period?, operator?: { operation, inputs }, popup?: boolean } } }`)
  - `GET /element-popup?element=<id>&start=<ms>&end=<ms>` (the areas' figures)
  - `GET /element-popup?element=<id>&image=1` (the image, sandboxed)
  - `POST /element-popup?element=<id>` (multipart `file`: saves the image and the areas read on it; on / off stays as it was)
  - `PUT /element-popup` (`{ element, areas }`: turns it on)
  - `DELETE /element-popup?element=<id>`
  - `GET /values` reads elements with settings through `elementValues.ts`; the trend (`/trend`) draws a Cluster Operator's inputs worked out per stretch.
- Test: `frontend/src/tests/elementSettings.spec.ts`, no screenshots, real sensors of the 4th floor (BMSINT_H6, ZMGBMS_H1 temperatures; ZMGBMS_C1, ZMGBMS_C2 energy meters) on an added floor that starts from the standard layout:
  - signed out: 401 everywhere
  - wrong settings and mixed units: 400, nothing kept
  - Instantaneous of two temperatures = their average
  - today's Consumption of two meters = the two meters' own figures added up
  - MIN ≤ Average ≤ MAX of yesterday, with times inside yesterday
  - an element not connected gives the same figure whatever the page picks
  - pop-up: upload, areas, values, image in proportion, kept after a reload, Escape closes it alone, an area drawn by hand
  - EDIT's toggles as saved; a Cluster Operator and an own period set in the table and saved
  - Remove pop-up: the card opens its trend again
  - the 4th floor's own settings are apart


## A 3D building for every floor, read from its own picture (2026-12-15)

No new IOsense call. The user's "universal image-based 3D floor" prompt: any uploaded floor picture, of any location, becomes a 3D floor with its own zones, rooms, walls, doors, furniture, people and equipment. Nothing in the code names a location, a floor, a zone or a device.

- **Reading the picture** (on this server, no outside service): `frontend/src/services/dashboard/planModel.ts` finds the boundary, walls and partitions, closed rooms, doors, columns, stairs, lifts, desks, tables and chairs by their pixels. A room's name is read by the local OCR. What is not on the picture is not made up. When few chairs are found the plan is read in other sizes too (a small floor is drawn with large furniture).
- **When**: when a floor is added or gets another picture, and when its 3D view is opened with no model of its picture yet. A reading with no open question is published as version 1 by itself. Any other waits as a draft for an administrator ("These names have no zone boundary on the picture: …"). Others are told only that it waits.
- **Source of truth**: the floor's main dashboard. Zones, cards, equipment, devices, sensors, units, clusters, operators and time settings are read from it by element id (`floorTree.ts`: floor → zone → equipment → parameter) and never copied, so a change of the mapping is in 3D at the next read, and a mapping that is taken away takes only its value. The model keeps geometry, and the place and zone an administrator gave a piece of equipment.
- **Values in 3D**: the same `GET …/values` as the dashboard, with each element's own period and Cluster Operator (`elementTime` in `elementConfig.ts`, shared with the dashboard), and the dashboard's own pop-ups.
- **Edit 3D model** (right "edit" on the floor): the plan from above over its picture. Rooms, walls, doors, columns, stairs, lifts, furniture and people are drawn, moved, sized and removed, with undo; equipment is given its place and zone; zones are drawn and renamed in the dashboard's own zone editor. Save draft, Preview in 3D, Publish, and the last ten versions.
- **Kept** in `data/floor-models/` (`FLOOR_MODELS_DIR`; next to the 4th floor's layout file otherwise), one file per floor key. Deleting a floor deletes its model.
- **API** (`/api/floor4/model` and `/api/floors/<id>/model`; reads need "view", writes need "edit"):
  - `GET` (`?tag=<last tag>`: only `{ unchanged: true }` when nothing changed; `?lines=<time>`: the plan's lines as a PNG). The draft, the report and the history go only to someone who may edit.
  - `POST`: reads the picture again; with the form field `file`, adds what another picture of the same floor shows.
  - `PUT { action: "draft" | "publish" | "restore" | "discard", model?, version?, stamp }`: 409 when someone else saved in between.
- **Not changed**: the Gurgaon 5th floor. The Gurgaon 4th floor keeps its drawing until an administrator reads its picture in Edit 3D model.
- **Design reader** (`designReader.ts`): a card's header band may be up to a tenth of the picture high (it was 140 px, so a design exported at twice its size lost its tiles), and an outlined plan painted in several tints is no longer taken for a card. The saved pictures of the existing floors read as before.
- Test: `frontend/src/tests/floorModel3d.spec.ts`, no screenshots, two floors drawn for the test (`planDrawings.ts`), one in Mumbai and one in a location made by the test: what is read of each, the 3D page against the dashboard with a real sensor, the editor, versions, 409, a view-only sub-user, another picture, an unclear picture, a deleted floor, and the 5th floor as it was.

## EDIT: Cluster / Image Mapping (2026-12-15)

Every row of the EDIT table (the 4th floor and every added floor of every location) has the one choice **Direct / Cluster / Image** (since 2026-12-16; before, a switch "Enable Cluster / Image Mapping" and then Cluster or Image). **Direct**: Device ID, Sensor ID, Parameter, as before. **Cluster** (Cluster, Operator Parameter, Cluster Operator) or **Image** (a Default Image and images given by conditions).

IOsense calls (read only; no cluster is made or changed):

| Function | Method | Path | File | Use |
|---|---|---|---|---|
| `loadEntitiesGen` (`searchClusters`) | PUT | `/api/account/load-entities-gen/1/{limit}` with `{ search: { all: [<name>] } }` | `services/iosense/clusters.ts` | One cluster of the signed-in account with its members (about 0.2 s; the whole list takes 5 to 10 s). |
| `getLastDataPoints` | PUT | as before | `services/iosense` | The units of the members' readings, the latest readings, and the readings of the image conditions. |
| `getWidgetData` | PUT | as before | `services/iosense/widget.ts` | Mean, Median, Max, Min, First and Last Data Point and Consumption of each member. |
| `getDataByTimeRangeWithCalibration` | GET | as before | `services/iosense/deviceData.ts` | The readings themselves, for Sum and Mode (and Median over New Year), at most 31 days in one request. |

- **Calculation:** `Account → Cluster → Operator Parameter → Cluster Operator → figure` (`services/dashboard/clusterFigures.ts`; `clusterMembers.ts` finds the members, `readings.ts` counts the readings).
  - **Operator Parameter** (no sensor is picked; every member of the cluster is read): makes one figure of the readings of each member over the time period. Sum, Mean, Median, Mode, Max, Min, Consumption, First Data Point, Last Data Point.
  - **Cluster Operator**: combines the figures of the members: Summation, Minimum, Maximum, Mean, Median, called as in IOsense (2026-12-16). Instantaneous (the latest reading of each member) can no longer be picked; a row saved with it keeps its figure.
  - Checked against the raw readings for temperature, energy, power and current clusters over a day and 7 days: equal.
  - Mode: no value read twice = no figure, and the note says so; several values read equally often = the lowest, and the note says so.
  - Refused, with the reason in EDIT and in the note of the figure (`clusterProblem` in `elementConfig.ts`): Sum of levels (temperature, humidity, voltage) and of meters that count up; Consumption of levels, power, current or flow; a cluster whose readings have different units.
  - IOsense's widget `sum` and `count` are not the sum and the count of the readings, and its `mode` gives a value even when no reading repeats: these are worked out here. The minimum and maximum set for a sensor in IOsense limit IOsense's own figures (for example 1,000,000 for D67 of ZMCBMS_A1 to A6), not the raw readings.
- **A cluster saved before**, with no operator of its own, keeps IOsense's own cluster figure (`operateCluster`), unchanged.
- **A cluster that is no longer in the account** stays saved and is said to be missing; none is chosen in its place.
- **Saved for a cluster row:** `floor4-mapping.json` `{ mode: "cluster", clusterID, name }` and `floor-elements.json` `operator: { operation, inputs: [], parameter }` (`parameter`: `sum`, `mean`, `median`, `mode`, `max`, `min`, `consumption`, `first` or `last`) with the Global Time Picker setting. **For an image row:** `image: { image, conditions: [{ devID, sensor, operator, value, image }] }` and no mapping. Images are in `data/floor-element-images`.
- **This app's routes** (under `/api/floor4` and `/api/floors/<id>`; view to read, edit to change):
  - `GET /cluster?id=<cluster id>` (its name, number of devices, units, and whether its energy meters count up; 404 when the account has no such cluster)
  - `GET /element-image?file=<name>` (an image of this floor, sandboxed), `POST /element-image?element=<id>` (multipart `file`: PNG, JPG or SVG, at most 5 MB)
- **Page:** an Image element shows its image in the place of its value, fitted and never stretched. A press on a zone or a meter that is mapped to a cluster opens the trend of its readings.
- **Direct mapping has no Cluster Operator switch any more.** What was saved with it (several devices and sensors) is still read, and is kept until the device or sensor of the row is picked again. The areas of a pop-up have their own inputs and Operations (since 2026-12-16 also Cluster and Image, see below).
- **Test:** `frontend/src/tests/clusterMapping.spec.ts`.

## A whole dashboard design read as it is drawn (2026-12-15)

- **No new IOsense function.** The picture is read on this server; nothing is sent to IOsense. Only this app's own layout and mapping files are written.
- **An SVG is read from its shapes** (`designShapes.ts`, `designVector.ts`): cards, tiles, table lines, texts with their colours and weights, icons and the zones the plan paints. **A PNG or JPG is read from its pixels** (`designTiles.ts`, `designPixels.ts`); the same layout gives the same names, zones and colours in both. Texts are read by Tesseract on this server (`designWords.ts`).
- **What is read** (`designCards.ts`, `designReader.ts`): headline cards with one figure; tables (one element per row and column, for example "Total Energy Consumption · EME 1 · EB (kWh)"); units with lines of their own ("VRV Status · VRV 1 · Unit 1"); two-figure tiles ("FM 1 · Flow Rate", "FM 1 · Totaliser"); the plan in a card of its own (`planCard`); every painted zone with its outline, colour, name and its temperature and humidity boxes; a legend that names the zones, in its order.
- **Elements** keep their IDs by name when the picture is uploaded again, so their mappings stay. An element that is no longer in the picture goes, with its own mapping only.
- **Page** (`DesignedFloor.tsx`, `DesignedCard.tsx`, `designFit.ts`): a design with a plan card fills the space; texts, icons and the plan keep their proportions. **3D page:** a table row is one meter with its readings; totals are not counted again (`noTotal`).
- **Tests:** `floorDesign.spec.ts` (drawn fixture `tests/fixtures/wholeDesign.ts`), `floorModel3d.spec.ts`.

## Bangalore floors: the calculation panel in EDIT (2026-12-15)

The rows of EDIT are the elements of the floor's own layout (`floor4Widgets`). On floors of the locations in `OUTPUTS_PANEL` (`elementConfig.ts`: `bangalore`), a cluster row is set up as **Cluster → Parameter Operator → Cluster Operator**, with its outputs shown before it is saved. (The field Parameter, which picked some of the cluster's parameters by name, was taken out on 2026-12-16 as the user asked: every reading of the cluster is used, as on the other floors.) Other locations keep their own panel (Operator Parameter, then Cluster Operator: Summation, Minimum, Maximum, Mean, Median).

IOsense calls (read only; no cluster, device or sensor is made or changed):

| functionID | Method | Path | Where | Why |
|---|---|---|---|---|
| `loadEntitiesGen` | PUT | `/api/account/load-entities-gen/{page}/200` | `services/iosense/clusters.ts` | The clusters of the signed-in account with the device and sensor of each member (as before). |
| `findUserDevices` | PUT | `/api/account/devices/{page}/200` | `services/dashboard/accountDevices.ts` | What each member's device and sensor are called. The names are used for 10 minutes. |
| `getLastDPsofDevicesAndSensorCalibrated`, `getWidgetData`, `getDataByTimeRangeWithCalibration` | as before | as before | `clusterFigures.ts`, `operations.ts`, `readings.ts` | The units, and the figures of the operators. |

- **Cluster:** every member (device and sensor) of it is used. No parameter, Device ID or Sensor ID is asked for. The outputs are listed by the names of the device and its parameter; a sensor with no name is "Unnamed parameter". Saved in `floor-elements.json` as `operator: { operation, inputs: [], parameter }`.
- **Parameter Operator** (Sum, Mean, Median, Mode, Max, Min, Consumption, First Data Point, Last Data Point): one output for each reading (a parameter of a device) of the cluster, over the element's time.
- **Cluster Operator** (Summation, Minimum, Maximum, Mean, Median, Mode): combines these outputs. Median of an even number is the mean of the two in the middle. Mode: none when no output comes twice (the note says so); of several that come equally often, the lowest (the note says so).
- **Refused, with the reason:** a cluster whose readings have different units (another cluster has to be selected); Sum of levels or of meters that count up; Consumption of levels, power, current and flow; Summation of levels.
- **Address:** `GET /api/floors/<id>/cluster-outputs?element=&cluster=&parameter=&operator=` with `period=<own period>` or `start=&end=` (the Global Time Picker): `{ period, unit, each: [{ device, parameter, value, time }], final: { value, time, note } }`. It is the same calculation as the card's own figure; nothing is saved. 401 signed out, 404 for an element or cluster that is not there.
- **Test:** `frontend/src/tests/bangalorePanel.spec.ts` (each Cluster Operator checked against the individual outputs, for temperatures and meters of the account).

## Configure Pop-up: Direct, Cluster or Image for each area (2026-12-16)

No new IOsense call. Each area of a pop-up's layout image is mapped as a row of EDIT is, with the same fields (`PopupAreaCard.tsx`, `areaDraft.ts`), on every floor that has Configure Pop-up (all but the Gurgaon 5th floor).

- **Direct:** one or more devices and sensors with an operation (Instantaneous, Average, Consumption, MIN, MAX), as before. Areas mapped before are read and saved unchanged.
- **Cluster:** a cluster of the account with Operator Parameter and Cluster Operator; on Bangalore floors that location's panel (Parameter Operator, Cluster Operator and the outputs). The same calculation as a card's (`operateClusterFigures`), over the time the element reads: the Global Time Picker's or its own.
- **Image:** a Default Image and images given by conditions, fitted in the area. The first condition the latest reading meets counts.
- **Saved** in `floor-elements.json`, `popup.areas[]`: `operator: { operation, inputs }` (Direct); `operator: { operation, inputs: [], parameter }` with `cluster: { clusterID, name }` (Cluster; the name is the account's own); `image: { image, conditions }` (Image). Images are kept for the element the pop-up is of (`POST /element-image?element=<id>`) and stay while an area uses them.
- **Address:** `PUT /element-popup { element, areas }` refuses (400) a cluster that is not in the account, a cluster with no Operator Parameter, two ways in one area, and an image of another element. `GET /element-popup?element=&start=&end=` gives each area's figure, or its image now.
- **Test:** `frontend/src/tests/popupMapping.spec.ts`. It records nothing.

## Configure Pop-up: an icon for each card (2026-12-16)

No new IOsense call. Each area (card) of a pop-up can have an icon of the Lucide library (`lucide-react`, ISC licence), on every floor that has Configure Pop-up (all but the Gurgaon 5th floor), and in the pop-ups of the 3D page. The icon is the card's own: it is no part of its mapping, and a reading never changes it.

- **Setting it up:** **Icon** beside the card's name opens the selector (`components/icons/IconPicker.tsx`): a search, 12 categories, size, colour, background, position, and the card as the pop-up will show it. Apply changes that card only; **Save pop-up** saves it. "Remove icon" takes it away; "Default icon" is the gauge, medium, before the title.
- **Saved** in `floor-elements.json`, `popup.areas[]`, beside `operator`, `cluster` and `image`. An area with no icon has none of these:

| Field | Values |
|---|---|
| `icon` | A Lucide name of the list in `services/dashboard/areaIcon.ts` |
| `iconSize` | `xs` 12, `sm` 16, `md` 20, `lg` 28, `xl` 40 px, or a whole number from 8 to 96 |
| `iconColor` | `default`, `white`, `black`, `green`, `red`, `orange`, `blue`, `yellow`, or `#RRGGBB` |
| `iconBackground` | `transparent`, `card`, or `#RRGGBB` |
| `iconPosition` | `before-title`, `after-title`, `above-title`, `left-of-value`, `right-of-value` |
| `iconEnabled` | `false`: kept and not shown |

- **Address:** `PUT /element-popup` refuses (400, with the card's name) an icon or a setting that is not in this table. A saved icon that can no longer be used is left out when it is read; the area's mapping stays.
- **Room on the card** (`PopupAreaFace.tsx`, `fitIcon`): an icon is drawn smaller when its size would push the name or the value out. A card too low for a line above the title has it beside the title; one too low even for its two lines has it at its side.
- **Adding an icon to the list:** its Lucide name in a category of `areaIcon.ts`, and its drawing in `components/icons/icons.ts`. The app does not compile when the installed Lucide has not that name. Five names that Lucide has not are shown with its nearest icon: ventilation, airflow, water, tree and stairs.
- **Test:** `frontend/src/tests/popupIcons.spec.ts`. It records nothing.

## What a deployed copy needs beside the code (2026-12-16)

No IOsense call. Two things are not in this repository, so a deployment does not bring them along:

- **Upload limit of the web server.** Pictures up to 5 MB are sent to this app. nginx lets only 1 MB through unless its `server { }` block says `client_max_body_size 20m;`. Without it, Add New Floor, a layout picture or a pop-up picture over 1 MB ends with "could not be added" or "could not be saved", and nginx's error log has "client intended to send too large body" (answer 413). The setting stays on an update of the deployment; a fresh deploy writes the nginx file again, and the line has to be put back.
- **The saved floors.** Floors, layouts, pictures, mappings, pop-ups and locations are in `frontend/data/`, which is kept out of git because it holds an organisation's own data. A new copy starts with none. They belong to the IOsense organisation that made them: a sign-in with another organisation does not see them.

## Sub-users: View, Edit and Delete as three separate rights (2026-12-16)

No new IOsense call. The user's rule: each right is given by itself for each location and each floor, none gives another, a button without its right is not on the page, and the server refuses the same request made without the page.

| Right | What it lets a sub-user do on the floor | What it does not |
|---|---|---|
| View | The floor's dashboard, pop-ups and charts; its 3D view when the location's 3D View is ticked | Change anything: no EDIT, EDIT LAYOUT, EDIT FLOOR LAYOUT, EDIT DESIGN, time picker Edit, Floor settings, set point or Automation switch |
| Edit | Add and change: layout, plan, design, device / cluster / image mapping, Parameter and Cluster Operators, pop-ups, time settings, the floor's name, the 3D model | Take a saved element away. A save that leaves a card, zone, reading box, piece of equipment, pop-up area with a value or 3D part out answers 403 with its name, and nothing is saved |
| Delete | Delete Dashboard, Delete Floor; the floor's picture, pop-ups and their settings. With Edit as well: single elements in the editors | Edit anything, or reach another floor |

- **The one rule** (`frontend/src/security/grants.ts`, `allows`): a right works when it is ticked, View is ticked, and Dashboard or 3D View of the location is open. Edit or Delete without View is kept as it was ticked and does nothing. A floor has one dashboard, so a floor's row is its dashboard's row; the UPS pages and `/api/ups`, `/api/dashboard` … are the Gurgaon 5th floor's.
- **3D View is given by its own tick** (left out: no). Dashboard is open unless its tick is taken away. Entries saved before keep the value they have.
- **Two locks on the server.** `frontend/src/proxy.ts` with `apiRule` (`security/viewer.ts`): every API address has a rule; `DELETE` needs Delete, every other change needs Edit, what only the editors read needs Edit; an address with an encoded letter, a backslash or `//` is refused (400). Then each handler asks again at the data (`services/dashboard/floorScope.ts`: `getFloorSession(need)` …). Adding a floor, starting a dashboard again, locations, people and `/api/iosense/<function>` (all but `getLastDataPoints` for an editor) are the master user's.
- **Edit does not delete** is checked where the floor is saved (`services/dashboard/keptElements.ts`, used by the layout, plan, design, 5th-floor, pop-up and 3D model stores).
- A sub-user is sent only the floors, settings and locations they may see; a floor that was not given is not named to them. A browser whose session cookie names another organisation than the signed identity has no session.
- **A change holds from the next request.** An open page asks `GET /api/security-mode` every 15 seconds (and when its tab is shown again); its `access` is a mark of the person's rights, and when it is not the page's own (`data-grants`) the server draws the page again. A page that may not be opened any more is left.
- **Administration → User management:** one tick changes one right; a row says when its ticks do nothing (no View, or neither Dashboard nor 3D View); "Assigned" lists what is saved for the person, for each location and floor.

| This app's API | Change |
|---|---|
| `GET /api/security-mode` | also `access`, the mark of what this browser's person may do now |
| every `PUT` of a floor's layout, plan, places, design, zones, pop-up, 3D model | 403 for a person without Delete when an element would be gone |
| `PUT /api/floors/<id>/model` with `discard`, `POST …/model` (read the picture again) | need Delete as well, as they drop the draft |

Tests: `frontend/src/tests/subUserPermissions.spec.ts` (every combination on the page and by direct request, other floors and locations, addresses written another way, the built-in floors, the 3D editor, a change while the page is open, the Admin unchanged). It records nothing.

## EDIT: one layout of the Edit data mapping window for all floors (2026-12-16)

No new IOsense call, and nothing is saved in another way: the window reads and writes the same routes as before. The user's choice (the suggested design of 2026-12-16): the layout is common to every floor of every location.

- **One window** (`frontend/src/components/editing/MappingWindow.tsx`): title, count, tabs, search, column names, headings, statuses and footer. `Floor4Edit.tsx` (every floor with a layout, and every floor added later) and `Floor5Edit.tsx` (Gurgaon 5th floor) draw only their rows in it.
- **Sizes** are those of the chosen design, in px, on every screen (1180 px wide, rows of 42 px). The dashboard's own spaces are in rem and grow with the screen; `SIZES` in `MappingWindow.tsx` gives the window its own.
- **Rows** (`frontend/src/components/floor4/MappingRow.tsx`): a Direct element is one line, and the field names are in the head once. Cluster, Image, an own time period or a pop-up open the row for what they need.
- **Headings**: `group` and `short` of every element come from the floor's own layout (`floor4Widgets`, `designWidgets`): the card's title, "Cards" for cards that are one figure, "Zones" for the plan. The element's full name is still what is saved, searched and named in a message.
- **The Gurgaon 5th floor keeps its own fields** (device, sensors and clusters against the built-in configuration); it has no Direct / Cluster / Image choice, time picker or pop-up switch.
- Test: `frontend/src/tests/mappingWindow.spec.ts` (the window measured on the 4th floor, the 5th floor and an added floor of Gurgaon, Mumbai and Bangalore, and on four screen sizes). It records nothing.

## 3D page: no "This page couldn't load" when the browser gives no 3D graphics (2026-12-19)

No new IOsense call. The 3D page reads the same routes as before.

- **Cause found:** the 3D view needs the browser's 3D graphics (WebGL). When the browser refuses them, the 3D library throws "Error creating WebGL context". Chrome on Windows does this for a while after its graphics driver was reset, and when graphics acceleration is off. Nothing on the page caught the error, so the whole page fell to the browser's "This page couldn't load".
- **Now** (`frontend/src/components/test3d/SceneGuard.tsx`, around the scene in `TestDashboard.tsx`): only the 3D view stops. In its place a notice says what happened and gives the browser's reason, with "Start the 3D view again". The bar, the floors and the panels stay.
- **Graphics taken back** from a view already drawn: when they come back, the 3D view is built afresh. When they do not come back within 3 seconds, the same notice says so.
- `/test` waits for the request (`connection()`) before it reads the sign-in, so the server no longer logs "encountered the unstable value `Date.now()`" for it. `/` and `/[location]` still log it; it changes nothing on those pages.
- Test: `frontend/src/tests/test3dGraphics.spec.ts` (no WebGL; graphics lost and given back; lost for good). It records nothing.
