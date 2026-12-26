import * as z from 'zod';

/** A record id as it appears in paths and bodies. The database generates UUIDv7. */
export const idSchema = z.uuid();

export type Id = z.infer<typeof idSchema>;
