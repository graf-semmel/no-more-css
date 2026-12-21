import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle, transform } from "lightningcss";
import type { Targets } from "lightningcss";

const __filename = fileURLToPath(import.meta.url);
const SRC_DIR = path.dirname(__filename);
const DEFAULT_OUT_DIR = path.resolve(SRC_DIR, "..", "dist");

function encodeTargetVersion(major: number, minor = 0, patch = 0): number {
  return (major << 16) | (minor << 8) | patch;
}

/**
 * Explicit Baseline 2024+ evergreen browser targets so LightningCSS preserves
 * native `@layer`, `light-dark()`, `color-mix()`, `:has()`, and CSS nesting
 * without downleveling.
 */
export const BASELINE_2024_TARGETS: Targets = {
  chrome: encodeTargetVersion(123),
  edge: encodeTargetVersion(123),
  firefox: encodeTargetVersion(130),
  safari: encodeTargetVersion(17, 5),
  ios_saf: encodeTargetVersion(17, 5),
};

export interface CssEntryPoint {
  name: "index" | "core" | "components" | "colors";
  exportKey: "." | "./core" | "./components" | "./colors";
  sourceFile: string;
}

export interface BundleStringOptions {
  filename?: string;
  minify?: boolean;
}

export interface BuildCssOptions {
  srcDir?: string;
  outDir?: string;
}

export interface BuiltEntryPoint {
  name: CssEntryPoint["name"];
  exportKey: CssEntryPoint["exportKey"];
  sourcePath: string;
  outputPath: string;
  minifiedOutputPath: string;
}

export const CSS_ENTRY_POINTS: readonly CssEntryPoint[] = [
  { name: "index", exportKey: ".", sourceFile: "index.css" },
  { name: "core", exportKey: "./core", sourceFile: "core.css" },
  {
    name: "components",
    exportKey: "./components",
    sourceFile: "components.css",
  },
  { name: "colors", exportKey: "./colors", sourceFile: "colors.css" },
];

export function bundleCssString(
  code: string,
  options: BundleStringOptions = {}
): string {
  const result = transform({
    filename: options.filename ?? "input.css",
    code: Buffer.from(code, "utf8"),
    targets: BASELINE_2024_TARGETS,
    minify: options.minify ?? false,
    errorRecovery: false,
  });

  return Buffer.from(result.code).toString("utf8");
}

export async function buildEntryPoint(
  entry: CssEntryPoint,
  options: BuildCssOptions = {}
): Promise<BuiltEntryPoint> {
  const srcDir = options.srcDir ?? SRC_DIR;
  const outDir = options.outDir ?? DEFAULT_OUT_DIR;
  const sourcePath = path.join(srcDir, entry.sourceFile);
  const outputPath = path.join(outDir, `${entry.name}.css`);
  const minifiedOutputPath = path.join(outDir, `${entry.name}.min.css`);

  const bundled = bundle({
    filename: sourcePath,
    targets: BASELINE_2024_TARGETS,
    minify: false,
    errorRecovery: false,
  });
  const minified = bundle({
    filename: sourcePath,
    targets: BASELINE_2024_TARGETS,
    minify: true,
    errorRecovery: false,
  });

  await Promise.all([
    fs.writeFile(outputPath, bundled.code),
    fs.writeFile(minifiedOutputPath, minified.code),
  ]);

  return {
    name: entry.name,
    exportKey: entry.exportKey,
    sourcePath,
    outputPath,
    minifiedOutputPath,
  };
}

export async function buildAllCss(
  options: BuildCssOptions = {}
): Promise<BuiltEntryPoint[]> {
  const outDir = options.outDir ?? DEFAULT_OUT_DIR;
  await fs.mkdir(outDir, { recursive: true });

  return Promise.all(
    CSS_ENTRY_POINTS.map((entry) => buildEntryPoint(entry, options))
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  await buildAllCss();
}
