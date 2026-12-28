import { computed, inject, Injectable } from '@angular/core';
import { sellerSchema } from '@el-marchi/contracts';
import { apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { Session } from '../../core/session';

/** The shop of the seller who has opened the back office. Staff look after all of them. */
@Injectable()
export class OwnShop {
  private readonly session = inject(Session);
  private readonly answer = apiResource(sellerSchema, () =>
    this.session.isStaff() ? undefined : { path: '/me/shop' },
  );
  readonly shop = computed(() => this.answer.value());
  /** Nobody has opened it yet. */
  readonly isMissing = computed(() => {
    const error = this.answer.error();
    return error !== undefined && problemOf(error).isNotFound;
  });
}
