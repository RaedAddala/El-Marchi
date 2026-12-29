import { linkedSignal, type Signal, type WritableSignal } from '@angular/core';

type Fields = Readonly<Record<string, unknown>>;

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null;

/** Three-way merge. Where both changed a field, what was typed stays and the field is named. */
export function rebase<Draft>(
  base: Draft,
  typed: Draft,
  saved: Draft,
  path: readonly string[] = [],
): { readonly draft: Draft; readonly clashes: readonly (readonly string[])[] } {
  if (isFields(base) && isFields(typed) && isFields(saved)) {
    const parts = Object.keys(typed).map(
      (key) => [key, rebase(base[key], typed[key], saved[key], [...path, key])] as const,
    );
    const draft = Array.isArray(typed)
      ? parts.map(([, part]) => part.draft)
      : Object.fromEntries(parts.map(([key, part]) => [key, part.draft]));
    return { draft: draft as Draft, clashes: parts.flatMap(([, part]) => part.clashes) };
  }
  if (typed === base) return { draft: saved, clashes: [] };
  return { draft: typed, clashes: saved === base || saved === typed ? [] : [path] };
}

export function draftOn<Row extends { readonly id: string }, Draft>(
  saved: Signal<Row | undefined>,
  draftOf: (row: Row | undefined) => Draft,
): WritableSignal<Draft> {
  return linkedSignal<Row | undefined, Draft>({
    source: saved,
    computation: (row, before) => {
      const [base, next] = [before?.source, draftOf(row)];
      return before && base?.id === row?.id
        ? rebase(draftOf(base), before.value, next).draft
        : next;
    },
  });
}
