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
import { ProblemTexts } from '../i18n/problem-texts';
import { Memory } from './memory';
import { ApiProblem, problemOf } from './problem';
import { StepUp } from './step-up';

const API_ROOT = '/api/v1';
const LONGEST_WAIT_MS = 15_000;
const LONGEST_UPLOAD_MS = 120_000;

type ApiPath = `/${string}`;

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
  readonly refusals = this.refused.asReadonly();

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
  readonly problem: Signal<ApiProblem | undefined>;
  readonly problemText: Signal<string>;
  readonly isLoading: Signal<boolean>;
  reload(): void;
}

interface Wanted {
  readonly path: ApiPath;
  readonly query?: Query;
  /** `no-cache` for whoever has just changed it. */
  readonly cache?: RequestCache;
}

interface Keeping {
  /** The old value stays while this gives the same; by default, the path. */
  readonly sameWhile?: () => unknown;
  readonly isRemembered?: boolean;
}

export function apiResource<Schema extends z.core.$ZodType>(
  schema: Schema,
  request: () => Wanted | undefined,
  { sameWhile = () => request()?.path, isRemembered = false }: Keeping = {},
): ApiData<z.output<Schema>> {
  type Value = z.output<Schema>;
  const language = inject(Language);
  const memory = inject(Memory);
  const api = inject(Api);
  const texts = inject(ProblemTexts);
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
  const problem = computed(() => {
    const error = live.error();
    return error && problemOf(error);
  });
  effect(() => {
    const known = problem();
    if (known) {
      untracked(() => {
        api.notice(known);
      });
    }
  });
  const key = computed(() => (isRemembered ? JSON.stringify([language.code(), request()]) : ''));
  const known = computed(() => {
    // Reading the value of a failed request throws.
    if (!live.hasValue()) return live.error() ? undefined : (memory.find(key()) as Value);
    const value = live.value() as Value;
    if (isRemembered) memory.keep(key(), value);
    return value;
  });
  const value = linkedSignal<{ now: Value | undefined; subject: unknown }, Value | undefined>({
    source: () => ({ now: known(), subject: sameWhile() }),
    computation: ({ now, subject }, before) =>
      now ?? (before?.source.subject === subject ? before?.value : undefined),
  });
  return {
    value: value.asReadonly(),
    problem,
    problemText: computed(() => {
      const known = problem();
      return known ? texts.of(known) : '';
    }),
    isLoading: computed(() => live.isLoading() && known() === undefined),
    reload: () => {
      live.reload();
    },
  };
}
