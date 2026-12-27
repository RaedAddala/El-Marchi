import { storeConfigSchema, type StoreConfig } from '@el-marchi/contracts';
import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/access.js';
import { Returns } from '../http/response.js';
import { TwoFactorSetting } from '../settings/two-factor.setting.js';
import { InjectConfig, type Config } from './config.js';

@Controller('config')
export class ConfigController {
  constructor(
    @InjectConfig() private readonly config: Config,
    private readonly twoFactor: TwoFactorSetting,
  ) {}

  @Public()
  @Get()
  @Returns(storeConfigSchema)
  async get(): Promise<StoreConfig> {
    const { store, mail, paymentProviders } = this.config;
    return {
      name: store.name,
      currency: store.currency,
      country: store.country,
      locales: [...store.locales],
      defaultLocale: store.defaultLocale,
      mailEnabled: mail !== undefined,
      twoFactor: await this.twoFactor.mode(),
      paymentProviders: [...paymentProviders],
    };
  }
}
