export interface Transition<State extends string, Action extends string> {
  readonly from: State;
  readonly action: Action;
  readonly to: State;
}

export function next<State extends string, Action extends string>(
  table: readonly Transition<State, Action>[],
  state: State,
  action: Action,
): State | undefined {
  return table.find((move) => move.from === state && move.action === action)?.to;
}
