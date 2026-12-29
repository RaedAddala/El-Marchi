import { problemSchema } from '@el-marchi/contracts';

export const codeOf = (response: { readonly body: unknown }): string =>
  problemSchema.parse(response.body).code;

export const refusal = (response: { readonly status: number; readonly body: unknown }) => [
  response.status,
  codeOf(response),
];
