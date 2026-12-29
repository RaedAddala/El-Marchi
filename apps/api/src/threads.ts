import { availableParallelism } from 'node:os';
import process from 'node:process';

/**
 * For passwords and pictures. With Node's four, three pictures make every sign-in wait. Imported
 * first: the number is fixed once the threads run.
 */
// eslint-disable-next-line n/no-process-env -- for Node itself, before anything else is loaded
process.env['UV_THREADPOOL_SIZE'] ??= String(availableParallelism());
