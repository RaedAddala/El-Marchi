import { Component, computed, inject, input } from '@angular/core';
import { translateSignal, TranslocoService } from '@jsverse/transloco';

/** In this order: most browsers also claim to be the ones after them. */
const BROWSERS = [
  [/\bEdg(?:e|A|iOS)?\//, 'Edge'],
  [/\bOPR\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\b(?:Chrome|CriOS)\//, 'Chrome'],
  [/\bSafari\//, 'Safari'],
] as const;

const SYSTEMS = [
  [/\biPhone\b/, 'iPhone'],
  [/\biPad\b/, 'iPad'],
  [/\bAndroid\b/, 'Android'],
  [/\bWindows\b/, 'Windows'],
  [/\bMac OS X\b/, 'macOS'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bLinux\b/, 'Linux'],
] as const;

function deviceFrom(userAgent: string | null): { browser: string; system: string } | undefined {
  const text = userAgent ?? '';
  const browser = BROWSERS.find(([pattern]) => pattern.test(text))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(text))?.[1];
  return browser && system ? { browser, system } : undefined;
}

@Component({ selector: 'app-device-name', template: '{{ text() }}' })
export class DeviceName {
  readonly userAgent = input.required<string | null>();
  private readonly texts = inject(TranslocoService);
  private readonly unknown = translateSignal('devices.unknown');

  readonly text = computed(() => {
    const unknown = this.unknown();
    const device = deviceFrom(this.userAgent());
    return device ? this.texts.translate('devices.name', { ...device }) : unknown;
  });
}
