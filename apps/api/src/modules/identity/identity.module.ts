import { Module } from '@nestjs/common';
import { AccountMailService } from './account-mail.service.js';
import { AccountService } from './account.service.js';
import { AuthController } from './auth.controller.js';
import { AuthEventsService } from './auth-events.service.js';
import { AuthService } from './auth.service.js';
import { CleanupService } from './cleanup.service.js';
import { EmailService } from './email.service.js';
import { MeController, MySessionsController } from './me.controller.js';
import { PasswordResetService } from './password-reset.service.js';
import { Passwords } from './passwords.js';
import { SecuritySettingsController } from './security-settings.controller.js';
import { SessionsService } from './sessions.service.js';
import { SignInThrottle } from './sign-in-throttle.js';
import { TwoFactorService } from './two-factor.service.js';
import { AuthEventsController, UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [
    AuthController,
    MeController,
    MySessionsController,
    SecuritySettingsController,
    UsersController,
    AuthEventsController,
  ],
  providers: [
    AccountMailService,
    AccountService,
    AuthEventsService,
    AuthService,
    CleanupService,
    EmailService,
    PasswordResetService,
    Passwords,
    SessionsService,
    SignInThrottle,
    TwoFactorService,
    UsersService,
  ],
  exports: [SessionsService, UsersService],
})
export class IdentityModule {}
