import {
  suggestionsQuerySchema,
  suggestionsSchema,
  type Suggestions,
  type SuggestionsQuery,
} from '@el-marchi/contracts';
import { Controller, Get } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../platform/auth/access.js';
import { PublicCache } from '../../platform/http/caching.js';
import { Returns } from '../../platform/http/response.js';
import { ValidQuery } from '../../platform/http/validation.js';
import { RequestLocale } from '../../platform/i18n/request-locale.js';
import { ProductsService } from './products.service.js';

/** Counted apart, so that typing does not use up what a visitor may ask for otherwise. */
const WHILE_TYPING = { default: { limit: 120, ttl: 60_000 } };

@Controller('search')
export class SuggestionsController {
  constructor(private readonly products: ProductsService) {}

  @Get('suggestions')
  @Public()
  @Throttle(WHILE_TYPING)
  @PublicCache({ maxAge: 60 })
  @Returns(suggestionsSchema)
  suggest(
    @ValidQuery(suggestionsQuerySchema) { q }: SuggestionsQuery,
    @RequestLocale() locale: string,
  ): Promise<Suggestions> {
    return this.products.suggest(q, locale);
  }
}
