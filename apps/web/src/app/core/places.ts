import { computed, Service } from '@angular/core';
import { placesSchema } from '@el-marchi/contracts';
import { apiResource } from './api/api';

/** The regions of the country, and the towns that shops send from. */
@Service()
export class Places {
  private readonly places = apiResource(placesSchema, () => ({ path: '/places' }), {
    sameWhile: () => true,
  });

  readonly regions = computed(() => this.places.value()?.regions ?? []);

  regionName(code: string | null): string {
    return this.regions().find((region) => region.code === code)?.name ?? '';
  }

  citiesOf(region: string): string[] {
    const cities = this.places.value()?.cities ?? [];
    return cities.filter((city) => (city.region ?? '') === region).map(({ name }) => name);
  }
}
