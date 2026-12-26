import { storeConfigSchema, type StoreConfig } from '@el-marchi/contracts';
import { Controller, Get } from '@nestjs/common';
import { Operation, Tag } from '../http/contract.js';
import { Returns } from '../http/response.js';
import { InjectConfig, type Config } from './config.js';

@Tag('Store', 'What this deployment sells in, speaks and has switched on.')
@Controller('config')
export class ConfigController {
  constructor(@InjectConfig() private readonly config: Config) {}

  @Get()
  @Operation('getStoreConfig', 'What this deployment is and what it has switched on')
  @Returns(storeConfigSchema)
  get(): StoreConfig {
    const { store, mail, paymentProviders } = this.config;
    return {
      name: store.name,
      currency: store.currency,
      country: store.country,
      locales: [...store.locales],
      defaultLocale: store.defaultLocale,
      mailEnabled: mail !== undefined,
      paymentProviders: [...paymentProviders],
    };
  }
}
