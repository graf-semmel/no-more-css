import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { after, before } from "node:test";
import { fileURLToPath } from "node:url";
import { AxeBuilder } from "@axe-core/playwright";
import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserContext,
  type BrowserType,
  type Page,
} from "playwright";

export type BrowserName = "chromium" | "firefox" | "webkit";
export type ViewportName = "mobile" | "desktop";
export type ThemeMode = "light" | "dark";

export interface ViewportSize {
  width: number;
  height: number;
}

export interface RenderedContext {
  browserName: BrowserName;
  viewportName: ViewportName;
  viewport: ViewportSize;
  theme: ThemeMode;
  page: Page;
}

export interface AxeViolationSummary {
  id: string;
  impact: string | null;
  nodeCount: number;
  firstTarget: string;
  summary: string;
}

export interface FixtureServer {
  baseUrl: string;
  fixtureUrl: string;
  close: () => Promise<void>;
}

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(THIS_DIR, "..", "..");
export const CORE_DIST_PATH = path.join(REPO_ROOT, "dist", "core.min.css");
export const FIXTURE_RELATIVE_PATH = "/tests/fixtures/core-kitchen-sink.html";

export const VIEWPORTS: Record<ViewportName, ViewportSize> = {
  mobile: { width: 375, height: 812 },
  desktop: { width: 1280, height: 800 },
};

export const VIEWPORT_ENTRIES: readonly [ViewportName, ViewportSize][] =
  Object.entries(VIEWPORTS) as [ViewportName, ViewportSize][];

export interface RenderedSuite {
  readonly server: FixtureServer;
  readonly browsers: Map<BrowserName, Browser>;
  readonly browserNames: BrowserName[];
}

export function setupRenderedSuite(): RenderedSuite {
  const browsers = new Map<BrowserName, Browser>();
  const browserNames = resolveBrowserNames();
  let server: FixtureServer | undefined;

  before(async () => {
    server = await startFixtureServer();
    for (const browserName of browserNames) {
      browsers.set(browserName, await launchBrowser(browserName));
    }
  });

  after(async () => {
    for (const browser of browsers.values()) {
      await browser.close();
    }
    await server?.close();
  });

  return {
    get server(): FixtureServer {
      if (!server) {
        throw new Error(
          "Rendered test server accessed before before() hook completed."
        );
      }
      return server;
    },
    browsers,
    browserNames,
  };
}

export const THEMES: readonly ThemeMode[] = ["light", "dark"];

export const REQUIRED_SECTIONS: readonly string[] = [
  "#landmarks",
  "#typography",
  "#links-lists",
  "#tables",
  "#buttons-intents",
  "#forms-wrapped",
  "#forms-sibling",
  "#primitives",
  "#utilities",
  "#theme-subtrees",
];

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

const VALID_BROWSERS: readonly BrowserName[] = [
  "chromium",
  "firefox",
  "webkit",
];

export function resolveBrowserNames(): BrowserName[] {
  const raw = process.env.PLAYWRIGHT_BROWSERS?.trim();
  if (!raw) {
    return ["chromium"];
  }
  const names = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (names.length === 0) {
    return ["chromium"];
  }
  for (const name of names) {
    if (!VALID_BROWSERS.includes(name as BrowserName)) {
      throw new Error(
        `Invalid PLAYWRIGHT_BROWSERS entry "${name}". Expected one of: ${VALID_BROWSERS.join(", ")}.`
      );
    }
  }
  return names as BrowserName[];
}

export function assertCoreDistExists(): void {
  if (!fs.existsSync(CORE_DIST_PATH)) {
    throw new Error(
      `Missing built Core stylesheet at ${CORE_DIST_PATH}. Run "npm run build:css" before executing rendered tests.`
    );
  }
}

export async function startFixtureServer(): Promise<FixtureServer> {
  assertCoreDistExists();

  const server = http.createServer((req, res) => {
    const requestPath = (req.url ?? "/").split("?")[0];
    const safePath = path.normalize(requestPath).replace(/^(\.\.[/\\])+/, "");
    const resolved = path.join(REPO_ROOT, safePath);

    if (!resolved.startsWith(REPO_ROOT)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    fs.readFile(resolved, (err, data) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      const ext = path.extname(resolved).toLowerCase();
      const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
      res.writeHead(200, { "Content-Type": contentType });
      res.end(data);
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Could not determine fixture server address.");
  }

  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    fixtureUrl: `${baseUrl}${FIXTURE_RELATIVE_PATH}`,
    close: async function closeServer(): Promise<void> {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}

export async function launchBrowser(
  browserName: BrowserName
): Promise<Browser> {
  const launchers: Record<BrowserName, BrowserType> = {
    chromium,
    firefox,
    webkit,
  };
  return launchers[browserName].launch({ headless: true });
}

export async function openKitchenSinkPage(
  browser: Browser,
  fixtureUrl: string,
  options: {
    viewport: ViewportSize;
    theme: ThemeMode;
  }
): Promise<{ context: BrowserContext; page: Page; errors: string[] }> {
  const context = await browser.newContext({
    viewport: options.viewport,
    colorScheme: options.theme,
  });
  const page = await context.newPage();
  const errors: string[] = [];

  page.on("pageerror", (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on("requestfailed", (req) => {
    errors.push(
      `requestfailed: ${req.url()} (${req.failure()?.errorText ?? "unknown"})`
    );
  });

  await page.goto(fixtureUrl, { waitUntil: "load" });
  await page.evaluate((themeMode) => {
    document.documentElement.setAttribute("data-theme", themeMode);
  }, options.theme);
  await page.waitForTimeout(0);

  return { context, page, errors };
}

export async function runAxeAudit(
  page: Page,
  options: {
    include?: string;
    disableRules?: string[];
  } = {}
): Promise<AxeViolationSummary[]> {
  let builder = new AxeBuilder({ page }).withTags([
    "wcag2a",
    "wcag2aa",
    "wcag21a",
    "wcag21aa",
  ]);
  if (options.include) {
    builder = builder.include(options.include);
  }
  if (options.disableRules && options.disableRules.length > 0) {
    builder = builder.disableRules(options.disableRules);
  }
  const results = await builder.analyze();
  return results.violations.map((violation) => {
    const firstNode = violation.nodes[0];
    const firstTarget = firstNode?.target?.join(" ") ?? "(unknown)";
    const rawSummary = firstNode?.failureSummary ?? violation.help;
    const summary = rawSummary.replace(/\s+/g, " ").trim().slice(0, 180);
    return {
      id: violation.id,
      impact: violation.impact ?? null,
      nodeCount: violation.nodes.length,
      firstTarget,
      summary,
    };
  });
}

export function formatFailure(options: {
  browserName: BrowserName;
  viewportName: ViewportName;
  theme: ThemeMode;
  invariant: string;
  section: string;
  detail: string;
}): string {
  return `[${options.browserName} | ${options.viewportName} | ${options.theme}] ${options.invariant} @ ${options.section} — ${options.detail}`;
}

export function formatAxeViolations(
  violations: readonly AxeViolationSummary[]
): string {
  return violations
    .map(
      (v) =>
        `${v.id} (${v.impact ?? "unknown"}, ${v.nodeCount} node(s), first: ${v.firstTarget}): ${v.summary}`
    )
    .join("; ");
}
