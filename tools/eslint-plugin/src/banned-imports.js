// @ts-check

/**
 * What a rule bans from one package: the whole package, when this is the text
 * that says what to use instead, or some of its exports, when this is a
 * function that returns that text for a banned name and nothing for any other.
 * @typedef {string | ((name: string) => string | undefined)} Ban
 */

/**
 * @param {string} specifier
 * @param {Readonly<Record<string, Ban>>} bans
 * @returns {{ source: string, ban: Ban } | undefined}
 */
function banOn(specifier, bans) {
  for (const [source, ban] of Object.entries(bans)) {
    if (specifier === source || specifier.startsWith(`${source}/`)) return { source, ban };
  }
  return undefined;
}

/** @param {import('estree').Identifier | import('estree').Literal} node */
function nameOf(node) {
  return node.type === 'Identifier' ? node.name : String(node.value);
}

/**
 * Builds a rule that reports what a file takes from the packages in `bans`.
 *
 * Where the rule applies is decided in `eslint.config.js`, by the files the
 * rule is switched on for, so that each rule has one scope that can be read in
 * one place.
 *
 * A banned name is found in `import { Name }`, in `export { Name } from`, and
 * behind `import * as all` or a default import wherever `all.Name` is written.
 * A banned package is also found in `export * from` and in `import()`.
 *
 * @param {object} options
 * @param {string} options.description
 * @param {Readonly<Record<string, Ban>>} options.bans Keyed by package; a subpath of the package counts as the package.
 * @param {boolean} [options.allowTypes] Whether `import type` is left alone: a type cannot be called or thrown.
 * @returns {import('eslint').Rule.RuleModule}
 */
export function bannedImports({ description, bans, allowTypes = false }) {
  return {
    meta: {
      type: 'problem',
      docs: { description },
      schema: [],
      messages: {
        name: '`{{name}}` from {{source}} is not used here. {{advice}}',
        package: '{{source}} is not used in this project. {{advice}}',
      },
    },
    create(context) {
      /**
       * @param {import('estree').Node} node
       * @param {string} name
       * @param {{ source: string, ban: Ban }} found
       */
      function checkName(node, name, { source, ban }) {
        const advice = typeof ban === 'function' ? ban(name) : undefined;
        if (advice) context.report({ node, messageId: 'name', data: { name, source, advice } });
      }

      /** @param {import('estree').Node & { source?: import('estree').Node | null }} node */
      function found(node) {
        const source = node.source;
        if (source?.type !== 'Literal' || typeof source.value !== 'string') return undefined;
        if (allowTypes && 'importKind' in node && node.importKind === 'type') return undefined;
        if (allowTypes && 'exportKind' in node && node.exportKind === 'type') return undefined;

        const match = banOn(source.value, bans);
        if (match && typeof match.ban === 'string') {
          const data = { source: match.source, advice: match.ban };
          context.report({ node: source, messageId: 'package', data });
          return undefined;
        }
        return match;
      }

      /**
       * `import * as all` or a default import: the names are where `all.Name` is written.
       * @param {import('estree').ImportNamespaceSpecifier | import('estree').ImportDefaultSpecifier} specifier
       * @param {{ source: string, ban: Ban }} match
       */
      function checkMembers(specifier, match) {
        const references = context.sourceCode
          .getDeclaredVariables(specifier)
          .flatMap((variable) => variable.references);

        for (const { identifier } of references) {
          const parent = /** @type {import('eslint').Rule.Node} */ (identifier).parent;
          if (parent.type !== 'MemberExpression' || parent.object !== identifier) continue;

          if (!parent.computed && parent.property.type === 'Identifier') {
            checkName(parent, parent.property.name, match);
          } else if (parent.property.type === 'Literal') {
            checkName(parent, String(parent.property.value), match);
          }
        }
      }

      /** @param {import('estree').Node} specifier */
      const isType = (specifier) =>
        allowTypes &&
        (('importKind' in specifier && specifier.importKind === 'type') ||
          ('exportKind' in specifier && specifier.exportKind === 'type'));

      return {
        ImportDeclaration(node) {
          const match = found(node);
          if (!match) return;

          for (const specifier of node.specifiers) {
            if (isType(specifier)) continue;
            if (specifier.type === 'ImportSpecifier') {
              checkName(specifier, nameOf(specifier.imported), match);
              continue;
            }
            checkMembers(specifier, match);
          }
        },
        ExportNamedDeclaration(node) {
          const match = found(node);
          if (!match) return;
          for (const specifier of node.specifiers) {
            if (!isType(specifier)) checkName(specifier, nameOf(specifier.local), match);
          }
        },
        ExportAllDeclaration: found,
        ImportExpression: found,
      };
    },
  };
}
