import { expect, test } from "@playwright/test";
import type { DesignKind, FloorDesign } from "../services/dashboard/design";
import { designKinds, equipmentKind } from "../services/dashboard/equipmentKinds";

// What the locations page counts as equipment from an uploaded design (no page: the counting alone).
// Only equipment is counted; water, temperature, alarm and demand cards are not (the user's rule).

const design = (sections: [title: string, kind: DesignKind, items: string[]][]) =>
  ({ sections: sections.map(([title, kind, items]) => ({ title, kind, items: items.map((label) => ({ label })) })) }) as unknown as FloorDesign;

test("a design's cards: only equipment is counted, with no water, temperature, alarm or demand card", () => {
  // A design of headline cards, as on a floor of Bangalore.
  expect(designKinds(design([
    ["Total Consumption", "energy", ["Total Consumption"]],
    ["Peak Demand (Now)", "units", ["Peak Demand (Now)"]],
    ["Average Temperature", "units", ["Average Temperature"]],
    ["Total Energy Consumption", "fields", ["Total", "Today's EB (Grid)", "DG (Generator)", "EB (kWh)"]],
    ["AHU Status", "units", ["AHU Status"]],
    ["VRV Status", "units", ["VRV Status"]],
    ["Water Flow Meter Status", "energy", ["Water Flow Meter Status"]],
    ["Fire Alarm", "units", ["Fire Alarm"]],
  ]))).toEqual({ "Energy meter": 2, AHU: 1, VRV: 1 });
  // A design as on Mumbai's floor: its BTU card of readings (Flow Rate, Volume…) is a BTU meter, not water.
  expect(designKinds(design([
    ["Total Consumption", "energy", ["SDB-4 S-1", "SDB-4 S-2"]],
    ["VRV", "units", ["VRV 1"]],
    ["AHU CSU", "units", ["AHU 1", "AHU 2", "AHU CSU 3"]],
    ["BTU", "fields", ["Flow Rate", "Volume", "Temperature", "Cooling Energy"]],
  ]))).toEqual({ "Energy meter": 2, VRV: 1, AHU: 2, CSU: 1, "BTU meter": 1 });
  // The reference dashboard design: its water cards (Flow Rate, Totaliser) are not counted.
  expect(designKinds(design([
    ["Total Consumption", "energy", ["OFFICE 6 VTPN 1", "OFFICE3-VTPN 5", "OFFICE 5 -VTPN 4", "OFFICE1-UPS 20KV", "OFFICE 2-UPS 40KV", "OFFICE 4VTPN 6"]],
    ["AHU", "units", ["AHU 1", "AHU 2", "AHU 3", "AHU 4", "AHU 5", "AHU 6"]],
    ...["Dishwasher Room", "Toilet (F-1)", "Toilet (F-2)", "AHU No.3", "Gym"].map((t) => [t, "fields", ["Flow Rate", "Totaliser"]] as [string, DesignKind, string[]]),
    ["UPS", "units", ["UPS 1", "UPS 2", "UPS 3"]],
  ]))).toEqual({ "Energy meter": 6, AHU: 6, UPS: 3 });
  // The lists of the 4th floor's kind keep their categories; an extra keeps its own.
  expect(["Energy source (EB / DG)", "BTU meter", "AHU", "CSU", "VRV", "Yoga Air Purifier", "Lift"].map(equipmentKind)).toEqual(["Energy meter", "BTU meter", "AHU", "CSU", "VRV", "Air purifier", "Lift"]);
});
