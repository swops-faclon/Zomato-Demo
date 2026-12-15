/**
 * Whether two drafts hold the same: what an edit panel shows now, against what it was opened with. The order of the
 * fields does not count, and a field that is not there is the same as one with no value.
 */
export function sameDraft(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const [one, two] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(one), ...Object.keys(two)])].every((key) => sameDraft(one[key], two[key]));
}
