/** The PostgreSQL error classes the API answers to in a particular way. */
export const PG_ERROR = {
  uniqueViolation: '23505',
  foreignKeyViolation: '23503',
  invalidTextRepresentation: '22P02',
} as const;

/** What the database reported, without the values of the failed statement. */
export interface DatabaseFailure {
  /** PostgreSQL's five-character SQLSTATE. */
  readonly code: string;
  readonly message: string;
  readonly table: string | undefined;
  readonly column: string | undefined;
  readonly constraint: string | undefined;
}

/**
 * Finds the database's own error in what a query threw. Drizzle wraps it, so
 * the chain of causes is searched. Returns nothing for any other error.
 */
export function databaseFailure(error: unknown): DatabaseFailure | undefined {
  const seen = new Set<unknown>();
  for (let current = error; current instanceof Error && !seen.has(current);) {
    seen.add(current);
    const candidate = current as Error &
      Partial<Record<keyof DatabaseFailure | 'severity', unknown>>;
    // Only errors sent by the server carry a severity next to the SQLSTATE.
    if (
      typeof candidate.code === 'string' &&
      /^[0-9A-Z]{5}$/.test(candidate.code) &&
      typeof candidate.severity === 'string'
    ) {
      return {
        code: candidate.code,
        message: candidate.message,
        table: textOrUndefined(candidate.table),
        column: textOrUndefined(candidate.column),
        constraint: textOrUndefined(candidate.constraint),
      };
    }
    current = current.cause;
  }
  return undefined;
}

function textOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
