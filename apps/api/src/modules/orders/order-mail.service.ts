import { Injectable, type OnModuleInit } from '@nestjs/common';
import * as z from 'zod';
import { Db } from '../../platform/db/db.js';
import { defineJob } from '../../platform/jobs/job.js';
import { Jobs } from '../../platform/jobs/jobs.service.js';
import { Mailer } from '../../platform/mail/mailer.service.js';
import { AccountService } from '../identity/index.js';
import { OrderReader } from './order-reader.js';
import { findOrder } from './orders.queries.js';

const orderMail = defineJob('order_mail', z.object({ orderId: z.uuid() }));

@Injectable()
export class OrderMailService implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly jobs: Jobs,
    private readonly mailer: Mailer,
    private readonly accounts: AccountService,
    private readonly reader: OrderReader,
  ) {}

  onModuleInit(): void {
    this.jobs.handle(orderMail, async ({ orderId }) => {
      if (this.mailer.isEnabled) await this.write(orderId);
    });
  }

  async confirm(orderId: string): Promise<void> {
    if (this.mailer.isEnabled) await this.jobs.send(orderMail, { orderId });
  }

  private async write(orderId: string): Promise<void> {
    const row = await findOrder(this.db.tx, orderId);
    // The account may be gone by now, and its address with it.
    if (!row?.userId) return;
    const [{ email, name }, [order]] = await Promise.all([
      this.accounts.read(row.userId),
      this.reader.orders([row]),
    ]);
    if (!order) return;
    await this.mailer.send({
      to: email,
      name,
      locale: row.locale,
      template: 'order_placed',
      values: { number: order.number },
      path: `/account/orders/${order.id}`,
      ...(order.paymentInstructions !== null && { note: order.paymentInstructions }),
      receipt: {
        parcels: order.parcels.map(({ shop, items, shipping }) => ({
          shop: shop.name,
          items: items.map(({ name: product, quantity, total }) => ({
            name: product,
            quantity,
            total,
          })),
          shipping,
        })),
        total: order.total,
        tax: order.tax,
      },
    });
  }
}
