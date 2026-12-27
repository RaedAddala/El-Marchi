// @ts-check
import { architecture } from './architecture.js';
import {
  bannedPackages,
  declaredRoutes,
  noForwardRef,
  noGlobalModules,
  problemErrors,
  singletonProviders,
  validatedInput,
} from './nest.js';
import { apiThroughCore, logicalDirections, noRawHtml, translatedTemplates } from './web.js';

export default {
  meta: { name: '@el-marchi/eslint-plugin' },
  rules: {
    'api-through-core': apiThroughCore,
    architecture,
    'banned-packages': bannedPackages,
    'declared-routes': declaredRoutes,
    'logical-directions': logicalDirections,
    'no-forward-ref': noForwardRef,
    'no-global-modules': noGlobalModules,
    'no-raw-html': noRawHtml,
    'problem-errors': problemErrors,
    'singleton-providers': singletonProviders,
    'translated-templates': translatedTemplates,
    'validated-input': validatedInput,
  },
};
