import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AuthEvent } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { DeviceName } from '../../core/device-name';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';

@Component({
  selector: 'app-events-table',
  imports: [DeviceName, RouterLink, TranslocoPipe],
  template: `
    <table>
      <thead>
        <tr>
          <th scope="col">{{ 'activity.what' | transloco }}</th>
          <th scope="col">{{ 'manage.log.who' | transloco }}</th>
          <th scope="col">{{ 'activity.where' | transloco }}</th>
          <th scope="col">{{ 'activity.when' | transloco }}</th>
        </tr>
      </thead>
      <tbody>
        @for (event of events(); track event.id) {
          <tr>
            <td class="font-medium">{{ 'activity.events.' + event.type | transloco }}</td>
            <td>
              @if (event.user; as person) {
                <a [routerLink]="users().concat(person.id)" class="hover:underline"
                  ><bdi>{{ person.email }}</bdi></a
                >
              } @else {
                <span class="text-quiet">{{ 'manage.log.nobody' | transloco }}</span>
              }
              @if (event.actor; as actor) {
                @if (actor.id !== event.user?.id) {
                  <span class="block text-sm text-quiet"
                    >{{ 'manage.log.by' | transloco }} <bdi>{{ actor.email }}</bdi></span
                  >
                }
              }
            </td>
            <td>
              <app-device-name [userAgent]="event.userAgent" />
              <bdi class="block text-sm text-quiet">{{ event.address }}</bdi>
            </td>
            <td class="whitespace-nowrap">
              <time [dateTime]="event.createdAt">{{ formats.dateTime(event.createdAt) }}</time>
            </td>
          </tr>
        }
      </tbody>
    </table>
  `,
})
export class EventsTable {
  readonly events = input.required<readonly AuthEvent[] | undefined>();
  protected readonly formats = inject(Formats);
  private readonly language = inject(Language);
  protected readonly users = computed(() => this.language.home().concat('manage', 'users'));
}
