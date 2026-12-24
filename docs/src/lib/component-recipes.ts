import path from "node:path";
import {
  CANONICAL_LAYER_HEADER,
  formatRecipeCss,
  listRecipeNames,
  loadRecipeCss,
  resolveRecipeDir,
} from "./recipe-loader.ts";

const componentsDir = resolveRecipeDir(
  [
    path.resolve(process.cwd(), "../src/components"),
    path.resolve(process.cwd(), "src/components"),
  ],
  path.resolve(process.cwd(), "src/components")
);

export { CANONICAL_LAYER_HEADER };

export function formatComponentRecipeCss(rawCss: string): string {
  return formatRecipeCss(rawCss);
}

/**
 * Lists all v1 Component module names directly from `src/components/*.css`.
 */
export function listComponentNames(): string[] {
  return listRecipeNames(componentsDir);
}

/**
 * Reads a Component CSS source module directly from disk and prepends the
 * idempotent canonical `@layer` header for copy-paste documentation recipes.
 */
export function loadComponentRecipeCss(componentName: string): string {
  return loadRecipeCss(componentsDir, componentName);
}
