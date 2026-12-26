import { LOCALE_COOKIE, LOCALE_HEADER, negotiateLocale } from '@el-marchi/i18n';
import {
  createParamDecorator,
  Injectable,
  type ExecutionContext,
  type PipeTransform,
} from '@nestjs/common';
import type { Request } from 'express';
import * as z from 'zod';
import { InjectConfig, type Config } from '../config/config.js';
import { describeRouteOfParameter } from '../http/contract.js';

/** Reads one cookie from a `Cookie` header. */
function readCookie(header: string | undefined, name: string): string | undefined {
  for (const pair of header?.split(';') ?? []) {
    const separator = pair.indexOf('=');
    if (separator === -1 || pair.slice(0, separator).trim() !== name) continue;
    return pair.slice(separator + 1).trim();
  }
  return undefined;
}

/**
 * Decides which of the store's languages a request is answered in: the
 * language of the page (the web app sends the page's path prefix in
 * `X-Locale`), else the visitor's saved choice (the `locale` cookie), else
 * `Accept-Language`, else the store's default.
 */
@Injectable()
export class RequestLocalePipe implements PipeTransform<Request, string> {
  constructor(@InjectConfig() private readonly config: Config) {}

  transform(request: Request): string {
    return negotiateLocale(
      {
        explicit: request.get(LOCALE_HEADER),
        cookie: readCookie(request.get('cookie'), LOCALE_COOKIE),
        acceptLanguage: request.get('accept-language'),
      },
      this.config.store.locales,
      this.config.store.defaultLocale,
    );
  }
}

const currentRequest = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  context.switchToHttp().getRequest<Request>(),
);

/**
 * The code of the language the request is answered in; always one the store
 * offers. The route's answer then depends on the three request headers the
 * choice is read from, which a cached answer names in `Vary`.
 */
export function RequestLocale(): ParameterDecorator {
  return (target, method, index) => {
    currentRequest(RequestLocalePipe)(target, method, index);
    describeRouteOfParameter(target, method, {
      parameter: {
        name: LOCALE_HEADER,
        in: 'header',
        required: false,
        schema: z.string(),
        description:
          'Code of the language to answer in, one of those `GET /api/v1/config` lists. Without it the `locale` cookie decides, then `Accept-Language`, then the default language of the store.',
        component: 'Locale',
      },
      varies: [LOCALE_HEADER, 'Cookie', 'Accept-Language'],
    });
  };
}
