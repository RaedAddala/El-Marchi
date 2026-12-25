import type { Health } from '@el-marchi/contracts';
import { Controller, Get, Header } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  @Header('Cache-Control', 'no-store')
  check(): Health {
    return { status: 'ok' };
  }
}
