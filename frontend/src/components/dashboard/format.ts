/** Text shown in a box that has no value: nothing, the box stays empty. */
export const NO_VALUE = "";

/** A number with a fixed number of decimals and thousands separators. */
export function formatNumber(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NO_VALUE;
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** A number followed by its unit, or nothing when there is no value. */
export function formatWithUnit(
  value: number | null | undefined,
  unit: string,
  decimals = 1,
): string {
  const text = formatNumber(value, decimals);
  return text === NO_VALUE || !unit ? text : `${text} ${unit}`;
}
