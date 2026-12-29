import { emailSchema, newPasswordSchema } from '@el-marchi/contracts';
import * as z from 'zod';
import { readEnvironment } from './config.js';

const firstAdminSchema = z.object({
  SEED_ADMIN_EMAIL: emailSchema,
  SEED_ADMIN_PASSWORD: newPasswordSchema,
});

export function loadFirstAdmin(): { email: string; password: string } {
  const env = readEnvironment(firstAdminSchema, process.env);
  return { email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD };
}
