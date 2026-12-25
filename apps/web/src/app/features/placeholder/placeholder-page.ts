import { httpResource } from '@angular/common/http';
import { Component } from '@angular/core';
import { healthSchema } from '@el-marchi/contracts';

/**
 * Stands in for the storefront until it is built. It proves the chain works:
 * rendered on the server, with data fetched from the API on the same origin.
 */
@Component({
  selector: 'app-placeholder-page',
  templateUrl: './placeholder-page.html',
})
export class PlaceholderPage {
  protected readonly health = httpResource(() => '/api/v1/health', {
    parse: (body) => healthSchema.parse(body),
  });
}
