import {
  securitySettingsSchema,
  updateSecuritySettingsSchema,
  type SecuritySettings,
  type UpdateSecuritySettings,
} from '@el-marchi/contracts';
import { Controller, Get, Patch } from '@nestjs/common';
import { RecentAuth, Require } from '../../../platform/auth/access.js';
import { Client, type ClientInfo } from '../../../platform/auth/client.js';
import { CurrentUser } from '../../../platform/auth/current-user.js';
import { Returns } from '../../../platform/http/response.js';
import { ValidBody } from '../../../platform/http/validation.js';
import { TwoFactorService } from './two-factor.service.js';

@Controller('settings/security')
export class SecuritySettingsController {
  constructor(private readonly twoFactor: TwoFactorService) {}

  @Get()
  @Require('read', 'Setting')
  @Returns(securitySettingsSchema)
  read(): Promise<SecuritySettings> {
    return this.twoFactor.settings();
  }

  @Patch()
  @Require('update', 'Setting')
  @RecentAuth()
  @Returns(securitySettingsSchema)
  update(
    @ValidBody(updateSecuritySettingsSchema) body: UpdateSecuritySettings,
    @CurrentUser() actor: CurrentUser,
    @Client() client: ClientInfo,
  ): Promise<SecuritySettings> {
    return this.twoFactor.changeSettings(body, actor, client);
  }
}
