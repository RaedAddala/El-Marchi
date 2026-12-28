import {
  placesSchema,
  setShippingTermsSchema,
  shippingTermsSchema,
  type Places,
  type SetShippingTerms,
  type ShippingTerms,
} from '@el-marchi/contracts';
import { Controller, Get, Patch } from '@nestjs/common';
import { Public, Require } from '../../platform/auth/access.js';
import { CurrentUser } from '../../platform/auth/current-user.js';
import { PublicCache } from '../../platform/http/caching.js';
import { Returns } from '../../platform/http/response.js';
import { IdParam, ValidBody } from '../../platform/http/validation.js';
import { RequestLocale } from '../../platform/i18n/request-locale.js';
import { PlacesService } from './places.service.js';
import { ShippingService } from './shipping.service.js';

@Controller('places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  @Get()
  @Public()
  @PublicCache({ maxAge: 300 })
  @Returns(placesSchema)
  list(@RequestLocale() locale: string): Promise<Places> {
    return this.places.list(locale);
  }
}

@Controller('sellers/:sellerId/shipping')
export class ShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Get()
  @Require('read', 'Shipping')
  @Returns(shippingTermsSchema)
  read(
    @IdParam('sellerId') sellerId: string,
    @CurrentUser() worker: CurrentUser,
  ): Promise<ShippingTerms> {
    return this.shipping.read(sellerId, worker);
  }

  @Patch()
  @Require('update', 'Shipping')
  @Returns(shippingTermsSchema)
  set(
    @IdParam('sellerId') sellerId: string,
    @ValidBody(setShippingTermsSchema) body: SetShippingTerms,
    @CurrentUser() worker: CurrentUser,
  ): Promise<ShippingTerms> {
    return this.shipping.set(sellerId, body, worker);
  }
}
