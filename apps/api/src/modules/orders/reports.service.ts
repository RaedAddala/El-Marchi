import {
  SELLER_ORDER_STATES,
  type OrderCounts,
  type Sales,
  type SalesQuery,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { moneyIn } from './order-reader.js';
import { OrdersService } from './orders.service.js';
import { countStates, sumDays, sumShops } from './reports.queries.js';

const DAY_MS = 86_400_000;

/** A seller sees the numbers of their own shop. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly db: Db,
    private readonly orders: OrdersService,
    @InjectConfig() private readonly config: Config,
  ) {}

  async counts(worker: CurrentUser): Promise<OrderCounts> {
    const rows = await countStates(this.db.tx, await this.orders.shopOf(worker));
    const byState = new Map(
      rows.map(({ status, isAwaiting, count }) => [
        isAwaiting ? 'awaiting_payment' : status,
        count,
      ]),
    );
    return {
      items: SELLER_ORDER_STATES.map((state) => ({ state, count: byState.get(state) ?? 0 })),
    };
  }

  async sales(query: SalesQuery, worker: CurrentUser): Promise<Sales> {
    const { currency, timeZone } = this.config.store;
    const money = moneyIn(currency);
    const period = { ...query, sellerId: await this.orders.shopOf(worker), currency, timeZone };
    const [days, shops] = await Promise.all([
      sumDays(this.db.tx, period),
      sumShops(this.db.tx, period),
    ]);
    const byDay = new Map(days.map((row) => [row.day, row]));
    return {
      days: daysOf(query).map((day) => {
        const { orders = 0, sold = 0 } = byDay.get(day) ?? {};
        return { day, orders, sold: money(sold) };
      }),
      shops: shops.map(({ sellerId, name, orders, sold, paid }) => ({
        ...{ sellerId, name: name ?? '', orders },
        sold: money(sold),
        paid: money(paid),
      })),
    };
  }
}

function daysOf({ from, to }: SalesQuery): string[] {
  const first = Date.parse(from);
  const length = (Date.parse(to) - first) / DAY_MS + 1;
  return Array.from({ length }, (_, index) =>
    new Date(first + index * DAY_MS).toISOString().slice(0, 10),
  );
}
