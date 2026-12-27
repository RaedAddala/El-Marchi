import type * as z from 'zod';

export interface JobDefinition<Data extends object> {
  readonly name: string;
  readonly schema: z.core.$ZodType<Data>;
}

/**
 * What a job says stays in the database until a day after it is done: ids, never a password, a
 * token or a code.
 */
export function defineJob<Data extends object>(
  name: string,
  schema: z.core.$ZodType<Data>,
): JobDefinition<Data> {
  return { name, schema };
}
