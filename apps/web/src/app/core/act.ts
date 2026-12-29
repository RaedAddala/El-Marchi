import { inject, signal, type Signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { Toasts } from '../ui/toast';
import { ProblemTexts } from './i18n/problem-texts';

interface Acting {
  readonly isBusy: Signal<boolean>;
  run(work: () => Promise<unknown>, done?: string | null, params?: object): Promise<boolean>;
}

export function injectActing(): Acting {
  const [texts, problems, toasts] = [
    inject(TranslocoService),
    inject(ProblemTexts),
    inject(Toasts),
  ];
  const isBusy = signal(false);
  return {
    isBusy: isBusy.asReadonly(),
    run: async (work, done = 'common.saved', params = {}) => {
      if (isBusy()) return false;
      isBusy.set(true);
      try {
        await work();
        if (done !== null) toasts.show('success', texts.translate(done, { ...params }));
        return true;
      } catch (error) {
        toasts.show('danger', problems.of(error));
        return false;
      } finally {
        isBusy.set(false);
      }
    },
  };
}
