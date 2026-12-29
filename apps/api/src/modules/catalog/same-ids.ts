export function areSameIds(wanted: readonly string[], existing: readonly string[]): boolean {
  const ids = new Set(wanted);
  return (
    ids.size === wanted.length &&
    ids.size === existing.length &&
    existing.every((id) => ids.has(id))
  );
}
