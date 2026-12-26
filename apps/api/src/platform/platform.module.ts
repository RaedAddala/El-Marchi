import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module.js';
import { DbModule } from './db/db.module.js';
import { HttpModule } from './http/http.module.js';
import { ObservabilityModule } from './observability/observability.module.js';
import { SettingsModule } from './settings/settings.module.js';

/**
 * Everything a feature module builds on. Configuration, the database and the
 * settings are global: a feature module injects `Config`, `Db` and
 * `SettingsService` without importing anything.
 */
@Module({
  imports: [ConfigModule, ObservabilityModule, DbModule, HttpModule, SettingsModule],
})
export class PlatformModule {}
