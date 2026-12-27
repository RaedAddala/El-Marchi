import {
  Component,
  computed,
  debounced,
  ElementRef,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  MAX_SEARCH_LENGTH,
  MIN_SUGGESTION_LENGTH,
  type ProductImage,
  suggestionsSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../core/api/api';
import { Categories } from '../core/categories';
import { Language } from '../core/i18n/language';
import { Icon, type IconName } from '../ui/icon';
import { Picture } from '../ui/picture';

/** Long enough that a word typed in one go is one question. */
const PAUSE_MS = 250;

interface Entry {
  readonly id: string;
  readonly name: string;
  readonly link: string[];
  readonly icon: IconName;
  readonly image?: ProductImage | null;
}

@Component({
  selector: 'app-search-box',
  imports: [Icon, Picture, RouterLink, TranslocoPipe],
  templateUrl: './search-box.html',
  host: { class: 'relative block', '(focusout)': 'lose($event)' },
})
export class SearchBox {
  protected readonly language = inject(Language);
  private readonly categories = inject(Categories);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The page of results says what was searched for, also after a reload. */
  protected readonly text = linkedSignal((): string => {
    const words: unknown = this.router.lastSuccessfulNavigation()?.finalUrl?.queryParams['q'];
    return typeof words === 'string' ? words.slice(0, MAX_SEARCH_LENGTH) : '';
  });
  private readonly isTyping = signal(false);
  private readonly words = computed(() => this.text().trim());
  private readonly isEnough = computed(
    () => this.isTyping() && this.words().length >= MIN_SUGGESTION_LENGTH,
  );
  private readonly settled = debounced(this.words, PAUSE_MS);
  private readonly asked = computed(() => {
    const q = this.settled.hasValue() ? this.settled.value() : '';
    return this.isEnough() && q.length >= MIN_SUGGESTION_LENGTH ? q : undefined;
  });
  private readonly suggestions = apiResource(
    suggestionsSchema,
    () => {
      const q = this.asked();
      return q === undefined ? undefined : { path: '/search/suggestions', query: { q } };
    },
    { sameWhile: () => this.isEnough() },
  );

  protected readonly found = this.suggestions.value;
  protected readonly isShown = computed(() => this.isEnough() && this.found() !== undefined);
  protected readonly entries = computed((): Entry[] => {
    const { products = [], categories = [] } = this.found() ?? {};
    const isEmpty = products.length + categories.length === 0;
    const home = this.language.home();
    const departments = isEmpty ? this.categories.departments() : categories;
    return [
      ...departments.map(({ slug, name }) => ({
        id: `category-${slug}`,
        name,
        link: [...home, 'categories', slug],
        icon: 'filter' as const,
      })),
      ...products.map(({ slug, name, image }) => ({
        id: `product-${slug}`,
        name,
        link: [...home, 'products', slug],
        icon: 'search' as const,
        image,
      })),
    ];
  });
  /** By the arrow keys. It stays chosen for as long as it is among the entries. */
  protected readonly chosen = linkedSignal<Entry[], Entry | undefined>({
    source: this.entries,
    computation: (entries, before) => {
      const chosen = before?.value;
      return entries.find(({ id }) => id === chosen?.id);
    },
  });

  constructor() {
    // The page of the server can be typed into before the scripts are there.
    const typed = this.host.querySelector('input')?.value;
    if (typed) this.text.set(typed);
  }

  protected idOf({ id }: Entry): string {
    return `suggestion-${id}`;
  }

  protected type(text: string): void {
    this.isTyping.set(true);
    this.text.set(text);
  }

  protected move(event: KeyboardEvent): void {
    // The keys are the input method's while it puts a word together.
    if (event.isComposing || !this.isShown()) return;
    const chosen = this.chosen();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const entries = this.entries();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const from = chosen ? entries.indexOf(chosen) : Math.min(0, -step);
      this.chosen.set(entries.at((from + step) % entries.length));
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.leave();
    } else if (event.key === 'Enter' && chosen) {
      event.preventDefault();
      this.leave();
      void this.router.navigate(chosen.link);
    }
  }

  protected leave(): void {
    this.isTyping.set(false);
  }

  protected lose({ relatedTarget }: FocusEvent): void {
    if (!(relatedTarget instanceof Node && this.host.contains(relatedTarget))) this.leave();
  }

  protected async search(event: Event): Promise<void> {
    event.preventDefault();
    this.leave();
    const q = this.words();
    await this.router.navigate([...this.language.home(), 'products'], {
      queryParams: q === '' ? {} : { q },
    });
  }
}
