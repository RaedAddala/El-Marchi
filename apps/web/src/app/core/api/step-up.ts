import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class StepUp {
  private readonly asked = signal(false);
  readonly isAsked = this.asked.asReadonly();
  private settle: ((isConfirmed: boolean) => void)[] = [];

  ask(): Promise<boolean> {
    this.asked.set(true);
    return new Promise((resolve) => this.settle.push(resolve));
  }

  finish(isConfirmed: boolean): void {
    this.asked.set(false);
    const waiting = this.settle;
    this.settle = [];
    for (const resolve of waiting) resolve(isConfirmed);
  }
}
