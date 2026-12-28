import { Component, inject, input } from '@angular/core';
import { failedJobSchema, pageSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api, apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Button } from '../../ui/button';
import { injectActing } from './act';
import { pageNumber } from './filters';
import { ListFrame } from './list-frame';

@Component({
  selector: 'app-jobs-page',
  imports: [Button, ListFrame, TranslocoPipe],
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3 pb-2">
      <h1 class="text-section">{{ 'manage.pages.jobs' | transloco }}</h1>
      @if (jobs.value()?.total) {
        <button appButton="secondary" type="button" [busy]="acting.isBusy()" (click)="retry()">
          {{ 'manage.jobs.retryAll' | transloco }}
        </button>
      }
    </div>
    <p class="max-w-prose pb-6 text-quiet">{{ 'manage.jobs.note' | transloco }}</p>
    <app-list-frame [list]="jobs" [label]="'manage.pages.jobs' | transloco">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ 'manage.jobs.job' | transloco }}</th>
            <th scope="col">{{ 'manage.jobs.reason' | transloco }}</th>
            <th scope="col">{{ 'manage.when' | transloco }}</th>
            <td></td>
          </tr>
        </thead>
        <tbody>
          @for (job of jobs.value()?.items; track job.id) {
            <tr>
              <th scope="row" class="text-base! text-ink!">
                <bdi dir="ltr">{{ job.job }}</bdi>
              </th>
              <td class="max-w-md">
                <bdi dir="ltr" class="text-sm break-words">{{ job.reason }}</bdi>
                <span class="block text-sm text-quiet">{{
                  'manage.jobs.tries' | transloco: { count: job.tries }
                }}</span>
              </td>
              <td class="whitespace-nowrap">
                <time [dateTime]="job.failedAt">{{ formats.dateTime(job.failedAt) }}</time>
              </td>
              <td>
                <div class="flex gap-1">
                  <button
                    appButton="quiet"
                    type="button"
                    [busy]="acting.isBusy()"
                    (click)="retry([job.id])"
                  >
                    {{ 'common.retry' | transloco }}
                  </button>
                  <button
                    appButton="danger"
                    type="button"
                    [busy]="acting.isBusy()"
                    (click)="forget(job.id)"
                  >
                    {{ 'address.delete' | transloco }}
                  </button>
                </div>
              </td>
            </tr>
          }
        </tbody>
      </table>
    </app-list-frame>
  `,
})
export class JobsPage {
  readonly page = input<string>();
  private readonly api = inject(Api);
  protected readonly formats = inject(Formats);
  protected readonly acting = injectActing();
  protected readonly jobs = apiResource(
    pageSchema(failedJobSchema),
    () => ({ path: '/jobs/failed', query: { page: pageNumber(this.page()) } }),
    { sameWhile: () => true },
  );

  protected async retry(ids?: string[]): Promise<void> {
    await this.acting.run(
      () => this.api.run('POST', '/jobs/failed/retry', { ...(ids && { ids }) }),
      'manage.jobs.retried',
    );
    this.jobs.reload();
  }

  protected async forget(id: string): Promise<void> {
    await this.acting.run(() => this.api.run('DELETE', `/jobs/failed/${id}`), 'manage.jobs.gone');
    this.jobs.reload();
  }
}
