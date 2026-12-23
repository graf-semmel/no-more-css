import { transform } from "lightningcss";
import type {
  CustomProperty,
  Declaration,
  Rule,
  Selector,
  StyleRule,
} from "lightningcss";
import { BASELINE_2024_TARGETS } from "./build-css.ts";

export interface QueriedDeclaration {
  property: string;
  value: string;
  important: boolean;
}

export interface QueriedRule {
  layer: string | null;
  atRules: readonly string[];
  parentSelectors: readonly (readonly string[])[];
  selectors: readonly string[];
  declarations: readonly QueriedDeclaration[];
  line: number;
  column: number;
}

export interface RuleQuery {
  layer?: string | null;
  selector?: string | RegExp;
  atRule?: string | RegExp;
  property?: string;
  value?: string | RegExp;
}

export interface StylesheetQuery {
  readonly rules: readonly QueriedRule[];
  layers(): string[];
  findRules(filter?: RuleQuery): QueriedRule[];
  findDeclarations(filter?: RuleQuery): QueriedDeclaration[];
  hasDeclaration(filter: RuleQuery & { property: string }): boolean;
  getDeclarationValue(
    filter: RuleQuery & { property: string }
  ): string | undefined;
}

interface RawDeclarationJob {
  property: string;
  declaration: Declaration;
  important: boolean;
}

interface RawSelectorJob {
  selector: Selector;
  nested: boolean;
}

interface RawAtRuleJob {
  rule: Rule;
}

interface RawRuleRecord {
  layer: string | null;
  atRuleRefs: number[];
  parentSelectorRefs: number[][];
  selectorRefs: number[];
  declarationRefs: number[];
  line: number;
  column: number;
}

const SELECTOR_NORM_CACHE = new Map<string, string>();
const VALUE_NORM_CACHE = new Map<string, string>();

const DUMMY_DECLARATION: CustomProperty = {
  name: "--__q",
  value: [{ type: "token", value: { type: "number", value: 1 } }],
};

const DUMMY_STYLE_RULE: Rule = {
  type: "style",
  value: {
    loc: { source_index: 0, line: 0, column: 1 },
    selectors: [[{ type: "class", name: "__q" }]],
    declarations: {
      declarations: [{ property: "custom", value: DUMMY_DECLARATION }],
      importantDeclarations: [],
    },
    rules: [],
  },
};

function getDeclarationPropertyName(declaration: Declaration): string {
  if (declaration.property === "custom") {
    return declaration.value.name;
  }
  if (declaration.property === "unparsed") {
    return declaration.value.propertyId.property;
  }
  return declaration.property;
}

function isNestedSelectorInput(selector: string): boolean {
  const trimmed = selector.trim();
  return (
    trimmed.startsWith("&") ||
    trimmed.startsWith(">") ||
    trimmed.startsWith("+") ||
    trimmed.startsWith("~") ||
    trimmed.includes("&")
  );
}

export function normalizeSelector(selector: string): string {
  const trimmed = selector.trim();
  const cached = SELECTOR_NORM_CACHE.get(trimmed);
  if (cached !== undefined) {
    return cached;
  }

  let normalized = trimmed;
  try {
    const nested = isNestedSelectorInput(trimmed);
    const css = nested
      ? `.w { ${trimmed} { --__n: 1; } }`
      : `${trimmed} { --__n: 1; }`;
    const printed = Buffer.from(
      transform({
        filename: "normalize-selector.css",
        code: Buffer.from(css, "utf8"),
        targets: BASELINE_2024_TARGETS,
        minify: false,
        errorRecovery: false,
      }).code
    ).toString("utf8");

    if (nested) {
      const outerOpen = printed.indexOf("{");
      const innerOpen =
        outerOpen === -1 ? -1 : printed.indexOf("{", outerOpen + 1);
      if (outerOpen !== -1 && innerOpen !== -1) {
        normalized = printed.slice(outerOpen + 1, innerOpen).trim();
      }
    } else {
      const open = printed.indexOf("{");
      if (open !== -1) {
        normalized = printed.slice(0, open).trim();
      }
    }
  } catch {
    normalized = trimmed;
  }

  SELECTOR_NORM_CACHE.set(trimmed, normalized);
  return normalized;
}

export function normalizeDeclarationValue(
  property: string,
  value: string
): string {
  const key = `${property}\0${value}`;
  const cached = VALUE_NORM_CACHE.get(key);
  if (cached !== undefined) {
    return cached;
  }

  let normalized = value.trim();
  try {
    const css = `.x { ${property}: ${value}; }`;
    const printed = Buffer.from(
      transform({
        filename: "normalize-value.css",
        code: Buffer.from(css, "utf8"),
        targets: BASELINE_2024_TARGETS,
        minify: false,
        errorRecovery: false,
      }).code
    ).toString("utf8");
    const open = printed.indexOf("{");
    const close = printed.lastIndexOf("}");
    if (open !== -1 && close > open) {
      const body = printed.slice(open + 1, close).trim();
      const colon = body.indexOf(":");
      if (colon !== -1) {
        normalized = body
          .slice(colon + 1)
          .replace(/;\s*$/, "")
          .trim();
      }
    }
  } catch {
    normalized = value.trim();
  }

  VALUE_NORM_CACHE.set(key, normalized);
  return normalized;
}

export function declarationValueMatches(
  property: string,
  actual: string,
  expected: string | RegExp
): boolean {
  if (expected instanceof RegExp) {
    return expected.test(actual);
  }
  return (
    actual === expected ||
    actual === normalizeDeclarationValue(property, expected)
  );
}

function stripNulls<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripNulls(item)) as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry !== null && entry !== undefined) {
        out[key] = stripNulls(entry);
      }
    }
    return out as T;
  }
  return value;
}

function wrapAtRuleWithDummy(rule: Rule): Rule | null {
  switch (rule.type) {
    case "media":
      return {
        type: "media",
        value: { ...rule.value, rules: [DUMMY_STYLE_RULE] },
      };
    case "supports":
      return {
        type: "supports",
        value: { ...rule.value, rules: [DUMMY_STYLE_RULE] },
      };
    case "container":
      return {
        type: "container",
        value: { ...rule.value, rules: [DUMMY_STYLE_RULE] },
      };
    case "scope":
      return {
        type: "scope",
        value: { ...rule.value, rules: [DUMMY_STYLE_RULE] },
      };
    case "starting-style":
      return {
        type: "starting-style",
        value: { ...rule.value, rules: [DUMMY_STYLE_RULE] },
      };
    default:
      return null;
  }
}

function createLayerWrapper(name: string, rules: Rule[]): Rule {
  return {
    type: "layer-block",
    value: {
      loc: { source_index: 0, line: 0, column: 1 },
      name: [name],
      rules,
    },
  };
}

function parsePrintedJobBlocks(printed: string): {
  selectors: Map<number, string>;
  values: Map<number, string>;
  atRules: Map<number, string>;
} {
  const selectors = new Map<number, string>();
  const values = new Map<number, string>();
  const atRules = new Map<number, string>();

  const headerPattern = /^@layer __(s|d|a)(\d+) \{$/gm;
  let match: RegExpExecArray | null;

  while ((match = headerPattern.exec(printed)) !== null) {
    const kind = match[1];
    const index = Number(match[2]);
    const bodyStart = match.index + match[0].length;
    const blockEnd = printed.indexOf("\n}", bodyStart);
    if (blockEnd === -1) {
      continue;
    }
    const body = printed.slice(bodyStart, blockEnd).trim();
    headerPattern.lastIndex = blockEnd + 2;

    if (kind === "s") {
      // Nested selector jobs are wrapped in `.__w { <selector> { --__q: 1; } }`.
      const firstOpen = body.indexOf("{");
      if (body.startsWith(".__w") && firstOpen !== -1) {
        const innerOpen = body.indexOf("{", firstOpen + 1);
        if (innerOpen !== -1) {
          selectors.set(index, body.slice(firstOpen + 1, innerOpen).trim());
          continue;
        }
      }
      if (firstOpen !== -1) {
        selectors.set(index, body.slice(0, firstOpen).trim());
      }
    } else if (kind === "d") {
      const open = body.indexOf("{");
      const close = body.lastIndexOf("}");
      if (open !== -1 && close > open) {
        const declBody = body.slice(open + 1, close).trim();
        const colon = declBody.indexOf(":");
        if (colon !== -1) {
          let val = declBody
            .slice(colon + 1)
            .replace(/;\s*$/, "")
            .trim();
          if (val.endsWith("!important")) {
            val = val.slice(0, -"!important".length).trim();
          }
          values.set(index, val);
        }
      }
    } else if (kind === "a") {
      const open = body.indexOf("{");
      if (open !== -1) {
        atRules.set(index, body.slice(0, open).trim());
      }
    }
  }

  return { selectors, values, atRules };
}

function makeStyleRule(
  selectors: Selector[],
  declaration: Declaration | null,
  nestedRules: Rule[]
): StyleRule {
  return {
    loc: { source_index: 0, line: 0, column: 1 },
    selectors,
    declarations: {
      declarations: declaration ? [declaration] : [],
      importantDeclarations: [],
    },
    rules: nestedRules,
  };
}

export function queryStylesheet(
  css: string,
  filename = "stylesheet.css"
): StylesheetQuery {
  const selectorJobs: RawSelectorJob[] = [];
  const declarationJobs: RawDeclarationJob[] = [];
  const atRuleJobs: RawAtRuleJob[] = [];
  const rawRecords: RawRuleRecord[] = [];
  const layerOrder: string[] = [];
  const seenLayers = new Set<string>();

  function recordLayer(name: string): void {
    if (!seenLayers.has(name)) {
      seenLayers.add(name);
      layerOrder.push(name);
    }
  }

  function recordStyleRule(
    style: StyleRule,
    layerStack: readonly string[],
    atRuleRefs: readonly number[],
    parentSelectorRefs: readonly (readonly number[])[]
  ): void {
    const isNested = parentSelectorRefs.length > 0;
    const selectorRefs: number[] = [];
    for (const selector of style.selectors) {
      selectorRefs.push(selectorJobs.length);
      selectorJobs.push({ selector, nested: isNested });
    }

    const declarationRefs: number[] = [];
    for (const declaration of style.declarations?.declarations ?? []) {
      declarationRefs.push(declarationJobs.length);
      declarationJobs.push({
        property: getDeclarationPropertyName(declaration),
        declaration,
        important: false,
      });
    }
    for (const declaration of style.declarations?.importantDeclarations ?? []) {
      declarationRefs.push(declarationJobs.length);
      declarationJobs.push({
        property: getDeclarationPropertyName(declaration),
        declaration,
        important: true,
      });
    }

    if (declarationRefs.length > 0 || (style.rules?.length ?? 0) === 0) {
      rawRecords.push({
        layer: layerStack.length > 0 ? layerStack.join(".") : null,
        atRuleRefs: [...atRuleRefs],
        parentSelectorRefs: parentSelectorRefs.map((refs) => [...refs]),
        selectorRefs,
        declarationRefs,
        line: style.loc.line,
        column: style.loc.column,
      });
    }

    if (style.rules && style.rules.length > 0) {
      walk(
        style.rules,
        layerStack,
        atRuleRefs,
        [...parentSelectorRefs, selectorRefs],
        selectorRefs
      );
    }
  }

  function walk(
    rules: readonly Rule[],
    layerStack: readonly string[],
    atRuleRefs: readonly number[],
    parentSelectorRefs: readonly (readonly number[])[],
    enclosingSelectorRefs: readonly number[] | null
  ): void {
    for (const rule of rules) {
      if (rule.type === "layer-block") {
        const nextStack = rule.value.name
          ? [...layerStack, ...rule.value.name]
          : [...layerStack];
        if (nextStack.length > 0) {
          recordLayer(nextStack.join("."));
        }
        walk(
          rule.value.rules,
          nextStack,
          atRuleRefs,
          parentSelectorRefs,
          enclosingSelectorRefs
        );
      } else if (rule.type === "style") {
        recordStyleRule(rule.value, layerStack, atRuleRefs, parentSelectorRefs);
      } else if (rule.type === "nesting") {
        recordStyleRule(
          rule.value.style,
          layerStack,
          atRuleRefs,
          parentSelectorRefs
        );
      } else if (rule.type === "nested-declarations") {
        const declarationRefs: number[] = [];
        for (const declaration of rule.value.declarations.declarations ?? []) {
          declarationRefs.push(declarationJobs.length);
          declarationJobs.push({
            property: getDeclarationPropertyName(declaration),
            declaration,
            important: false,
          });
        }
        for (const declaration of rule.value.declarations
          .importantDeclarations ?? []) {
          declarationRefs.push(declarationJobs.length);
          declarationJobs.push({
            property: getDeclarationPropertyName(declaration),
            declaration,
            important: true,
          });
        }
        if (declarationRefs.length > 0 && enclosingSelectorRefs) {
          rawRecords.push({
            layer: layerStack.length > 0 ? layerStack.join(".") : null,
            atRuleRefs: [...atRuleRefs],
            parentSelectorRefs: parentSelectorRefs
              .slice(0, -1)
              .map((refs) => [...refs]),
            selectorRefs: [...enclosingSelectorRefs],
            declarationRefs,
            line: rule.value.loc.line,
            column: rule.value.loc.column,
          });
        }
      } else {
        const wrappedAtRule = wrapAtRuleWithDummy(rule);
        if (wrappedAtRule) {
          const atRuleIndex = atRuleJobs.length;
          atRuleJobs.push({ rule: wrappedAtRule });
          const innerRules =
            "value" in rule &&
            rule.value !== null &&
            typeof rule.value === "object" &&
            "rules" in rule.value &&
            Array.isArray(rule.value.rules)
              ? (rule.value.rules as Rule[])
              : [];
          walk(
            innerRules,
            layerStack,
            [...atRuleRefs, atRuleIndex],
            parentSelectorRefs,
            enclosingSelectorRefs
          );
        }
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
        walk(sheet.rules, [], [], [], null);
      },
    },
  });

  const syntheticRules: Rule[] = [];

  for (let i = 0; i < selectorJobs.length; i += 1) {
    const job = selectorJobs[i];
    const innerStyle: Rule = {
      type: "style",
      value: makeStyleRule(
        [job.selector],
        { property: "custom", value: DUMMY_DECLARATION },
        []
      ),
    };
    const bodyRule: Rule = job.nested
      ? {
          type: "style",
          value: makeStyleRule([[{ type: "class", name: "__w" }]], null, [
            innerStyle,
          ]),
        }
      : innerStyle;
    syntheticRules.push(createLayerWrapper(`__s${i}`, [bodyRule]));
  }

  for (let i = 0; i < declarationJobs.length; i += 1) {
    const job = declarationJobs[i];
    syntheticRules.push(
      createLayerWrapper(`__d${i}`, [
        {
          type: "style",
          value: makeStyleRule(
            [[{ type: "class", name: "__q" }]],
            job.declaration,
            []
          ),
        },
      ])
    );
  }

  for (let i = 0; i < atRuleJobs.length; i += 1) {
    syntheticRules.push(createLayerWrapper(`__a${i}`, [atRuleJobs[i].rule]));
  }

  const printed =
    syntheticRules.length > 0
      ? Buffer.from(
          transform({
            filename: "query-print.css",
            code: Buffer.from("", "utf8"),
            targets: BASELINE_2024_TARGETS,
            minify: false,
            visitor: {
              StyleSheet(sheet) {
                return { ...sheet, rules: stripNulls(syntheticRules) };
              },
            },
          }).code
        ).toString("utf8")
      : "";

  const maps = parsePrintedJobBlocks(printed);

  const rules: QueriedRule[] = rawRecords.map((record) => ({
    layer: record.layer,
    atRules: record.atRuleRefs.map((ref) => maps.atRules.get(ref) ?? ""),
    parentSelectors: record.parentSelectorRefs.map((refs) =>
      refs.map((ref) => maps.selectors.get(ref) ?? "")
    ),
    selectors: record.selectorRefs.map((ref) => maps.selectors.get(ref) ?? ""),
    declarations: record.declarationRefs.map((ref) => {
      const job = declarationJobs[ref];
      return {
        property: job.property,
        value: maps.values.get(ref) ?? "",
        important: job.important,
      };
    }),
    line: record.line,
    column: record.column,
  }));

  function matchesRuleContext(rule: QueriedRule, filter?: RuleQuery): boolean {
    if (!filter) return true;
    if (filter.layer !== undefined && rule.layer !== filter.layer) {
      return false;
    }
    if (filter.selector !== undefined) {
      if (filter.selector instanceof RegExp) {
        const pattern = filter.selector;
        if (!rule.selectors.some((sel) => pattern.test(sel))) {
          return false;
        }
      } else {
        const expected = normalizeSelector(filter.selector);
        if (!rule.selectors.includes(expected)) {
          return false;
        }
      }
    }
    if (filter.atRule !== undefined) {
      if (filter.atRule instanceof RegExp) {
        const pattern = filter.atRule;
        if (!rule.atRules.some((atRule) => pattern.test(atRule))) {
          return false;
        }
      } else {
        const expected = filter.atRule;
        if (
          !rule.atRules.some(
            (atRule) => atRule === expected || atRule.includes(expected)
          )
        ) {
          return false;
        }
      }
    }
    return true;
  }

  function findRules(filter?: RuleQuery): QueriedRule[] {
    return rules.filter((rule) => {
      if (!matchesRuleContext(rule, filter)) {
        return false;
      }
      if (filter?.property !== undefined || filter?.value !== undefined) {
        return rule.declarations.some((decl) => {
          if (
            filter.property !== undefined &&
            decl.property !== filter.property
          ) {
            return false;
          }
          if (
            filter.value !== undefined &&
            !declarationValueMatches(decl.property, decl.value, filter.value)
          ) {
            return false;
          }
          return true;
        });
      }
      return true;
    });
  }

  function findDeclarations(filter?: RuleQuery): QueriedDeclaration[] {
    const matched: QueriedDeclaration[] = [];
    for (const rule of rules) {
      if (!matchesRuleContext(rule, filter)) {
        continue;
      }
      for (const decl of rule.declarations) {
        if (
          filter?.property !== undefined &&
          decl.property !== filter.property
        ) {
          continue;
        }
        if (
          filter?.value !== undefined &&
          !declarationValueMatches(decl.property, decl.value, filter.value)
        ) {
          continue;
        }
        matched.push(decl);
      }
    }
    return matched;
  }

  return {
    rules,
    layers() {
      return [...layerOrder];
    },
    findRules,
    findDeclarations,
    hasDeclaration(filter) {
      return findDeclarations(filter).length > 0;
    },
    getDeclarationValue(filter) {
      const matches = findDeclarations(filter);
      return matches.at(-1)?.value;
    },
  };
}
