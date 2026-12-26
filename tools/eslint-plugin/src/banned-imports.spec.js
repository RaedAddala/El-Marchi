import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import { afterAll, describe, it } from 'vitest';
import { bannedImports } from './banned-imports.js';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

const names = bannedImports({
  description: 'Names of one package',
  bans: { tools: (name) => (name === 'Hammer' ? 'Use a screwdriver.' : undefined) },
});

const hammer = {
  messageId: 'name',
  data: { name: 'Hammer', source: 'tools', advice: 'Use a screwdriver.' },
};

ruleTester.run('banned-imports: names', names, {
  valid: [
    `import { Screwdriver } from 'tools';`,
    `import { Hammer } from 'other-tools';`,
    `import { Hammer } from 'toolshed';`,
    `import * as tools from 'tools'; tools.Screwdriver();`,
    `import * as tools from 'tools'; tools[name]();`,
    `import tools from 'tools'; tools.Screwdriver();`,
    `import 'tools';`,
    `export * from 'tools';`,
    `const tools = await import('tools');`,
    `const Hammer = 1; export { Hammer };`,
    `const tools = { Hammer: 1 }; tools.Hammer;`,
  ],
  invalid: [
    { code: `import { Hammer } from 'tools';`, errors: [hammer] },
    { code: `import { Screwdriver, Hammer as Mallet } from 'tools';`, errors: [hammer] },
    { code: `import { 'Hammer' as Mallet } from 'tools';`, errors: [hammer] },
    { code: `import { Hammer } from 'tools/heavy';`, errors: [hammer] },
    { code: `import type { Hammer } from 'tools';`, errors: [hammer] },
    { code: `import { type Hammer } from 'tools';`, errors: [hammer] },
    { code: `export { Hammer } from 'tools';`, errors: [hammer] },
    { code: `export { Hammer as Mallet } from 'tools';`, errors: [hammer] },
    {
      code: `import * as tools from 'tools'; tools.Hammer(); tools.Hammer();`,
      errors: [hammer, hammer],
    },
    { code: `import * as tools from 'tools'; tools['Hammer']();`, errors: [hammer] },
    { code: `import tools from 'tools'; class Box { @tools.Hammer() lid = 1; }`, errors: [hammer] },
    { code: `import tools, { Hammer } from 'tools'; tools.Hammer();`, errors: [hammer, hammer] },
  ],
});

const values = bannedImports({
  description: 'Names of one package, types left alone',
  allowTypes: true,
  bans: { tools: (name) => (name === 'Hammer' ? 'Use a screwdriver.' : undefined) },
});

ruleTester.run('banned-imports: types allowed', values, {
  valid: [
    `import type { Hammer } from 'tools';`,
    `import { type Hammer, Screwdriver } from 'tools';`,
    `export type { Hammer } from 'tools';`,
    `export { type Hammer } from 'tools';`,
  ],
  invalid: [
    { code: `import { Hammer } from 'tools';`, errors: [hammer] },
    { code: `import { type Screwdriver, Hammer } from 'tools';`, errors: [hammer] },
    { code: `export { Hammer } from 'tools';`, errors: [hammer] },
  ],
});

const packages = bannedImports({
  description: 'Whole packages',
  bans: { tools: 'Use the workshop.', '@scope/kit': 'Use the workshop.' },
});

const tools = { messageId: 'package', data: { source: 'tools', advice: 'Use the workshop.' } };
const kit = { messageId: 'package', data: { source: '@scope/kit', advice: 'Use the workshop.' } };

ruleTester.run('banned-imports: packages', packages, {
  valid: [
    `import { Hammer } from 'toolshed';`,
    `import { Hammer } from './tools.js';`,
    `import { Hammer } from '@scope/kitchen';`,
    `const name = 'tools'; await import(name);`,
  ],
  invalid: [
    { code: `import { Hammer } from 'tools';`, errors: [tools] },
    { code: `import tools from 'tools';`, errors: [tools] },
    { code: `import * as tools from 'tools';`, errors: [tools] },
    { code: `import type { Hammer } from 'tools';`, errors: [tools] },
    { code: `import 'tools';`, errors: [tools] },
    { code: `import { Hammer } from 'tools/heavy';`, errors: [tools] },
    { code: `import { Kit } from '@scope/kit';`, errors: [kit] },
    { code: `import { Kit } from '@scope/kit/parts';`, errors: [kit] },
    { code: `export * from 'tools';`, errors: [tools] },
    { code: `export { Hammer } from 'tools';`, errors: [tools] },
    { code: `const tools = await import('tools');`, errors: [tools] },
  ],
});
