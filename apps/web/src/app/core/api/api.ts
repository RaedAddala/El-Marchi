import { HttpClient, httpResource, type HttpResourceRef } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CSRF_HEADER, CSRF_HEADER_VALUE, PROBLEM_CODES } from '@el-marchi/contracts';
import { LOCALE_HEADER } from '@el-marchi/i18n';
import { firstValueFrom, Subject } from 'rxjs';
import type * as z from 'zod';
import { Language } from '../i18n/language';
import { ApiProblem, problemOf } from './problem';
import { StepUp } from './step-up';

const API_ROOT = '/api/v1';

type ApiPath = `/${string}`;

export type Query = Readonly<Record<string, string | number | boolean | undefined>>;

function present(query: Query = {}): Record<string, string | number | boolean> {
  const entries = Object.entries(query).filter(([, value]) => value !== undefined);
  return Object.fromEntries(entries) as Record<string, string | number | boolean>;
}

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);
  private readonly language = inject(Language);
  private readonly stepUp = inject(StepUp);
  private readonly signedOut = new Subject<void>();
  readonly onSignedOut = this.signedOut.asObservable();

  async get<Schema extends z.ZodType>(
    path: ApiPath,
    schema: Schema,
    query?: Query,
  ): Promise<z.output<Schema>> {
    return schema.parse(await this.request('GET', path, { params: query }));
  }

  async send<Schema extends z.ZodType>(
    method: 'POST' | 'PATCH' | 'DELETE',
    path: ApiPath,
    body: object | null,
    schema: Schema,
  ): Promise<z.output<Schema>> {
    return schema.parse(await this.change(method, path, body));
  }

  async run(
    method: 'POST' | 'PATCH' | 'DELETE',
    path: ApiPath,
    body: object | null = null,
  ): Promise<void> {
    await this.change(method, path, body);
  }

  private async change(method: string, path: ApiPath, body: object | null): Promise<unknown> {
    const options = { body, headers: { [CSRF_HEADER]: CSRF_HEADER_VALUE } };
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
    });
    try {
      return await firstValueFrom(answer);
    } catch (error) {
      const problem = problemOf(error);
      if (problem.code === PROBLEM_CODES.unauthenticated) this.signedOut.next();
      throw problem;
    }
  }
}

export function apiResource<Schema extends z.ZodType>(
  schema: Schema,
  request: () => { readonly path: ApiPath; readonly query?: Query } | undefined,
): HttpResourceRef<z.output<Schema> | undefined> {
  const language = inject(Language);
  return httpResource(
    () => {
      const wanted = request();
      return (
        wanted && {
          url: API_ROOT + wanted.path,
          params: present(wanted.query),
          headers: { [LOCALE_HEADER]: language.code() },
        }
      );
    },
    { parse: (body) => schema.parse(body) },
  );
}
