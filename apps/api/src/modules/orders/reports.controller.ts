import {
  orderCountsSchema,
  salesQuerySchema,
  salesSchema,
  type OrderCounts,
  type Sales,
  type SalesQuery,
} from '@el-marchi/contracts';
import { Controller, Get } from '@nestjs/common';
import { Require } from '../../platform/auth/access.js';
import { CurrentUser } from '../../platform/auth/current-user.js';
import { Returns } from '../../platform/http/response.js';
import { ValidQuery } from '../../platform/http/validation.js';
import { ReportsService } from './reports.service.js';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('orders')
  @Require('read', 'Order')
  @Returns(orderCountsSchema)
  counts(@CurrentUser() worker: CurrentUser): Promise<OrderCounts> {
    return this.reports.counts(worker);
  }

  @Get('sales')
  @Require('read', 'Order')
  @Returns(salesSchema)
  sales(
    @ValidQuery(salesQuerySchema) query: SalesQuery,
    @CurrentUser() worker: CurrentUser,
  ): Promise<Sales> {
    return this.reports.sales(query, worker);
  }
}
