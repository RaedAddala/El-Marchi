import { Component, inject, signal } from '@angular/core';
import { pageSchema, type Session as Device, sessionSchema } from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Api, apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Session } from '../../core/session';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Skeleton } from '../../ui/skeleton';
import { Toasts } from '../../ui/toast';
import { DeviceName } from '../../core/device-name';

@Component({
  selector: 'app-devices-page',
  imports: [Badge, Button, DeviceName, Notice, Skeleton, TranslocoPipe],
  template: `
    <h2 class="pb-4 text-part">{{ 'devices.title' | transloco }}</h2>
    @if (devices.error()) {
      <app-notice kind="danger">{{ 'problems.unknown' | transloco }}</app-notice>
    } @else if (devices.value(); as list) {
      <ul>
        @for (device of list.items; track device.id) {
          <li class="flex flex-wrap items-center justify-between gap-3 border-b border-line py-4">
            <div>
              <p class="font-medium">
                <app-device-name #name [userAgent]="device.userAgent" />
              </p>
              <p class="text-sm text-quiet">
                <bdi>{{ device.address }}</bdi> ·
                <time [dateTime]="device.lastSeenAt">{{
                  'devices.lastSeen' | transloco: { when: formats.dateTime(device.lastSeenAt) }
                }}</time>
              </p>
            </div>
            @if (device.current) {
              <app-badge>{{ 'devices.current' | transloco }}</app-badge>
            } @else {
              <button
                appButton="secondary"
                type="button"
                [busy]="busy() === device.id"
                [attr.aria-label]="'devices.signOutOf' | transloco: { device: name.text() }"
                (click)="signOut(device)"
              >
                {{ 'devices.signOut' | transloco }}
              </button>
            }
          </li>
        }
      </ul>
    } @else {
      <app-skeleton class="h-40" />
    }
    <button
      appButton="danger"
      type="button"
      [busy]="busy() === 'all'"
      (click)="signOutEverywhere()"
      class="mt-8"
    >
      {{ 'devices.everywhere' | transloco }}
    </button>
  `,
})
export class DevicesPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly problems = inject(ProblemTexts);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);
  protected readonly formats = inject(Formats);
  protected readonly busy = signal<string | undefined>(undefined);
  protected readonly devices = apiResource(
    pageSchema(sessionSchema),
    () => ({
      path: '/me/sessions',
      query: { pageSize: 100 },
    }),
    { sameWhile: () => true },
  );

  protected async signOut({ id }: Device): Promise<void> {
    await this.work(id, async () => {
      await this.api.run('DELETE', `/me/sessions/${id}`);
      this.devices.reload();
      this.toasts.show('success', this.texts.translate('devices.signedOut'));
    });
  }

  protected async signOutEverywhere(): Promise<void> {
    await this.work('all', async () => {
      await this.api.run('POST', '/auth/logout-all');
      this.session.set(null);
    });
  }

  private async work(what: string, action: () => Promise<void>): Promise<void> {
    this.busy.set(what);
    try {
      await action();
    } catch (error) {
      this.toasts.show('danger', this.problems.of(problemOf(error)));
    } finally {
      this.busy.set(undefined);
    }
  }
}
