import {
  computed,
  inject,
  linkedSignal,
  Service,
  makeStateKey,
  REQUEST,
  TransferState,
} from '@angular/core';
import { type Account, accountSchema, isStaff, type Role } from '@el-marchi/contracts';
import { Api } from './api/api';

/** The cookie itself is out of a script's reach; its name tells the server that there is one. */
const HAS_SESSION = /(?:^|;\s*)(?:__Host-)?session=/;

const TRANSFERRED = makeStateKey<Account | null>('session');

@Service()
export class Session {
  private readonly api = inject(Api);
  private readonly transfer = inject(TransferState);
  private readonly request = inject(REQUEST, { optional: true });
  /** The API saying that nobody is signed in ends what is known here. */
  private readonly known = linkedSignal<number, Account | null>({
    source: this.api.refusals,
    computation: () => null,
  });
  private loading: Promise<void> | undefined;

  readonly account = this.known.asReadonly();
  readonly isSignedIn = computed(() => this.known() !== null);
  /** Has a back office to go to. */
  readonly isWorking = computed(() => this.isStaff() || this.has('seller'));
  readonly isStaff = computed(() => isStaff(this.known()?.roles ?? []));

  has(role: Role): boolean {
    return this.known()?.roles.includes(role) ?? false;
  }

  ready(): Promise<void> {
    this.loading ??= this.load();
    return this.loading;
  }

  set(account: Account | null): void {
    this.known.set(account);
  }

  /** `leave` comes before the account is forgotten: its pages would ask to sign in again. */
  async end(path: '/auth/logout' | '/me/delete', leave: () => Promise<unknown>): Promise<void> {
    await this.api.run('POST', path);
    await leave();
    this.known.set(null);
  }

  private async load(): Promise<void> {
    if (this.transfer.hasKey(TRANSFERRED)) {
      this.known.set(this.transfer.get(TRANSFERRED, null));
      return;
    }
    const mayBeSignedIn =
      !this.request || HAS_SESSION.test(this.request.headers.get('cookie') ?? '');
    // Not knowing is treated as signed out: what needs an account asks again.
    const account = mayBeSignedIn
      ? await this.api.get('/me', accountSchema).catch(() => null)
      : null;
    this.known.set(account);
    if (this.request) this.transfer.set(TRANSFERRED, account);
  }
}
