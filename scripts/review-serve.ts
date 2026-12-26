import fs from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  FIXTURE_RELATIVE_PATH,
  MIME_TYPES,
  REPO_ROOT,
  resolveContainedPath,
} from "../tests/rendered/fixture-paths.ts";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const DEFAULT_REVIEW_DIR = path.join(REPO_ROOT, ".review");

export const DEFAULT_REVIEW_HOST = "127.0.0.1";
export const DEFAULT_REVIEW_PORT = 4173;
const DEFAULT_ALLOWED_HOSTS: readonly string[] = [
  "127.0.0.1",
  "localhost",
  "[::1]",
];

export interface ReviewServeOptions {
  host: string;
  port: number;
}

export interface ReviewRequestHandlerOptions {
  repoRoot?: string;
  reviewDir?: string;
  allowedHosts?: readonly string[] | null;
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

export function parseReviewServeArgs(
  argv: readonly string[]
): ReviewServeOptions {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      host: { type: "string" },
      port: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  const host =
    validateFlagValue(
      values.host,
      "--host",
      "a non-empty hostname or IP address"
    ) ?? DEFAULT_REVIEW_HOST;

  const rawPort = validateFlagValue(
    values.port,
    "--port",
    "an integer between 1 and 65535"
  );
  let port = DEFAULT_REVIEW_PORT;
  if (rawPort !== undefined) {
    if (!/^\d+$/.test(rawPort)) {
      throw new Error(
        `Invalid --port value "${rawPort}". Expected an integer between 1 and 65535.`
      );
    }
    const portNumber = Number(rawPort);
    if (portNumber < 1 || portNumber > 65535) {
      throw new Error(
        `Invalid --port value "${rawPort}". Expected an integer between 1 and 65535.`
      );
    }
    port = portNumber;
  }

  return { host, port };
}

function buildFallbackGalleryHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>No More CSS — Visual Review</title>
  </head>
  <body>
    <main>
      <h1>No visual review snapshots generated yet</h1>
      <p>
        Run <code>npm run review</code> to capture Before-and-After screenshots
        into <code>.review/</code>, then refresh this page.
      </p>
      <p>
        <a href="${FIXTURE_RELATIVE_PATH}">Open Live Kitchen Sink</a>
      </p>
    </main>
  </body>
</html>
`;
}

function hasDotSegment(requestPathname: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(requestPathname);
  } catch {
    return true;
  }
  return decoded
    .split(/[/\\]/)
    .some((segment) => segment.length > 1 && segment.startsWith("."));
}

function extractHostname(hostHeader: string): string {
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith("[")) {
    const closeBracket = trimmed.indexOf("]");
    return closeBracket === -1 ? trimmed : trimmed.slice(0, closeBracket + 1);
  }
  const colonIndex = trimmed.indexOf(":");
  return colonIndex === -1 ? trimmed : trimmed.slice(0, colonIndex);
}

function isAllowedHost(
  hostHeader: string | undefined,
  allowedHosts: ReadonlySet<string> | null
): boolean {
  if (!hostHeader || allowedHosts === null) {
    return true;
  }
  return allowedHosts.has(extractHostname(hostHeader));
}

function sendText(
  res: ServerResponse,
  statusCode: number,
  body: string,
  extraHeaders: Record<string, string> = {}
): void {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(body);
}

function sendFileIfExists(
  res: ServerResponse,
  rootDir: string,
  filePath: string,
  method: string
): boolean {
  try {
    fs.lstatSync(filePath);
  } catch {
    return false;
  }

  let realRoot: string;
  let realFile: string;
  try {
    realRoot = fs.realpathSync(rootDir);
    realFile = fs.realpathSync(filePath);
  } catch {
    return false;
  }

  if (realFile !== realRoot && !realFile.startsWith(realRoot + path.sep)) {
    sendText(res, 403, "Forbidden");
    return true;
  }

  let stats: fs.Stats;
  try {
    stats = fs.statSync(realFile);
  } catch {
    return false;
  }

  if (!stats.isFile()) {
    return false;
  }

  const ext = path.extname(realFile).toLowerCase();
  const contentType = MIME_TYPES[ext];
  if (!contentType) {
    sendText(res, 403, "Forbidden");
    return true;
  }

  let data: Buffer;
  try {
    data = fs.readFileSync(realFile);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return false;
    }
    sendText(res, 500, "Internal Server Error");
    return true;
  }

  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(method === "HEAD" ? undefined : data);
  return true;
}

export function createReviewRequestHandler(
  options: ReviewRequestHandlerOptions = {}
): (req: IncomingMessage, res: ServerResponse) => void {
  const repoRoot = path.resolve(options.repoRoot ?? REPO_ROOT);
  const reviewDir = path.resolve(options.reviewDir ?? DEFAULT_REVIEW_DIR);
  const allowedHosts =
    options.allowedHosts === null
      ? null
      : new Set(
          (options.allowedHosts ?? DEFAULT_ALLOWED_HOSTS).map((h) =>
            h.trim().toLowerCase()
          )
        );

  return function handleReviewRequest(
    req: IncomingMessage,
    res: ServerResponse
  ): void {
    const method = (req.method ?? "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      sendText(res, 405, "Method Not Allowed", { Allow: "GET, HEAD" });
      return;
    }

    if (!isAllowedHost(req.headers?.host, allowedHosts)) {
      sendText(res, 403, "Forbidden");
      return;
    }

    const rawUrl = req.url ?? "/";
    const requestPathname = rawUrl.split("#")[0].split("?")[0];

    const repoResolved = resolveContainedPath(repoRoot, requestPathname);
    const reviewResolved = resolveContainedPath(reviewDir, requestPathname);
    if (!repoResolved || !reviewResolved || hasDotSegment(requestPathname)) {
      sendText(res, 403, "Forbidden");
      return;
    }

    if (requestPathname === "/" || requestPathname === "/index.html") {
      const reviewIndex = resolveContainedPath(reviewDir, "/index.html");
      if (
        reviewIndex &&
        sendFileIfExists(res, reviewDir, reviewIndex, method)
      ) {
        return;
      }
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(method === "HEAD" ? undefined : buildFallbackGalleryHtml());
      return;
    }

    if (sendFileIfExists(res, reviewDir, reviewResolved, method)) {
      return;
    }

    if (sendFileIfExists(res, repoRoot, repoResolved, method)) {
      return;
    }

    sendText(res, 404, "Not Found");
  };
}

function runReviewServe(argv: readonly string[]): void {
  const { host, port } = parseReviewServeArgs(argv);
  const allowedHosts =
    host === "0.0.0.0" || host === "::"
      ? null
      : Array.from(
          new Set([...DEFAULT_ALLOWED_HOSTS, host.trim().toLowerCase()])
        );
  const server = http.createServer(
    createReviewRequestHandler({
      repoRoot: REPO_ROOT,
      reviewDir: DEFAULT_REVIEW_DIR,
      allowedHosts,
    })
  );

  server.listen(port, host, () => {
    const baseUrl = `http://${host}:${port}`;
    console.log(`Visual review gallery: ${baseUrl}/`);
    console.log(`Live kitchen sink:     ${baseUrl}${FIXTURE_RELATIVE_PATH}`);
    console.log(`SSH tunnel hint:       ssh -L ${port}:${host}:${port} <host>`);
  });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(SCRIPT_PATH)
) {
  runReviewServe(process.argv.slice(2));
}
