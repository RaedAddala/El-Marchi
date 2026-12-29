import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JobsModule } from '../../platform/jobs/jobs.module.js';
import { MailModule } from '../../platform/mail/mail.module.js';
import { AccountMailService } from './auth/account-mail.service.js';
import { AccountService } from './users/account.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthEventsService } from './events/auth-events.service.js';
import { AuthService } from './auth/auth.service.js';
import { CleanupService } from './cleanup.service.js';
import { EmailService } from './auth/email.service.js';
import { MeController, MySessionsController } from './users/me.controller.js';
import { Passwords } from './auth/passwords.js';
import { SecuritySettingsController } from './two-factor/security-settings.controller.js';
import { SessionGuard } from './sessions/session.guard.js';
import { SessionsService } from './sessions/sessions.service.js';
import { SignInThrottle } from './auth/sign-in-throttle.js';
import { TwoFactorService } from './two-factor/two-factor.service.js';
import { TwoFactorSetting } from './two-factor/two-factor.setting.js';
import { AuthEventsController, UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';

@Module({
  imports: [JobsModule, MailModule],
  controllers: [
    AuthController,
    MeController,
    MySessionsController,
    SecuritySettingsController,
    UsersController,
    AuthEventsController,
  ],
  providers: [
    { provide: APP_GUARD, useClass: SessionGuard },
    AccountMailService,
    AccountService,
    AuthEventsService,
    AuthService,
    CleanupService,
    EmailService,
    Passwords,
    SessionsService,
    SignInThrottle,
    TwoFactorService,
    TwoFactorSetting,
    UsersService,
  ],
  exports: [AccountService, AuthEventsService, SessionsService, TwoFactorSetting, UsersService],
})
export class IdentityModule {}
