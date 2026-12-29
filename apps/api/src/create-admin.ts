import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { UsersService } from './modules/identity/index.js';
import { loadFirstAdmin } from './platform/config/first-admin.js';
import { ProblemException } from './platform/http/problem.js';

function reasonOf(error: unknown): string {
  const refused = error instanceof ProblemException ? error.details.errors : undefined;
  if (refused) return `SEED_ADMIN_PASSWORD is ${refused.map(({ code }) => code).join(', ')}.`;
  return error instanceof Error ? error.message : String(error);
}

try {
  const { email, password } = loadFirstAdmin();
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- NestJS documents a plain object here
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const outcome = await app.get(UsersService).createFirstAdministrator(email, password);
    // eslint-disable-next-line no-console -- a command-line program: this is its output
    console.info(
      outcome === 'created'
        ? `Created the administrator ${email}.`
        : `${email} is an administrator already; nothing was changed.`,
    );
  } finally {
    await app.close();
  }
} catch (error) {
  // eslint-disable-next-line no-console -- a command-line program: this is its output
  console.error(`The administrator was not created: ${reasonOf(error)}`);
  process.exitCode = 1;
}
