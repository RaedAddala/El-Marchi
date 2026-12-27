import { emailSchema, newPasswordSchema } from '@el-marchi/contracts';
import * as z from 'zod';
import { InvalidEnvironmentError } from './config.js';

const firstAdminSchema = z.object({
  SEED_ADMIN_EMAIL: emailSchema,
  SEED_ADMIN_PASSWORD: newPasswordSchema,
});

export function loadFirstAdmin(): { email: string; password: string } {
  const { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = process.env;
  const parsed = firstAdminSchema.safeParse({ SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD });
  if (!parsed.success) {
    throw new InvalidEnvironmentError(
      parsed.error.issues.map(({ path: [name], message }) =>
        process.env[String(name)] ? `${String(name)}: ${message}` : `${String(name)}: is required`,
      ),
    );
  }
  return { email: parsed.data.SEED_ADMIN_EMAIL, password: parsed.data.SEED_ADMIN_PASSWORD };
}
