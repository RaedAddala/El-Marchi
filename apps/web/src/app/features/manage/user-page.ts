import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  authEventSchema,
  pageSchema,
  type Role,
  ROLES,
  resetUserPasswordSchema,
  type User,
  userSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Api, apiResource } from '../../core/api/api';
import { injectSending, schemaForm } from '../../core/forms';
import { Language } from '../../core/i18n/language';
import { Password } from '../../core/password';
import { Session } from '../../core/session';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Toasts } from '../../ui/toast';
import { injectActing } from '../../core/act';
import { EventsTable } from '../../core/events-table';
import { ListFrame } from '../../core/list-frame';
import { pageNumber } from '../../ui/pagination';
import { StateBadge } from '../../core/state-badge';
import { FormProblem } from '../../ui/form-problem';

@Component({
  selector: 'app-user-page',
  imports: [
    Button,
    EventsTable,
    FormProblem,
    ListFrame,
    Password,
    Notice,
    RouterLink,
    StateBadge,
    TranslocoPipe,
  ],
  templateUrl: './user-page.html',
})
export default class UserPage {
  readonly id = input.required<string>();
  readonly page = input<string>();
  private readonly api = inject(Api);
  private readonly language = inject(Language);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);
  protected readonly session = inject(Session);
  protected readonly acting = injectActing();
  protected readonly ROLES = ROLES;

  protected readonly list = computed(() => this.language.home().concat('manage', 'users'));
  protected readonly answer = apiResource(userSchema, () => ({ path: `/users/${this.id()}` }));
  protected readonly user = linkedSignal(() => this.answer.value());
  protected readonly events = apiResource(
    pageSchema(authEventSchema),
    () =>
      this.session.has('admin')
        ? {
            path: '/auth-events',
            query: { userId: this.id(), page: pageNumber(this.page()), pageSize: 10 },
          }
        : undefined,
    { sameWhile: () => this.id() },
  );

  protected readonly sending = injectSending();
  protected readonly passwordForm = schemaForm(
    signal({ newPassword: '' }),
    resetUserPasswordSchema,
    'reset',
  );

  protected async setRoles(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const typed = new FormData(event.currentTarget as HTMLFormElement).getAll('role');
    const roles = ROLES.filter((role) => typed.includes(role));
    if (roles.length === 0) {
      this.toasts.show('danger', this.texts.translate('manage.people.noRole'));
      return;
    }
    await this.change(() => this.api.send('PATCH', this.path(), { roles }, userSchema));
  }

  protected async move(action: 'disable' | 'enable'): Promise<void> {
    await this.change(() => this.api.send('POST', `${this.path()}/${action}`, null, userSchema));
  }

  protected async resetPassword(event: Event): Promise<void> {
    await this.sending.send(
      event,
      this.passwordForm,
      async (typed) => {
        await this.api.run('POST', `${this.path()}/reset-password`, typed);
        this.passwordForm().reset({ newPassword: '' });
        this.events.reload();
      },
      'manage.people.passwordSet',
    );
  }

  protected has(user: User, role: Role): boolean {
    return user.roles.includes(role);
  }

  private path(): `/users/${string}` {
    return `/users/${this.id()}`;
  }

  private async change(work: () => Promise<User>): Promise<void> {
    await this.acting.run(async () => {
      this.user.set(await work());
    });
    this.events.reload();
  }
}
