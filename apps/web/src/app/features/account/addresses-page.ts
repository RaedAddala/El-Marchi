import { Component, inject, signal } from '@angular/core';
import { addressSchema, MAX_ADDRESSES, pageSchema } from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { AddressForm } from '../../core/address-form';
import { AddressText } from '../../core/address-text';
import { Api, apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Skeleton } from '../../ui/skeleton';
import { Toasts } from '../../ui/toast';

@Component({
  selector: 'app-addresses-page',
  imports: [AddressForm, AddressText, Button, Notice, Skeleton, TranslocoPipe],
  template: `
    <h2 class="pb-4 text-part">{{ 'address.title' | transloco }}</h2>
    @if (addresses.error()) {
      <app-notice kind="danger">{{ 'problems.unknown' | transloco }}</app-notice>
    } @else if (addresses.value(); as list) {
      <ul class="border-t border-line empty:hidden">
        @for (address of list.items; track address.id) {
          <li class="border-b border-line py-5">
            @if (editing() === address.id) {
              <app-address-form [address]="address" (saved)="done()">
                <button appButton="quiet" type="button" (click)="editing.set('')">
                  {{ 'address.cancel' | transloco }}
                </button>
              </app-address-form>
            } @else {
              <div class="flex flex-wrap items-start justify-between gap-3">
                <app-address-text [value]="address" />
                <div class="flex gap-1">
                  <button
                    appButton="quiet"
                    type="button"
                    [attr.aria-label]="'address.editNamed' | transloco: { line: address.line1 }"
                    (click)="editing.set(address.id)"
                  >
                    {{ 'address.edit' | transloco }}
                  </button>
                  <button
                    appButton="danger"
                    type="button"
                    [attr.aria-label]="'address.deleteNamed' | transloco: { line: address.line1 }"
                    (click)="remove(address.id)"
                  >
                    {{ 'address.delete' | transloco }}
                  </button>
                </div>
              </div>
            }
          </li>
        }
      </ul>
      <div class="pt-6">
        @if (editing() === 'new') {
          <app-address-form (saved)="done()">
            <button appButton="quiet" type="button" (click)="editing.set('')">
              {{ 'address.cancel' | transloco }}
            </button>
          </app-address-form>
        } @else if (list.total < most) {
          <button appButton="secondary" type="button" (click)="editing.set('new')">
            {{ 'address.add' | transloco }}
          </button>
        }
      </div>
    } @else {
      <app-skeleton class="h-40" />
    }
  `,
})
export class AddressesPage {
  private readonly api = inject(Api);
  private readonly problems = inject(ProblemTexts);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);

  protected readonly most = MAX_ADDRESSES;
  /** The id of an address, or `new`. */
  protected readonly editing = signal('');
  protected readonly addresses = apiResource(
    pageSchema(addressSchema),
    () => ({ path: '/me/addresses', query: { pageSize: MAX_ADDRESSES } }),
    { sameWhile: () => true },
  );

  protected done(): void {
    this.editing.set('');
    this.addresses.reload();
    this.toasts.show('success', this.texts.translate('common.saved'));
  }

  protected async remove(id: string): Promise<void> {
    try {
      await this.api.run('DELETE', `/me/addresses/${id}`);
    } catch (error) {
      this.toasts.show('danger', this.problems.of(problemOf(error)));
    }
    this.addresses.reload();
  }
}
