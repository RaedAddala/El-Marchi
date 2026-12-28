import { DOCUMENT, inject, Service, signal } from '@angular/core';
import { paymentPageSchema } from '@el-marchi/contracts';
import { Toasts } from '../ui/toast';
import { Api } from './api/api';
import { problemOf } from './api/problem';
import { ProblemTexts } from './i18n/problem-texts';

@Service()
export class OnlinePayment {
  private readonly api = inject(Api);
  private readonly document = inject(DOCUMENT);
  private readonly problems = inject(ProblemTexts);
  private readonly toasts = inject(Toasts);
  private readonly opening = signal(false);
  readonly isOpening = this.opening.asReadonly();

  /** Leaves the store for the page of the provider. */
  async open(orderId: string): Promise<void> {
    this.opening.set(true);
    try {
      const page = await this.api.send(
        'POST',
        `/me/orders/${orderId}/pay`,
        null,
        paymentPageSchema,
      );
      this.document.location.assign(page.url);
    } catch (error) {
      this.toasts.show('danger', this.problems.of(problemOf(error)));
    } finally {
      this.opening.set(false);
    }
  }
}
