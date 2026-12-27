import { LOCALE_COOKIE, LOCALE_HEADER, negotiateLocale } from '@el-marchi/i18n';
import {
  createParamDecorator,
  Injectable,
  type ExecutionContext,
  type PipeTransform,
} from '@nestjs/common';
import { parseCookie } from 'cookie';
import type { Request } from 'express';
import { InjectConfig, type Config } from '../config/config.js';
import { describeRouteOfParameter } from '../http/contract.js';

/** The language of the page, else the saved choice, else what the browser prefers, else the default. */
@Injectable()
class RequestLocalePipe implements PipeTransform<Request, string> {
  constructor(@InjectConfig() private readonly config: Config) {}

  transform(request: Request): string {
    return negotiateLocale(
      {
        explicit: request.get(LOCALE_HEADER),
        cookie: parseCookie(request.get('cookie') ?? '')[LOCALE_COOKIE],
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

export function RequestLocale(): ParameterDecorator {
  return (target, method, index) => {
    currentRequest(RequestLocalePipe)(target, method, index);
    describeRouteOfParameter(target, method, {
      varies: [LOCALE_HEADER, 'Cookie', 'Accept-Language'],
    });
  };
}
