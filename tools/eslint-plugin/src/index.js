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

/** Lint rules that exist only for this repository. */
export default {
  meta: { name: '@el-marchi/eslint-plugin' },
  rules: {
    architecture,
    'banned-packages': bannedPackages,
    'declared-routes': declaredRoutes,
    'no-forward-ref': noForwardRef,
    'no-global-modules': noGlobalModules,
    'problem-errors': problemErrors,
    'singleton-providers': singletonProviders,
    'validated-input': validatedInput,
  },
};
