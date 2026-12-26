import type * as z from 'zod';

/** What a setting can hold: any JSON value except null. */
export type SettingValue = string | number | boolean | object;

/** A runtime setting: where it is stored, what values it takes, and its value until someone changes it. */
export interface Setting<Value> {
  readonly key: string;
  readonly schema: z.ZodType<Value>;
  readonly defaultValue: Value;
}

/**
 * Declares a runtime setting. The module that owns a setting declares it and
 * names the key after itself, for example `identity.two_factor`.
 */
export function defineSetting<Value extends SettingValue>(
  key: string,
  schema: z.ZodType<Value>,
  defaultValue: NoInfer<Value>,
): Setting<Value> {
  return { key, schema, defaultValue };
}
