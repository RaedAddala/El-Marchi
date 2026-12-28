import { Component, computed, inject, input } from '@angular/core';
import { translateSignal, TranslocoService } from '@jsverse/transloco';
import { deviceFrom } from './device';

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
