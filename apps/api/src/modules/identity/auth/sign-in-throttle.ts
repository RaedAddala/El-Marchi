import { Injectable } from '@nestjs/common';
import { normalizeIp } from '@nestjs/throttler';

const FREE_PER_ACCOUNT = 5;
const FREE_PER_ADDRESS = 20;

const FIRST_WAIT_MS = 30_000;
const LONGEST_WAIT_MS = 15 * 60_000;
const FORGET_AFTER_MS = 60 * 60_000;
/** Most counts kept, so that made-up names cannot fill the memory. */
const MAX_COUNTS = 100_000;

interface Count {
  failures: number;
  waitUntil: number;
  forgetAt: number;
}

class FailureCounts {
  private readonly counts = new Map<string, Count>();

  constructor(private readonly free: number) {}

  waitOf(name: string): number {
    return Math.max(0, (this.current(name)?.waitUntil ?? 0) - Date.now());
  }

  add(name: string): void {
    const now = Date.now();
    const count = this.current(name) ?? { failures: 0, waitUntil: 0, forgetAt: 0 };
    count.failures += 1;
    count.forgetAt = now + FORGET_AFTER_MS;
    const beyond = count.failures - this.free;
    if (beyond >= 0) {
      count.waitUntil = now + Math.min(FIRST_WAIT_MS * 2 ** beyond, LONGEST_WAIT_MS);
    }
    // Taken out and put back, so the map stays in the order of last use.
    this.counts.delete(name);
    this.counts.set(name, count);
    if (this.counts.size > MAX_COUNTS) this.dropOldest();
  }

  remove(name: string): void {
    const count = this.current(name);
    if (!count) return;
    count.failures -= 1;
    if (count.failures < this.free) count.waitUntil = 0;
  }

  clear(name: string): void {
    this.counts.delete(name);
  }

  private current(name: string): Count | undefined {
    const count = this.counts.get(name);
    if (!count || count.forgetAt > Date.now()) return count;
    this.counts.delete(name);
    return undefined;
  }

  private dropOldest(): void {
    const [oldest] = this.counts.keys();
    if (oldest !== undefined) this.counts.delete(oldest);
  }
}

export interface Attempt {
  succeeded(): void;
}

/** Counts live in this process: a second instance of the API would keep its own. */
@Injectable()
export class SignInThrottle {
  private readonly accounts = new FailureCounts(FREE_PER_ACCOUNT);
  private readonly addresses = new FailureCounts(FREE_PER_ADDRESS);

  /**
   * Counts at once: of a hundred guesses sent together, only the free ones are looked at. Where
   * the account is known from this address its wait does not hold, so nobody can keep the owner
   * out.
   */
  async start(
    email: string,
    address: string | null,
    isKnown: () => Promise<boolean>,
  ): Promise<Attempt | { readonly waitSeconds: number }> {
    // One connection has a whole /64 of IPv6 addresses, so those count as one.
    const from = address === null ? 'unknown' : normalizeIp(address);
    const known = this.accounts.waitOf(email) > 0 && (await isKnown());
    const wait = Math.max(this.addresses.waitOf(from), known ? 0 : this.accounts.waitOf(email));
    if (wait > 0) return { waitSeconds: Math.ceil(wait / 1000) };

    this.addresses.add(from);
    if (!known) this.accounts.add(email);
    return {
      succeeded: () => {
        this.addresses.remove(from);
        this.accounts.clear(email);
      },
    };
  }
}
