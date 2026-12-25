import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import { afterAll, describe, it } from 'vitest';
import { architecture } from './architecture.js';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

const api = (file) => `apps/api/src/${file}`;
const web = (file) => `apps/web/src/app/${file}`;

ruleTester.run('architecture', architecture, {
  valid: [
    // API: the composition root and platform
    { filename: api('app.module.ts'), code: `import './modules/catalog/index.js';` },
    { filename: api('app.module.ts'), code: `import './platform/db/db.module.js';` },
    { filename: api('main.ts'), code: `import './bootstrap.js';` },
    { filename: api('platform/http/filter.ts'), code: `import '../config/config.service.js';` },
    // API: modules
    {
      filename: api('modules/catalog/products.service.ts'),
      code: `import './products.queries.js';`,
    },
    {
      filename: api('modules/catalog/products.service.ts'),
      code: `import '../../platform/db/db.js';`,
    },
    {
      filename: api('modules/catalog/products.service.ts'),
      code: `import '../identity/index.js';`,
    },
    {
      filename: api('modules/orders/orders.service.ts'),
      code: `export * from '../cart/index.js';`,
    },
    {
      filename: api('modules/payments/providers/stripe/stripe.provider.ts'),
      code: `import type { Order } from '../../../orders/index.js';`,
    },
    // API: controllers
    {
      filename: api('modules/catalog/products.controller.ts'),
      code: `import './products.service.js'; import '@nestjs/common';`,
    },
    // Web
    {
      filename: web('app.routes.ts'),
      code: `const page = () => import('./features/cart/cart-page');`,
    },
    { filename: web('features/cart/cart-page.ts'), code: `import '../../core/api-client';` },
    { filename: web('features/cart/cart-page.ts'), code: `import '../../ui/button/button';` },
    { filename: web('features/cart/cart-page.ts'), code: `import './cart-line';` },
    { filename: web('core/step-up-dialog.ts'), code: `import '../ui/dialog/dialog';` },
    { filename: web('layout/shell.ts'), code: `import '../core/session-store';` },
    { filename: web('ui/button/button.ts'), code: `import '../icon/icon';` },
    // Outside both apps the rule does nothing
    { filename: 'libs/contracts/src/index.ts', code: `import './common/health.js';` },
    { filename: 'apps/api/test/health.spec.ts', code: `import '../src/modules/catalog/x.js';` },
  ],
  invalid: [
    {
      filename: api('platform/http/filter.ts'),
      code: `import '../../modules/identity/index.js';`,
      errors: [{ messageId: 'platformImportsModule' }],
    },
    {
      filename: api('platform/http/filter.ts'),
      code: `import '../../app.module.js';`,
      errors: [{ messageId: 'apiRoot' }],
    },
    {
      filename: api('modules/catalog/catalog.module.ts'),
      code: `import '../../bootstrap.js';`,
      errors: [{ messageId: 'apiRoot' }],
    },
    {
      filename: api('modules/catalog/products.service.ts'),
      code: `import '../identity/users.service.js';`,
      errors: [{ messageId: 'moduleInternals', data: { to: 'identity' } }],
    },
    {
      filename: api('app.module.ts'),
      code: `import './modules/catalog/catalog.module.js';`,
      errors: [{ messageId: 'moduleInternals', data: { to: 'catalog' } }],
    },
    {
      filename: api('modules/identity/users.service.ts'),
      code: `import '../catalog/index.js';`,
      errors: [{ messageId: 'moduleDependency', data: { from: 'identity', to: 'catalog' } }],
    },
    {
      filename: api('modules/orders/orders.service.ts'),
      code: `import type { Payment } from '../payments/index.js';`,
      errors: [{ messageId: 'moduleDependency', data: { from: 'orders', to: 'payments' } }],
    },
    {
      filename: api('modules/catalog/products.service.ts'),
      code: `import '../reviews/index.js';`,
      errors: [{ messageId: 'moduleDependency', data: { from: 'catalog', to: 'reviews' } }],
    },
    {
      filename: api('modules/reviews/reviews.service.ts'),
      code: `import '../catalog/index.js';`,
      errors: [{ messageId: 'moduleDependency', data: { from: 'reviews', to: 'catalog' } }],
    },
    {
      filename: api('modules/catalog/products.controller.ts'),
      code: `import './products.queries.js';`,
      errors: [{ messageId: 'controllerDataAccess' }],
    },
    {
      filename: api('modules/catalog/products.controller.ts'),
      code: `import './catalog.schema.js';`,
      errors: [{ messageId: 'controllerDataAccess' }],
    },
    {
      filename: api('modules/catalog/products.controller.ts'),
      code: `import { readFile } from 'node:fs/promises'; import { eq } from 'drizzle-orm';`,
      errors: [{ messageId: 'controllerDataAccess' }, { messageId: 'controllerDataAccess' }],
    },
    {
      filename: web('features/cart/cart-page.ts'),
      code: `import '../checkout/checkout-page';`,
      errors: [{ messageId: 'featureImportsFeature', data: { from: 'cart', to: 'checkout' } }],
    },
    {
      filename: web('features/cart/cart-page.ts'),
      code: `import '../../layout/shell';`,
      errors: [{ messageId: 'webLayer', data: { from: 'feature', to: 'layout' } }],
    },
    {
      filename: web('ui/button/button.ts'),
      code: `import '../../core/session-store';`,
      errors: [{ messageId: 'webLayer', data: { from: 'ui', to: 'core' } }],
    },
    {
      filename: web('ui/button/button.ts'),
      code: `const page = () => import('../../features/cart/cart-page');`,
      errors: [{ messageId: 'webLayer', data: { from: 'ui', to: 'feature' } }],
    },
    {
      filename: web('core/guards.ts'),
      code: `import '../features/auth/sign-in-page';`,
      errors: [{ messageId: 'webLayer', data: { from: 'core', to: 'feature' } }],
    },
    {
      filename: web('layout/shell.ts'),
      code: `import '../app.routes';`,
      errors: [{ messageId: 'webLayer', data: { from: 'layout', to: 'root' } }],
    },
  ],
});
