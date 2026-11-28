import { defineConfig } from "astro/config";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "/no-more-css",
  // Disabled so the Astro dev toolbar does not inject extra overlay UI or
  // interfere with inspecting pure `no-more-css` components during development.
  devToolbar: {
    enabled: false,
  },
  server: {
    port: 3000,
    open: true,
  },
  markdown: {
    syntaxHighlight: "shiki",
  },
  vite: {
    build: {
      cssMinify: "lightningcss",
    },
    resolve: {
      alias: {
        "@acss": path.resolve(__dirname, "../src"),
      },
    },
  },
});
