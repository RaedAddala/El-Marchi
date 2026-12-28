import { Injectable } from '@nestjs/common';
import { InvalidEnvironmentError, readEnvironment } from '../../platform/config/config.js';
import type {
  OnlineProvider,
  Payable,
  PaymentAdapter,
  PaymentProvider,
} from './payment-provider.js';
import { konnect } from './providers/konnect/konnect.js';
import { manual } from './providers/manual/manual.js';
import { stripe } from './providers/stripe/stripe.js';

const ADAPTERS: Readonly<Record<string, PaymentAdapter>> = { manual, stripe, konnect };

/** The ways to pay that this store has turned on, in the order it names them. */
@Injectable()
export class PaymentMethods {
  private constructor(private readonly providers: readonly PaymentProvider[]) {}

  static load(
    names: readonly string[],
    environment: Readonly<Record<string, string | undefined>>,
  ): PaymentMethods {
    const providers = names.flatMap((name) => {
      const adapter = ADAPTERS[name];
      if (!adapter) {
        const known = Object.keys(ADAPTERS).join(', ');
        throw new InvalidEnvironmentError([
          `PAYMENT_PROVIDERS: there is no provider "${name}"; there is ${known}`,
        ]);
      }
      return adapter.create(readEnvironment(adapter.configSchema, environment));
    });
    return new PaymentMethods(providers);
  }

  for(order: Payable): PaymentProvider[] {
    return this.providers.filter((provider) => provider.supports(order));
  }

  /** Also for an order that was placed while it was offered. */
  findOnline(id: string): OnlineProvider | undefined {
    const provider = this.providers.find((one) => one.id === id);
    return provider?.kind === 'online' ? provider : undefined;
  }
}
