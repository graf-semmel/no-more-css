import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  FIXTURE_RELATIVE_PATH,
  MIME_TYPES,
  REPO_ROOT,
  VIRTUAL_FIXTURE_URL,
  VIRTUAL_ORIGIN,
  openKitchenSinkPage,
  resolveContainedPath,
  setupRenderedSuite,
} from "./harness.ts";

describe("virtual-origin harness helpers", () => {
  it("keeps virtual fixture URL aligned with origin and fixture path, with valid MIME mappings", () => {
    const parsedOrigin = new URL(VIRTUAL_ORIGIN);
    const parsedFixture = new URL(VIRTUAL_FIXTURE_URL);
    assert.equal(parsedFixture.origin, parsedOrigin.origin);
    assert.equal(parsedFixture.pathname, FIXTURE_RELATIVE_PATH);

    const expectedCategories: Record<string, RegExp> = {
      ".html": /^text\/html\b/,
      ".css": /^text\/css\b/,
      ".js": /^(?:text|application)\/javascript\b/,
      ".svg": /^image\/svg\+xml\b/,
      ".json": /^application\/json\b/,
      ".png": /^image\/png\b/,
    };
    for (const [ext, pattern] of Object.entries(expectedCategories)) {
      const mime = MIME_TYPES[ext];
      assert.equal(typeof mime, "string", `${ext} should have a MIME string`);
      assert.ok(mime.trim().length > 0, `${ext} MIME should be non-empty`);
      assert.match(
        mime,
        pattern,
        `${ext} MIME "${mime}" should match ${pattern}`
      );
    }
  });

  it("resolveContainedPath allows contained paths and root", () => {
    const root = "/tmp/fixture-root";
    assert.equal(resolveContainedPath(root, "/"), path.resolve(root));
    assert.equal(
      resolveContainedPath(root, "/dist/core.min.css"),
      path.resolve(root, "dist", "core.min.css")
    );
    assert.equal(
      resolveContainedPath(root, "/tests/fixtures/core-kitchen-sink.html"),
      path.resolve(root, "tests", "fixtures", "core-kitchen-sink.html")
    );
    assert.equal(
      resolveContainedPath(root, "/dist/./core.min.css"),
      path.resolve(root, "dist", "core.min.css")
    );
  });

  it("resolveContainedPath rejects traversal, encoded traversal, prefix collisions, and null bytes", () => {
    const root = "/tmp/fixture-root";
    assert.equal(resolveContainedPath(root, "/../etc/passwd"), null);
    assert.equal(resolveContainedPath(root, "/dist/../../etc/passwd"), null);
    assert.equal(resolveContainedPath(root, "/%2e%2e/etc/passwd"), null);
    assert.equal(
      resolveContainedPath(root, "/dist/%2e%2e/%2e%2e/secret"),
      null
    );
    assert.equal(
      resolveContainedPath(root, "/../fixture-root-evil/file"),
      null
    );
    assert.equal(
      resolveContainedPath(root, "/dist/core.min.css%00.html"),
      null
    );
    assert.equal(resolveContainedPath(root, "/dist/core.min.css\0.html"), null);
    assert.equal(resolveContainedPath(root, "/%E0%A4%A"), null);
  });
});

describe("virtual-origin rendered routing", () => {
  const suite = setupRenderedSuite();

  it("uses the virtual origin without binding a loopback port", () => {
    assert.equal(suite.server.baseUrl, VIRTUAL_ORIGIN);
    assert.equal(suite.server.fixtureUrl, VIRTUAL_FIXTURE_URL);
  });

  it("loads core and components CSS from virtual origin across browsers", async () => {
    for (const browserName of suite.browserNames) {
      const browser = suite.browsers.get(browserName)!;
      const { context, page, errors } = await openKitchenSinkPage(
        browser,
        suite.server.fixtureUrl,
        {
          viewport: { width: 1280, height: 800 },
          theme: "light",
        }
      );

      try {
        const result = await page.evaluate(async (baseUrl) => {
          const coreRes = await fetch(`${baseUrl}/dist/core.min.css`);
          const componentsRes = await fetch(
            `${baseUrl}/dist/components.min.css`
          );
          return {
            origin: window.location.origin,
            coreStatus: coreRes.status,
            coreType: coreRes.headers.get("content-type"),
            coreLength: (await coreRes.text()).length,
            componentsStatus: componentsRes.status,
            componentsType: componentsRes.headers.get("content-type"),
            componentsLength: (await componentsRes.text()).length,
          };
        }, suite.server.baseUrl);

        assert.equal(result.origin, VIRTUAL_ORIGIN, `[${browserName}] origin`);
        assert.equal(result.coreStatus, 200, `[${browserName}] core status`);
        assert.equal(
          result.coreType,
          "text/css; charset=utf-8",
          `[${browserName}] core content-type`
        );
        assert.ok(result.coreLength > 0, `[${browserName}] core non-empty`);
        assert.equal(
          result.componentsStatus,
          200,
          `[${browserName}] components status`
        );
        assert.equal(
          result.componentsType,
          "text/css; charset=utf-8",
          `[${browserName}] components content-type`
        );
        assert.ok(
          result.componentsLength > 0,
          `[${browserName}] components non-empty`
        );
        assert.deepEqual(errors, [], `[${browserName}] unexpected errors`);
      } finally {
        await context.close();
      }
    }
  });

  it("aborts external requests loudly across browsers", async () => {
    for (const browserName of suite.browserNames) {
      const browser = suite.browsers.get(browserName)!;
      const { context, page, errors } = await openKitchenSinkPage(
        browser,
        suite.server.fixtureUrl,
        {
          viewport: { width: 1280, height: 800 },
          theme: "light",
        }
      );

      try {
        const failed = await page.evaluate(async () => {
          try {
            await fetch("https://example.com/blocked");
            return false;
          } catch {
            return true;
          }
        });

        assert.equal(
          failed,
          true,
          `[${browserName}] external fetch should fail`
        );
        assert.ok(
          errors.some(
            (e) =>
              e.includes("requestfailed:") &&
              e.includes("https://example.com/blocked")
          ),
          `[${browserName}] expected requestfailed error for external URL, got: ${errors.join("; ")}`
        );
      } finally {
        await context.close();
      }
    }
  });

  it("supports virtual-origin CSS overrides across browsers", async () => {
    const overrideCss = ":root { --nm-override-sentinel: 42; }";
    const overrides = new Map<string, string | Buffer>([
      ["/dist/core.min.css", overrideCss],
    ]);

    for (const browserName of suite.browserNames) {
      const browser = suite.browsers.get(browserName)!;
      const { context, page, errors } = await openKitchenSinkPage(
        browser,
        suite.server.fixtureUrl,
        {
          viewport: { width: 1280, height: 800 },
          theme: "light",
          virtualOrigin: { rootDir: REPO_ROOT, overrides },
        }
      );

      try {
        const sentinel = await page.evaluate(() =>
          getComputedStyle(document.documentElement)
            .getPropertyValue("--nm-override-sentinel")
            .trim()
        );
        assert.equal(sentinel, "42", `[${browserName}] override applied`);
        assert.deepEqual(errors, [], `[${browserName}] unexpected errors`);
      } finally {
        await context.close();
      }
    }
  });

  it("reports onRequest telemetry for normal, overridden, and 404 responses", async () => {
    const events: Array<{
      pathname: string;
      overridden: boolean;
      status: number;
    }> = [];
    const overrides = new Map<string, string | Buffer>([
      ["/dist/core.min.css", ":root { --nm-telemetry: 1; }"],
    ]);

    const browserName = suite.browserNames[0]!;
    const browser = suite.browsers.get(browserName)!;
    const { context, page } = await openKitchenSinkPage(
      browser,
      suite.server.fixtureUrl,
      {
        viewport: { width: 1280, height: 800 },
        theme: "light",
        virtualOrigin: {
          rootDir: REPO_ROOT,
          overrides,
          onRequest(pathname, info) {
            events.push({ pathname, ...info });
          },
        },
      }
    );

    try {
      const missingStatus = await page.evaluate(async (baseUrl) => {
        const res = await fetch(`${baseUrl}/does-not-exist.css`);
        return res.status;
      }, suite.server.baseUrl);
      assert.equal(missingStatus, 404);
      assert.ok(
        events.some(
          (e) =>
            e.pathname === FIXTURE_RELATIVE_PATH &&
            e.overridden === false &&
            e.status === 200
        ),
        "expected normal 200 telemetry for fixture HTML"
      );
      assert.ok(
        events.some(
          (e) =>
            e.pathname === "/dist/core.min.css" &&
            e.overridden === true &&
            e.status === 200
        ),
        "expected overridden 200 telemetry for core.min.css"
      );
      assert.ok(
        events.some(
          (e) =>
            e.pathname === "/does-not-exist.css" &&
            e.overridden === false &&
            e.status === 404
        ),
        "expected 404 telemetry for missing asset"
      );
    } finally {
      await context.close();
    }
  });
});
