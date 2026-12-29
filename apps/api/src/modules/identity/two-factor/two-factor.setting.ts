import { twoFactorModeSchema, type TwoFactorMode } from '@el-marchi/contracts';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import { InjectConfig, type Config } from '../../../platform/config/config.js';
import { Db } from '../../../platform/db/db.js';
import { saveTwoFactorMode, selectTwoFactorMode } from './challenges.queries.js';

@Injectable()
export class TwoFactorSetting implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    @InjectConfig() private readonly config: Config,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(TwoFactorSetting.name);
  }

  get isAvailable(): boolean {
    return this.config.mail !== undefined;
  }

  async mode(): Promise<TwoFactorMode> {
    return this.isAvailable ? this.chosen() : 'off';
  }

  async change(mode: TwoFactorMode): Promise<void> {
    await saveTwoFactorMode(this.db.tx, mode);
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.isAvailable) return;
    // The API also starts without a database; its health check reports it.
    const chosen = await this.chosen().catch(() => 'off');
    if (chosen === 'off') return;
    this.logger.warn(
      { chosen },
      'SIGN-IN CODES ARE OFF: the store asks for them but has no mail server. ' +
        'Everyone signs in with a password alone until SMTP_URL and MAIL_FROM are set.',
    );
  }

  private async chosen(): Promise<TwoFactorMode> {
    const stored = z.safeParse(twoFactorModeSchema, await selectTwoFactorMode(this.db.tx));
    return stored.success ? stored.data : 'off';
  }
}
