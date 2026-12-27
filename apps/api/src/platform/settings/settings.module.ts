import { Global, Module } from '@nestjs/common';
import { SettingsService } from './settings.service.js';
import { TwoFactorSetting } from './two-factor.setting.js';

@Global()
@Module({
  providers: [SettingsService, TwoFactorSetting],
  exports: [SettingsService, TwoFactorSetting],
})
export class SettingsModule {}
