import * as z from 'zod/mini';

export const idSchema = z.uuid();

export const createdSchema = z.object({ id: idSchema });

export type Created = z.infer<typeof createdSchema>;
