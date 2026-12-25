import assert from "node:assert/strict";
import fs from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  createReviewRequestHandler,
  parseReviewServeArgs,
} from "./review-serve.ts";

interface MockResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: Buffer;
}

function invokeHandler(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
  url: string,
  options: { method?: string; headers?: Record<string, string> } = {}
): Promise<MockResponse> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let statusCode = 200;
    const headers: Record<string, string> = {};

    const req = {
      url,
      method: options.method ?? "GET",
      headers: options.headers ?? {},
    } as IncomingMessage;
    const res = {
      writeHead(code: number, resHeaders?: Record<string, string>) {
        statusCode = code;
        if (resHeaders) {
          for (const [key, value] of Object.entries(resHeaders)) {
            headers[key.toLowerCase()] = value;
          }
        }
        return res;
      },
      end(chunk?: string | Buffer) {
        if (chunk !== undefined) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        resolve({
          statusCode,
          headers,
          body: Buffer.concat(chunks),
        });
        return res;
      },
    } as unknown as ServerResponse;

    handler(req, res);
  });
}

async function createTempWorkspace(): Promise<{
  repoRoot: string;
  reviewDir: string;
  cleanup: () => Promise<void>;
}> {
  const repoRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), "no-more-css-review-serve-test-")
  );
  const reviewDir = path.join(repoRoot, ".review");
  await fs.mkdir(path.join(repoRoot, "tests", "fixtures"), { recursive: true });
  await fs.mkdir(path.join(repoRoot, "dist"), { recursive: true });
  await fs.writeFile(
    path.join(repoRoot, "tests", "fixtures", "core-kitchen-sink.html"),
    "<!doctype html><html><body><h1>Kitchen Sink</h1></body></html>",
    "utf8"
  );
  await fs.writeFile(
    path.join(repoRoot, "dist", "core.min.css"),
    "body{color:red}",
    "utf8"
  );
  return {
    repoRoot,
    reviewDir,
    cleanup: () => fs.rm(repoRoot, { recursive: true, force: true }),
  };
}

describe("scripts/review-serve.ts", () => {
  describe("parseReviewServeArgs", () => {
    it("returns default host and port when given no arguments", () => {
      assert.deepEqual(parseReviewServeArgs([]), {
        host: "127.0.0.1",
        port: 4173,
      });
    });

    it("parses explicit --host and --port overrides", () => {
      assert.deepEqual(
        parseReviewServeArgs(["--host=0.0.0.0", "--port=8080"]),
        {
          host: "0.0.0.0",
          port: 8080,
        }
      );
    });

    it("parses space-separated --host and --port overrides", () => {
      assert.deepEqual(
        parseReviewServeArgs(["--host", "0.0.0.0", "--port", "8080"]),
        {
          host: "0.0.0.0",
          port: 8080,
        }
      );
    });

    it("rejects invalid ports, missing values, and unknown or malformed flags", () => {
      assert.throws(() => parseReviewServeArgs(["--host="]), /--host/i);
      assert.throws(() => parseReviewServeArgs(["--host"]), /--host/i);
      assert.throws(
        () => parseReviewServeArgs(["--host", "--port=8080"]),
        /--host/i
      );
      assert.throws(() => parseReviewServeArgs(["--port="]), /--port/i);
      assert.throws(() => parseReviewServeArgs(["--port"]), /--port/i);
      assert.throws(
        () => parseReviewServeArgs(["--port", "--host=127.0.0.1"]),
        /--port/i
      );
      assert.throws(() => parseReviewServeArgs(["--port=0"]), /--port/i);
      assert.throws(() => parseReviewServeArgs(["--port=65536"]), /--port/i);
      assert.throws(() => parseReviewServeArgs(["--port=abc"]), /--port/i);
      assert.throws(() => parseReviewServeArgs(["--port=4173px"]), /--port/i);
      assert.throws(
        () => parseReviewServeArgs(["--unknown"]),
        /Unknown option/i
      );
      assert.throws(
        () => parseReviewServeArgs(["positional"]),
        /Unexpected argument/i
      );
    });
  });

  describe("createReviewRequestHandler", () => {
    it("serves .review/index.html at / when present", async () => {
      const ws = await createTempWorkspace();
      try {
        await fs.mkdir(ws.reviewDir, { recursive: true });
        await fs.writeFile(
          path.join(ws.reviewDir, "index.html"),
          "<!doctype html><html><body>Review Gallery</body></html>",
          "utf8"
        );
        const handler = createReviewRequestHandler({
          repoRoot: ws.repoRoot,
          reviewDir: ws.reviewDir,
        });

        const res = await invokeHandler(handler, "/");
        assert.equal(res.statusCode, 200);
        assert.equal(res.headers["content-type"], "text/html; charset=utf-8");
        assert.equal(res.headers["cache-control"], "no-store");
        assert.equal(res.headers["x-content-type-options"], "nosniff");
        assert.match(res.body.toString("utf8"), /Review Gallery/);
      } finally {
        await ws.cleanup();
      }
    });

    it("serves fallback HTML at / linking to the live kitchen sink when .review/ is missing", async () => {
      const ws = await createTempWorkspace();
      try {
        const handler = createReviewRequestHandler({
          repoRoot: ws.repoRoot,
          reviewDir: ws.reviewDir,
        });

        const res = await invokeHandler(handler, "/");
        assert.equal(res.statusCode, 200);
        assert.equal(res.headers["content-type"], "text/html; charset=utf-8");
        assert.equal(res.headers["cache-control"], "no-store");
        const html = res.body.toString("utf8");
        assert.match(html, /npm run review/);
        assert.match(html, /href="\/tests\/fixtures\/core-kitchen-sink\.html"/);
      } finally {
        await ws.cleanup();
      }
    });

    it("serves review assets under /images/ with image/png MIME type", async () => {
      const ws = await createTempWorkspace();
      try {
        const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
        await fs.mkdir(path.join(ws.reviewDir, "images"), { recursive: true });
        await fs.writeFile(
          path.join(ws.reviewDir, "images", "sample.png"),
          pngBytes
        );
        const handler = createReviewRequestHandler({
          repoRoot: ws.repoRoot,
          reviewDir: ws.reviewDir,
        });

        const res = await invokeHandler(handler, "/images/sample.png");
        assert.equal(res.statusCode, 200);
        assert.equal(res.headers["content-type"], "image/png");
        assert.equal(res.headers["cache-control"], "no-store");
        assert.deepEqual(res.body, pngBytes);
      } finally {
        await ws.cleanup();
      }
    });

    it("serves fixture HTML and compiled CSS from the repo root with proper MIME types", async () => {
      const ws = await createTempWorkspace();
      try {
        const handler = createReviewRequestHandler({
          repoRoot: ws.repoRoot,
          reviewDir: ws.reviewDir,
        });

        const htmlRes = await invokeHandler(
          handler,
          "/tests/fixtures/core-kitchen-sink.html"
        );
        assert.equal(htmlRes.statusCode, 200);
        assert.equal(
          htmlRes.headers["content-type"],
          "text/html; charset=utf-8"
        );
        assert.equal(htmlRes.headers["cache-control"], "no-store");
        assert.match(htmlRes.body.toString("utf8"), /Kitchen Sink/);

        const cssRes = await invokeHandler(handler, "/dist/core.min.css");
        assert.equal(cssRes.statusCode, 200);
        assert.equal(cssRes.headers["content-type"], "text/css; charset=utf-8");
        assert.equal(cssRes.headers["cache-control"], "no-store");
        assert.equal(cssRes.body.toString("utf8"), "body{color:red}");
      } finally {
        await ws.cleanup();
      }
    });

    it("returns 404 for missing files and directories", async () => {
      const ws = await createTempWorkspace();
      try {
        const handler = createReviewRequestHandler({
          repoRoot: ws.repoRoot,
          reviewDir: ws.reviewDir,
        });

        const missingRes = await invokeHandler(handler, "/dist/missing.css");
        assert.equal(missingRes.statusCode, 404);

        const dirRes = await invokeHandler(handler, "/dist");
        assert.equal(dirRes.statusCode, 404);
      } finally {
        await ws.cleanup();
      }
    });

    it("returns 403 for path-traversal, dot-prefixed segments, and malformed encoding attempts", async () => {
      const ws = await createTempWorkspace();
      try {
        await fs.writeFile(path.join(ws.repoRoot, ".env"), "SECRET=1", "utf8");
        const handler = createReviewRequestHandler({
          repoRoot: ws.repoRoot,
          reviewDir: ws.reviewDir,
        });

        for (const badPath of [
          "/../secret",
          "/%2e%2e/secret",
          "/tests/../../secret",
          "/%E0%A4%A",
          "/images/%00bad.png",
          "/.git/HEAD",
          "/.env",
          "/%2egit/config",
          "/docs/.env",
        ]) {
          const res = await invokeHandler(handler, badPath);
          assert.equal(
            res.statusCode,
            403,
            `Expected 403 Forbidden for ${badPath}, got ${res.statusCode}`
          );
          assert.equal(res.headers["x-content-type-options"], "nosniff");
        }
      } finally {
        await ws.cleanup();
      }
    });

    it("rejects symlinks escaping the repository root with 403", async () => {
      const ws = await createTempWorkspace();
      const outsideDir = await fs.mkdtemp(
        path.join(os.tmpdir(), "no-more-css-outside-")
      );
      try {
        const secretPath = path.join(outsideDir, "secret.html");
        await fs.writeFile(secretPath, "top secret", "utf8");
        await fs.symlink(
          secretPath,
          path.join(ws.repoRoot, "dist", "escape.html")
        );

        const handler = createReviewRequestHandler({
          repoRoot: ws.repoRoot,
          reviewDir: ws.reviewDir,
        });
        const res = await invokeHandler(handler, "/dist/escape.html");
        assert.equal(res.statusCode, 403);
        assert.equal(res.headers["x-content-type-options"], "nosniff");
      } finally {
        await fs.rm(outsideDir, { recursive: true, force: true });
        await ws.cleanup();
      }
    });

    it("rejects unexpected Host headers to mitigate DNS rebinding", async () => {
      const ws = await createTempWorkspace();
      try {
        const handler = createReviewRequestHandler({
          repoRoot: ws.repoRoot,
          reviewDir: ws.reviewDir,
        });

        const evilRes = await invokeHandler(handler, "/dist/core.min.css", {
          headers: { host: "evil.example:4173" },
        });
        assert.equal(evilRes.statusCode, 403);

        for (const allowedHost of [
          "127.0.0.1:4173",
          "localhost:4173",
          "[::1]:4173",
        ]) {
          const okRes = await invokeHandler(handler, "/dist/core.min.css", {
            headers: { host: allowedHost },
          });
          assert.equal(
            okRes.statusCode,
            200,
            `Expected 200 for ${allowedHost}`
          );
        }
      } finally {
        await ws.cleanup();
      }
    });

    it("rejects disallowed file extensions such as .pem and .key with 403", async () => {
      const ws = await createTempWorkspace();
      try {
        await fs.writeFile(path.join(ws.repoRoot, "dev.pem"), "CERT", "utf8");
        await fs.writeFile(path.join(ws.repoRoot, "server.key"), "KEY", "utf8");
        const handler = createReviewRequestHandler({
          repoRoot: ws.repoRoot,
          reviewDir: ws.reviewDir,
        });

        for (const file of ["/dev.pem", "/server.key"]) {
          const res = await invokeHandler(handler, file);
          assert.equal(res.statusCode, 403, `Expected 403 for ${file}`);
        }
      } finally {
        await ws.cleanup();
      }
    });

    it("allows GET/HEAD only and returns empty body for HEAD", async () => {
      const ws = await createTempWorkspace();
      try {
        const handler = createReviewRequestHandler({
          repoRoot: ws.repoRoot,
          reviewDir: ws.reviewDir,
        });

        const postRes = await invokeHandler(handler, "/", { method: "POST" });
        assert.equal(postRes.statusCode, 405);
        assert.equal(postRes.headers["allow"], "GET, HEAD");
        assert.equal(postRes.headers["x-content-type-options"], "nosniff");

        const headIndex = await invokeHandler(handler, "/", { method: "HEAD" });
        assert.equal(headIndex.statusCode, 200);
        assert.equal(headIndex.body.length, 0);

        const headCss = await invokeHandler(handler, "/dist/core.min.css", {
          method: "HEAD",
        });
        assert.equal(headCss.statusCode, 200);
        assert.equal(
          headCss.headers["content-type"],
          "text/css; charset=utf-8"
        );
        assert.equal(headCss.body.length, 0);
      } finally {
        await ws.cleanup();
      }
    });
  });
});
