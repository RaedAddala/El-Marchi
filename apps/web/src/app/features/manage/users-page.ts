import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { pageSchema, ROLES, userSummarySchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { pageNumber } from '../../ui/pagination';
import { Filter, Filters } from './filters';
import { ListFrame } from '../../core/list-frame';
import { StateBadge } from '../../core/state-badge';
import { Moment } from '../../core/moment';

const STATUSES = ['active', 'disabled'] as const;

@Component({
  selector: 'app-users-page',
  imports: [Filter, Filters, ListFrame, Moment, RouterLink, StateBadge, TranslocoPipe],
  template: `
    <h1 class="pb-6 text-section">{{ 'manage.pages.users' | transloco }}</h1>
    <app-filters>
      <app-filter name="q" [label]="'manage.people.find' | transloco" [value]="q()" />
      <app-filter
        name="role"
        [label]="'manage.people.role' | transloco"
        [choices]="ROLES"
        texts="manage.roles"
        [value]="role()"
      />
      <app-filter
        name="status"
        [label]="'manage.state' | transloco"
        [choices]="STATUSES"
        texts="manage.accountStates"
        [value]="status()"
      />
    </app-filters>
    <app-list-frame [list]="users" [label]="'manage.pages.users' | transloco">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ 'fields.name' | transloco }}</th>
            <th scope="col">{{ 'manage.people.role' | transloco }}</th>
            <th scope="col">{{ 'manage.people.since' | transloco }}</th>
            <th scope="col">{{ 'manage.state' | transloco }}</th>
          </tr>
        </thead>
        <tbody>
          @for (user of users.value()?.items; track user.id) {
            <tr class="hover:bg-tint/40">
              <th scope="row">
                <a [routerLink]="[user.id]" class="font-semibold text-action hover:underline"
                  ><bdi>{{ user.name }}</bdi></a
                >
                <span class="block text-sm font-normal"
                  ><bdi>{{ user.email }}</bdi></span
                >
              </th>
              <td>
                @for (one of user.roles; track one) {
                  <span class="block">{{ 'manage.roles.' + one | transloco }}</span>
                }
              </td>
              <td class="whitespace-nowrap">
                <app-moment [at]="user.createdAt" />
              </td>
              <td><app-state-badge texts="manage.accountStates" [value]="user.status" /></td>
            </tr>
          }
        </tbody>
      </table>
    </app-list-frame>
  `,
})
export default class UsersPage {
  readonly q = input<string>();
  readonly role = input<string>();
  readonly status = input<string>();
  readonly page = input<string>();
  protected readonly ROLES = ROLES;
  protected readonly STATUSES = STATUSES;
  private readonly wanted = computed(() => ({
    role: ROLES.find((one) => one === this.role()),
    status: STATUSES.find((one) => one === this.status()),
  }));
  protected readonly users = apiResource(pageSchema(userSummarySchema), () => ({
    path: '/users',
    query: { q: this.q(), ...this.wanted(), page: pageNumber(this.page()) },
  }));
}
