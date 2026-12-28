import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { bundle, transform } from "lightningcss";
import type { Targets, Warning } from "lightningcss";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const SRC_DIR = path.dirname(SCRIPT_PATH);
const REPO_ROOT = path.resolve(SRC_DIR, "..");
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, "dist");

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
  rawBytes: number;
  minifiedBytes: number;
  minifiedGzipBytes: number;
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

export function assertNoWarnings(
  warnings: readonly Warning[],
  filename: string
): void {
  if (warnings.length === 0) {
    return;
  }

  const formatted = warnings.map((warning) => {
    const loc = warning.loc;
    if (loc) {
      return `${loc.filename || filename}:${loc.line}:${loc.column}: ${warning.message}`;
    }
    return `${filename}: ${warning.message}`;
  });

  throw new Error(
    `LightningCSS emitted ${warnings.length} warning(s) in ${filename}:\n${formatted.join("\n")}`
  );
}

export function bundleCssString(
  code: string,
  options: BundleStringOptions = {}
): string {
  const filename = options.filename ?? "input.css";
  const result = transform({
    filename,
    code: Buffer.from(code, "utf8"),
    targets: BASELINE_2024_TARGETS,
    minify: options.minify ?? false,
    errorRecovery: false,
  });

  assertNoWarnings(result.warnings, filename);

  return Buffer.from(result.code).toString("utf8");
}

function bundleFile(filename: string, minify: boolean): Uint8Array {
  const result = bundle({
    filename,
    targets: BASELINE_2024_TARGETS,
    minify,
    errorRecovery: false,
  });

  assertNoWarnings(result.warnings, filename);

  return result.code;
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

  const bundled = bundleFile(sourcePath, false);
  const minified = bundleFile(sourcePath, true);
  const minifiedGzipBytes = zlib.gzipSync(minified, { level: 9 }).byteLength;

  await Promise.all([
    fs.writeFile(outputPath, bundled),
    fs.writeFile(minifiedOutputPath, minified),
  ]);

  return {
    name: entry.name,
    exportKey: entry.exportKey,
    sourcePath,
    outputPath,
    minifiedOutputPath,
    rawBytes: bundled.byteLength,
    minifiedBytes: minified.byteLength,
    minifiedGzipBytes,
  };
}

export function formatBundleSizeSummary(
  entries: readonly BuiltEntryPoint[]
): string {
  if (entries.length === 0) {
    return "";
  }

  const rows = entries.map((entry) => ({
    label: path
      .relative(REPO_ROOT, entry.minifiedOutputPath)
      .split(path.sep)
      .join("/"),
    raw: `${(entry.minifiedBytes / 1024).toFixed(2)} KiB raw`,
    gzip: `${(entry.minifiedGzipBytes / 1024).toFixed(2)} KiB gzip`,
  }));

  const labelWidth = Math.max(...rows.map((row) => row.label.length));
  const rawWidth = Math.max(...rows.map((row) => row.raw.length));

  return rows
    .map(
      (row) =>
        `${row.label.padEnd(labelWidth)}  ${row.raw.padStart(rawWidth)} | ${row.gzip}`
    )
    .join("\n");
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

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT_PATH) {
  const built = await buildAllCss();
  console.log(formatBundleSizeSummary(built));
}
