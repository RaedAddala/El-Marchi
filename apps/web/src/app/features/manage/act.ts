import { inject, signal, type Signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { problemOf } from '../../core/api/problem';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Toasts } from '../../ui/toast';

interface Acting {
  readonly isBusy: Signal<boolean>;
  /** Says how it went. */
  run(work: () => Promise<unknown>, done?: string): Promise<void>;
}

/** For a button that does one thing at once. */
export function injectActing(): Acting {
  const [texts, problems, toasts] = [
    inject(TranslocoService),
    inject(ProblemTexts),
    inject(Toasts),
  ];
  const isBusy = signal(false);
  return {
    isBusy: isBusy.asReadonly(),
    run: async (work, done = 'common.saved') => {
      if (isBusy()) return;
      isBusy.set(true);
      try {
        await work();
        toasts.show('success', texts.translate(done));
      } catch (error) {
        toasts.show('danger', problems.of(problemOf(error)));
      } finally {
        isBusy.set(false);
      }
    },
  };
}
