import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap.js';
import {
  CONFIG,
  InvalidEnvironmentError,
  loadConfig,
  type Config,
} from './platform/config/config.js';

/** How long a shutdown may take before the process is ended regardless. */
const SHUTDOWN_GRACE_MS = 10_000;

try {
  // Checked here first, so that a wrong environment is reported in a few plain
  // lines and not in the middle of the framework's start-up output.
  loadConfig(process.env);

  const app = await createApp();

  // On a stop signal the framework finishes the requests in flight, then closes
  // the database pool. This timer only matters if that hangs.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      setTimeout(() => {
        // eslint-disable-next-line no-console -- written at once: the process ends on the next line, before the logger would have flushed
        console.error(`Shutdown took longer than ${SHUTDOWN_GRACE_MS} ms; exiting.`);
        process.exit(1);
      }, SHUTDOWN_GRACE_MS).unref();
    });
  }

  await app.listen(app.get<Config>(CONFIG).port);
  Logger.log(`Listening on ${await app.getUrl()}`, 'Bootstrap');
} catch (error) {
  // eslint-disable-next-line no-console -- the logger may not exist yet, so a failed start is reported directly
  console.error(error instanceof InvalidEnvironmentError ? error.message : error);
  process.exit(1);
}
