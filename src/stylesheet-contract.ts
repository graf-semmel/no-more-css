import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { transform } from "lightningcss";
import type {
  Declaration,
  DeclarationBlock,
  Rule,
  Selector,
  SelectorComponent,
} from "lightningcss";
import { assertNoWarnings, BASELINE_2024_TARGETS } from "./build-css.ts";

export const CANONICAL_LAYER_ORDER = [
  "reset",
  "theme",
  "base",
  "layout",
  "components",
  "utilities",
] as const;

export const STANDARD_HTML_ELEMENTS: ReadonlySet<string> = new Set([
  // HTML5 elements
  "a",
  "abbr",
  "address",
  "area",
  "article",
  "aside",
  "audio",
  "b",
  "base",
  "bdi",
  "bdo",
  "blockquote",
  "body",
  "br",
  "button",
  "canvas",
  "caption",
  "cite",
  "code",
  "col",
  "colgroup",
  "data",
  "datalist",
  "dd",
  "del",
  "details",
  "dfn",
  "dialog",
  "div",
  "dl",
  "dt",
  "em",
  "embed",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "head",
  "header",
  "hgroup",
  "hr",
  "html",
  "i",
  "iframe",
  "img",
  "input",
  "ins",
  "kbd",
  "label",
  "legend",
  "li",
  "link",
  "main",
  "map",
  "mark",
  "menu",
  "meta",
  "meter",
  "nav",
  "noscript",
  "object",
  "ol",
  "optgroup",
  "option",
  "output",
  "p",
  "param",
  "picture",
  "pre",
  "progress",
  "q",
  "rp",
  "rt",
  "ruby",
  "s",
  "samp",
  "script",
  "search",
  "section",
  "select",
  "slot",
  "small",
  "source",
  "span",
  "strong",
  "style",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "template",
  "textarea",
  "tfoot",
  "th",
  "thead",
  "time",
  "title",
  "tr",
  "track",
  "u",
  "ul",
  "var",
  "video",
  "wbr",
  // Common SVG elements
  "circle",
  "clippath",
  "defs",
  "ellipse",
  "g",
  "line",
  "lineargradient",
  "marker",
  "mask",
  "path",
  "pattern",
  "polygon",
  "polyline",
  "radialgradient",
  "rect",
  "stop",
  "svg",
  "symbol",
  "text",
  "tspan",
  "use",
  // Common MathML elements
  "math",
  "mi",
  "mn",
  "mo",
  "mrow",
  "mspace",
  "msqrt",
  "mstyle",
  "msub",
  "msup",
  "mtable",
  "mtd",
  "mtr",
]);

const ALLOWED_TOP_LEVEL_RULE_TYPES: ReadonlySet<string> = new Set([
  "layer-statement",
  "layer-block",
  "import",
  "charset",
  "namespace",
]);

const JS_FILE_PATTERN = /\.(?:[cm]?js|ts|mts|cts)$/i;

export interface SourceLocation {
  line: number;
  column: number;
}

export interface StylesheetAnalysis {
  filename: string;
  startsWithCanonicalLayerHeader: boolean;
  layerOrder: string[];
  unlayeredRules: Array<{ type: string } & SourceLocation>;
  importantDeclarations: Array<{ property: string } & SourceLocation>;
  duplicateDeclarations: Array<{ property: string } & SourceLocation>;
  hyphenlessCustomTagSelectors: Array<{ tag: string } & SourceLocation>;
  atPropertyRules: Array<{ name: string } & SourceLocation>;
}

export interface StylesheetContractOptions {
  label?: string;
  requireHeader?: boolean;
}

export interface PackageMetadataLike {
  main?: string;
  module?: string;
  exports?: string | Record<string, unknown>;
}

function recordLayerName(
  names: readonly string[],
  layerOrder: string[],
  seen: Set<string>
): void {
  const name = names.join(".");
  if (!seen.has(name)) {
    seen.add(name);
    layerOrder.push(name);
  }
}

function isHyphenlessCustomTag(name: string): boolean {
  const lower = name.toLowerCase();
  return !lower.includes("-") && !STANDARD_HTML_ELEMENTS.has(lower);
}

function visitSelectors(
  selectors: readonly Selector[],
  loc: SourceLocation,
  findings: StylesheetAnalysis["hyphenlessCustomTagSelectors"]
): void {
  for (const selector of selectors) {
    visitSelectorComponents(selector, loc, findings);
  }
}

function visitSelectorComponents(
  components: readonly SelectorComponent[],
  loc: SourceLocation,
  findings: StylesheetAnalysis["hyphenlessCustomTagSelectors"]
): void {
  for (const component of components) {
    if (component.type === "type" && isHyphenlessCustomTag(component.name)) {
      findings.push({
        tag: component.name,
        line: loc.line,
        column: loc.column,
      });
    } else if ("selectors" in component && Array.isArray(component.selectors)) {
      visitSelectors(component.selectors as Selector[], loc, findings);
    } else if ("selector" in component && Array.isArray(component.selector)) {
      visitSelectorComponents(
        component.selector as SelectorComponent[],
        loc,
        findings
      );
    }
  }
}

function getDeclarationPropertyName(declaration: Declaration): string {
  if (declaration.property === "custom") {
    return declaration.value.name;
  }
  if (declaration.property === "unparsed") {
    return declaration.value.propertyId.property;
  }
  return declaration.property;
}

function getVendorPrefixes(declaration: Declaration): readonly string[] {
  if (declaration.property === "custom") {
    return [];
  }
  if (declaration.property === "unparsed") {
    const propertyId = declaration.value.propertyId as {
      vendor_prefix?: readonly string[];
      vendorPrefix?: readonly string[];
    };
    return propertyId.vendor_prefix ?? propertyId.vendorPrefix ?? [];
  }
  if (
    "vendorPrefix" in declaration &&
    Array.isArray(declaration.vendorPrefix)
  ) {
    return declaration.vendorPrefix;
  }
  return [];
}

function getDeclarationKey(declaration: Declaration): string {
  const name = getDeclarationPropertyName(declaration);
  const prefixes = getVendorPrefixes(declaration);
  if (prefixes.length === 0) {
    return name;
  }
  return `-${prefixes.join("-")}-${name}`;
}

function inspectDeclarationBlock(
  declarations: DeclarationBlock | undefined,
  loc: SourceLocation,
  analysis: StylesheetAnalysis
): void {
  if (!declarations) {
    return;
  }

  const seen = new Set<string>();
  const regular = declarations.declarations ?? [];
  const important = declarations.importantDeclarations ?? [];

  for (const declaration of regular) {
    const key = getDeclarationKey(declaration);
    if (seen.has(key)) {
      analysis.duplicateDeclarations.push({
        property: key,
        line: loc.line,
        column: loc.column,
      });
    } else {
      seen.add(key);
    }
  }

  for (const declaration of important) {
    const key = getDeclarationKey(declaration);
    analysis.importantDeclarations.push({
      property: key,
      line: loc.line,
      column: loc.column,
    });
    if (seen.has(key)) {
      analysis.duplicateDeclarations.push({
        property: key,
        line: loc.line,
        column: loc.column,
      });
    } else {
      seen.add(key);
    }
  }
}

function walkRules(rules: readonly Rule[], analysis: StylesheetAnalysis): void {
  for (const rule of rules) {
    if (rule.type === "style") {
      const { loc, selectors, declarations, rules: nestedRules } = rule.value;
      visitSelectors(selectors, loc, analysis.hyphenlessCustomTagSelectors);
      inspectDeclarationBlock(declarations, loc, analysis);
      if (nestedRules && nestedRules.length > 0) {
        walkRules(nestedRules, analysis);
      }
    } else if (rule.type === "nested-declarations") {
      inspectDeclarationBlock(
        rule.value.declarations,
        rule.value.loc,
        analysis
      );
    } else if (rule.type === "property") {
      analysis.atPropertyRules.push({
        name: String(rule.value.name),
        line: rule.value.loc.line,
        column: rule.value.loc.column,
      });
    } else if (
      "value" in rule &&
      rule.value &&
      typeof rule.value === "object" &&
      "rules" in rule.value &&
      Array.isArray(rule.value.rules)
    ) {
      walkRules(rule.value.rules as Rule[], analysis);
    } else if (rule.type === "keyframes") {
      for (const keyframe of rule.value.keyframes) {
        inspectDeclarationBlock(
          keyframe.declarations,
          rule.value.loc,
          analysis
        );
      }
    }
  }
}

export function analyzeStylesheet(
  css: string,
  filename = "stylesheet.css"
): StylesheetAnalysis {
  const analysis: StylesheetAnalysis = {
    filename,
    startsWithCanonicalLayerHeader: false,
    layerOrder: [],
    unlayeredRules: [],
    importantDeclarations: [],
    duplicateDeclarations: [],
    hyphenlessCustomTagSelectors: [],
    atPropertyRules: [],
  };

  const result = transform({
    filename,
    code: Buffer.from(css, "utf8"),
    targets: BASELINE_2024_TARGETS,
    errorRecovery: false,
    visitor: {
      StyleSheet(sheet) {
        const seenLayers = new Set<string>();
        const firstRule = sheet.rules[0];
        if (firstRule?.type === "layer-statement") {
          const declared = firstRule.value.names.map((name) => name.join("."));
          analysis.startsWithCanonicalLayerHeader =
            declared.length === CANONICAL_LAYER_ORDER.length &&
            declared.every(
              (name, index) => name === CANONICAL_LAYER_ORDER[index]
            );
        }

        for (const rule of sheet.rules) {
          if (rule.type === "layer-statement") {
            for (const name of rule.value.names) {
              recordLayerName(name, analysis.layerOrder, seenLayers);
            }
          } else if (rule.type === "layer-block") {
            if (rule.value.name) {
              recordLayerName(rule.value.name, analysis.layerOrder, seenLayers);
            }
          } else if (!ALLOWED_TOP_LEVEL_RULE_TYPES.has(rule.type)) {
            const loc =
              "value" in rule &&
              rule.value &&
              typeof rule.value === "object" &&
              "loc" in rule.value
                ? (rule.value.loc as SourceLocation)
                : { line: 0, column: 0 };
            analysis.unlayeredRules.push({
              type: rule.type,
              line: loc.line,
              column: loc.column,
            });
          }
        }

        walkRules(sheet.rules, analysis);
      },
    },
  });

  assertNoWarnings(result.warnings, filename);

  return analysis;
}

function checkCanonicalLayerHeader(
  analysis: StylesheetAnalysis,
  label: string
): void {
  assert.equal(
    analysis.startsWithCanonicalLayerHeader,
    true,
    `${label} must start with "@layer ${CANONICAL_LAYER_ORDER.join(", ")};"`
  );
}

function checkCanonicalLayerOrder(
  analysis: StylesheetAnalysis,
  label: string
): void {
  assert.deepEqual(
    analysis.layerOrder,
    [...CANONICAL_LAYER_ORDER],
    `${label} must declare cascade layers in canonical order: ${CANONICAL_LAYER_ORDER.join(", ")}`
  );
}

function checkNoUnlayeredRules(
  analysis: StylesheetAnalysis,
  label: string
): void {
  assert.deepEqual(
    analysis.unlayeredRules,
    [],
    `${label} must not contain unlayered top-level rules: ${JSON.stringify(analysis.unlayeredRules)}`
  );
}

function checkNoImportant(analysis: StylesheetAnalysis, label: string): void {
  assert.deepEqual(
    analysis.importantDeclarations,
    [],
    `${label} must not contain !important declarations: ${JSON.stringify(analysis.importantDeclarations)}`
  );
}

function checkNoDuplicateDeclarations(
  analysis: StylesheetAnalysis,
  label: string
): void {
  assert.deepEqual(
    analysis.duplicateDeclarations,
    [],
    `${label} must not contain duplicate declarations: ${JSON.stringify(analysis.duplicateDeclarations)}`
  );
}

function checkNoHyphenlessCustomTags(
  analysis: StylesheetAnalysis,
  label: string
): void {
  assert.deepEqual(
    analysis.hyphenlessCustomTagSelectors,
    [],
    `${label} must not contain hyphen-less custom HTML tag selectors: ${JSON.stringify(analysis.hyphenlessCustomTagSelectors)}`
  );
}

function checkNoAtProperty(analysis: StylesheetAnalysis, label: string): void {
  assert.deepEqual(
    analysis.atPropertyRules,
    [],
    `${label} must not contain global @property rules: ${JSON.stringify(analysis.atPropertyRules)}`
  );
}

export function assertCanonicalLayerHeader(
  css: string,
  label = "stylesheet"
): void {
  checkCanonicalLayerHeader(analyzeStylesheet(css, label), label);
}

export function assertCanonicalLayerOrder(
  css: string,
  label = "stylesheet"
): void {
  checkCanonicalLayerOrder(analyzeStylesheet(css, label), label);
}

export function assertNoUnlayeredRules(
  css: string,
  label = "stylesheet"
): void {
  checkNoUnlayeredRules(analyzeStylesheet(css, label), label);
}

export function assertNoImportant(css: string, label = "stylesheet"): void {
  checkNoImportant(analyzeStylesheet(css, label), label);
}

export function assertNoDuplicateDeclarations(
  css: string,
  label = "stylesheet"
): void {
  checkNoDuplicateDeclarations(analyzeStylesheet(css, label), label);
}

export function assertNoHyphenlessCustomTags(
  css: string,
  label = "stylesheet"
): void {
  checkNoHyphenlessCustomTags(analyzeStylesheet(css, label), label);
}

export function assertNoAtProperty(css: string, label = "stylesheet"): void {
  checkNoAtProperty(analyzeStylesheet(css, label), label);
}

export function assertStylesheetContract(
  css: string,
  options: StylesheetContractOptions = {}
): void {
  const label = options.label ?? "stylesheet";
  const analysis = analyzeStylesheet(css, label);

  if (options.requireHeader) {
    checkCanonicalLayerHeader(analysis, label);
  }
  checkCanonicalLayerOrder(analysis, label);
  checkNoUnlayeredRules(analysis, label);
  checkNoImportant(analysis, label);
  checkNoHyphenlessCustomTags(analysis, label);
  checkNoAtProperty(analysis, label);
}

function collectExportTargets(value: unknown, targets: string[]): void {
  if (typeof value === "string") {
    targets.push(value);
  } else if (value && typeof value === "object") {
    for (const nested of Object.values(value)) {
      collectExportTargets(nested, targets);
    }
  }
}

export function collectClassNames(
  css: string,
  filename = "stylesheet.css"
): Set<string> {
  const classes = new Set<string>();

  function visitClassSelectors(selectors: readonly Selector[]): void {
    for (const selector of selectors) {
      visitClassComponents(selector);
    }
  }

  function visitClassComponents(
    components: readonly SelectorComponent[]
  ): void {
    for (const component of components) {
      if (component.type === "class") {
        classes.add(component.name);
      } else if (
        "selectors" in component &&
        Array.isArray(component.selectors)
      ) {
        visitClassSelectors(component.selectors as Selector[]);
      } else if ("selector" in component && Array.isArray(component.selector)) {
        visitClassComponents(component.selector as SelectorComponent[]);
      }
    }
  }

  function walkClassRules(rules: readonly Rule[]): void {
    for (const rule of rules) {
      if (rule.type === "style") {
        visitClassSelectors(rule.value.selectors);
        if (rule.value.rules && rule.value.rules.length > 0) {
          walkClassRules(rule.value.rules);
        }
      } else if (
        "value" in rule &&
        rule.value &&
        typeof rule.value === "object" &&
        "rules" in rule.value &&
        Array.isArray(rule.value.rules)
      ) {
        walkClassRules(rule.value.rules as Rule[]);
      }
    }
  }

  transform({
    filename,
    code: Buffer.from(css, "utf8"),
    targets: BASELINE_2024_TARGETS,
    errorRecovery: false,
    visitor: {
      StyleSheet(sheet) {
        walkClassRules(sheet.rules);
      },
    },
  });

  return classes;
}

export function assertZeroJsRuntime(
  pkg: PackageMetadataLike,
  distDir?: string
): void {
  const targets: string[] = [];
  if (pkg.main) targets.push(pkg.main);
  if (pkg.module) targets.push(pkg.module);
  if (pkg.exports) collectExportTargets(pkg.exports, targets);

  const jsExports = targets.filter((target) => JS_FILE_PATTERN.test(target));
  assert.deepEqual(
    jsExports,
    [],
    `package metadata must not expose JS runtime entry points: ${JSON.stringify(jsExports)}`
  );

  if (distDir && fs.existsSync(distDir)) {
    const entries = fs.readdirSync(distDir, { recursive: true });
    const jsFiles = entries
      .map((entry) => String(entry))
      .filter((entry) => JS_FILE_PATTERN.test(path.basename(entry)));
    assert.deepEqual(
      jsFiles,
      [],
      `dist directory must not contain JS runtime files: ${JSON.stringify(jsFiles)}`
    );
  }
}
