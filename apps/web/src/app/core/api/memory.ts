import { Service } from '@angular/core';

const MOST = 30;
const A_MINUTE = 60_000;

/** The last answers, in this page only. */
@Service()
export class Memory {
  private readonly answers = new Map<string, { readonly value: unknown; readonly until: number }>();

  find(key: string): unknown {
    const answer = this.answers.get(key);
    return answer && answer.until > Date.now() ? answer.value : undefined;
  }

  keep(key: string, value: unknown): void {
    this.answers.delete(key);
    this.answers.set(key, { value, until: Date.now() + A_MINUTE });
    const [oldest] = this.answers.keys();
    if (this.answers.size > MOST && oldest !== undefined) this.answers.delete(oldest);
  }
}
