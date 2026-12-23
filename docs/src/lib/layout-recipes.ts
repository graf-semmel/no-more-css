import path from "node:path";
import {
  CANONICAL_LAYER_HEADER,
  formatRecipeCss,
  listRecipeNames,
  loadRecipeCss,
  resolveRecipeDir,
} from "./recipe-loader.ts";

const layoutsDir = resolveRecipeDir(
  [
    path.resolve(process.cwd(), "src/layouts/recipes"),
    path.resolve(process.cwd(), "docs/src/layouts/recipes"),
  ],
  path.resolve(process.cwd(), "docs/src/layouts/recipes")
);

export { CANONICAL_LAYER_HEADER };

export function formatLayoutRecipeCss(rawCss: string): string {
  return formatRecipeCss(rawCss);
}

/**
 * Lists all canonical Layer 3 Layout recipe names directly from
 * `docs/src/layouts/recipes/*.css`.
 */
export function listLayoutNames(): string[] {
  return listRecipeNames(layoutsDir);
}

/**
 * Reads a Layer 3 Layout recipe CSS file directly from disk and prepends the
 * idempotent canonical `@layer` header for copy-paste documentation recipes.
 */
export function loadLayoutRecipeCss(layoutName: string): string {
  return loadRecipeCss(layoutsDir, layoutName);
}
