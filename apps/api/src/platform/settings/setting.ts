import type * as z from 'zod';

type SettingValue = string | number | boolean | object;

export interface Setting<Value> {
  readonly key: string;
  readonly schema: z.core.$ZodType<Value>;
  readonly defaultValue: Value;
}

export function defineSetting<Value extends SettingValue>(
  key: string,
  schema: z.core.$ZodType<Value>,
  defaultValue: NoInfer<Value>,
): Setting<Value> {
  return { key, schema, defaultValue };
}
