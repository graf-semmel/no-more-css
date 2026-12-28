import { defineConfig } from "eslint/config";
import css from "@eslint/css";

export default defineConfig([
  {
    ignores: [
      "dist/**",
      "docs/dist/**",
      "docs/.astro/**",
      "node_modules/**",
      "docs/node_modules/**",
      ".worktrees/**",
      ".review/**",
      ".scratch/**",
      "**/*.{js,mjs,cjs,ts,mts,cts}",
    ],
  },
  {
    files: ["src/**/*.css", "docs/**/*.css"],
    plugins: { css },
    language: "css/css",
    rules: {
      "css/use-baseline": ["error", { available: 2024 }],
      "css/no-invalid-properties": ["error", { allowUnknownVariables: true }],
      "css/no-unmatchable-selectors": "error",
    },
  },
]);
