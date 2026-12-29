import { Component, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { DeliveryForm } from './delivery-form';
import { OwnShop } from './own-shop';

@Component({
  selector: 'app-delivery-page',
  imports: [DeliveryForm, TranslocoPipe],
  template: `
    <h1 class="pb-2 text-section">{{ 'manage.pages.delivery' | transloco }}</h1>
    <p class="max-w-prose pb-6 text-quiet">{{ 'manage.delivery.note' | transloco }}</p>
    @if (own.shop(); as shop) {
      <app-delivery-form [sellerId]="shop.id" />
    }
  `,
})
export default class DeliveryPage {
  protected readonly own = inject(OwnShop);
}
