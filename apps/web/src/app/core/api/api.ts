import { HttpClient, httpResource } from '@angular/common/http';
import {
  computed,
  effect,
  inject,
  linkedSignal,
  Service,
  signal,
  type Signal,
  untracked,
} from '@angular/core';
import { CSRF_HEADER, CSRF_HEADER_VALUE, PROBLEM_CODES } from '@el-marchi/contracts';
import { LOCALE_HEADER } from '@el-marchi/i18n';
import { firstValueFrom } from 'rxjs';
import * as z from 'zod/mini';
import { Language } from '../i18n/language';
import { Memory } from './memory';
import { ApiProblem, problemOf } from './problem';
import { StepUp } from './step-up';

const API_ROOT = '/api/v1';
const LONGEST_WAIT_MS = 15_000;
const LONGEST_UPLOAD_MS = 120_000;

type ApiPath = `/${string}`;

/** Refused with 412 when somebody else has changed it since this version. */
export const ifStill = (version: number): Record<string, string> => ({
  'If-Match': `"${version}"`,
});

export type Query = Readonly<Record<string, string | number | boolean | undefined>>;

function present(query: Query = {}): Record<string, string | number | boolean> {
  const entries = Object.entries(query).filter(([, value]) => value !== undefined);
  return Object.fromEntries(entries) as Record<string, string | number | boolean>;
}

@Service()
export class Api {
  private readonly http = inject(HttpClient);
  private readonly language = inject(Language);
  private readonly stepUp = inject(StepUp);
  private readonly refused = signal(0);
  /** Goes up each time the API says that nobody is signed in. */
  readonly refusals = this.refused.asReadonly();

  /** For every answer that failed, whoever asked. */
  notice(problem: ApiProblem): void {
    if (problem.code === PROBLEM_CODES.unauthenticated) this.refused.update((times) => times + 1);
  }

  async get<Schema extends z.core.$ZodType>(
    path: ApiPath,
    schema: Schema,
    query?: Query,
  ): Promise<z.output<Schema>> {
    return z.parse(schema, await this.request('GET', path, { params: query }));
  }

  async send<Schema extends z.core.$ZodType>(
    method: 'POST' | 'PATCH' | 'DELETE',
    path: ApiPath,
    body: object | null,
    schema: Schema,
    headers: Readonly<Record<string, string>> = {},
  ): Promise<z.output<Schema>> {
    return z.parse(schema, await this.change(method, path, body, headers));
  }

  async run(
    method: 'POST' | 'PATCH' | 'DELETE',
    path: ApiPath,
    body: object | null = null,
    headers: Readonly<Record<string, string>> = {},
  ): Promise<void> {
    await this.change(method, path, body, headers);
  }

  private async change(
    method: string,
    path: ApiPath,
    body: object | null,
    headers: Readonly<Record<string, string>> = {},
  ): Promise<unknown> {
    const options = { body, headers: { ...headers, [CSRF_HEADER]: CSRF_HEADER_VALUE } };
    try {
      return await this.request(method, path, options);
    } catch (error) {
      if (!(error instanceof ApiProblem) || error.code !== PROBLEM_CODES.recentAuthRequired) {
        throw error;
      }
      if (!(await this.stepUp.ask())) throw error;
      return this.request(method, path, options);
    }
  }

  private async request(
    method: string,
    path: ApiPath,
    options: { body?: object | null; headers?: Record<string, string>; params?: Query | undefined },
  ): Promise<unknown> {
    const { body = null, params } = options;
    const headers = { ...options.headers, [LOCALE_HEADER]: this.language.code() };
    const answer = this.http.request(method, API_ROOT + path, {
      body,
      headers,
      params: present(params),
      timeout: body instanceof FormData ? LONGEST_UPLOAD_MS : LONGEST_WAIT_MS,
    });
    try {
      return await firstValueFrom(answer);
    } catch (error) {
      const problem = problemOf(error);
      this.notice(problem);
      throw problem;
    }
  }
}

export interface ApiData<Value> {
  readonly value: Signal<Value | undefined>;
  readonly error: Signal<Error | undefined>;
  readonly isLoading: Signal<boolean>;
  reload(): void;
}

interface Wanted {
  readonly path: ApiPath;
  readonly query?: Query;
  /** `no-cache` for whoever has just changed what shoppers may see a minute late. */
  readonly cache?: RequestCache;
}

interface Keeping {
  /** What is shown stays until the next answer, for as long as this gives the same. */
  readonly sameWhile?: () => unknown;
  /** Coming back within a minute shows the last answer at once, while a new one is fetched. */
  readonly isRemembered?: boolean;
}

export function apiResource<Schema extends z.core.$ZodType>(
  schema: Schema,
  request: () => Wanted | undefined,
  { sameWhile, isRemembered = false }: Keeping = {},
): ApiData<z.output<Schema>> {
  type Value = z.output<Schema>;
  const language = inject(Language);
  const memory = inject(Memory);
  const api = inject(Api);
  const live = httpResource(
    () => {
      const wanted = request();
      return (
        wanted && {
          url: API_ROOT + wanted.path,
          params: present(wanted.query),
          headers: { [LOCALE_HEADER]: language.code() },
          timeout: LONGEST_WAIT_MS,
          ...(wanted.cache && { cache: wanted.cache }),
        }
      );
    },
    { parse: (body) => z.parse(schema, body) },
  );
  effect(() => {
    const error = live.error();
    if (error) {
      untracked(() => {
        api.notice(problemOf(error));
      });
    }
  });
  const key = computed(() => (isRemembered ? JSON.stringify([language.code(), request()]) : ''));
  const known = computed(() => {
    // Reading the value of a request that failed would throw.
    if (!live.hasValue()) return live.error() ? undefined : (memory.find(key()) as Value);
    const value = live.value() as Value;
    if (isRemembered) memory.keep(key(), value);
    return value;
  });
  const value = linkedSignal<{ now: Value | undefined; subject: unknown }, Value | undefined>({
    source: () => ({ now: known(), subject: sameWhile?.() }),
    computation: ({ now, subject }, before) =>
      now ?? (sameWhile && before?.source.subject === subject ? before?.value : undefined),
  });
  return {
    value: value.asReadonly(),
    error: live.error,
    isLoading: computed(() => live.isLoading() && known() === undefined),
    reload: () => {
      live.reload();
    },
  };
}
