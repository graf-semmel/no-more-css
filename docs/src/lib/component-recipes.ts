import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * Resolves the repo-root `src/components/` directory reliably both in Node
 * tests (cwd = repo root) and in bundled Astro prerender chunks (cwd = docs/).
 */
function resolveComponentsDir(): string {
  const candidates = [
    path.resolve(process.cwd(), "../src/components"),
    path.resolve(process.cwd(), "src/components"),
  ];
  for (const dir of candidates) {
    if (existsSync(dir) && readdirSync(dir).some((f) => f.endsWith(".css"))) {
      return dir;
    }
  }
  return path.resolve(process.cwd(), "src/components");
}

const componentsDir = resolveComponentsDir();

export const CANONICAL_LAYER_HEADER =
  "@layer reset, theme, base, layout, components, utilities;";

const LEADING_LAYER_HEADER_RE =
  /^\s*@layer\s+reset\s*,\s*theme\s*,\s*base\s*,\s*layout\s*,\s*components\s*,\s*utilities\s*;/;

/**
 * Ensures a copy-pasteable CSS recipe opens with the idempotent canonical
 * cascade layer order statement without duplicating it if already present.
 */
export function formatComponentRecipeCss(rawCss: string): string {
  const trimmed = rawCss.trim();
  if (LEADING_LAYER_HEADER_RE.test(trimmed)) {
    return trimmed + "\n";
  }
  return `${CANONICAL_LAYER_HEADER}\n\n${trimmed}\n`;
}

/**
 * Lists all v1 Component module names directly from `src/components/*.css`.
 */
export function listComponentNames(): string[] {
  return readdirSync(componentsDir)
    .filter((file) => file.endsWith(".css"))
    .map((file) => file.replace(/\.css$/, ""))
    .sort();
}

/**
 * Reads a Component CSS source module directly from disk and prepends the
 * idempotent canonical `@layer` header for copy-paste documentation recipes.
 */
export function loadComponentRecipeCss(componentName: string): string {
  const filePath = path.join(componentsDir, `${componentName}.css`);
  const rawCss = readFileSync(filePath, "utf8");
  return formatComponentRecipeCss(rawCss);
}
