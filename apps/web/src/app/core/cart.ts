import {
  afterNextRender,
  computed,
  effect,
  inject,
  Service,
  signal,
  untracked,
} from '@angular/core';
import { type Cart, cartSchema } from '@el-marchi/contracts';
import { TranslocoService } from '@jsverse/transloco';
import { Toasts } from '../ui/toast';
import { Api } from './api/api';
import { problemOf } from './api/problem';
import { Language } from './i18n/language';
import { ProblemTexts } from './i18n/problem-texts';
import { Session } from './session';

/** Five clicks on "one more" are one request. */
const PAUSE_MS = 400;

/** Read by the browser only: the page itself may come from a cache that many visitors share. */
@Service()
export class CartStore {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly language = inject(Language);
  private readonly toasts = inject(Toasts);
  private readonly texts = inject(TranslocoService);
  private readonly problems = inject(ProblemTexts);

  private readonly isInBrowser = signal(false);
  private readonly known = signal<Cart | undefined>(undefined);
  /** What was clicked and is not yet answered: 0 takes a line out. Shown as if it were done. */
  private readonly wanted = signal<ReadonlyMap<string, number>>(new Map());
  private readonly adding = signal(0);
  private readonly loading = signal(0);
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private last: Promise<unknown> = Promise.resolve();

  readonly hasFailed = signal(false);
  readonly total = computed(() => this.known()?.total);
  /** The sum is the server's, and says nothing while a change is on its way there. */
  readonly isSettled = computed(() => this.wanted().size === 0 && this.loading() === 0);
  readonly lines = computed(() =>
    this.known()
      ?.lines.map((line) => ({
        ...line,
        quantity: this.wanted().get(line.product.id) ?? line.quantity,
      }))
      .filter(({ quantity }) => quantity > 0),
  );
  readonly count = computed(() =>
    (this.lines() ?? [])
      .filter(({ isAvailable }) => isAvailable)
      .reduce((sum, { quantity }) => sum + quantity, this.adding()),
  );

  constructor() {
    afterNextRender(() => {
      this.isInBrowser.set(true);
    });
    // Another person, or another language, is another cart.
    const reader = computed(() => [this.session.account()?.id, this.language.code()].join());
    effect(() => {
      reader();
      if (!this.isInBrowser()) return;
      untracked(() => {
        this.load();
      });
    });
  }

  load(): void {
    this.hasFailed.set(false);
    this.loading.update((count) => count + 1);
    void this.inTurn(async () => {
      try {
        const cart = await this.api.get('/cart', cartSchema);
        this.known.set(
          cart.hasGuestCart ? await this.api.send('POST', '/cart/merge', null, cartSchema) : cart,
        );
      } catch {
        this.hasFailed.set(true);
      } finally {
        this.loading.update((count) => count - 1);
      }
    });
  }

  add({ id, name }: { readonly id: string; readonly name: string }): void {
    this.adding.update((count) => count + 1);
    void this.inTurn(async () => {
      try {
        const line = { productId: id, quantity: 1 };
        this.known.set(await this.api.send('POST', '/cart/lines', line, cartSchema));
        this.toasts.show('success', this.texts.translate('cart.added', { name }));
      } catch (error) {
        this.toasts.show('danger', this.problems.of(problemOf(error)));
      } finally {
        this.adding.update((count) => count - 1);
      }
    });
  }

  set(productId: string, quantity: number): void {
    this.wanted.update((wanted) => new Map(wanted).set(productId, quantity));
    clearTimeout(this.timers.get(productId));
    const send = () => void this.inTurn(() => this.send(productId, quantity));
    if (quantity === 0) send();
    else this.timers.set(productId, setTimeout(send, PAUSE_MS));
  }

  private async send(productId: string, quantity: number): Promise<void> {
    const path = `/cart/lines/${productId}` as const;
    try {
      this.known.set(
        quantity === 0
          ? await this.api.send('DELETE', path, null, cartSchema)
          : await this.api.send('PATCH', path, { quantity }, cartSchema),
      );
    } catch (error) {
      this.toasts.show('danger', this.problems.of(problemOf(error)));
    }
    // Clicked again in the meantime: that is still to be sent.
    if (this.wanted().get(productId) !== quantity) return;
    this.wanted.update((wanted) => {
      const rest = new Map(wanted);
      rest.delete(productId);
      return rest;
    });
  }

  /** One after the other, so that an older answer never replaces a newer one. */
  private inTurn(work: () => Promise<void>): Promise<void> {
    const turn = this.last.then(work);
    this.last = turn;
    return turn;
  }
}
