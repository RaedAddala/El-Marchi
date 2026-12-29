import { DOCUMENT, inject, Service } from '@angular/core';
import { paymentPageSchema } from '@el-marchi/contracts';
import { injectActing } from './act';
import { Api } from './api/api';

@Service()
export class OnlinePayment {
  private readonly api = inject(Api);
  private readonly document = inject(DOCUMENT);
  private readonly acting = injectActing();
  readonly isOpening = this.acting.isBusy;

  async open(orderId: string): Promise<void> {
    await this.acting.run(async () => {
      const path = `/me/orders/${orderId}/pay` as const;
      const page = await this.api.send('POST', path, null, paymentPageSchema);
      this.document.location.assign(page.url);
    }, null);
  }
}
