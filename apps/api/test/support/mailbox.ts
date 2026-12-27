import { expect, inject } from 'vitest';

export const mailOn = () => ({
  SMTP_URL: inject('smtpUrl'),
  MAIL_FROM: 'Test Store <shop@example.test>',
});

interface ReceivedMail {
  readonly Subject: string;
  readonly From: { readonly Name: string; readonly Address: string };
  readonly Text: string;
  readonly HTML: string;
}

async function read<Body>(path: string): Promise<Body> {
  const response = await fetch(`${inject('mailpitUrl')}/api/v1/${path}`);
  if (!response.ok) throw new Error(`Mailpit answered ${response.status}`);
  return (await response.json()) as Body;
}

export async function mailsTo(address: string): Promise<ReceivedMail[]> {
  const query = encodeURIComponent(`to:"${address}"`);
  const { messages } = await read<{ messages: { ID: string }[] }>(`search?query=${query}`);
  return Promise.all(messages.toReversed().map(({ ID }) => read<ReceivedMail>(`message/${ID}`)));
}

export async function mailTo(address: string, count = 1): Promise<ReceivedMail> {
  await expect
    .poll(async () => (await mailsTo(address)).length, { timeout: 20_000, interval: 50 })
    .toBeGreaterThanOrEqual(count);
  const mail = (await mailsTo(address))[count - 1];
  if (!mail) throw new Error('The mail went away');
  return mail;
}

export function tokenIn(mail: ReceivedMail): string {
  const [, token] = /#token=([\w-]+)/.exec(mail.Text) ?? [];
  if (!token) throw new Error('The mail has no link');
  return token;
}

const codeIn = (mail: ReceivedMail): string | undefined => /^\d{6}$/m.exec(mail.Text)?.[0];

/** The first code, or a later one. Other mails may arrive between them. */
export async function codeTo(address: string, count = 1): Promise<string> {
  const codes = async () => (await mailsTo(address)).flatMap((mail) => codeIn(mail) ?? []);
  await expect
    .poll(async () => (await codes()).length, { timeout: 20_000, interval: 50 })
    .toBeGreaterThanOrEqual(count);
  const code = (await codes())[count - 1];
  if (code === undefined) throw new Error('The mail went away');
  return code;
}
