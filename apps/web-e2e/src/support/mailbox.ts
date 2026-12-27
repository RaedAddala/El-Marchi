import { type APIRequestContext, expect } from '@playwright/test';

const MAILPIT = 'http://localhost:8025/api/v1';

interface Found {
  /** The newest 50. */
  readonly messages: readonly { readonly ID: string }[];
  readonly messages_count: number;
}

export async function mailTo(
  request: APIRequestContext,
  address: string,
  count = 1,
): Promise<string> {
  let newest: string | undefined;
  await expect
    .poll(
      async () => {
        const response = await request.get(`${MAILPIT}/search`, {
          params: { query: `to:"${address}"` },
        });
        const { messages, messages_count: found } = (await response.json()) as Found;
        newest = messages[0]?.ID;
        return found;
      },
      { message: `mails to ${address}`, timeout: 20_000 },
    )
    .toBeGreaterThanOrEqual(count);
  const message = await request.get(`${MAILPIT}/message/${newest ?? ''}`);
  return ((await message.json()) as { Text: string }).Text;
}

export function linkIn(mail: string): string {
  const link = /https?:\/\/\S+#token=\S+/.exec(mail)?.[0];
  if (link === undefined) throw new Error(`No link in: ${mail}`);
  return link;
}

export function codeIn(mail: string): string {
  const code = /\b\d{6}\b/.exec(mail)?.[0];
  if (code === undefined) throw new Error(`No code in: ${mail}`);
  return code;
}
