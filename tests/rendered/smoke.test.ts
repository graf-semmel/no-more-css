import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  REQUIRED_SECTIONS,
  THEMES,
  VIEWPORTS,
  VIEWPORT_ENTRIES,
  formatAxeViolations,
  formatFailure,
  openKitchenSinkPage,
  runAxeAudit,
  setupRenderedSuite,
} from "./harness.ts";

describe("Core kitchen-sink rendered smoke checks", () => {
  const suite = setupRenderedSuite();
  const { browsers, browserNames } = suite;

  it("loads core.min.css with zero errors and renders all required anchor sections", async () => {
    const viewportEntries = VIEWPORT_ENTRIES;

    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const [viewportName, viewport] of viewportEntries) {
        for (const theme of THEMES) {
          const { context, page, errors } = await openKitchenSinkPage(
            browser,
            suite.server.fixtureUrl,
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
        suite.server.fixtureUrl,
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

  it("passes full-document WCAG AA axe-core checks across desktop and mobile in light and dark themes", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const [viewportName, viewport] of VIEWPORT_ENTRIES) {
        for (const theme of THEMES) {
          const { context, page } = await openKitchenSinkPage(
            browser,
            suite.server.fixtureUrl,
            { viewport, theme }
          );
          try {
            const violations = await runAxeAudit(page);
            assert.deepEqual(
              violations,
              [],
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: "zero full-document WCAG AA axe-core violations",
                section: "document",
                detail: formatAxeViolations(violations),
              })
            );
          } finally {
            await context.close();
          }
        }
      }
    }
  });
});
