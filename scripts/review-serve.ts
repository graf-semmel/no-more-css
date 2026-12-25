import fs from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  FIXTURE_RELATIVE_PATH,
  MIME_TYPES,
  REPO_ROOT,
  resolveContainedPath,
} from "../tests/rendered/harness.ts";

const __filename = fileURLToPath(import.meta.url);
const DEFAULT_REVIEW_DIR = path.join(REPO_ROOT, ".review");

export const DEFAULT_REVIEW_HOST = "127.0.0.1";
export const DEFAULT_REVIEW_PORT = 4173;

export interface ReviewServeOptions {
  host: string;
  port: number;
}

export interface ReviewRequestHandlerOptions {
  repoRoot?: string;
  reviewDir?: string;
}

export function parseReviewServeArgs(
  argv: readonly string[]
): ReviewServeOptions {
  let host = DEFAULT_REVIEW_HOST;
  let port = DEFAULT_REVIEW_PORT;

  for (const arg of argv) {
    if (arg.startsWith("--host=")) {
      const value = arg.slice("--host=".length).trim();
      if (!value) {
        throw new Error("--host requires a non-empty hostname or IP address.");
      }
      host = value;
      continue;
    }

    if (arg.startsWith("--port=")) {
      const value = arg.slice("--port=".length).trim();
      if (!/^\d+$/.test(value)) {
        throw new Error(
          `Invalid --port value "${value}". Expected an integer between 1 and 65535.`
        );
      }
      const parsed = Number(value);
      if (parsed < 1 || parsed > 65535) {
        throw new Error(
          `Invalid --port value "${value}". Expected an integer between 1 and 65535.`
        );
      }
      port = parsed;
      continue;
    }

    if (arg.startsWith("--")) {
      throw new Error(
        `Unknown flag "${arg}". Expected --host=<host> or --port=<port>.`
      );
    }

    throw new Error(
      `Unknown argument "${arg}". Expected --host=<host> or --port=<port>.`
    );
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

function sendFileIfExists(res: ServerResponse, filePath: string): boolean {
  let stats: fs.Stats;
  try {
    stats = fs.statSync(filePath);
  } catch {
    return false;
  }

  if (!stats.isFile()) {
    return false;
  }

  const data = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
  res.writeHead(200, { "Content-Type": contentType });
  res.end(data);
  return true;
}

export function createReviewRequestHandler(
  options: ReviewRequestHandlerOptions = {}
): (req: IncomingMessage, res: ServerResponse) => void {
  const repoRoot = path.resolve(options.repoRoot ?? REPO_ROOT);
  const reviewDir = path.resolve(options.reviewDir ?? DEFAULT_REVIEW_DIR);

  return function handleReviewRequest(
    req: IncomingMessage,
    res: ServerResponse
  ): void {
    const rawUrl = req.url ?? "/";
    const requestPathname = rawUrl.split("#")[0].split("?")[0];

    const repoResolved = resolveContainedPath(repoRoot, requestPathname);
    const reviewResolved = resolveContainedPath(reviewDir, requestPathname);
    if (!repoResolved || !reviewResolved) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    if (requestPathname === "/" || requestPathname === "/index.html") {
      const reviewIndex = resolveContainedPath(reviewDir, "/index.html");
      if (reviewIndex && sendFileIfExists(res, reviewIndex)) {
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(buildFallbackGalleryHtml());
      return;
    }

    if (sendFileIfExists(res, reviewResolved)) {
      return;
    }

    if (sendFileIfExists(res, repoResolved)) {
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  };
}

function runReviewServe(argv: readonly string[]): void {
  const { host, port } = parseReviewServeArgs(argv);
  const server = http.createServer(
    createReviewRequestHandler({
      repoRoot: REPO_ROOT,
      reviewDir: DEFAULT_REVIEW_DIR,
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
  path.resolve(process.argv[1]) === path.resolve(__filename)
) {
  runReviewServe(process.argv.slice(2));
}
