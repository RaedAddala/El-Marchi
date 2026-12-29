import { computed, inject, Injectable } from '@angular/core';
import { createdSchema } from '@el-marchi/contracts';
import { apiResource } from '../../core/api/api';
import { Session } from '../../core/session';

@Injectable()
export class OwnShop {
  private readonly session = inject(Session);
  private readonly answer = apiResource(createdSchema, () =>
    this.session.isStaff() ? undefined : { path: '/me/shop' },
  );
  readonly shop = this.answer.value;
  readonly isMissing = computed(() => this.answer.problem()?.isNotFound);
}
