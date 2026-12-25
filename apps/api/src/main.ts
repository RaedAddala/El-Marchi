import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap.js';

const app = await createApp();
await app.listen(process.env['API_PORT'] ?? 3000);
Logger.log(`Listening on ${await app.getUrl()}`, 'Bootstrap');
