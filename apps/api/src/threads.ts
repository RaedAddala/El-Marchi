import { availableParallelism } from 'node:os';
import process from 'node:process';

/**
 * Passwords and pictures are worked on by these threads. Node starts four, so that three pictures
 * made everybody who was signing in wait. Imported first: once they run, the number is fixed.
 */
// eslint-disable-next-line n/no-process-env -- for Node itself, before anything else is loaded
process.env['UV_THREADPOOL_SIZE'] ??= String(availableParallelism());
