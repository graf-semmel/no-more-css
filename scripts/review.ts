import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildAllCss,
  buildEntryPoint,
  CSS_ENTRY_POINTS,
  type CssEntryPoint,
} from "../src/build-css.ts";
import {
  FIXTURE_RELATIVE_PATH,
  launchBrowser,
  openKitchenSinkPage,
  REPO_ROOT,
  resolveContainedPath,
  THEMES,
  VIEWPORT_ENTRIES,
  VIRTUAL_ORIGIN,
  type ThemeMode,
  type ViewportName,
} from "../tests/rendered/harness.ts";

const __filename = fileURLToPath(import.meta.url);
const REVIEW_DIR = path.join(REPO_ROOT, ".review");
const REVIEW_IMAGES_DIR = path.join(REVIEW_DIR, "images");
const REVIEW_INDEX_PATH = path.join(REVIEW_DIR, "index.html");
const SECTION_SELECTOR = "header[id], main > section[id], footer[id]";

export const DEFAULT_REVIEW_FIXTURE = FIXTURE_RELATIVE_PATH.replace(/^\/+/, "");
export const DEFAULT_REVIEW_CSS: CssEntryPoint["name"] = "core";

export interface ReviewOptions {
  base: string | undefined;
  fixture: string;
  css: CssEntryPoint["name"];
  open: boolean;
}

export interface BuildBaselineCssOptions {
  repoRoot: string;
  baseRef: string;
  entry: CssEntryPoint;
}

export interface BaselineCssResult {
  missingBaseline: boolean;
  css: string;
  minCss: string;
}

export interface ReviewCaptureModel {
  viewport: ViewportName;
  theme: ThemeMode;
  beforeFile: string;
  afterFile: string;
  changed: boolean;
}

export interface ReviewSectionModel {
  id: string;
  label: string;
  captures: ReviewCaptureModel[];
}

export interface ReviewGalleryModel {
  baseRef: string;
  fixturePath: string;
  cssBundle: string;
  missingBaseline: boolean;
  sections: ReviewSectionModel[];
}

const VALID_CSS_NAMES = CSS_ENTRY_POINTS.map((entry) => entry.name);

function resolveCssEntryName(rawValue: string): CssEntryPoint["name"] {
  const trimmed = rawValue.trim();
  const normalized = trimmed
    .replace(/^\/+/, "")
    .replace(/^dist\//, "")
    .replace(/\.min\.css$/, "")
    .replace(/\.css$/, "");

  const match = CSS_ENTRY_POINTS.find((entry) => entry.name === normalized);
  if (!match) {
    throw new Error(
      `Invalid --css value "${rawValue}". Expected one of: ${VALID_CSS_NAMES.join(", ")} (or dist/<name>.min.css).`
    );
  }
  return match.name;
}

function readFlagValue(
  argv: readonly string[],
  index: number,
  flag: string,
  description: string
): { value: string; nextIndex: number } {
  const arg = argv[index];
  if (arg.startsWith(`${flag}=`)) {
    const value = arg.slice(flag.length + 1).trim();
    if (!value) {
      throw new Error(`${flag} requires ${description}.`);
    }
    return { value, nextIndex: index };
  }

  const next = argv[index + 1];
  if (next === undefined || next.startsWith("--")) {
    throw new Error(`${flag} requires ${description}.`);
  }
  const value = next.trim();
  if (!value) {
    throw new Error(`${flag} requires ${description}.`);
  }
  return { value, nextIndex: index + 1 };
}

export function parseReviewArgs(argv: readonly string[]): ReviewOptions {
  let base: string | undefined;
  let fixture = DEFAULT_REVIEW_FIXTURE;
  let css: CssEntryPoint["name"] = DEFAULT_REVIEW_CSS;
  let open = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--open") {
      open = true;
      continue;
    }

    if (arg === "--base" || arg.startsWith("--base=")) {
      const parsed = readFlagValue(argv, i, "--base", "a non-empty git ref");
      base = parsed.value;
      i = parsed.nextIndex;
      continue;
    }

    if (arg === "--fixture" || arg.startsWith("--fixture=")) {
      const parsed = readFlagValue(
        argv,
        i,
        "--fixture",
        "a non-empty file path"
      );
      const normalized = parsed.value.replace(/^\.?\//, "");
      if (!resolveContainedPath(REPO_ROOT, normalized)) {
        throw new Error(
          `Invalid --fixture path "${parsed.value}". Path must stay within the repository root.`
        );
      }
      fixture = normalized;
      i = parsed.nextIndex;
      continue;
    }

    if (arg === "--css" || arg.startsWith("--css=")) {
      const parsed = readFlagValue(
        argv,
        i,
        "--css",
        "a bundle name or dist CSS path"
      );
      css = resolveCssEntryName(parsed.value);
      i = parsed.nextIndex;
      continue;
    }

    throw new Error(
      `Unknown flag "${arg}". Supported flags: --base=<ref>, --fixture=<path>, --css=<bundle>, --open.`
    );
  }

  return { base, fixture, css, open };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function capitalize(value: string): string {
  return value.length > 0 ? value[0].toUpperCase() + value.slice(1) : value;
}

function renderSectionHtml(section: ReviewSectionModel): string {
  const heading = escapeHtml(section.label);
  const id = escapeHtml(section.id);
  const pairs = section.captures
    .map((capture) => {
      const label = `${capitalize(capture.viewport)} · ${capitalize(capture.theme)}`;
      const status = capture.changed ? "Changed" : "Unchanged";
      const beforeSrc = escapeHtml(capture.beforeFile);
      const afterSrc = escapeHtml(capture.afterFile);
      return `<article class="capture" data-changed="${capture.changed}">
  <h3>${escapeHtml(label)} <span class="badge">${status}</span></h3>
  <div class="pair">
    <figure>
      <figcaption>Before</figcaption>
      <img src="${beforeSrc}" alt="${heading} (${escapeHtml(label)}) before" loading="lazy" />
    </figure>
    <figure>
      <figcaption>After</figcaption>
      <img src="${afterSrc}" alt="${heading} (${escapeHtml(label)}) after" loading="lazy" />
    </figure>
  </div>
</article>`;
    })
    .join("\n");

  return `<section id="review-${id}" class="review-section">
  <h2>${heading} <code>#${id}</code></h2>
  ${pairs}
</section>`;
}

function isSectionChanged(section: ReviewSectionModel): boolean {
  return section.captures.some((capture) => capture.changed);
}

export function renderReviewGalleryHtml(model: ReviewGalleryModel): string {
  const changedSections = model.sections.filter(isSectionChanged);
  const unchangedSections = model.sections.filter(
    (section) => !isSectionChanged(section)
  );

  const normalizedFixture = model.fixturePath.replace(/^\/+/, "");
  const liveHref = escapeHtml(`../${normalizedFixture}`);
  const escapedBase = escapeHtml(model.baseRef);
  const escapedFixture = escapeHtml(normalizedFixture);
  const escapedCss = escapeHtml(model.cssBundle);

  const missingBanner = model.missingBaseline
    ? `<aside class="banner" role="status" data-missing-baseline="true">
  <strong>Baseline entry missing:</strong> <code>${escapedBase}</code> does not contain the source for <code>${escapedCss}</code>. Before screenshots are rendered with empty CSS (browser defaults).
</aside>`
    : "";

  const changedHtml =
    changedSections.length > 0
      ? changedSections.map(renderSectionHtml).join("\n")
      : `<p class="empty">No visual changes detected across all ${model.sections.length} section(s).</p>`;

  const unchangedHtml =
    unchangedSections.length > 0
      ? `<details class="unchanged">
  <summary>Unchanged sections (${unchangedSections.length})</summary>
  ${unchangedSections.map(renderSectionHtml).join("\n")}
</details>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Visual Review — ${escapedCss}</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: Canvas;
      --fg: CanvasText;
      --muted: color-mix(in srgb, CanvasText 65%, Canvas);
      --border: color-mix(in srgb, CanvasText 18%, Canvas);
      --surface: color-mix(in srgb, CanvasText 5%, Canvas);
      --accent: LinkText;
      --warn-bg: color-mix(in srgb, #d97706 14%, Canvas);
      --warn-border: #d97706;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 1.5rem;
      font-family: system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--fg);
      line-height: 1.45;
    }
    header.review-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding-bottom: 1rem;
      border-bottom: 1px solid var(--border);
      margin-bottom: 1.5rem;
    }
    header.review-header h1 { margin: 0 0 0.25rem; font-size: 1.5rem; }
    .meta { margin: 0; color: var(--muted); font-size: 0.9rem; }
    .live-link {
      display: inline-block;
      padding: 0.6rem 1rem;
      border: 1px solid var(--accent);
      border-radius: 6px;
      color: var(--accent);
      font-weight: 600;
      text-decoration: none;
    }
    .live-link:hover, .live-link:focus-visible { text-decoration: underline; }
    .banner {
      padding: 0.85rem 1rem;
      margin-bottom: 1.5rem;
      border: 1px solid var(--warn-border);
      background: var(--warn-bg);
      border-radius: 6px;
    }
    .review-section {
      margin-bottom: 2.5rem;
    }
    .review-section h2 {
      margin: 0 0 1rem;
      font-size: 1.2rem;
      border-bottom: 1px solid var(--border);
      padding-bottom: 0.35rem;
    }
    .review-section h2 code {
      font-size: 0.85rem;
      color: var(--muted);
      font-weight: 400;
    }
    .capture {
      margin-bottom: 1.5rem;
      padding: 0.85rem;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--surface);
    }
    .capture h3 {
      margin: 0 0 0.75rem;
      font-size: 0.95rem;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .badge {
      font-size: 0.75rem;
      font-weight: 600;
      padding: 0.1rem 0.45rem;
      border: 1px solid var(--border);
      border-radius: 999px;
      color: var(--muted);
    }
    .pair {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 1rem;
    }
    figure {
      margin: 0;
    }
    figcaption {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--muted);
      margin-bottom: 0.35rem;
    }
    img {
      display: block;
      max-width: 100%;
      height: auto;
      border: 1px solid var(--border);
      background: var(--bg);
    }
    details.unchanged {
      margin-top: 2rem;
      padding: 0.75rem 1rem;
      border: 1px solid var(--border);
      border-radius: 6px;
    }
    details.unchanged > summary {
      cursor: pointer;
      font-weight: 600;
      font-size: 1rem;
    }
    details.unchanged .review-section:first-of-type {
      margin-top: 1.25rem;
    }
    .empty {
      color: var(--muted);
      font-style: italic;
    }
  </style>
</head>
<body>
  <header class="review-header">
    <div>
      <h1>Visual Review</h1>
      <p class="meta">Base: <code>${escapedBase}</code> · Fixture: <code>${escapedFixture}</code> · Bundle: <code>${escapedCss}</code> · Changed: <strong>${changedSections.length}</strong> · Unchanged: <strong>${unchangedSections.length}</strong></p>
    </div>
    <a class="live-link" href="${liveHref}">Open Live Kitchen Sink</a>
  </header>
  ${missingBanner}
  <main>
    ${changedHtml}
    ${unchangedHtml}
  </main>
</body>
</html>
`;
}

function runGit(cwd: string, args: readonly string[]): string {
  return execFileSync("git", [...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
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

  return runGit(repoRoot, ["merge-base", "HEAD", "main"]);
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function buildBaselineCss(
  options: BuildBaselineCssOptions
): Promise<BaselineCssResult> {
  const tmpDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "no-more-css-review-")
  );
  const tarPath = path.join(tmpDir, "baseline-src.tar");
  const extractDir = path.join(tmpDir, "extract");
  const outDir = path.join(tmpDir, "dist");
  const srcDir = path.join(extractDir, "src");

  try {
    await fs.mkdir(extractDir, { recursive: true });
    await fs.mkdir(outDir, { recursive: true });

    try {
      execFileSync(
        "git",
        ["archive", "--output", tarPath, options.baseRef, "src"],
        {
          cwd: options.repoRoot,
          stdio: ["ignore", "pipe", "pipe"],
        }
      );
    } catch (err) {
      const stderr = String((err as { stderr?: string | Buffer }).stderr ?? "");
      if (stderr.includes("did not match any files")) {
        return { missingBaseline: true, css: "", minCss: "" };
      }
      throw err;
    }

    execFileSync("tar", ["-xf", tarPath, "-C", extractDir], {
      stdio: ["ignore", "pipe", "pipe"],
    });

    const entrySourcePath = path.join(srcDir, options.entry.sourceFile);
    if (!(await fileExists(entrySourcePath))) {
      return { missingBaseline: true, css: "", minCss: "" };
    }

    const built = await buildEntryPoint(options.entry, { srcDir, outDir });
    const [css, minCss] = await Promise.all([
      fs.readFile(built.outputPath, "utf8"),
      fs.readFile(built.minifiedOutputPath, "utf8"),
    ]);

    return { missingBaseline: false, css, minCss };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

interface DiscoveredSection {
  id: string;
  label: string;
}

function sanitizeFileSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-");
}

function openFileInSystemBrowser(targetPath: string): void {
  const opener = process.platform === "darwin" ? "open" : "xdg-open";
  execFile(opener, [targetPath], (err) => {
    if (err) {
      console.warn(
        `Could not open ${targetPath} with ${opener}: ${err.message}`
      );
    }
  });
}

export async function runReview(argv: readonly string[]): Promise<void> {
  const options = parseReviewArgs(argv);
  const entry = CSS_ENTRY_POINTS.find((item) => item.name === options.css);
  if (!entry) {
    throw new Error(`Unknown CSS entry point "${options.css}".`);
  }

  const baseRef = resolveBaseRef(REPO_ROOT, options.base);
  const fixtureRelPath = options.fixture.replace(/^\/+/, "");
  const fixtureAbsPath = resolveContainedPath(REPO_ROOT, fixtureRelPath);
  if (!fixtureAbsPath) {
    throw new Error(
      `Invalid --fixture path "${fixtureRelPath}". Path must stay within the repository root.`
    );
  }
  if (!(await fileExists(fixtureAbsPath))) {
    throw new Error(`Fixture file not found: ${fixtureRelPath}`);
  }

  await buildAllCss();
  const baseline = await buildBaselineCss({
    repoRoot: REPO_ROOT,
    baseRef,
    entry,
  });

  await fs.rm(REVIEW_DIR, { recursive: true, force: true });
  await fs.mkdir(REVIEW_IMAGES_DIR, { recursive: true });

  const overrides = new Map<string, string | Buffer>([
    [`/dist/${entry.name}.min.css`, baseline.minCss],
    [`/dist/${entry.name}.css`, baseline.css],
  ]);

  const fixtureUrl = `${VIRTUAL_ORIGIN}/${fixtureRelPath}`;
  const sectionOrder: DiscoveredSection[] = [];
  const capturesBySection = new Map<string, ReviewCaptureModel[]>();

  const browser = await launchBrowser("chromium");
  try {
    for (const [viewportName, viewport] of VIEWPORT_ENTRIES) {
      for (const theme of THEMES) {
        const beforeSession = await openKitchenSinkPage(browser, fixtureUrl, {
          viewport,
          theme,
          virtualOrigin: { overrides },
        });
        const afterSession = await openKitchenSinkPage(browser, fixtureUrl, {
          viewport,
          theme,
        });

        try {
          const discovered = await afterSession.page.evaluate((selector) => {
            const elements = Array.from(document.querySelectorAll(selector));
            return elements.map((el) => {
              const id = el.id;
              const heading = el.querySelector("h1, h2, h3");
              const label = heading?.textContent?.trim() || id;
              return { id, label };
            });
          }, SECTION_SELECTOR);

          for (const section of discovered) {
            if (!capturesBySection.has(section.id)) {
              sectionOrder.push(section);
              capturesBySection.set(section.id, []);
            }

            const selector = `[id="${section.id.replaceAll('"', '\\"')}"]`;
            const beforeBuf = await beforeSession.page
              .locator(selector)
              .first()
              .screenshot({ animations: "disabled" });
            const afterBuf = await afterSession.page
              .locator(selector)
              .first()
              .screenshot({ animations: "disabled" });

            const changed = !beforeBuf.equals(afterBuf);
            const safeId = sanitizeFileSegment(section.id);
            const beforeName = `${safeId}-${viewportName}-${theme}-before.png`;
            const afterName = `${safeId}-${viewportName}-${theme}-after.png`;

            await Promise.all([
              fs.writeFile(path.join(REVIEW_IMAGES_DIR, beforeName), beforeBuf),
              fs.writeFile(path.join(REVIEW_IMAGES_DIR, afterName), afterBuf),
            ]);

            capturesBySection.get(section.id)!.push({
              viewport: viewportName,
              theme,
              beforeFile: `images/${beforeName}`,
              afterFile: `images/${afterName}`,
              changed,
            });
          }
        } finally {
          await Promise.all([
            beforeSession.context.close(),
            afterSession.context.close(),
          ]);
        }
      }
    }
  } finally {
    await browser.close();
  }

  const sections: ReviewSectionModel[] = sectionOrder.map((section) => ({
    id: section.id,
    label: section.label,
    captures: capturesBySection.get(section.id) ?? [],
  }));

  const html = renderReviewGalleryHtml({
    baseRef,
    fixturePath: fixtureRelPath,
    cssBundle: entry.name,
    missingBaseline: baseline.missingBaseline,
    sections,
  });

  await fs.writeFile(REVIEW_INDEX_PATH, html, "utf8");

  const changedCount = sections.filter(isSectionChanged).length;
  const unchangedCount = sections.length - changedCount;

  console.log(
    `Visual review gallery written to ${REVIEW_INDEX_PATH} (${changedCount} changed, ${unchangedCount} unchanged).`
  );
  console.log(`Serve locally or over SSH with: npm run review:serve`);

  if (options.open) {
    openFileInSystemBrowser(REVIEW_INDEX_PATH);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  await runReview(process.argv.slice(2));
}
