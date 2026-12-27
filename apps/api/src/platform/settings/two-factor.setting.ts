import { twoFactorModeSchema, type TwoFactorMode } from '@el-marchi/contracts';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { InjectConfig, type Config } from '../config/config.js';
import { defineSetting } from './setting.js';
import { SettingsService } from './settings.service.js';

const TWO_FACTOR = defineSetting<TwoFactorMode>('security.two_factor', twoFactorModeSchema, 'off');

/** Part of the platform, because the public configuration of the store reports it. */
@Injectable()
export class TwoFactorSetting implements OnApplicationBootstrap {
  constructor(
    private readonly settings: SettingsService,
    @InjectConfig() private readonly config: Config,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(TwoFactorSetting.name);
  }

  get isAvailable(): boolean {
    return this.config.mail !== undefined;
  }

  async mode(): Promise<TwoFactorMode> {
    return this.isAvailable ? this.settings.get(TWO_FACTOR) : 'off';
  }

  async change(mode: TwoFactorMode, updatedBy: string): Promise<void> {
    await this.settings.set(TWO_FACTOR, mode, updatedBy);
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.isAvailable) return;
    // Without a database the API starts all the same, and its health check says what is wrong.
    const chosen = await this.settings.get(TWO_FACTOR).catch(() => 'off');
    if (chosen === 'off') return;
    this.logger.warn(
      { chosen },
      'SIGN-IN CODES ARE OFF: the store asks for them but has no mail server. ' +
        'Everyone signs in with a password alone until SMTP_URL and MAIL_FROM are set.',
    );
  }
}
