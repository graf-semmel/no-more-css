import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const CANONICAL_LAYER_HEADER =
  "@layer reset, theme, base, layout, components, utilities;";

const LEADING_LAYER_HEADER_RE =
  /^\s*@layer\s+reset\s*,\s*theme\s*,\s*base\s*,\s*layout\s*,\s*components\s*,\s*utilities\s*;/;

/**
 * Resolves the first existing directory from `candidates` that contains at
 * least one `.css` file, falling back to `fallback`. Reliable both in Node
 * tests (cwd = repo root) and in bundled Astro prerender chunks (cwd = docs/).
 */
export function resolveRecipeDir(
  candidates: readonly string[],
  fallback: string
): string {
  for (const dir of candidates) {
    if (existsSync(dir) && readdirSync(dir).some((f) => f.endsWith(".css"))) {
      return dir;
    }
  }
  return fallback;
}

/**
 * Ensures a copy-pasteable CSS recipe opens with the idempotent canonical
 * cascade layer order statement without duplicating it if already present.
 */
export function formatRecipeCss(rawCss: string): string {
  const trimmed = rawCss.trim();
  if (LEADING_LAYER_HEADER_RE.test(trimmed)) {
    return `${trimmed}\n`;
  }
  return `${CANONICAL_LAYER_HEADER}\n\n${trimmed}\n`;
}

/**
 * Lists all recipe module names (`*.css` basenames) in `dir`, sorted.
 */
export function listRecipeNames(dir: string): string[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".css"))
    .map((file) => file.replace(/\.css$/, ""))
    .toSorted();
}

/**
 * Reads a recipe CSS file directly from disk and prepends the idempotent
 * canonical `@layer` header for copy-paste documentation recipes.
 */
export function loadRecipeCss(dir: string, name: string): string {
  const filePath = path.join(dir, `${name}.css`);
  const rawCss = readFileSync(filePath, "utf8");
  return formatRecipeCss(rawCss);
}
