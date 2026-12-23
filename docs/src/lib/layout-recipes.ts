import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * Resolves the `docs/src/layouts/recipes/` directory reliably both in Node
 * tests (cwd = repo root) and in bundled Astro prerender chunks (cwd = docs/).
 */
function resolveLayoutsDir(): string {
  const candidates = [
    path.resolve(process.cwd(), "src/layouts/recipes"),
    path.resolve(process.cwd(), "docs/src/layouts/recipes"),
  ];
  for (const dir of candidates) {
    if (existsSync(dir) && readdirSync(dir).some((f) => f.endsWith(".css"))) {
      return dir;
    }
  }
  return path.resolve(process.cwd(), "docs/src/layouts/recipes");
}

const layoutsDir = resolveLayoutsDir();

export const CANONICAL_LAYER_HEADER =
  "@layer reset, theme, base, layout, components, utilities;";

const LEADING_LAYER_HEADER_RE =
  /^\s*@layer\s+reset\s*,\s*theme\s*,\s*base\s*,\s*layout\s*,\s*components\s*,\s*utilities\s*;/;

/**
 * Ensures a copy-pasteable Layer 3 Layout recipe opens with the idempotent
 * canonical cascade layer order statement without duplicating it.
 */
export function formatLayoutRecipeCss(rawCss: string): string {
  const trimmed = rawCss.trim();
  if (LEADING_LAYER_HEADER_RE.test(trimmed)) {
    return trimmed + "\n";
  }
  return `${CANONICAL_LAYER_HEADER}\n\n${trimmed}\n`;
}

/**
 * Lists all canonical Layer 3 Layout recipe names directly from
 * `docs/src/layouts/recipes/*.css`.
 */
export function listLayoutNames(): string[] {
  return readdirSync(layoutsDir)
    .filter((file) => file.endsWith(".css"))
    .map((file) => file.replace(/\.css$/, ""))
    .sort();
}

/**
 * Reads a Layer 3 Layout recipe CSS file directly from disk and prepends the
 * idempotent canonical `@layer` header for copy-paste documentation recipes.
 */
export function loadLayoutRecipeCss(layoutName: string): string {
  const filePath = path.join(layoutsDir, `${layoutName}.css`);
  const rawCss = readFileSync(filePath, "utf8");
  return formatLayoutRecipeCss(rawCss);
}
