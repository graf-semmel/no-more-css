import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { startFixtureServer, REPO_ROOT } from "../tests/rendered/harness.ts";

const execFileAsync = promisify(execFile);

const SOFT_MAX_BYTES = 250 * 1024;
const SOFT_MAX_DIMENSION = 1600;

interface InspectOptions {
  section: string;
  theme: "light" | "dark";
  width: number;
  height: number;
  outPath: string;
  browser: "chromium" | "firefox" | "webkit";
}

function parseArgs(argv: string[]): InspectOptions {
  let section = "";
  let theme: "light" | "dark" = "light";
  let width = 1280;
  let height = 800;
  let outPath = "";
  let browser: "chromium" | "firefox" | "webkit" = "chromium";

  for (const arg of argv) {
    if (arg.startsWith("--section=")) {
      section = arg.slice("--section=".length);
    } else if (arg.startsWith("--theme=")) {
      const value = arg.slice("--theme=".length);
      if (value !== "light" && value !== "dark") {
        throw new Error(`Invalid --theme="${value}". Use "light" or "dark".`);
      }
      theme = value;
    } else if (arg.startsWith("--viewport=")) {
      const value = arg.slice("--viewport=".length);
      const match = value.match(/^(\d+)x(\d+)$/i);
      if (!match) {
        throw new Error(
          `Invalid --viewport="${value}". Expected WxH (e.g. 375x812 or 1280x800).`
        );
      }
      width = Number(match[1]);
      height = Number(match[2]);
    } else if (arg.startsWith("--out=")) {
      outPath = arg.slice("--out=".length);
    } else if (arg.startsWith("--browser=")) {
      const value = arg.slice("--browser=".length);
      if (value !== "chromium" && value !== "firefox" && value !== "webkit") {
        throw new Error(
          `Invalid --browser="${value}". Use chromium, firefox, or webkit.`
        );
      }
      browser = value;
    } else if (!arg.startsWith("--") && !section) {
      section = arg;
    }
  }

  if (!section) {
    throw new Error(
      "Missing fixture section anchor. Usage: npm run inspect:section -- #forms-sibling [--theme=light|dark] [--viewport=1280x800] [--browser=chromium] [--out=path.png]"
    );
  }
  if (!section.startsWith("#")) {
    section = `#${section}`;
  }

  const slug = section.slice(1).replace(/[^a-zA-Z0-9_-]/g, "-");
  if (!outPath) {
    outPath = path.join(
      REPO_ROOT,
      ".playwright-cli",
      `${slug}-${theme}-${width}x${height}.png`
    );
  } else if (!path.isAbsolute(outPath)) {
    outPath = path.resolve(REPO_ROOT, outPath);
  }

  return { section, theme, width, height, outPath, browser };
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

async function runCli(
  cliBin: string,
  session: string,
  args: string[]
): Promise<string> {
  const { stdout } = await execFileAsync(cliBin, [`-s=${session}`, ...args], {
    cwd: REPO_ROOT,
  });
  return stdout;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const cliBin = path.join(REPO_ROOT, "node_modules", ".bin", "playwright-cli");
  if (!fs.existsSync(cliBin)) {
    throw new Error(
      `Missing playwright-cli binary at ${cliBin}. Run "npm install" first.`
    );
  }

  fs.mkdirSync(path.dirname(options.outPath), { recursive: true });
  const server = await startFixtureServer();
  const session = `inspect-${process.pid}`;

  try {
    await runCli(cliBin, session, [
      "open",
      server.fixtureUrl,
      `--browser=${options.browser}`,
    ]);
    await runCli(cliBin, session, [
      "resize",
      String(options.width),
      String(options.height),
    ]);
    await runCli(cliBin, session, ["set-color-scheme", options.theme]);
    await runCli(cliBin, session, [
      "eval",
      `() => document.documentElement.setAttribute("data-theme", ${JSON.stringify(options.theme)})`,
    ]);
    await runCli(cliBin, session, [
      "screenshot",
      options.section,
      `--filename=${options.outPath}`,
    ]);

    const stats = fs.statSync(options.outPath);
    const dims = readPngDimensions(options.outPath);
    const kib = (stats.size / 1024).toFixed(1);

    console.log(
      `Saved ${options.outPath} (${dims.width}x${dims.height}px, ${stats.size} bytes / ${kib} KiB)`
    );

    const warnings: string[] = [];
    if (stats.size > SOFT_MAX_BYTES) {
      warnings.push(
        `payload ${kib} KiB exceeds soft budget ${(SOFT_MAX_BYTES / 1024).toFixed(0)} KiB`
      );
    }
    if (dims.width > SOFT_MAX_DIMENSION || dims.height > SOFT_MAX_DIMENSION) {
      warnings.push(
        `dimensions ${dims.width}x${dims.height}px exceed soft budget ${SOFT_MAX_DIMENSION}px`
      );
    }
    if (warnings.length > 0) {
      console.warn(`WARNING (token budget): ${warnings.join("; ")}`);
    }
  } finally {
    try {
      await runCli(cliBin, session, ["close"]);
    } catch {
      // Session may already be closed if open failed.
    }
    await server.close();
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exitCode = 1;
});
