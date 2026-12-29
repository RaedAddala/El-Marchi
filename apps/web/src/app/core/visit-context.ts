export interface VisitContext {
  readonly caller: Readonly<Record<string, string>>;
  readonly publicOrigin?: string;
}
