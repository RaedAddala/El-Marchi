import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, validateStandardSchema } from '@angular/forms/signals';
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
import { problemOf } from '../../core/api/problem';
import { sendForm } from '../../core/forms';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Reveal } from '../../core/reveal';
import { Session } from '../../core/session';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { Link } from '../../ui/link';
import { Notice } from '../../ui/notice';
import { Skeleton } from '../../ui/skeleton';
import { Toasts } from '../../ui/toast';
import { injectActing } from './act';
import { EventsTable } from './events-table';
import { ListFrame } from './list-frame';
import { pageNumber } from './filters';
import { StateBadge } from './state-badge';

/** One account. Managers may look; only administrators change anything. */
@Component({
  selector: 'app-user-page',
  imports: [
    Button,
    Control,
    EventsTable,
    Field,
    FormField,
    Link,
    ListFrame,
    Notice,
    Reveal,
    RouterLink,
    Skeleton,
    StateBadge,
    TranslocoPipe,
  ],
  templateUrl: './user-page.html',
})
export class UserPage {
  readonly id = input.required<string>();
  readonly page = input<string>();
  private readonly api = inject(Api);
  private readonly language = inject(Language);
  private readonly problems = inject(ProblemTexts);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);
  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly acting = injectActing();
  protected readonly ROLES = ROLES;

  protected readonly list = computed(() => this.language.home().concat('manage', 'users'));
  private readonly answer = apiResource(userSchema, () => ({ path: `/users/${this.id()}` }));
  protected readonly user = linkedSignal(() => this.answer.value());
  protected readonly loadProblem = computed(() => {
    const error = this.answer.error();
    return error ? this.problems.of(problemOf(error)) : '';
  });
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

  protected readonly passwordProblem = signal('');
  protected readonly passwordForm = form(
    signal({ newPassword: '' }),
    (path) => {
      validateStandardSchema(path, resetUserPasswordSchema);
    },
    { name: 'reset' },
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
    event.preventDefault();
    this.passwordProblem.set('');
    const problem = await sendForm(this.passwordForm, async (typed) => {
      await this.api.run('POST', `${this.path()}/reset-password`, typed);
      this.passwordForm().reset({ newPassword: '' });
      this.toasts.show('success', this.texts.translate('manage.people.passwordSet'));
      this.events.reload();
    });
    if (problem) this.passwordProblem.set(this.problems.of(problem));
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
