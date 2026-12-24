import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Browser } from "playwright";
import {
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

describe("Core rendered invariants — framing, contextual nav, and scoped aside", () => {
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

  it("frames top-level landmarks with zero horizontal overflow at mobile and desktop", async () => {
    const viewportEntries = Object.entries(VIEWPORTS) as [
      ViewportName,
      (typeof VIEWPORTS)[ViewportName],
    ][];

    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const [viewportName, viewport] of viewportEntries) {
        for (const theme of THEMES) {
          const { context, page } = await openKitchenSinkPage(
            browser,
            server.fixtureUrl,
            { viewport, theme }
          );
          try {
            const overflow = await page.evaluate(() => ({
              scrollWidth: document.documentElement.scrollWidth,
              clientWidth: document.documentElement.clientWidth,
            }));

            assert.ok(
              overflow.scrollWidth <= overflow.clientWidth,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: "zero horizontal overflow",
                section: "document",
                detail: `scrollWidth=${overflow.scrollWidth}, clientWidth=${overflow.clientWidth}`,
              })
            );
          } finally {
            await context.close();
          }
        }
      }
    }
  });

  it("centers body > header, main, footer within --page-width on desktop and updates when overridden", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const metrics = await page.evaluate(() => {
          const vw = document.documentElement.clientWidth;
          const items = ["header", "main", "footer"].map((tag) => {
            const el = document.querySelector(`body > ${tag}`)!;
            const rect = el.getBoundingClientRect();
            return {
              tag,
              width: rect.width,
              left: rect.left,
              rightGap: vw - rect.right,
            };
          });
          return { vw, items };
        });

        for (const item of metrics.items) {
          assert.ok(
            item.width < metrics.vw,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: "landmark constrained below desktop viewport",
              section: `body > ${item.tag}`,
              detail: `width=${item.width}, viewport=${metrics.vw}`,
            })
          );
          assert.ok(
            Math.abs(item.left - item.rightGap) <= 2,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: "landmark centered horizontally",
              section: `body > ${item.tag}`,
              detail: `left=${item.left}, rightGap=${item.rightGap}`,
            })
          );
        }

        // Overriding --page-width updates top-level landmark width immediately
        const defaultMainWidth = metrics.items.find(
          (item) => item.tag === "main"
        )!.width;
        const overriddenMainWidth = await page.evaluate(() => {
          document.documentElement.style.setProperty("--page-width", "48rem");
          return document.querySelector("body > main")!.getBoundingClientRect()
            .width;
        });

        assert.ok(
          overriddenMainWidth < defaultMainWidth,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "--page-width token controls landmark width",
            section: "body > main",
            detail: `defaultWidth=${defaultMainWidth}, overriddenWidth=${overriddenMainWidth}`,
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it("allows paragraphs inside main to share the reading column without an asymmetric 65ch cap", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const result = await page.evaluate(() => {
          const p = document.querySelector("body > main p")!;
          const hr = document.querySelector("body > main hr")!;
          const pStyle = getComputedStyle(p);
          return {
            maxInlineSize: pStyle.maxInlineSize,
            pWidth: p.getBoundingClientRect().width,
            hrWidth: hr.getBoundingClientRect().width,
          };
        });

        assert.equal(
          result.maxInlineSize,
          "none",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "paragraph has no asymmetric max-inline-size cap",
            section: "#typography",
            detail: `maxInlineSize=${result.maxInlineSize}`,
          })
        );
        assert.ok(
          Math.abs(result.pWidth - result.hrWidth) <= 2,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "paragraph width matches neighboring content column",
            section: "#typography",
            detail: `pWidth=${result.pWidth}, hrWidth=${result.hrWidth}`,
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it("lays out header nav horizontally with active indicator and stacks footer/aside nav vertically", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const navMetrics = await page.evaluate(() => {
          function measureLinks(selector: string) {
            const list = document.querySelector(selector);
            const listStyle = list ? getComputedStyle(list) : null;
            const links = Array.from(
              document.querySelectorAll(`${selector} a`)
            ).map((a) => {
              const rect = a.getBoundingClientRect();
              const style = getComputedStyle(a);
              return {
                text: a.textContent?.trim() ?? "",
                ariaCurrent: a.getAttribute("aria-current"),
                x: rect.x,
                y: rect.y,
                height: rect.height,
                paddingBlockStart: parseFloat(style.paddingBlockStart),
                paddingInlineStart: parseFloat(style.paddingInlineStart),
                backgroundColor: style.backgroundColor,
                fontWeight: style.fontWeight,
                textDecorationLine: style.textDecorationLine,
              };
            });
            return {
              listStyleType: listStyle?.listStyleType ?? "",
              links,
            };
          }

          return {
            header: measureLinks("body > header > nav ul"),
            footer: measureLinks("body > footer nav ul"),
            aside: measureLinks("body > main aside nav ul"),
          };
        });

        // Header nav links sit horizontally on the same row and have no bullets
        assert.equal(
          navMetrics.header.listStyleType,
          "none",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "header nav resets list markers",
            section: "#landmarks",
            detail: `listStyleType=${navMetrics.header.listStyleType}`,
          })
        );
        const hLinks = navMetrics.header.links;
        assert.ok(hLinks.length >= 2, "expected multiple header nav links");
        assert.ok(
          Math.abs(hLinks[0].y - hLinks[1].y) <= 2 && hLinks[1].x > hLinks[0].x,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "header nav links render horizontally",
            section: "#landmarks",
            detail: `first=(${hLinks[0].x},${hLinks[0].y}), second=(${hLinks[1].x},${hLinks[1].y})`,
          })
        );

        // Header nav links provide comfortable hit-area padding and distinct active state
        const activeLink = hLinks.find((l) => l.ariaCurrent === "page");
        const inactiveLink = hLinks.find((l) => l.ariaCurrent !== "page");
        assert.ok(
          activeLink && inactiveLink,
          "expected active and inactive links"
        );
        assert.ok(
          activeLink.paddingBlockStart > 0 && activeLink.paddingInlineStart > 0,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "header nav links have hit-area padding",
            section: "#landmarks",
            detail: `paddingBlock=${activeLink.paddingBlockStart}, paddingInline=${activeLink.paddingInlineStart}`,
          })
        );
        assert.ok(
          activeLink.backgroundColor !== inactiveLink.backgroundColor ||
            activeLink.fontWeight !== inactiveLink.fontWeight,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              "aria-current=page is visually distinct from inactive nav links",
            section: "#landmarks",
            detail: `active(bg=${activeLink.backgroundColor}, fw=${activeLink.fontWeight}) vs inactive(bg=${inactiveLink.backgroundColor}, fw=${inactiveLink.fontWeight})`,
          })
        );

        // Footer nav stacks vertically
        const fLinks = navMetrics.footer.links;
        assert.ok(fLinks.length >= 2, "expected multiple footer nav links");
        assert.ok(
          fLinks[1].y > fLinks[0].y,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "footer nav links stack vertically",
            section: "footer",
            detail: `firstY=${fLinks[0].y}, secondY=${fLinks[1].y}`,
          })
        );

        // Aside nav stacks vertically
        const aLinks = navMetrics.aside.links;
        assert.ok(aLinks.length >= 2, "expected multiple aside nav links");
        assert.ok(
          aLinks[1].y > aLinks[0].y,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "aside nav links stack vertically",
            section: "main aside",
            detail: `firstY=${aLinks[0].y}, secondY=${aLinks[1].y}`,
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it("scopes bare aside callout chrome to main/article and leaves body > aside unstyled", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const styles = await page.evaluate(() => {
          const contentAside = document.querySelector("body > main aside")!;
          const topAside = document.createElement("aside");
          topAside.textContent = "Sidebar landmark";
          document.body.appendChild(topAside);

          const contentStyle = getComputedStyle(contentAside);
          const topStyle = getComputedStyle(topAside);
          const bodyBg = getComputedStyle(document.body).backgroundColor;

          const result = {
            bodyBg,
            contentBg: contentStyle.backgroundColor,
            contentPaddingInlineStart: parseFloat(
              contentStyle.paddingInlineStart
            ),
            contentBorderInlineStartWidth: parseFloat(
              contentStyle.borderInlineStartWidth
            ),
            topBg: topStyle.backgroundColor,
            topPaddingInlineStart: parseFloat(topStyle.paddingInlineStart),
            topBorderInlineStartWidth: parseFloat(
              topStyle.borderInlineStartWidth
            ),
          };
          topAside.remove();
          return result;
        });

        assert.ok(
          styles.contentPaddingInlineStart > 0 &&
            styles.contentBorderInlineStartWidth > 0 &&
            styles.contentBg !== styles.bodyBg,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "main aside renders callout chrome",
            section: "main aside",
            detail: `bg=${styles.contentBg}, pad=${styles.contentPaddingInlineStart}, border=${styles.contentBorderInlineStartWidth}`,
          })
        );
        assert.equal(
          styles.topPaddingInlineStart,
          0,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "body > aside has no callout padding",
            section: "body > aside",
            detail: `paddingInlineStart=${styles.topPaddingInlineStart}`,
          })
        );
        assert.equal(
          styles.topBorderInlineStartWidth,
          0,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "body > aside has no callout border",
            section: "body > aside",
            detail: `borderInlineStartWidth=${styles.topBorderInlineStartWidth}`,
          })
        );
        assert.equal(
          styles.topBg,
          "rgba(0, 0, 0, 0)",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "body > aside has transparent background",
            section: "body > aside",
            detail: `backgroundColor=${styles.topBg}`,
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it("passes WCAG AA axe-core checks across framing and navigation landmarks in light and dark modes", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const theme of THEMES) {
        const { context, page } = await openKitchenSinkPage(
          browser,
          server.fixtureUrl,
          { viewport: VIEWPORTS.desktop, theme }
        );
        try {
          for (const selector of [
            "body > header",
            "body > footer",
            "body > main aside",
          ]) {
            const violations = await runAxeAudit(page, { include: selector });
            assert.equal(
              violations.length,
              0,
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: "zero WCAG AA axe violations",
                section: selector,
                detail: formatAxeViolations(violations),
              })
            );
          }
        } finally {
          await context.close();
        }
      }
    }
  });
});
