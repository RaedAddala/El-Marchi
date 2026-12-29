import { Injectable, type OnModuleInit } from '@nestjs/common';
import * as z from 'zod';
import { Db } from '../../platform/db/db.js';
import { Jobs } from '../../platform/jobs/jobs.service.js';
import { Mailer } from '../../platform/mail/mailer.service.js';
import { AccountService } from '../identity/index.js';
import { isConfirmedByHand, OrderReader, SHOWN } from './order-reader.js';
import { findOrder } from './orders.queries.js';

const orderMail = { name: 'order_mail', schema: z.object({ orderId: z.uuid() }) };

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
    const row = await findOrder(this.db.tx, { id: orderId }, ...SHOWN, 'userId', 'locale');
    if (!row?.userId) return;
    const [[order], { email, name }] = await Promise.all([
      this.reader.read([row]),
      this.accounts.addresseeOf(row.userId),
    ]);
    if (!order) return;
    await this.mailer.send({
      to: email,
      name,
      locale: row.locale,
      template: 'order_placed',
      values: { number: order.number },
      path: `/account/orders/${orderId}`,
      ...(isConfirmedByHand(order) && { note: order.paymentInstructions ?? '' }),
      receipt: {
        parcels: order.parcels.map(({ shop, shipping, items }) => ({
          shop: shop.name,
          shipping,
          items: items.map(({ name: label, quantity, total }) => ({
            label: `${quantity} × ${label}`,
            total,
          })),
        })),
        total: order.total,
        tax: order.tax,
      },
    });
  }
}
