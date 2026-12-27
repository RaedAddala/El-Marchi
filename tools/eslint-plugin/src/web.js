// @ts-check

const LETTER = /\p{L}/u;

const SPOKEN_ATTRIBUTE =
  /^(?:aria-(?:label|description|roledescription)|alt|title|placeholder|heading|hint|text|label|\w+Label)$/;

const PHYSICAL_CLASSES = [
  /(?<![\w-])-?(?:scroll-)?[mp][lr]-/,
  /(?<![\w-])-?(?:left|right)-/,
  /(?<![\w-])border-[lr]\b/,
  /(?<![\w-])rounded-[tb]?[lr]\b/,
  /(?<![\w-])(?:text|float|clear)-(?:left|right)(?![\w-])/,
];

const PHYSICAL_PROPERTIES = [
  /(?<![\w-])(?:margin|padding|border)-(?:left|right)/,
  /(?<![\w-])border-(?:top|bottom)-(?:left|right)-radius/,
  /(?<![\w-])(?:left|right)\s*:/,
  /(?<![\w-])(?:text-align|float|clear)\s*:\s*(?:left|right)/,
];

/** @param {string} text */
const hasPhysicalClass = (text) => PHYSICAL_CLASSES.some((pattern) => pattern.test(text));

/** @param {string} css */
const hasPhysicalProperty = (css) => PHYSICAL_PROPERTIES.some((pattern) => pattern.test(css));

const RAW_HTML_BINDING = /^(?:innerHTML|outerHTML|srcdoc)$/;
const RAW_HTML_MEMBER =
  /^(?:bypassSecurityTrust\w+|innerHTML|outerHTML|srcdoc|insertAdjacentHTML)$/;

const API_ADDRESS = /^(?:https?:\/\/(?:localhost|127\.0\.0\.1)|\/api\/)/;

/** @typedef {import('eslint').Rule.RuleModule} RuleModule */
/** @typedef {import('estree').Node} Node */

/**
 * @param {string} description
 * @param {string} message
 * @param {(report: (node: any) => void, context: import('eslint').Rule.RuleContext) => Record<string, (node: any) => void>} create
 * @returns {RuleModule}
 */
const rule = (description, message, create) => ({
  meta: { type: 'problem', docs: { description }, schema: [], messages: { refused: message } },
  create: (context) =>
    create((node) => {
      context.report({ loc: node.loc, messageId: 'refused' });
    }, context),
});

export const translatedTemplates = rule(
  'Require every text of a template to come from the catalogues',
  'A text written here is in one language only. Put it into libs/i18n/messages/web and show it with the transloco pipe.',
  (report) => ({
    Text(node) {
      if (LETTER.test(node.value)) report(node);
    },
    Interpolation(node) {
      if (node.strings.some((/** @type {string} */ text) => LETTER.test(text))) report(node);
    },
    TextAttribute(node) {
      if (SPOKEN_ATTRIBUTE.test(node.name) && LETTER.test(node.value)) report(node);
    },
  }),
);

export const noRawHtml = rule(
  'Forbid putting text into the page as HTML',
  'Angular escapes what a template shows; this goes around it, and a product description could then run a script. Show it as text.',
  (report) => ({
    BoundAttribute(node) {
      if (RAW_HTML_BINDING.test(node.name)) report(node);
    },
    MemberExpression(node) {
      const { name, value } = node.property;
      if (RAW_HTML_MEMBER.test(node.computed ? String(value) : name)) report(node);
    },
    'Property > Literal.key'(node) {
      if (/^\[(?:innerHTML|outerHTML|srcdoc)\]$/.test(String(node.value))) report(node);
    },
  }),
);

export const apiThroughCore = rule(
  'Require requests to go through core/api',
  'Read with apiResource() and change with Api, both from core/api/api.ts: they know the address, send the headers and check the answer.',
  (report, context) => {
    const isInCore = context.filename.replaceAll('\\', '/').includes('/apps/web/src/app/core/');
    if (isInCore) return {};
    return {
      ImportDeclaration(node) {
        if (node.source.value === '@angular/common/http') report(node);
      },
      Literal(node) {
        if (typeof node.value === 'string' && API_ADDRESS.test(node.value)) report(node);
      },
      TemplateElement(node) {
        if (API_ADDRESS.test(node.value.raw)) report(node);
      },
    };
  },
);

export const logicalDirections = rule(
  'Require styles that follow the direction of the text',
  'This names a side of the screen, which is the wrong one in Arabic. Use the side of the text: ms-, pe-, start-, border-s, text-start, margin-inline-start.',
  (report) => {
    /** @param {any} node */
    const isTemplate = (node) =>
      node.parent?.type === 'Property' && node.parent.key.name === 'template';
    /** @param {string} text */
    const isPhysical = (text) => hasPhysicalClass(text) || hasPhysicalProperty(text);
    return {
      TextAttribute(node) {
        if (/^(?:class|style)$/.test(node.name) && isPhysical(node.value)) report(node);
      },
      BoundAttribute(node) {
        // `[class.pl-2]` and `[style.left]` arrive under the name behind the dot.
        if (hasPhysicalClass(node.name) || /^(?:left|right)$/.test(node.name)) report(node);
      },
      LiteralPrimitive(node) {
        if (typeof node.value === 'string' && hasPhysicalClass(node.value)) report(node);
      },
      Literal(node) {
        if (typeof node.value === 'string' && hasPhysicalClass(node.value)) report(node);
      },
      TemplateLiteral(node) {
        // An inline template is linted on its own, as a template.
        if (isTemplate(node)) return;
        for (const quasi of node.quasis) if (isPhysical(quasi.value.raw)) report(quasi);
      },
    };
  },
);
