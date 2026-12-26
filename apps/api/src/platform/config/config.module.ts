import { Global, Module } from '@nestjs/common';
import { ConfigController } from './config.controller.js';
import { CONFIG, loadConfig } from './config.js';

@Global()
@Module({
  controllers: [ConfigController],
  providers: [{ provide: CONFIG, useFactory: () => loadConfig(process.env) }],
  exports: [CONFIG],
})
export class ConfigModule {}
