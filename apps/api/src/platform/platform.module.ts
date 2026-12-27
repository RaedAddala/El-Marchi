import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module.js';
import { DbModule } from './db/db.module.js';
import { HttpModule } from './http/http.module.js';
import { ObservabilityModule } from './observability/observability.module.js';

@Module({
  imports: [ConfigModule, ObservabilityModule, DbModule, HttpModule],
})
export class PlatformModule {}
