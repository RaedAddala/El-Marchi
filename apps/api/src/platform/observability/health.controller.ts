import { healthSchema, type Health } from '@el-marchi/contracts';
import { Controller, Get } from '@nestjs/common';
import { HealthCheckService } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { Operation, Problems, Tag } from '../http/contract.js';
import { Returns } from '../http/response.js';
import { DatabaseHealthIndicator } from './database.health.js';

@Tag('Operations', 'For whoever runs the API: probes and monitoring.')
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealthIndicator,
  ) {}

  /**
   * Answers 200 when the API can do its work and 503 when something it needs
   * is down. Which part failed is in the log, not in the answer.
   */
  @Get()
  @SkipThrottle()
  @Operation('getHealth', 'Whether the API and what it depends on are working')
  @Returns(healthSchema)
  @Problems(503)
  async check(): Promise<Health> {
    await this.health.check([() => this.database.check()]);
    return { status: 'ok' };
  }
}
