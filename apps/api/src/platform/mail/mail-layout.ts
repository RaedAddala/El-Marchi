import { findLocale } from '@el-marchi/i18n';

export interface MailRow {
  readonly label: string;
  readonly value: string;
  readonly isSum?: boolean;
}

export interface MailContent {
  readonly locale: string;
  readonly storeName: string;
  readonly subject: string;
  readonly paragraphs: readonly string[];
  readonly action?: { readonly label: string; readonly url: string; readonly hint: string };
  readonly code?: string;
  readonly rows?: readonly MailRow[];
  readonly footer: string;
}

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const escape = (text: string): string => text.replace(/[&<>"']/g, (sign) => ESCAPES[sign] ?? sign);

export function toText(mail: MailContent): string {
  return [
    ...mail.paragraphs,
    ...(mail.rows ? [mail.rows.map(({ label, value }) => `${label}: ${value}`).join('\n')] : []),
    ...(mail.code === undefined ? [] : [mail.code]),
    ...(mail.action ? [`${mail.action.label}:\n${mail.action.url}`] : []),
    `-- \n${mail.footer}`,
  ].join('\n\n');
}

const CELL = 'padding:9px 0;border-top:1px solid #D5DEEA;vertical-align:top';

const tableOf = (rows: readonly MailRow[]): string =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 18px;font-size:16px;line-height:1.5">${rows
    .map(({ label, value, isSum }) => {
      const style = `${CELL}${isSum ? ';font-weight:600' : ''}`;
      return `<tr><td style="${style}">${escape(label)}</td><td align="end" style="${style};padding-inline-start:16px;white-space:nowrap;text-align:end"><bdi>${escape(value)}</bdi></td></tr>`;
    })
    .join('')}</table>`;

/**
 * A table and inline styles, because that is what mail programs agree on. Nothing is loaded
 * from anywhere, so opening it tells nobody.
 */
export function toHtml(mail: MailContent): string {
  const dir = findLocale(mail.locale)?.dir ?? 'ltr';
  const paragraph = (content: string, style = ''): string =>
    `<p style="margin:0 0 18px;font-size:16px;line-height:1.6;${style}">${content}</p>`;
  const lines = (content: string): string => escape(content).replaceAll('\n', '<br>');

  const body = [
    ...mail.paragraphs.map((content) => paragraph(lines(content))),
    ...(mail.rows ? [tableOf(mail.rows)] : []),
    ...(mail.code === undefined
      ? []
      : [
          paragraph(
            `<span dir="ltr" style="font-size:34px;font-weight:600;letter-spacing:8px">${escape(mail.code)}</span>`,
          ),
        ]),
    ...(mail.action
      ? [
          `<p style="margin:26px 0"><a href="${escape(mail.action.url)}" style="display:inline-block;padding:14px 26px;border-radius:6px;background:#1B4B91;color:#FFFFFF;font-size:16px;font-weight:600;text-decoration:none">${escape(mail.action.label)}</a></p>`,
          paragraph(
            `${lines(mail.action.hint)}<br><a dir="ltr" href="${escape(mail.action.url)}" style="color:#1B4B91;word-break:break-all">${escape(mail.action.url)}</a>`,
            'font-size:14px;color:#53607A;',
          ),
        ]
      : []),
  ].join('\n');

  return `<!doctype html>
<html lang="${mail.locale}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(mail.subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#E4ECF5">
<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;margin:0 auto;font-family:'IBM Plex Sans Arabic','Segoe UI',Tahoma,Arial,sans-serif;color:#17233F">
<tr><td style="padding:22px 32px;background:#1B4B91;color:#FFFFFF;font-size:22px;font-weight:600;border-radius:6px 6px 0 0">${escape(mail.storeName)}</td></tr>
<tr><td style="padding:32px 32px 14px;background:#FFFFFF">
<h1 style="margin:0 0 20px;font-size:24px;line-height:1.35;font-weight:600">${escape(mail.subject)}</h1>
${body}
</td></tr>
<tr><td style="padding:16px 32px 24px;background:#FFFFFF;border-radius:0 0 6px 6px;font-size:14px;line-height:1.5;color:#53607A">${lines(mail.footer)}</td></tr>
</table>
</body>
</html>`;
}
