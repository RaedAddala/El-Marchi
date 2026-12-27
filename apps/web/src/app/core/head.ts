import {
  DOCUMENT,
  effect,
  inject,
  Service,
  REQUEST,
  REQUEST_CONTEXT,
  RESPONSE_INIT,
} from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { translateSignal } from '@jsverse/transloco';
import { Language } from './i18n/language';
import { StoreConfigStore } from './store-config';
import type { VisitContext } from './visit-context';

interface PageHead {
  readonly title: string;
  readonly description?: string;
  readonly image?: string | undefined;
  readonly isPublic?: boolean;
  readonly query?: Readonly<Record<string, string | number>>;
  readonly data?: object;
}

@Service()
export class Head {
  private readonly document = inject(DOCUMENT);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly router = inject(Router);
  private readonly language = inject(Language);
  private readonly config = inject(StoreConfigStore);
  private readonly context = inject(REQUEST_CONTEXT, { optional: true }) as VisitContext | null;
  private readonly request = inject(REQUEST, { optional: true });
  private readonly response = inject(RESPONSE_INIT, { optional: true });

  /** Call it where `inject` works. */
  setTitle(key: string, page: Omit<PageHead, 'title'> = {}): void {
    const title = translateSignal(key);
    effect(() => {
      this.set({ title: title(), ...page });
    });
  }

  set(page: PageHead): void {
    const { name, country, locales, defaultLocale } = this.config.value();
    const title = page.title === name ? name : `${page.title} · ${name}`;
    this.title.setTitle(title);
    this.setMeta('name', 'description', page.description);
    this.setMeta('name', 'robots', page.isPublic === false ? 'noindex' : undefined);
    this.setMeta('property', 'og:title', page.title);
    this.setMeta('property', 'og:description', page.description);
    this.setMeta('property', 'og:site_name', name);
    this.setMeta('property', 'og:type', 'website');
    this.setMeta('property', 'og:locale', `${this.language.code()}_${country}`);
    this.setMeta('name', 'twitter:card', page.image ? 'summary_large_image' : 'summary');
    this.setMeta('property', 'og:image', page.image && this.absolute(page.image));

    for (const old of this.document.head.querySelectorAll('[data-page]')) old.remove();
    if (page.isPublic === false) return;
    const address = (code: string): string => this.addressIn(code, page.query);
    this.setMeta('property', 'og:url', address(this.language.code()));
    this.addLink({ rel: 'canonical', href: address(this.language.code()) });
    for (const code of locales)
      this.addLink({ rel: 'alternate', hreflang: code, href: address(code) });
    this.addLink({ rel: 'alternate', hreflang: 'x-default', href: address(defaultLocale) });
    if (page.data) this.addData(page.data);
  }

  setStatus(status: number): void {
    // An address without a language is answered with a redirect, which has a status of its own.
    const [, first] = new URL(this.request?.url ?? this.absolute('/')).pathname.split('/');
    if (this.response && first === this.language.code()) this.response.status = status;
  }

  absolute(path: string): string {
    const origin = this.context?.publicOrigin ?? this.document.location.origin;
    return new URL(path, origin).href;
  }

  private addressIn(code: string, query: PageHead['query'] = {}): string {
    const [path = ''] = this.router.url.split(/[?#]/);
    const parameters = new URLSearchParams(
      Object.entries(query).map(([key, value]) => [key, String(value)]),
    ).toString();
    const rest = path.split('/').slice(2);
    return this.absolute(['', code, ...rest].join('/') + (parameters && `?${parameters}`));
  }

  private setMeta(kind: 'name' | 'property', key: string, content: string | undefined): void {
    if (content) this.meta.updateTag({ [kind]: key, content });
    else this.meta.removeTag(`${kind}="${key}"`);
  }

  private addLink(attributes: Record<string, string>): void {
    const link = this.document.createElement('link');
    for (const [name, value] of Object.entries(attributes)) link.setAttribute(name, value);
    this.append(link);
  }

  private addData(data: object): void {
    const script = this.document.createElement('script');
    script.setAttribute('type', 'application/ld+json');
    // `<` could end the script early: a product's name is written by its seller.
    script.textContent = JSON.stringify(data).replaceAll('<', String.raw`\u003c`);
    this.append(script);
  }

  private append(element: HTMLElement): void {
    // Not `dataset`: the document of the server does not have it.
    element.setAttribute('data-page', '');
    // Not `append`, for the same reason.
    this.document.head.appendChild(element);
  }
}
