import { healthSchema, type Health } from '@el-marchi/contracts';
import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/access.js';
import { Returns } from '../http/response.js';
import { HealthService } from './health.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Public()
  @Get('live')
  @SkipThrottle()
  @Returns(healthSchema)
  live(): Health {
    return { status: 'ok' };
  }

  @Public()
  @Get('ready')
  @SkipThrottle()
  @Returns(healthSchema)
  async ready(): Promise<Health> {
    await this.health.check();
    return { status: 'ok' };
  }
}
