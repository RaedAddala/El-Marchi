import {
  createParamDecorator,
  Injectable,
  type ExecutionContext,
  type PipeTransform,
} from '@nestjs/common';
import { parseCookie, stringifySetCookie } from 'cookie';
import type { Request, Response } from 'express';
import { InjectConfig, type Config } from '../config/config.js';

/**
 * With this prefix a browser takes the cookie only over an encrypted connection and for this
 * exact host, so another subdomain can neither read it nor plant one.
 */
const SESSION_COOKIE = '__Host-session';

const CHALLENGE_COOKIE = '__Host-challenge';

const CART_COOKIE = '__Host-cart';

const SECURE_PREFIX = '__Host-';

export class SessionCookie {
  private readonly secure: boolean;
  private readonly name: string;

  constructor(
    private readonly request: Request,
    private readonly response: Response,
    config: Config,
    name = SESSION_COOKIE,
  ) {
    this.secure = config.publicOrigin.startsWith('https:');
    // On a plain `http://localhost` not every browser takes a secure cookie.
    this.name = this.secure ? name : name.slice(SECURE_PREFIX.length);
  }

  read(): string | undefined {
    const token = parseCookie(this.request.get('cookie') ?? '')[this.name];
    return token === '' ? undefined : token;
  }

  write(token: string, expiresAt: Date): void {
    this.set(token, expiresAt);
  }

  clear(): void {
    this.set('', new Date(0));
  }

  private set(value: string, expires: Date): void {
    const cookie = stringifySetCookie({
      name: this.name,
      value,
      expires,
      path: '/',
      httpOnly: true,
      secure: this.secure,
      sameSite: 'lax',
    });
    // Of what one answer says about the same cookie, the last word counts.
    const others = [this.response.getHeader('Set-Cookie') ?? []]
      .flat()
      .map(String)
      .filter((other) => !other.startsWith(`${this.name}=`));
    this.response.setHeader('Set-Cookie', [...others, cookie]);
  }
}

interface CookieOfRequest {
  readonly name: string;
  readonly context: ExecutionContext;
}

@Injectable()
class SessionCookiePipe implements PipeTransform<CookieOfRequest, SessionCookie> {
  constructor(@InjectConfig() private readonly config: Config) {}

  transform({ name, context }: CookieOfRequest): SessionCookie {
    const http = context.switchToHttp();
    return new SessionCookie(
      http.getRequest<Request>(),
      http.getResponse<Response>(),
      this.config,
      name,
    );
  }
}

const cookieOf = createParamDecorator((name: string, context: ExecutionContext) => ({
  name,
  context,
}));

export const Cookie = () => cookieOf(SESSION_COOKIE, SessionCookiePipe);
export const ChallengeCookie = () => cookieOf(CHALLENGE_COOKIE, SessionCookiePipe);
export const CartCookie = () => cookieOf(CART_COOKIE, SessionCookiePipe);
