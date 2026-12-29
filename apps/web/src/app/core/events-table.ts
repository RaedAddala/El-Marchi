import { booleanAttribute, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Activity, AuthEvent } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { DeviceName } from './device-name';
import { Language } from './i18n/language';
import { Moment } from './moment';

@Component({
  selector: 'app-events-table',
  imports: [DeviceName, Moment, RouterLink, TranslocoPipe],
  template: `
    <table>
      <thead>
        <tr>
          <th scope="col">{{ 'activity.what' | transloco }}</th>
          @if (hasPeople()) {
            <th scope="col">{{ 'manage.log.who' | transloco }}</th>
          }
          <th scope="col">{{ 'activity.where' | transloco }}</th>
          <th scope="col">{{ 'activity.when' | transloco }}</th>
        </tr>
      </thead>
      <tbody>
        @for (event of events(); track event.id) {
          <tr>
            <td class="font-medium">{{ 'activity.events.' + event.type | transloco }}</td>
            @if (hasPeople()) {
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
            }
            <td>
              <app-device-name [userAgent]="event.userAgent" />
              <span class="block text-sm text-quiet"
                ><bdi>{{ event.address }}</bdi></span
              >
            </td>
            <td class="whitespace-nowrap">
              <app-moment [at]="event.createdAt" />
            </td>
          </tr>
        }
      </tbody>
    </table>
  `,
})
export class EventsTable {
  readonly events = input.required<readonly (Activity & Partial<AuthEvent>)[] | undefined>();
  readonly hasPeople = input(false, { transform: booleanAttribute });
  private readonly language = inject(Language);
  protected readonly users = computed(() => this.language.home().concat('manage', 'users'));
}
