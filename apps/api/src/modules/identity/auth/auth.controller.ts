import {
  changePasswordSchema,
  confirmEmailSchema,
  confirmPasswordSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
  signInResultSchema,
  signInSchema,
  signUpSchema,
  verifyCodeSchema,
  type ChangePassword,
  type ConfirmEmail,
  type ConfirmPassword,
  type RequestPasswordReset,
  type ResetPassword,
  type SignIn,
  type SignInResult,
  type SignUp,
  type VerifyCode,
} from '@el-marchi/contracts';
import { Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public, RecentAuth, Require } from '../../../platform/auth/access.js';
import { Client, type ClientInfo } from '../../../platform/auth/client.js';
import { CurrentUser } from '../../../platform/auth/current-user.js';
import {
  ChallengeCookie,
  Cookie,
  type SessionCookie,
} from '../../../platform/auth/session-cookie.js';
import { Returns, ReturnsNothing } from '../../../platform/http/response.js';
import { ValidBody } from '../../../platform/http/validation.js';
import { RequestLocale } from '../../../platform/i18n/request-locale.js';
import { AuthService, type SignInOutcome } from './auth.service.js';
import { EmailService } from './email.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { MAIL_REQUESTS, SIGN_UPS } from './request-limits.js';
import { TwoFactorService } from '../two-factor/two-factor.service.js';

function answer(
  outcome: SignInOutcome,
  cookie: SessionCookie,
  challenge: SessionCookie,
): SignInResult {
  if (outcome.next === 'enter_code') {
    challenge.write(outcome.challenge.token, outcome.challenge.expiresAt);
  }
  if (outcome.next !== 'done') return { next: outcome.next, account: null };
  cookie.write(outcome.session.token, outcome.session.expiresAt);
  if (challenge.read() !== undefined) challenge.clear();
  return { next: 'done', account: outcome.account };
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly twoFactor: TwoFactorService,
    private readonly passwordReset: PasswordResetService,
    private readonly email: EmailService,
  ) {}

  @Post('signup')
  @Public()
  @Throttle(SIGN_UPS)
  @Returns(signInResultSchema, 201)
  async signUp(
    @ValidBody(signUpSchema) body: SignUp,
    @RequestLocale() locale: string,
    @Client() client: ClientInfo,
    @Cookie() cookie: SessionCookie,
    @ChallengeCookie() challenge: SessionCookie,
  ): Promise<SignInResult> {
    const outcome = await this.auth.signUp(body, locale, client, cookie.read());
    return answer(outcome, cookie, challenge);
  }

  @Post('login')
  @Public()
  @Returns(signInResultSchema)
  async signIn(
    @ValidBody(signInSchema) body: SignIn,
    @Client() client: ClientInfo,
    @Cookie() cookie: SessionCookie,
    @ChallengeCookie() challenge: SessionCookie,
  ): Promise<SignInResult> {
    return answer(await this.auth.signIn(body, client, cookie.read()), cookie, challenge);
  }

  @Post('two-factor/verify')
  @Public()
  @Returns(signInResultSchema)
  async verifyCode(
    @ValidBody(verifyCodeSchema) { code }: VerifyCode,
    @Client() client: ClientInfo,
    @Cookie() cookie: SessionCookie,
    @ChallengeCookie() challenge: SessionCookie,
  ): Promise<SignInResult> {
    const given = { token: challenge.read(), code };
    return answer(await this.auth.verifyCode(given, client, cookie.read()), cookie, challenge);
  }

  @Post('two-factor/resend')
  @Public()
  @ReturnsNothing()
  async resendCode(@ChallengeCookie() challenge: SessionCookie): Promise<void> {
    await this.twoFactor.resend(challenge.read());
  }

  @Post('forgot-password')
  @Public()
  @Throttle(MAIL_REQUESTS)
  @ReturnsNothing()
  async requestPasswordReset(
    @ValidBody(requestPasswordResetSchema) body: RequestPasswordReset,
  ): Promise<void> {
    await this.passwordReset.ask(body);
  }

  @Post('reset-password')
  @Public()
  @ReturnsNothing()
  async resetPassword(
    @ValidBody(resetPasswordSchema) body: ResetPassword,
    @Client() client: ClientInfo,
  ): Promise<void> {
    await this.passwordReset.reset(body, client);
  }

  @Post('confirm-email')
  @Public()
  @ReturnsNothing()
  async confirmEmail(
    @ValidBody(confirmEmailSchema) body: ConfirmEmail,
    @Client() client: ClientInfo,
  ): Promise<void> {
    await this.email.confirm(body, client);
  }

  @Post('logout')
  @Require('update', 'Account')
  @ReturnsNothing()
  async signOut(
    @CurrentUser() user: CurrentUser,
    @Client() client: ClientInfo,
    @Cookie() cookie: SessionCookie,
  ): Promise<void> {
    await this.auth.signOut(user, client);
    cookie.clear();
  }

  @Post('logout-all')
  @Require('update', 'Account')
  @ReturnsNothing()
  async signOutEverywhere(
    @CurrentUser() user: CurrentUser,
    @Client() client: ClientInfo,
    @Cookie() cookie: SessionCookie,
  ): Promise<void> {
    await this.auth.signOutEverywhere(user, client);
    cookie.clear();
  }

  @Post('confirm-password')
  @Require('update', 'Account')
  @ReturnsNothing()
  async confirmPassword(
    @CurrentUser() user: CurrentUser,
    @ValidBody(confirmPasswordSchema) body: ConfirmPassword,
    @Client() client: ClientInfo,
  ): Promise<void> {
    await this.auth.confirmPassword(user, body, client);
  }

  @Post('password')
  @Require('update', 'Account')
  @RecentAuth()
  @ReturnsNothing()
  async changePassword(
    @CurrentUser() user: CurrentUser,
    @ValidBody(changePasswordSchema) body: ChangePassword,
    @Client() client: ClientInfo,
  ): Promise<void> {
    await this.auth.changePassword(user, body, client);
  }
}
