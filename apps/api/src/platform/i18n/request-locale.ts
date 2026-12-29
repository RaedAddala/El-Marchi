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
import { describeRoute } from '../http/contract.js';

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
    const descriptor = method && Object.getOwnPropertyDescriptor(target, method);
    if (!descriptor) throw new Error('Only a route can take the locale.');
    currentRequest(RequestLocalePipe)(target, method, index);
    describeRoute({ varies: [LOCALE_HEADER, 'Cookie', 'Accept-Language'] })(
      target,
      method,
      descriptor,
    );
  };
}
