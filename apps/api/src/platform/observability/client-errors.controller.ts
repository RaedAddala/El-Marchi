import { clientErrorSchema, type ClientError } from '@el-marchi/contracts';
import { Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { PinoLogger } from 'nestjs-pino';
import { Public } from '../auth/access.js';
import { ReturnsNothing } from '../http/response.js';
import { ValidBody } from '../http/validation.js';

const A_FEW = { default: { limit: 10, ttl: 60_000 } };

@Controller('client-errors')
export class ClientErrorsController {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(ClientErrorsController.name);
  }

  @Post()
  @Public()
  @Throttle(A_FEW)
  @ReturnsNothing()
  report(@ValidBody(clientErrorSchema) fault: ClientError): void {
    this.logger.warn({ fault }, 'A page failed in the browser');
  }
}
