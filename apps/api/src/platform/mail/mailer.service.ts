import { Injectable, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { InjectConfig, type Config } from '../config/config.js';
import { toHtml, toText, type MailContent, type MailRow } from './mail-layout.js';
import { format, loadMailTexts, type MailTemplate, type MailTexts } from './mail-texts.js';

interface Money {
  readonly amount: number;
  readonly currency: string;
}

interface Receipt {
  readonly parcels: readonly {
    readonly shop: string;
    readonly items: readonly {
      readonly name: string;
      readonly quantity: number;
      readonly total: Money;
    }[];
    readonly shipping: Money;
  }[];
  readonly total: Money;
  readonly tax: Money | null;
}

export interface Mail {
  readonly to: string;
  readonly locale: string;
  readonly template: MailTemplate;
  readonly name: string;
  readonly values?: Readonly<Record<string, string | number>>;
  readonly path?: string;
  readonly code?: string;
  /** Shown as it is, after the text. */
  readonly note?: string;
  readonly receipt?: Receipt;
  readonly occasion?: {
    readonly at: Date;
    readonly address: string | null;
    readonly userAgent: string | null;
  };
}

const SMTP_TIMEOUT_MS = 15_000;

@Injectable()
export class Mailer implements OnModuleInit, OnApplicationShutdown {
  private readonly transport: Transporter | undefined;
  private readonly texts = new Map<string, MailTexts>();

  constructor(@InjectConfig() private readonly config: Config) {
    this.transport =
      config.mail &&
      // eslint-disable-next-line sonarjs/no-clear-text-protocols -- encrypted whenever the server offers it; .env.example says how to insist
      createTransport({
        url: config.mail.smtpUrl,
        pool: true,
        maxConnections: 2,
        connectionTimeout: SMTP_TIMEOUT_MS,
        greetingTimeout: SMTP_TIMEOUT_MS,
        socketTimeout: SMTP_TIMEOUT_MS,
        // Nothing in a mail may make the server read a file or an address.
        disableFileAccess: true,
        disableUrlAccess: true,
      });
  }

  get isEnabled(): boolean {
    return this.transport !== undefined;
  }

  async onModuleInit(): Promise<void> {
    if (!this.transport) return;
    for (const locale of this.config.store.locales) {
      // eslint-disable-next-line no-await-in-loop -- a handful of small files, once
      this.texts.set(locale, await loadMailTexts(locale));
    }
  }

  async send(mail: Mail): Promise<void> {
    if (!this.transport || !this.config.mail) throw new Error('The store has no mail server');
    const content = this.write(mail);
    try {
      await this.transport.sendMail({
        from: this.config.mail.from,
        to: { name: mail.name, address: mail.to },
        subject: content.subject,
        text: toText(content),
        html: toHtml(content),
        headers: { 'Auto-Submitted': 'auto-generated' },
      });
    } catch (error) {
      // The server's own words may quote the address, and this ends up in the log.
      const { code, responseCode } = error as { code?: string; responseCode?: number };
      // eslint-disable-next-line preserve-caught-error -- its message and its fields are what must not be passed on
      throw new Error(`The mail server did not take a mail (${responseCode ?? code ?? 'unknown'})`);
    }
  }

  private write(mail: Mail): MailContent {
    const { store, publicOrigin } = this.config;
    const locale = this.texts.has(mail.locale) ? mail.locale : store.defaultLocale;
    const texts = this.texts.get(locale);
    if (!texts) throw new Error(`No mail texts for ${locale}`);

    const values = { ...mail.values, name: mail.name, store: store.name };
    const say = (message: string, more: Readonly<Record<string, string | number>> = {}): string =>
      format(message, locale, { ...values, ...more });
    const { subject, body, action } = texts[mail.template];
    const { occasion } = mail;
    return {
      locale,
      storeName: store.name,
      subject: say(subject),
      paragraphs: [
        say(texts.common.greeting),
        say(body),
        ...(occasion
          ? [
              say(texts.common.details, {
                time: new Intl.DateTimeFormat(locale, {
                  dateStyle: 'long',
                  timeStyle: 'long',
                  timeZone: store.timeZone,
                }).format(occasion.at),
                address: occasion.address ?? '–',
                browser: occasion.userAgent ?? '–',
              }),
              say(texts.common.advice),
            ]
          : []),
        ...(mail.note === undefined ? [] : [mail.note]),
      ],
      ...(mail.receipt && { rows: this.rowsOf(mail.receipt, locale, texts, say) }),
      ...(mail.path !== undefined &&
        action !== undefined && {
          action: {
            label: say(action),
            url: `${publicOrigin}/${locale}${mail.path}`,
            hint: say(texts.common.link_hint),
          },
        }),
      ...(mail.code !== undefined && { code: mail.code }),
      footer: say(texts.common.sender),
    };
  }

  private rowsOf(
    { parcels, total, tax }: Receipt,
    locale: string,
    { common }: MailTexts,
    say: (message: string, more?: Readonly<Record<string, string | number>>) => string,
  ): MailRow[] {
    const money = ({ amount, currency }: Money): string => {
      // With the country, as on the pages: Arabic has other digits in Tunisia than in Egypt.
      const tag = `${locale}-${this.config.store.country}`;
      const format = new Intl.NumberFormat(tag, { style: 'currency', currency });
      return format.format(amount / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
    };
    return [
      ...parcels.flatMap(({ shop, items, shipping }) => [
        ...items.map(({ name, quantity, total: sum }) => ({
          label: `${quantity} × ${name}`,
          value: money(sum),
        })),
        { label: say(common.delivery, { shop }), value: money(shipping) },
      ]),
      { label: common.total, value: money(total), isSum: true },
      ...(tax ? [{ label: common.tax, value: money(tax) }] : []),
    ];
  }

  onApplicationShutdown(): void {
    this.transport?.close();
  }
}
