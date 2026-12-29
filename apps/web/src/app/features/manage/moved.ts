export function moved(ids: readonly string[], from: number, to: number): string[] {
  const rest = [...ids];
  rest.splice(to, 0, ...rest.splice(from, 1));
  return rest;
}
