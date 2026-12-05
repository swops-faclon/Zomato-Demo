import type { DashboardData } from "@/services/dashboard/types";
import { ComparisonCard } from "./ConsumptionCard";

interface KpiCardsProps {
  comparison: DashboardData["comparison"];
  /** The period picked in the global time picker. */
  period: DashboardData["period"];
  /** Whether the values are available, being read, or not readable (signed out). */
  state: "ready" | "loading" | "signedOut";
}

/**
 * The three headline tiles. Each shows its cluster's figure for the period of
 * the global time picker, the figure for the earlier period, and the change.
 */
export function KpiCards({ comparison, period, state }: KpiCardsProps) {
  const shared = {
    previousLabel: comparison.previousLabel,
    previousPeriod: comparison.previousPeriod,
    period,
    state,
  };
  return (
    <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3 lg:h-[9.375rem]">
      <ComparisonCard
        {...shared}
        testId="kpi-consumption"
        name="consumption"
        title="Total Consumption"
        unit="kWh"
        current={comparison.currentKwh}
        previous={comparison.previousKwh}
        icon="kpiBolt"
        iconColor="#3F4D66"
        glow="rgba(47, 110, 229, 0.42)"
      />
      <ComparisonCard
        {...shared}
        testId="kpi-demand"
        name="demand"
        title="Peak Demand"
        unit="kW"
        current={comparison.peakKw.current}
        previous={comparison.peakKw.previous}
        icon="kpiPulse"
        iconColor="#513F66"
        glow="rgba(198, 81, 251, 0.42)"
      />
      <ComparisonCard
        {...shared}
        testId="kpi-temperature"
        name="temperature"
        title="Average Temperature"
        unit="°C"
        current={comparison.temperatureC.current}
        previous={comparison.temperatureC.previous}
        icon="kpiTemp"
        iconColor="#3F6657"
        glow="rgba(81, 251, 175, 0.42)"
      />
    </div>
  );
}
