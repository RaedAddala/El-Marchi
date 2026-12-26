/**
 * Compares two texts by code unit: the order `sort()` uses when it is given
 * nothing, which is the same on every machine, said out loud.
 */
export function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
