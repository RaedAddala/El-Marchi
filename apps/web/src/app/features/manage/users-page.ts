import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { pageSchema, ROLES, userSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Button } from '../../ui/button';
import { Filters, pageNumber } from './filters';
import { ListFrame } from './list-frame';
import { StateBadge } from './state-badge';

const STATUSES = ['active', 'disabled'] as const;

@Component({
  selector: 'app-users-page',
  imports: [Button, Filters, ListFrame, RouterLink, StateBadge, TranslocoPipe],
  template: `
    <h1 class="pb-6 text-section">{{ 'manage.pages.users' | transloco }}</h1>
    <form appFilters>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.people.search' | transloco }}</span>
        <input type="search" name="q" [value]="q() ?? ''" class="control" />
      </label>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.people.role' | transloco }}</span>
        <select name="role" class="control">
          <option value="">{{ 'manage.any' | transloco }}</option>
          @for (one of ROLES; track one) {
            <option [value]="one" [selected]="one === role()">
              {{ 'manage.roles.' + one | transloco }}
            </option>
          }
        </select>
      </label>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.state' | transloco }}</span>
        <select name="status" class="control">
          <option value="">{{ 'manage.any' | transloco }}</option>
          @for (one of STATUSES; track one) {
            <option [value]="one" [selected]="one === status()">
              {{ 'manage.accountStates.' + one | transloco }}
            </option>
          }
        </select>
      </label>
      <button appButton="secondary" type="submit">{{ 'manage.filter' | transloco }}</button>
    </form>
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
              <th scope="row" class="text-base!">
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
                <time [dateTime]="user.createdAt">{{ formats.dateTime(user.createdAt) }}</time>
              </td>
              <td><app-state-badge of="accountStates" [value]="user.status" /></td>
            </tr>
          }
        </tbody>
      </table>
    </app-list-frame>
  `,
})
export class UsersPage {
  readonly q = input<string>();
  readonly role = input<string>();
  readonly status = input<string>();
  readonly page = input<string>();
  protected readonly ROLES = ROLES;
  protected readonly STATUSES = STATUSES;
  protected readonly formats = inject(Formats);
  private readonly wanted = computed(() => ({
    role: ROLES.find((one) => one === this.role()),
    status: STATUSES.find((one) => one === this.status()),
  }));
  protected readonly users = apiResource(
    pageSchema(userSchema),
    () => ({
      path: '/users',
      query: { q: this.q(), ...this.wanted(), page: pageNumber(this.page()) },
    }),
    { sameWhile: () => true },
  );
}
