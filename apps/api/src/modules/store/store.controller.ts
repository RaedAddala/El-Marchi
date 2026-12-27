import { storeConfigSchema, type StoreConfig } from '@el-marchi/contracts';
import { Controller, Get } from '@nestjs/common';
import { Public } from '../../platform/auth/access.js';
import { Returns } from '../../platform/http/response.js';
import { TwoFactorSetting } from '../identity/index.js';
import { InjectConfig, type Config } from '../../platform/config/config.js';

@Controller('config')
export class StoreController {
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
      timeZone: store.timeZone,
      locales: [...store.locales],
      defaultLocale: store.defaultLocale,
      mailEnabled: mail !== undefined,
      twoFactor: await this.twoFactor.mode(),
      paymentProviders: [...paymentProviders],
    };
  }
}
