import {
  computed,
  inject,
  Injectable,
  makeStateKey,
  REQUEST,
  signal,
  TransferState,
} from '@angular/core';
import { type Account, accountSchema, isStaff } from '@el-marchi/contracts';
import { Api } from './api/api';

/** The cookie itself is out of a script's reach; its name tells the server that there is one. */
const HAS_SESSION = /(?:^|;\s*)(?:__Host-)?session=/;

const TRANSFERRED = makeStateKey<Account | null>('session');

@Injectable({ providedIn: 'root' })
export class Session {
  private readonly api = inject(Api);
  private readonly transfer = inject(TransferState);
  private readonly request = inject(REQUEST, { optional: true });
  private readonly known = signal<Account | null>(null);
  private loading: Promise<void> | undefined;

  readonly account = this.known.asReadonly();
  readonly isSignedIn = computed(() => this.known() !== null);
  readonly isStaff = computed(() => isStaff(this.known()?.roles ?? []));

  constructor() {
    this.api.onSignedOut.subscribe(() => {
      this.known.set(null);
    });
  }

  ready(): Promise<void> {
    this.loading ??= this.load();
    return this.loading;
  }

  set(account: Account | null): void {
    this.known.set(account);
  }

  async signOut(): Promise<void> {
    await this.api.run('POST', '/auth/logout');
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
