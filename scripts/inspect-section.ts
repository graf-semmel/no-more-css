import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type { Browser, Page } from "playwright";
import { REPO_ROOT } from "../tests/rendered/fixture-paths.ts";
import {
  assertCoreDistExists,
  launchBrowser,
  openKitchenSinkPage,
  VIRTUAL_FIXTURE_URL,
  type BrowserName,
  type ThemeMode,
} from "../tests/rendered/harness.ts";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const DEFAULT_INSPECT_DIR = path.join(REPO_ROOT, ".inspect");
const DEFAULT_WIDTH = 1280;
const DEFAULT_HEIGHT = 800;
const SOFT_MAX_BYTES = 250 * 1024;
const SOFT_MAX_DIMENSION = 1600;

export type TextDirection = "ltr" | "rtl";

export interface InspectOptions {
  section: string;
  theme: ThemeMode;
  width: number;
  height: number;
  browser: BrowserName;
  outPath: string;
  snapshot: boolean;
  hover: string | undefined;
  focus: string | undefined;
  open: string | undefined;
  forcedColors: boolean;
  dir: TextDirection;
}

const USAGE_MESSAGE =
  "Missing fixture section anchor. Usage: npm run inspect:section -- #forms-sibling [--theme=light|dark] [--viewport=1280x800] [--browser=chromium] [--dir=ltr|rtl] [--forced-colors] [--hover=selector] [--focus=selector] [--open=selector] [--snapshot | --out=path.png]";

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

export function parseInspectArgs(argv: readonly string[]): InspectOptions {
  const { values, positionals } = parseArgs({
    args: [...argv],
    options: {
      section: { type: "string" },
      theme: { type: "string" },
      viewport: { type: "string" },
      browser: { type: "string" },
      out: { type: "string" },
      snapshot: { type: "boolean", default: false },
      hover: { type: "string" },
      focus: { type: "string" },
      open: { type: "string" },
      "forced-colors": { type: "boolean", default: false },
      dir: { type: "string" },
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
    throw new Error(USAGE_MESSAGE);
  }
  if (!section.startsWith("#")) {
    section = `#${section}`;
  }
  const rawSlug = section.slice(1);
  if (!rawSlug) {
    throw new Error(`Invalid section "${section}". Expected a non-empty ID.`);
  }

  const rawTheme = validateFlagValue(
    values.theme,
    "--theme",
    '"light" or "dark"'
  );
  let theme: ThemeMode = "light";
  if (rawTheme !== undefined) {
    if (rawTheme !== "light" && rawTheme !== "dark") {
      throw new Error(`Invalid --theme="${rawTheme}". Use "light" or "dark".`);
    }
    theme = rawTheme;
  }

  const rawViewport = validateFlagValue(
    values.viewport,
    "--viewport",
    "WxH (e.g. 375x812 or 1280x800)"
  );
  let width = DEFAULT_WIDTH;
  let height = DEFAULT_HEIGHT;
  if (rawViewport !== undefined) {
    const match = rawViewport.match(/^(\d+)x(\d+)$/i);
    if (!match) {
      throw new Error(
        `Invalid --viewport="${rawViewport}". Expected WxH (e.g. 375x812 or 1280x800).`
      );
    }
    width = Number(match[1]);
    height = Number(match[2]);
    if (width <= 0 || height <= 0) {
      throw new Error(
        `Invalid --viewport="${rawViewport}". Width and height must be positive integers.`
      );
    }
  }

  const rawBrowser = validateFlagValue(
    values.browser,
    "--browser",
    "chromium, firefox, or webkit"
  );
  let browser: BrowserName = "chromium";
  if (rawBrowser !== undefined) {
    if (
      rawBrowser !== "chromium" &&
      rawBrowser !== "firefox" &&
      rawBrowser !== "webkit"
    ) {
      throw new Error(
        `Invalid --browser="${rawBrowser}". Use chromium, firefox, or webkit.`
      );
    }
    browser = rawBrowser;
  }

  const rawDir = validateFlagValue(values.dir, "--dir", '"ltr" or "rtl"');
  let dir: TextDirection = "ltr";
  if (rawDir !== undefined) {
    if (rawDir !== "ltr" && rawDir !== "rtl") {
      throw new Error(`Invalid --dir="${rawDir}". Use "ltr" or "rtl".`);
    }
    dir = rawDir;
  }

  const hover = validateFlagValue(values.hover, "--hover", "a CSS selector");
  const focus = validateFlagValue(values.focus, "--focus", "a CSS selector");
  const open = validateFlagValue(values.open, "--open", "a CSS selector");

  const rawOut = validateFlagValue(values.out, "--out", "a file path");
  const slug = rawSlug.replace(/[^a-zA-Z0-9_-]/g, "-");
  let outPath: string;
  if (!rawOut) {
    outPath = path.join(
      DEFAULT_INSPECT_DIR,
      `${slug}-${theme}-${width}x${height}.png`
    );
  } else if (path.isAbsolute(rawOut)) {
    outPath = rawOut;
  } else {
    outPath = path.resolve(REPO_ROOT, rawOut);
  }

  return {
    section,
    theme,
    width,
    height,
    browser,
    outPath,
    snapshot: Boolean(values.snapshot),
    hover,
    focus,
    open,
    forcedColors: Boolean(values["forced-colors"]),
    dir,
  };
}

export interface ScreenshotReportInput {
  outPath: string;
  width: number;
  height: number;
  bytes: number;
}

export interface ScreenshotReport {
  summary: string;
  warnings: string[];
}

export function formatScreenshotReport(
  input: ScreenshotReportInput
): ScreenshotReport {
  const kib = (input.bytes / 1024).toFixed(1);
  const summary = `Saved ${input.outPath} (${input.width}x${input.height}px, ${input.bytes} bytes / ${kib} KiB)`;
  const warnings: string[] = [];

  if (input.bytes > SOFT_MAX_BYTES) {
    warnings.push(
      `payload ${kib} KiB exceeds soft budget ${(SOFT_MAX_BYTES / 1024).toFixed(0)} KiB`
    );
  }
  if (input.width > SOFT_MAX_DIMENSION || input.height > SOFT_MAX_DIMENSION) {
    warnings.push(
      `dimensions ${input.width}x${input.height}px exceed soft budget ${SOFT_MAX_DIMENSION}px`
    );
  }

  return { summary, warnings };
}

export interface SnapshotInspectResult {
  mode: "snapshot";
  section: string;
  snapshot: string;
}

export interface ScreenshotInspectResult {
  mode: "screenshot";
  section: string;
  outPath: string;
  width: number;
  height: number;
  bytes: number;
  captureScope: "section" | "viewport";
  summary: string;
  warnings: string[];
}

export type InspectResult = SnapshotInspectResult | ScreenshotInspectResult;

export interface InspectDependencies {
  browser?: Browser;
}

function readPngDimensions(filePath: string): {
  width: number;
  height: number;
} {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 24 || buf.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error(`File is not a valid PNG: ${filePath}`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

async function waitForTransitions(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      });
    });
    const animations = document
      .getAnimations()
      .filter((anim) => anim instanceof CSSTransition);
    await Promise.allSettled(animations.map((anim) => anim.finished));
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  });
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

  const matchesFocusVisible = await target.evaluate((el) =>
    el.matches(":focus-visible")
  );
  if (!matchesFocusVisible) {
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
    const maxTabs = 200;
    for (let step = 0; step < maxTabs; step += 1) {
      await page.keyboard.press("Tab");
      const reached = await target.evaluate(
        (el) => document.activeElement === el
      );
      if (reached) {
        break;
      }
    }
  }

  await waitForTransitions(page);
}

async function applyHover(page: Page, selector: string): Promise<void> {
  const target = page.locator(selector).first();
  if ((await target.count()) === 0) {
    throw new Error(`Selector "${selector}" for --hover was not found.`);
  }

  await target.hover();
  await waitForTransitions(page);
}

export async function inspectSection(
  options: InspectOptions,
  deps: InspectDependencies = {}
): Promise<InspectResult> {
  assertCoreDistExists();

  const ownsBrowser = !deps.browser;
  const browser = deps.browser ?? (await launchBrowser(options.browser));

  try {
    const { context, page, errors } = await openKitchenSinkPage(
      browser,
      VIRTUAL_FIXTURE_URL,
      {
        viewport: { width: options.width, height: options.height },
        theme: options.theme,
        forcedColors: options.forcedColors ? "active" : "none",
      }
    );

    try {
      if (errors.length > 0) {
        throw new Error(
          `Fixture page reported errors while loading: ${errors.join("; ")}`
        );
      }

      if (options.dir === "rtl") {
        await page.evaluate((dir) => {
          document.documentElement.setAttribute("dir", dir);
        }, options.dir);
      }

      const sectionLocator = page.locator(options.section).first();
      if ((await sectionLocator.count()) === 0) {
        throw new Error(
          `Section "${options.section}" was not found in the Core kitchen-sink fixture.`
        );
      }

      let captureViewport = false;
      if (options.open) {
        await sectionLocator.scrollIntoViewIfNeeded();
        const opened = await applyOpen(page, options.open);
        captureViewport = opened.topLayer;
      }

      if (options.focus) {
        await applyKeyboardFocus(page, options.focus);
      }

      if (options.hover) {
        await applyHover(page, options.hover);
      }

      if (options.snapshot) {
        const snapshot = await sectionLocator.ariaSnapshot();
        return {
          mode: "snapshot",
          section: options.section,
          snapshot,
        };
      }

      fs.mkdirSync(path.dirname(options.outPath), { recursive: true });
      if (captureViewport) {
        await page.screenshot({ path: options.outPath, fullPage: false });
      } else {
        await sectionLocator.screenshot({ path: options.outPath });
      }

      const stats = fs.statSync(options.outPath);
      const dims = readPngDimensions(options.outPath);
      const report = formatScreenshotReport({
        outPath: options.outPath,
        width: dims.width,
        height: dims.height,
        bytes: stats.size,
      });

      return {
        mode: "screenshot",
        section: options.section,
        outPath: options.outPath,
        width: dims.width,
        height: dims.height,
        bytes: stats.size,
        captureScope: captureViewport ? "viewport" : "section",
        summary: report.summary,
        warnings: report.warnings,
      };
    } finally {
      await context.close();
    }
  } finally {
    if (ownsBrowser) {
      await browser.close();
    }
  }
}

async function main(): Promise<void> {
  const options = parseInspectArgs(process.argv.slice(2));
  const result = await inspectSection(options);
  if (result.mode === "snapshot") {
    console.log(result.snapshot);
    return;
  }
  console.log(result.summary);
  if (result.warnings.length > 0) {
    console.warn(`WARNING (token budget): ${result.warnings.join("; ")}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT_PATH) {
  main().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(message);
    process.exitCode = 1;
  });
}
