import { Component, inject } from '@angular/core';
import { pageSchema, type Session as Device, sessionSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { injectActing } from '../../core/act';
import { Api, apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Session } from '../../core/session';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { DeviceName } from '../../core/device-name';

@Component({
  selector: 'app-devices-page',
  imports: [Badge, Button, DeviceName, Notice, TranslocoPipe],
  template: `
    <h2 class="pb-4 text-part">{{ 'devices.title' | transloco }}</h2>
    @if (devices.problemText(); as text) {
      <app-notice kind="danger">{{ text }}</app-notice>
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
                [busy]="acting.isBusy()"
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
      <div class="skeleton h-40"></div>
    }
    <button
      appButton="danger"
      type="button"
      [busy]="acting.isBusy()"
      (click)="signOutEverywhere()"
      class="mt-8"
    >
      {{ 'devices.everywhere' | transloco }}
    </button>
  `,
})
export default class DevicesPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  protected readonly acting = injectActing();
  protected readonly formats = inject(Formats);
  protected readonly devices = apiResource(pageSchema(sessionSchema), () => ({
    path: '/me/sessions',
    query: { pageSize: 100 },
  }));

  protected async signOut({ id }: Device): Promise<void> {
    await this.acting.run(() => this.api.run('DELETE', `/me/sessions/${id}`), 'devices.signedOut');
    this.devices.reload();
  }

  protected async signOutEverywhere(): Promise<void> {
    await this.acting.run(async () => {
      await this.api.run('POST', '/auth/logout-all');
      this.session.set(null);
    }, null);
  }
}
