import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import type { Browser, Page } from "playwright";
import {
  buildAllCss,
  buildEntryPoint,
  CSS_ENTRY_POINTS,
  type CssEntryPoint,
} from "../src/build-css.ts";
import {
  FIXTURE_RELATIVE_PATH,
  REPO_ROOT,
  resolveContainedPath,
} from "../tests/rendered/fixture-paths.ts";
import {
  launchBrowser,
  openKitchenSinkPage,
  THEMES,
  VIEWPORT_ENTRIES,
  VIRTUAL_ORIGIN,
  waitForTransitions,
  type BrowserName,
  type ThemeMode,
  type ViewportName,
} from "../tests/rendered/harness.ts";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const DEFAULT_INSPECT_DIR = path.join(REPO_ROOT, ".inspect");
const DEFAULT_REVIEW_DIR = path.join(REPO_ROOT, ".review");
const DEFAULT_FIXTURE = FIXTURE_RELATIVE_PATH.replace(/^\/+/, "");
const DEFAULT_CSS_NAME: CssEntryPoint["name"] = "core";
const SECTION_SELECTOR = "header[id], main > section[id], footer[id]";
const PIXELMATCH_THRESHOLD = 0.1;
const COMPOSITE_GAP = 2;
const COMPOSITE_HORIZONTAL_MAX_WIDTH = 1600;
const SOFT_MAX_BYTES = 250 * 1024;
const SOFT_MAX_DIMENSION = 1600;
const VALID_CSS_NAMES = CSS_ENTRY_POINTS.map((entry) => entry.name);

const USAGE = [
  "Usage:",
  "  npm run visual:inspect -- <#section> [--fixture=path] [--css=core] [--theme=light|dark]",
  "    [--viewport=WxH] [--browser=chromium|firefox|webkit] [--dir=ltr|rtl] [--forced-colors]",
  "    [--hover=sel] [--focus=sel] [--open=sel] [--png] [--out=path.png] [--no-build]",
  "  npm run visual:diff -- [--base=ref] [--fixture=path] [--css=core] [--no-build]",
].join("\n");

export type TextDirection = "ltr" | "rtl";
export type CompositeLayout = "horizontal" | "vertical";

export interface DiffOptions {
  base: string | undefined;
  fixture: string;
  css: CssEntryPoint["name"];
  noBuild: boolean;
}

export interface InspectOptions {
  section: string;
  fixture: string;
  css: CssEntryPoint["name"];
  theme: ThemeMode;
  width: number;
  height: number;
  browser: BrowserName;
  dir: TextDirection;
  forcedColors: boolean;
  hover: string | undefined;
  focus: string | undefined;
  open: string | undefined;
  png: boolean;
  outPath: string;
  noBuild: boolean;
}

export interface DiffDeps {
  browser?: Browser;
  reviewDir?: string;
  distDir?: string;
  repoRoot?: string;
}

export interface InspectDeps {
  browser?: Browser;
  distDir?: string;
  repoRoot?: string;
}

export interface CompositeDiffResult {
  changed: boolean;
  mismatchedPixels: number;
  totalPixels: number;
  diffPercent: number;
  dimensionChanged: boolean;
  compositeBuffer: Buffer | null;
  layout: CompositeLayout | null;
}

export interface DiffCaptureRecord {
  viewport: ViewportName;
  theme: ThemeMode;
  compositeFile: string | null;
  changed: boolean;
  diffPercent: number;
  dimensionChanged: boolean;
}

export interface DiffSectionRecord {
  id: string;
  label: string;
  captures: DiffCaptureRecord[];
}

export interface DiffResult {
  baseRef: string;
  fixturePath: string;
  cssBundle: CssEntryPoint["name"];
  missingBaseline: boolean;
  sections: DiffSectionRecord[];
  stdout: string;
}

export interface InspectResult {
  section: string;
  theme: ThemeMode;
  width: number;
  height: number;
  box: string;
  overflowX: boolean;
  captureScope: "section" | "viewport";
  aria: string;
  pngPath: string | null;
  pngWidth: number | null;
  pngHeight: number | null;
  pngBytes: number | null;
  warnings: string[];
  stdout: string;
}

interface BaselineCssResult {
  missingBaseline: boolean;
  css: string;
  minCss: string;
}

interface DiscoveredSection {
  id: string;
  label: string;
}

function validateFlagValue(
  raw: string | undefined,
  flag: string,
  description: string
): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const value = raw.trim();
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} requires ${description}.`);
  }
  return value;
}

function parseEnum<T extends string>(
  raw: string | undefined,
  flag: string,
  allowed: readonly T[],
  fallback: T
): T {
  const value = validateFlagValue(raw, flag, allowed.join(", "));
  if (value === undefined) {
    return fallback;
  }
  if (!allowed.includes(value as T)) {
    throw new Error(`Invalid ${flag}="${value}". Use ${allowed.join(", ")}.`);
  }
  return value as T;
}

function resolveCssEntry(rawValue?: string): CssEntryPoint {
  if (rawValue === undefined) {
    return CSS_ENTRY_POINTS.find((entry) => entry.name === DEFAULT_CSS_NAME)!;
  }
  const normalized = rawValue
    .trim()
    .replace(/^\/+/, "")
    .replace(/^dist\//, "")
    .replace(/\.min\.css$/, "")
    .replace(/\.css$/, "");
  const match = CSS_ENTRY_POINTS.find((entry) => entry.name === normalized);
  if (!match) {
    throw new Error(
      `Invalid --css value "${rawValue}". Expected one of: ${VALID_CSS_NAMES.join(", ")}.`
    );
  }
  return match;
}

function resolveFixturePath(rawFixture?: string): string {
  if (rawFixture === undefined) {
    return DEFAULT_FIXTURE;
  }
  const normalized = rawFixture.replace(/^\.?\//, "");
  if (!resolveContainedPath(REPO_ROOT, normalized)) {
    throw new Error(
      `Invalid --fixture path "${rawFixture}". Path must stay within the repository root.`
    );
  }
  return normalized;
}

function sanitizeSlug(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDiffPercent(diffPercent: number): string {
  if (diffPercent > 0 && diffPercent < 0.01) {
    return "<0.01%";
  }
  return `${diffPercent.toFixed(2)}%`;
}

function shortBaseRef(baseRef: string): string {
  return /^[0-9a-f]{40}$/i.test(baseRef) ? baseRef.slice(0, 7) : baseRef;
}

function runGit(
  cwd: string,
  args: readonly string[],
  env?: NodeJS.ProcessEnv
): string {
  return execFileSync("git", [...args], {
    cwd,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export function parseDiffArgs(argv: readonly string[]): DiffOptions {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      base: { type: "string" },
      fixture: { type: "string" },
      css: { type: "string" },
      "no-build": { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  const base = validateFlagValue(values.base, "--base", "a non-empty git ref");
  const rawFixture = validateFlagValue(
    values.fixture,
    "--fixture",
    "a non-empty file path"
  );
  const rawCss = validateFlagValue(values.css, "--css", "a CSS bundle name");

  return {
    base,
    fixture: resolveFixturePath(rawFixture),
    css: resolveCssEntry(rawCss).name,
    noBuild: Boolean(values["no-build"]),
  };
}

export function parseInspectArgs(argv: readonly string[]): InspectOptions {
  const { values, positionals } = parseArgs({
    args: [...argv],
    options: {
      section: { type: "string" },
      fixture: { type: "string" },
      css: { type: "string" },
      theme: { type: "string" },
      viewport: { type: "string" },
      browser: { type: "string" },
      dir: { type: "string" },
      "forced-colors": { type: "boolean", default: false },
      hover: { type: "string" },
      focus: { type: "string" },
      open: { type: "string" },
      png: { type: "boolean", default: false },
      out: { type: "string" },
      "no-build": { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: true,
  });

  if (positionals.length > 1) {
    throw new Error(
      `Unexpected argument "${positionals[1]}". Pass only one section anchor.`
    );
  }

  const flagSection = validateFlagValue(
    values.section,
    "--section",
    "a non-empty section anchor (e.g. #forms-sibling)"
  );
  const positionalSection = positionals[0]?.trim();
  if (flagSection && positionalSection) {
    throw new Error(
      `Specify the section either positionally ("${positionalSection}") or via --section="${flagSection}", not both.`
    );
  }

  let section = flagSection ?? positionalSection ?? "";
  if (!section) {
    throw new Error(`Missing section anchor.\n${USAGE}`);
  }
  if (!section.startsWith("#")) {
    section = `#${section}`;
  }
  const rawSlug = section.slice(1);
  if (!rawSlug) {
    throw new Error(`Invalid section "${section}". Expected a non-empty ID.`);
  }

  const rawFixture = validateFlagValue(
    values.fixture,
    "--fixture",
    "a non-empty file path"
  );
  const rawCss = validateFlagValue(values.css, "--css", "a CSS bundle name");

  const theme = parseEnum(values.theme, "--theme", ["light", "dark"], "light");

  const rawViewport = validateFlagValue(
    values.viewport,
    "--viewport",
    "WxH (e.g. 375x812 or 1280x800)"
  );
  let width = 1280;
  let height = 800;
  if (rawViewport !== undefined) {
    const match = rawViewport.match(/^(\d+)x(\d+)$/i);
    if (!match) {
      throw new Error(
        `Invalid --viewport="${rawViewport}". Expected WxH (e.g. 375x812).`
      );
    }
    width = Number(match[1]);
    height = Number(match[2]);
    if (width <= 0 || height <= 0) {
      throw new Error("Viewport width and height must be positive integers.");
    }
  }

  const browser = parseEnum(
    values.browser,
    "--browser",
    ["chromium", "firefox", "webkit"],
    "chromium"
  );
  const dir = parseEnum(values.dir, "--dir", ["ltr", "rtl"], "ltr");

  const hover = validateFlagValue(values.hover, "--hover", "a CSS selector");
  const focus = validateFlagValue(values.focus, "--focus", "a CSS selector");
  const open = validateFlagValue(values.open, "--open", "a CSS selector");
  const rawOut = validateFlagValue(values.out, "--out", "a file path");
  const slug = sanitizeSlug(rawSlug);
  const outPath = rawOut
    ? path.isAbsolute(rawOut)
      ? rawOut
      : path.resolve(REPO_ROOT, rawOut)
    : path.join(DEFAULT_INSPECT_DIR, `${slug}-${theme}-${width}x${height}.png`);

  return {
    section,
    fixture: resolveFixturePath(rawFixture),
    css: resolveCssEntry(rawCss).name,
    theme,
    width,
    height,
    browser,
    dir,
    forcedColors: Boolean(values["forced-colors"]),
    hover,
    focus,
    open,
    png: Boolean(values.png) || rawOut !== undefined,
    outPath,
    noBuild: Boolean(values["no-build"]),
  };
}

function cropPng(src: PNG, width: number, height: number): PNG {
  const dst = new PNG({ width, height, fill: true });
  PNG.bitblt(src, dst, 0, 0, width, height, 0, 0);
  return dst;
}

function fillOpaque(png: PNG, r: number, g: number, b: number): void {
  const data = png.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  }
}

export function compareAndCompositePngs(
  beforeBuf: Buffer,
  afterBuf: Buffer
): CompositeDiffResult {
  const beforePng = PNG.sync.read(beforeBuf);
  const afterPng = PNG.sync.read(afterBuf);
  const dimensionChanged =
    beforePng.width !== afterPng.width || beforePng.height !== afterPng.height;

  const maxWidth = Math.max(beforePng.width, afterPng.width);
  const maxHeight = Math.max(beforePng.height, afterPng.height);
  const totalPixels = maxWidth * maxHeight;
  const diffPng = new PNG({ width: maxWidth, height: maxHeight, fill: true });
  let mismatchedPixels = 0;

  if (!dimensionChanged) {
    mismatchedPixels = pixelmatch(
      beforePng.data,
      afterPng.data,
      diffPng.data,
      maxWidth,
      maxHeight,
      { threshold: PIXELMATCH_THRESHOLD, includeAA: false }
    );
  } else {
    const overlapW = Math.min(beforePng.width, afterPng.width);
    const overlapH = Math.min(beforePng.height, afterPng.height);
    if (overlapW > 0 && overlapH > 0) {
      const beforeCrop = cropPng(beforePng, overlapW, overlapH);
      const afterCrop = cropPng(afterPng, overlapW, overlapH);
      const overlapDiff = new PNG({ width: overlapW, height: overlapH });
      mismatchedPixels += pixelmatch(
        beforeCrop.data,
        afterCrop.data,
        overlapDiff.data,
        overlapW,
        overlapH,
        { threshold: PIXELMATCH_THRESHOLD, includeAA: false }
      );
      PNG.bitblt(overlapDiff, diffPng, 0, 0, overlapW, overlapH, 0, 0);
    }
    for (let y = 0; y < maxHeight; y += 1) {
      for (let x = 0; x < maxWidth; x += 1) {
        if (x < overlapW && y < overlapH) {
          continue;
        }
        const inBefore = x < beforePng.width && y < beforePng.height;
        const inAfter = x < afterPng.width && y < afterPng.height;
        if (inBefore !== inAfter) {
          const idx = (y * maxWidth + x) * 4;
          diffPng.data[idx] = 255;
          diffPng.data[idx + 1] = 0;
          diffPng.data[idx + 2] = 0;
          diffPng.data[idx + 3] = 255;
          mismatchedPixels += 1;
        }
      }
    }
  }

  const changed = dimensionChanged || mismatchedPixels > 0;
  const diffPercent =
    totalPixels > 0 ? (mismatchedPixels / totalPixels) * 100 : 0;
  if (!changed) {
    return {
      changed: false,
      mismatchedPixels: 0,
      totalPixels,
      diffPercent: 0,
      dimensionChanged: false,
      compositeBuffer: null,
      layout: null,
    };
  }

  const horizWidth =
    beforePng.width + afterPng.width + diffPng.width + COMPOSITE_GAP * 2;
  const layout: CompositeLayout =
    horizWidth <= COMPOSITE_HORIZONTAL_MAX_WIDTH ? "horizontal" : "vertical";

  const compositeWidth = layout === "horizontal" ? horizWidth : maxWidth;
  const compositeHeight =
    layout === "horizontal"
      ? maxHeight
      : beforePng.height + afterPng.height + diffPng.height + COMPOSITE_GAP * 2;

  const composite = new PNG({
    width: compositeWidth,
    height: compositeHeight,
  });
  fillOpaque(composite, 110, 110, 110);

  let offset = 0;
  for (const panel of [beforePng, afterPng, diffPng]) {
    const x = layout === "horizontal" ? offset : 0;
    const y = layout === "vertical" ? offset : 0;
    PNG.bitblt(panel, composite, 0, 0, panel.width, panel.height, x, y);
    offset +=
      (layout === "horizontal" ? panel.width : panel.height) + COMPOSITE_GAP;
  }

  return {
    changed: true,
    mismatchedPixels,
    totalPixels,
    diffPercent,
    dimensionChanged,
    compositeBuffer: PNG.sync.write(composite),
    layout,
  };
}

export function formatDiffStdout(
  sections: readonly DiffSectionRecord[],
  baseRef: string,
  reviewDirRel = ".review"
): string {
  const shortBase = shortBaseRef(baseRef);
  const changedCaptures = sections.flatMap((section) =>
    section.captures
      .filter((capture) => capture.changed)
      .map((capture) => ({ id: section.id, capture }))
  );

  if (changedCaptures.length === 0) {
    return `Visual diff clean (0/${sections.length} sections changed vs ${shortBase}).`;
  }

  const changedSectionCount = sections.filter((section) =>
    section.captures.some((capture) => capture.changed)
  ).length;
  const normalizedDir = reviewDirRel.replaceAll("\\", "/").replace(/\/+$/, "");
  const lines = [
    `Visual diff: ${changedSectionCount}/${sections.length} sections changed vs ${shortBase} (${changedCaptures.length} capture(s)):`,
  ];
  for (const { id, capture } of changedCaptures) {
    const resized = capture.dimensionChanged ? " (resized)" : "";
    const filePart = capture.compositeFile
      ? ` -> ${path.posix.join(normalizedDir, capture.compositeFile)}`
      : "";
    lines.push(
      `- #${id} (${capture.viewport}, ${capture.theme}) — ${formatDiffPercent(capture.diffPercent)} changed${resized}${filePart}`
    );
  }
  return lines.join("\n");
}

function renderDiffHtml(model: {
  baseRef: string;
  fixturePath: string;
  cssBundle: string;
  missingBaseline: boolean;
  sections: readonly DiffSectionRecord[];
}): string {
  const liveHref = escapeHtml(`../${model.fixturePath.replace(/^\/+/, "")}`);
  const changedSections = model.sections.filter((section) =>
    section.captures.some((capture) => capture.changed)
  );
  const banner = model.missingBaseline
    ? `<p class="banner"><strong>Baseline missing:</strong> <code>${escapeHtml(model.baseRef)}</code> has no source for <code>${escapeHtml(model.cssBundle)}</code>; Before panels use empty CSS.</p>`
    : "";
  const body =
    changedSections.length === 0
      ? `<p>No visual changes detected across ${model.sections.length} section(s).</p>`
      : changedSections
          .map((section) => {
            const items = section.captures
              .filter((c) => c.changed && c.compositeFile)
              .map((c) => {
                const resized = c.dimensionChanged ? " · resized" : "";
                const label = `${c.viewport} · ${c.theme} (${formatDiffPercent(c.diffPercent)} changed${resized})`;
                return `<figure><figcaption>${escapeHtml(label)}</figcaption><img src="${escapeHtml(c.compositeFile!)}" alt="${escapeHtml(section.id)} ${escapeHtml(label)}" loading="lazy" /></figure>`;
              })
              .join("\n");
            return `<section><h2>${escapeHtml(section.label)} <code>#${escapeHtml(section.id)}</code></h2>${items}</section>`;
          })
          .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Visual Diff — ${escapeHtml(model.cssBundle)}</title>
  <style>
    :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
    body { margin: 1.5rem; background: Canvas; color: CanvasText; line-height: 1.45; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 1rem; border-bottom: 1px solid color-mix(in srgb, CanvasText 20%, Canvas); padding-bottom: 1rem; margin-bottom: 1.5rem; }
    .banner { padding: 0.75rem 1rem; border: 1px solid #d97706; background: color-mix(in srgb, #d97706 14%, Canvas); }
    figure { margin: 0 0 1.25rem; }
    figcaption { font-size: 0.85rem; margin-bottom: 0.35rem; }
    img { display: block; max-width: 100%; height: auto; border: 1px solid color-mix(in srgb, CanvasText 20%, Canvas); }
  </style>
</head>
<body>
  <header>
    <div>
      <h1 style="margin:0;font-size:1.4rem;">Visual Diff</h1>
      <p style="margin:0.25rem 0 0;font-size:0.9rem;">Base: <code>${escapeHtml(shortBaseRef(model.baseRef))}</code> · Fixture: <code>${escapeHtml(model.fixturePath)}</code> · Bundle: <code>${escapeHtml(model.cssBundle)}</code></p>
    </div>
    <a href="${liveHref}">Open Live Fixture</a>
  </header>
  ${banner}
  <main>${body}</main>
</body>
</html>
`;
}

export function resolveBaseRef(
  repoRoot: string,
  explicitBase?: string
): string {
  if (explicitBase !== undefined) {
    const trimmed = explicitBase.trim();
    if (!trimmed) {
      throw new Error("Invalid --base ref: value cannot be empty.");
    }
    try {
      runGit(repoRoot, ["rev-parse", "--verify", `${trimmed}^{commit}`]);
    } catch {
      throw new Error(
        `Invalid --base ref "${trimmed}". Could not resolve to a commit.`
      );
    }
    return trimmed;
  }

  const branch = runGit(repoRoot, ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch === "main") {
    return "HEAD";
  }

  for (const candidate of ["main", "origin/main"]) {
    try {
      return runGit(repoRoot, ["merge-base", "HEAD", candidate]);
    } catch {
      // Try next fallback candidate.
    }
  }

  throw new Error(
    'Could not resolve merge-base against "main" or "origin/main". Pass --base=<ref> explicitly.'
  );
}

async function buildBaselineCss(options: {
  repoRoot: string;
  baseRef: string;
  entry: CssEntryPoint;
}): Promise<BaselineCssResult> {
  runGit(options.repoRoot, [
    "rev-parse",
    "--verify",
    `${options.baseRef}^{commit}`,
  ]);

  let hasSrcTree = false;
  try {
    hasSrcTree =
      runGit(options.repoRoot, ["cat-file", "-t", `${options.baseRef}:src`]) ===
      "tree";
  } catch {
    hasSrcTree = false;
  }
  if (!hasSrcTree) {
    return { missingBaseline: true, css: "", minCss: "" };
  }

  const tmpDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "no-more-css-visual-")
  );
  const tmpSrcDir = path.join(tmpDir, "src");
  const tmpOutDir = path.join(tmpDir, "dist");
  const tmpIndexFile = path.join(tmpDir, "index");

  try {
    await fs.mkdir(tmpSrcDir, { recursive: true });
    await fs.mkdir(tmpOutDir, { recursive: true });

    const gitEnv: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_INDEX_FILE: tmpIndexFile,
    };
    runGit(options.repoRoot, ["read-tree", `${options.baseRef}:src`], gitEnv);
    runGit(
      options.repoRoot,
      ["checkout-index", "-a", "-f", `--prefix=${tmpSrcDir}${path.sep}`],
      gitEnv
    );

    const entrySourcePath = path.join(tmpSrcDir, options.entry.sourceFile);
    if (!(await fileExists(entrySourcePath))) {
      return { missingBaseline: true, css: "", minCss: "" };
    }

    const built = await buildEntryPoint(options.entry, {
      srcDir: tmpSrcDir,
      outDir: tmpOutDir,
    });
    const [css, minCss] = await Promise.all([
      fs.readFile(built.outputPath, "utf8"),
      fs.readFile(built.minifiedOutputPath, "utf8"),
    ]);
    return { missingBaseline: false, css, minCss };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function prepareRun(
  options: { fixture: string; css: CssEntryPoint["name"]; noBuild: boolean },
  deps: { repoRoot?: string; distDir?: string }
): Promise<{ repoRoot: string; entry: CssEntryPoint }> {
  const repoRoot = deps.repoRoot ?? REPO_ROOT;
  const entry = resolveCssEntry(options.css);
  const fixtureAbsPath = resolveContainedPath(repoRoot, options.fixture);
  if (!fixtureAbsPath || !(await fileExists(fixtureAbsPath))) {
    throw new Error(`Fixture file not found: ${options.fixture}`);
  }
  if (!options.noBuild) {
    await buildAllCss(deps.distDir ? { outDir: deps.distDir } : {});
  }
  return { repoRoot, entry };
}

async function withBrowser<T>(
  browserName: BrowserName,
  existing: Browser | undefined,
  fn: (browser: Browser) => Promise<T>
): Promise<T> {
  const browser = existing ?? (await launchBrowser(browserName));
  try {
    return await fn(browser);
  } finally {
    if (!existing) {
      await browser.close();
    }
  }
}

export async function runDiff(
  options: DiffOptions,
  deps: DiffDeps = {}
): Promise<DiffResult> {
  const { repoRoot, entry } = await prepareRun(options, deps);
  const reviewDir = deps.reviewDir ?? DEFAULT_REVIEW_DIR;
  const baseRef = resolveBaseRef(repoRoot, options.base);

  const baseline = await buildBaselineCss({ repoRoot, baseRef, entry });
  const overrides = new Map<string, string | Buffer>([
    [`/dist/${entry.name}.min.css`, baseline.minCss],
    [`/dist/${entry.name}.css`, baseline.css],
  ]);
  const fixtureUrl = `${VIRTUAL_ORIGIN}/${options.fixture}`;

  const pairs = VIEWPORT_ENTRIES.flatMap(([viewportName, viewport]) =>
    THEMES.map((theme) => ({ viewportName, viewport, theme }))
  );

  interface PairResult {
    viewportName: ViewportName;
    theme: ThemeMode;
    discovered: DiscoveredSection[];
    captures: Array<{
      id: string;
      record: DiffCaptureRecord;
      compositeBuffer: Buffer | null;
    }>;
  }

  const settled: PromiseSettledResult<PairResult>[] = await withBrowser(
    "chromium",
    deps.browser,
    (browser) =>
      Promise.allSettled(
        pairs.map(async ({ viewportName, viewport, theme }) => {
          let overrideHits = 0;
          const httpErrors: string[] = [];

          function trackRequest(
            pathname: string,
            info: { overridden: boolean; status: number }
          ): void {
            if (info.overridden) {
              overrideHits += 1;
            }
            if (info.status >= 400 && pathname !== "/favicon.ico") {
              httpErrors.push(`HTTP ${info.status}: ${pathname}`);
            }
          }

          const [beforeSession, afterSession] = await Promise.all([
            openKitchenSinkPage(browser, fixtureUrl, {
              viewport,
              theme,
              virtualOrigin: {
                rootDir: repoRoot,
                overrides,
                onRequest: trackRequest,
              },
            }),
            openKitchenSinkPage(browser, fixtureUrl, {
              viewport,
              theme,
              virtualOrigin: { rootDir: repoRoot, onRequest: trackRequest },
            }),
          ]);

          try {
            const allErrors = [...beforeSession.errors, ...afterSession.errors];
            if (allErrors.length > 0) {
              throw new Error(
                `Fixture errors (${viewportName}/${theme}): ${allErrors.join("; ")}`
              );
            }
            if (httpErrors.length > 0) {
              throw new Error(
                `HTTP errors (${viewportName}/${theme}): ${httpErrors.join("; ")}`
              );
            }
            if (overrideHits === 0) {
              throw new Error(
                `Fixture "${options.fixture}" did not request CSS bundle "${entry.name}" (/dist/${entry.name}.min.css).`
              );
            }

            const discovered = await afterSession.page.evaluate((selector) => {
              return Array.from(document.querySelectorAll(selector)).map(
                (el) => {
                  const id = el.id;
                  const heading = el.querySelector("h1, h2, h3");
                  const label = heading?.textContent?.trim() || id;
                  return { id, label };
                }
              );
            }, SECTION_SELECTOR);

            if (discovered.length === 0) {
              throw new Error(
                `No matching sections (${SECTION_SELECTOR}) found in fixture "${options.fixture}".`
              );
            }

            const captures: PairResult["captures"] = [];
            for (const section of discovered) {
              const selector = `[id="${section.id.replaceAll('"', '\\"')}"]`;
              const [beforeBuf, afterBuf] = await Promise.all([
                beforeSession.page
                  .locator(selector)
                  .first()
                  .screenshot({ animations: "disabled" }),
                afterSession.page
                  .locator(selector)
                  .first()
                  .screenshot({ animations: "disabled" }),
              ]);
              const diff = compareAndCompositePngs(beforeBuf, afterBuf);
              const compositeFile =
                diff.changed && diff.compositeBuffer
                  ? `${sanitizeSlug(section.id)}-${viewportName}-${theme}.png`
                  : null;
              captures.push({
                id: section.id,
                compositeBuffer: diff.compositeBuffer,
                record: {
                  viewport: viewportName,
                  theme,
                  compositeFile,
                  changed: diff.changed,
                  diffPercent: diff.diffPercent,
                  dimensionChanged: diff.dimensionChanged,
                },
              });
            }

            return { viewportName, theme, discovered, captures };
          } finally {
            await Promise.all([
              beforeSession.context.close(),
              afterSession.context.close(),
            ]);
          }
        })
      )
  );

  for (const outcome of settled) {
    if (outcome.status === "rejected") {
      throw outcome.reason;
    }
  }

  const pairResults = settled.map(
    (outcome) => (outcome as PromiseFulfilledResult<PairResult>).value
  );
  const firstOrder = pairResults[0]!.discovered;
  const sectionsById = new Map<string, DiffSectionRecord>();
  for (const sec of firstOrder) {
    sectionsById.set(sec.id, { id: sec.id, label: sec.label, captures: [] });
  }

  await fs.rm(reviewDir, { recursive: true, force: true });
  await fs.mkdir(reviewDir, { recursive: true });

  const writes: Promise<void>[] = [];
  for (const pair of pairResults) {
    for (const capture of pair.captures) {
      let sectionRecord = sectionsById.get(capture.id);
      if (!sectionRecord) {
        const meta = pair.discovered.find((d) => d.id === capture.id);
        sectionRecord = {
          id: capture.id,
          label: meta?.label ?? capture.id,
          captures: [],
        };
        sectionsById.set(capture.id, sectionRecord);
      }
      sectionRecord.captures.push(capture.record);
      if (capture.record.compositeFile && capture.compositeBuffer) {
        writes.push(
          fs.writeFile(
            path.join(reviewDir, capture.record.compositeFile),
            capture.compositeBuffer
          )
        );
      }
    }
  }

  const sections = Array.from(sectionsById.values());
  const html = renderDiffHtml({
    baseRef,
    fixturePath: options.fixture,
    cssBundle: entry.name,
    missingBaseline: baseline.missingBaseline,
    sections,
  });
  writes.push(fs.writeFile(path.join(reviewDir, "index.html"), html, "utf8"));
  await Promise.all(writes);

  const reviewDirRel =
    path.relative(repoRoot, reviewDir).split(path.sep).join("/") || ".review";
  const stdout = formatDiffStdout(sections, baseRef, reviewDirRel);
  return {
    baseRef,
    fixturePath: options.fixture,
    cssBundle: entry.name,
    missingBaseline: baseline.missingBaseline,
    sections,
    stdout,
  };
}

async function applyOpen(
  page: Page,
  selector: string
): Promise<{ topLayer: boolean }> {
  const target = page.locator(selector).first();
  if ((await target.count()) === 0) {
    throw new Error(`Selector "${selector}" for --open was not found.`);
  }
  const outcome = await target.evaluate((el) => {
    if (el instanceof HTMLDialogElement) {
      if (!el.open) {
        el.showModal();
      }
      return { supported: true, topLayer: true };
    }
    if (el instanceof HTMLElement && el.hasAttribute("popover")) {
      if (!el.matches(":popover-open")) {
        el.showPopover();
      }
      return { supported: true, topLayer: true };
    }
    if (el instanceof HTMLDetailsElement) {
      el.open = true;
      return { supported: true, topLayer: false };
    }
    return { supported: false, topLayer: false };
  });
  if (!outcome.supported) {
    throw new Error(
      `Element matching "${selector}" is not a <dialog>, [popover], or <details> element.`
    );
  }
  await waitForTransitions(page);
  return { topLayer: outcome.topLayer };
}

async function applyKeyboardFocus(page: Page, selector: string): Promise<void> {
  const target = page.locator(selector).first();
  if ((await target.count()) === 0) {
    throw new Error(`Selector "${selector}" for --focus was not found.`);
  }
  await target.scrollIntoViewIfNeeded();
  await page.keyboard.press("Tab");
  await target.focus();

  const initial = await target.evaluate((el) => ({
    isActive: document.activeElement === el,
    matchesFocusVisible: el.matches(":focus-visible"),
  }));
  if (initial.isActive && !initial.matchesFocusVisible) {
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
    for (let step = 0; step < 200; step += 1) {
      await page.keyboard.press("Tab");
      if (await target.evaluate((el) => document.activeElement === el)) {
        break;
      }
    }
  }

  const final = await target.evaluate((el) => ({
    isActive: document.activeElement === el,
    matchesFocusVisible: el.matches(":focus-visible"),
  }));
  if (!final.isActive || !final.matchesFocusVisible) {
    throw new Error(
      `Element matching "${selector}" could not receive keyboard :focus-visible focus.`
    );
  }
  await waitForTransitions(page);
}

export async function runInspect(
  options: InspectOptions,
  deps: InspectDeps = {}
): Promise<InspectResult> {
  const { repoRoot, entry } = await prepareRun(options, deps);
  const targetCssPaths = new Set([
    `/dist/${entry.name}.min.css`,
    `/dist/${entry.name}.css`,
  ]);
  const httpErrors: string[] = [];
  let cssLoaded = false;

  return withBrowser(options.browser, deps.browser, async (browser) => {
    const { context, page, errors } = await openKitchenSinkPage(
      browser,
      `${VIRTUAL_ORIGIN}/${options.fixture}`,
      {
        viewport: { width: options.width, height: options.height },
        theme: options.theme,
        forcedColors: options.forcedColors ? "active" : "none",
        dir: options.dir,
        virtualOrigin: {
          rootDir: repoRoot,
          onRequest(pathname, info) {
            if (info.status >= 400 && pathname !== "/favicon.ico") {
              httpErrors.push(`HTTP ${info.status}: ${pathname}`);
            }
            if (info.status === 200 && targetCssPaths.has(pathname)) {
              cssLoaded = true;
            }
          },
        },
      }
    );

    try {
      if (errors.length > 0) {
        throw new Error(`Fixture errors: ${errors.join("; ")}`);
      }
      if (httpErrors.length > 0) {
        throw new Error(`HTTP errors: ${httpErrors.join("; ")}`);
      }
      if (!cssLoaded) {
        throw new Error(
          `Fixture "${options.fixture}" did not load CSS bundle "${entry.name}" (/dist/${entry.name}.min.css).`
        );
      }

      const sectionLocator = page.locator(options.section).first();
      if ((await sectionLocator.count()) === 0) {
        throw new Error(
          `Section "${options.section}" was not found in "${options.fixture}".`
        );
      }

      let captureScope: "section" | "viewport" = "section";
      if (options.open) {
        await sectionLocator.scrollIntoViewIfNeeded();
        const opened = await applyOpen(page, options.open);
        if (opened.topLayer) {
          captureScope = "viewport";
        }
      }
      if (options.focus) {
        await applyKeyboardFocus(page, options.focus);
      }
      if (options.hover) {
        const target = page.locator(options.hover).first();
        if ((await target.count()) === 0) {
          throw new Error(
            `Selector "${options.hover}" for --hover was not found.`
          );
        }
        await target.hover();
        await waitForTransitions(page);
      }

      const bbox = await sectionLocator.boundingBox();
      const box = bbox
        ? `${Math.round(bbox.width)}x${Math.round(bbox.height)}`
        : "none";
      const overflowX = await sectionLocator.evaluate((el) => {
        const doc = document.documentElement;
        return (
          el.scrollWidth > el.clientWidth + 1 ||
          doc.scrollWidth > doc.clientWidth + 1
        );
      });
      const aria = await sectionLocator.ariaSnapshot();

      const header = `${options.section} | ${options.theme} ${options.width}x${options.height} | box: ${box} | overflowX: ${overflowX} | scope: ${captureScope}`;
      const lines = [header];

      let pngPath: string | null = null;
      let pngWidth: number | null = null;
      let pngHeight: number | null = null;
      let pngBytes: number | null = null;
      const warnings: string[] = [];

      if (options.png) {
        const pngBuf =
          captureScope === "viewport"
            ? await page.screenshot({ fullPage: false })
            : await sectionLocator.screenshot();
        if (pngBuf.length < 24 || pngBuf.toString("ascii", 12, 16) !== "IHDR") {
          throw new Error(
            `Captured buffer is not a valid PNG: ${options.outPath}`
          );
        }
        await fs.mkdir(path.dirname(options.outPath), { recursive: true });
        await fs.writeFile(options.outPath, pngBuf);
        pngPath = options.outPath;
        pngWidth = pngBuf.readUInt32BE(16);
        pngHeight = pngBuf.readUInt32BE(20);
        pngBytes = pngBuf.length;
        const kib = (pngBytes / 1024).toFixed(1);
        lines.push(
          `Saved ${options.outPath} (${pngWidth}x${pngHeight}px, ${kib} KiB)`
        );
        if (pngBytes > SOFT_MAX_BYTES) {
          warnings.push(`payload ${kib} KiB exceeds 250 KiB budget`);
        }
        if (pngWidth > SOFT_MAX_DIMENSION || pngHeight > SOFT_MAX_DIMENSION) {
          warnings.push(
            `dimensions ${pngWidth}x${pngHeight}px exceed ${SOFT_MAX_DIMENSION}px budget`
          );
        }
        if (warnings.length > 0) {
          lines.push(`WARNING: ${warnings.join("; ")}`);
        }
      }

      lines.push(aria);
      return {
        section: options.section,
        theme: options.theme,
        width: options.width,
        height: options.height,
        box,
        overflowX,
        captureScope,
        aria,
        pngPath,
        pngWidth,
        pngHeight,
        pngBytes,
        warnings,
        stdout: lines.join("\n"),
      };
    } finally {
      await context.close();
    }
  });
}

async function main(): Promise<void> {
  const [subcommand, ...rest] = process.argv.slice(2);
  if (subcommand === "diff") {
    const result = await runDiff(parseDiffArgs(rest));
    console.log(result.stdout);
    return;
  }
  if (subcommand === "inspect") {
    const result = await runInspect(parseInspectArgs(rest));
    console.log(result.stdout);
    return;
  }
  throw new Error(
    subcommand
      ? `Unknown subcommand "${subcommand}".\n${USAGE}`
      : `Missing subcommand.\n${USAGE}`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT_PATH) {
  main().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(message);
    process.exitCode = 1;
  });
}
