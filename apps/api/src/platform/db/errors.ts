export const PG_ERROR = {
  uniqueViolation: '23505',
  restrictViolation: '23001',
  foreignKeyViolation: '23503',
  invalidTextRepresentation: '22P02',
  queryCanceled: '57014',
} as const;

interface DatabaseFailure {
  readonly code: string;
  readonly message: string;
  readonly table: string | undefined;
  readonly column: string | undefined;
  readonly constraint: string | undefined;
}

/** Drizzle wraps the error of the database. */
export function databaseFailure(error: unknown): DatabaseFailure | undefined {
  const seen = new Set<unknown>();
  for (let current = error; current instanceof Error && !seen.has(current);) {
    seen.add(current);
    const candidate = current as Error &
      Partial<Record<keyof DatabaseFailure | 'severity', unknown>>;
    // Only errors sent by the server carry a severity.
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
