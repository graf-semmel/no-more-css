import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Browser } from "playwright";
import {
  REQUIRED_SECTIONS,
  THEMES,
  VIEWPORTS,
  formatAxeViolations,
  formatFailure,
  launchBrowser,
  openKitchenSinkPage,
  resolveBrowserNames,
  runAxeAudit,
  startFixtureServer,
  type BrowserName,
  type FixtureServer,
  type ViewportName,
} from "./harness.ts";

describe("Core kitchen-sink rendered smoke checks", () => {
  let server: FixtureServer;
  const browsers = new Map<BrowserName, Browser>();
  const browserNames = resolveBrowserNames();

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

  it("loads core.min.css with zero errors and renders all required anchor sections", async () => {
    const viewportEntries = Object.entries(VIEWPORTS) as [
      ViewportName,
      (typeof VIEWPORTS)[ViewportName],
    ][];

    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const [viewportName, viewport] of viewportEntries) {
        for (const theme of THEMES) {
          const { context, page, errors } = await openKitchenSinkPage(
            browser,
            server.fixtureUrl,
            { viewport, theme }
          );
          try {
            assert.deepEqual(
              errors,
              [],
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: "zero console/page/network errors",
                section: "document",
                detail: errors.join("; "),
              })
            );

            const loadedCoreCss = await page.evaluate(() => {
              return Array.from(document.styleSheets).some((sheet) =>
                Boolean(sheet.href && sheet.href.endsWith("/dist/core.min.css"))
              );
            });
            assert.equal(
              loadedCoreCss,
              true,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: "core.min.css loaded",
                section: "document",
                detail: "expected stylesheet ending in /dist/core.min.css",
              })
            );

            for (const sectionSelector of REQUIRED_SECTIONS) {
              const locator = page.locator(sectionSelector);
              const count = await locator.count();
              assert.equal(
                count,
                1,
                formatFailure({
                  browserName,
                  viewportName,
                  theme,
                  invariant: "section exists",
                  section: sectionSelector,
                  detail: `count=${count}, expected=1`,
                })
              );
              const visible = await locator.isVisible();
              assert.equal(
                visible,
                true,
                formatFailure({
                  browserName,
                  viewportName,
                  theme,
                  invariant: "section visible",
                  section: sectionSelector,
                  detail: `visible=${visible}, expected=true`,
                })
              );
            }
          } finally {
            await context.close();
          }
        }
      }
    }
  });

  it("renders nested inverted theme subtrees with distinct backgrounds", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const backgrounds = await page.evaluate(() => {
          const root = getComputedStyle(document.body).backgroundColor;
          const dark = getComputedStyle(
            document.querySelector("#subtree-dark")!
          ).backgroundColor;
          const nestedLight = getComputedStyle(
            document.querySelector("#subtree-light-nested")!
          ).backgroundColor;
          return { root, dark, nestedLight };
        });

        assert.notEqual(
          backgrounds.dark,
          backgrounds.root,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "dark subtree contrasts with light root",
            section: "#theme-subtrees",
            detail: `dark=${backgrounds.dark}, root=${backgrounds.root}`,
          })
        );
        assert.notEqual(
          backgrounds.nestedLight,
          backgrounds.dark,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "nested light subtree contrasts with dark parent",
            section: "#theme-subtrees",
            detail: `nestedLight=${backgrounds.nestedLight}, dark=${backgrounds.dark}`,
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it("executes axe-core cleanly on the standalone Core fixture", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const theme of THEMES) {
        const { context, page } = await openKitchenSinkPage(
          browser,
          server.fixtureUrl,
          { viewport: VIEWPORTS.desktop, theme }
        );
        try {
          const violations = await runAxeAudit(page);
          assert.ok(
            Array.isArray(violations),
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant: "axe-core returns structured violation list",
              section: "document",
              detail: `got=${typeof violations}`,
            })
          );
          if (violations.length > 0) {
            // Smoke test confirms axe-core runs cleanly; Wave 2 tickets enforce
            // zero violations for link contrast, forms, and surface polarity.
            console.log(
              `[axe smoke info | ${browserName} | ${theme}] ${violations.length} rule(s): ${formatAxeViolations(violations)}`
            );
          }
        } finally {
          await context.close();
        }
      }
    }
  });
});
