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

describe("Core utilities, .visually-hidden, density scoping & [hidden] protection", () => {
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

  it("hides elements with [hidden] even when combined with .row, .column, or .grid", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const results = await page.evaluate(() => {
          const section = document.querySelector("#utilities")!;
          const classes = ["row", "column", "grid"];
          const checks: Array<{
            className: string;
            display: string;
            width: number;
            height: number;
          }> = [];

          for (const className of classes) {
            const el = document.createElement("div");
            el.className = className;
            el.hidden = true;
            el.textContent = "Must stay hidden";
            section.appendChild(el);
            const style = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            checks.push({
              className,
              display: style.display,
              width: rect.width,
              height: rect.height,
            });
          }

          const fixtureHidden = document.querySelector("#hidden-row")!;
          const fixtureStyle = getComputedStyle(fixtureHidden);
          const fixtureRect = fixtureHidden.getBoundingClientRect();
          checks.push({
            className: "#hidden-row.row",
            display: fixtureStyle.display,
            width: fixtureRect.width,
            height: fixtureRect.height,
          });

          return checks;
        });

        for (const check of results) {
          assert.equal(
            check.display,
            "none",
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: "[hidden] overrides layout display utility",
              section: `#utilities (${check.className})`,
              detail: `display=${check.display}, expected=none`,
            })
          );
          assert.equal(
            check.width,
            0,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: "[hidden] collapses width to 0",
              section: `#utilities (${check.className})`,
              detail: `width=${check.width}, expected=0`,
            })
          );
          assert.equal(
            check.height,
            0,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: "[hidden] collapses height to 0",
              section: `#utilities (${check.className})`,
              detail: `height=${check.height}, expected=0`,
            })
          );
        }
      } finally {
        await context.close();
      }
    }
  });

  it("hides .visually-hidden visually while keeping accessible text available to assistive tech", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const result = await page.evaluate(() => {
          const section = document.querySelector("#utilities")!;
          const wrapper = document.createElement("div");
          wrapper.id = "vh-test-wrapper";
          const button = document.createElement("button");
          button.type = "button";
          const srText = document.createElement("span");
          srText.className = "visually-hidden";
          srText.textContent = "Close panel";
          button.appendChild(srText);
          wrapper.appendChild(button);
          section.appendChild(wrapper);

          const style = getComputedStyle(srText);
          const rect = srText.getBoundingClientRect();
          return {
            position: style.position,
            display: style.display,
            visibility: style.visibility,
            overflow: style.overflow,
            width: rect.width,
            height: rect.height,
            textContent: srText.textContent,
          };
        });

        assert.equal(
          result.position,
          "absolute",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: ".visually-hidden removes element from normal flow",
            section: "#utilities",
            detail: `position=${result.position}, expected=absolute`,
          })
        );
        assert.notEqual(
          result.display,
          "none",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: ".visually-hidden remains exposed to accessibility tree",
            section: "#utilities",
            detail: `display=${result.display}, expected!=none`,
          })
        );
        assert.notEqual(
          result.visibility,
          "hidden",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: ".visually-hidden visibility stays visible for AT",
            section: "#utilities",
            detail: `visibility=${result.visibility}, expected!=hidden`,
          })
        );
        assert.ok(
          result.width <= 1 && result.height <= 1,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: ".visually-hidden collapses visual box to <= 1x1",
            section: "#utilities",
            detail: `width=${result.width}, height=${result.height}`,
          })
        );
        assert.equal(
          result.overflow,
          "hidden",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: ".visually-hidden clips overflow",
            section: "#utilities",
            detail: `overflow=${result.overflow}, expected=hidden`,
          })
        );

        const violations = await runAxeAudit(page, {
          include: "#vh-test-wrapper",
        });
        assert.deepEqual(
          violations,
          [],
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              "button labelled solely via .visually-hidden passes axe-core",
            section: "#vh-test-wrapper",
            detail: formatAxeViolations(violations),
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it("applies alignment utilities accurately across flex and grid containers", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const checks = await page.evaluate(() => {
          const section = document.querySelector("#utilities")!;

          const alignMap = [
            ["items-start", "start"],
            ["items-center", "center"],
            ["items-end", "end"],
            ["items-baseline", "baseline"],
            ["items-stretch", "stretch"],
          ] as const;

          const justifyMap = [
            ["justify-start", "start"],
            ["justify-center", "center"],
            ["justify-end", "end"],
            ["justify-between", "space-between"],
            ["justify-around", "space-around"],
            ["justify-evenly", "space-evenly"],
          ] as const;

          const selfMap = [
            ["self-start", "start"],
            ["self-center", "center"],
            ["self-end", "end"],
          ] as const;

          const results: Array<{
            label: string;
            actual: string;
            expected: string;
          }> = [];

          for (const [cls, expected] of alignMap) {
            const el = document.createElement("div");
            el.className = `row ${cls}`;
            section.appendChild(el);
            results.push({
              label: `.${cls} align-items`,
              actual: getComputedStyle(el).alignItems,
              expected,
            });
          }

          for (const [cls, expected] of justifyMap) {
            const el = document.createElement("div");
            el.className = `row ${cls}`;
            section.appendChild(el);
            results.push({
              label: `.${cls} justify-content`,
              actual: getComputedStyle(el).justifyContent,
              expected,
            });
          }

          const placeEl = document.createElement("div");
          placeEl.className = "grid place-items-center";
          section.appendChild(placeEl);
          const placeStyle = getComputedStyle(placeEl);
          results.push({
            label: ".place-items-center align-items",
            actual: placeStyle.alignItems,
            expected: "center",
          });
          results.push({
            label: ".place-items-center justify-items",
            actual: placeStyle.justifyItems,
            expected: "center",
          });

          const selfHost = document.createElement("div");
          selfHost.className = "row";
          section.appendChild(selfHost);
          for (const [cls, expected] of selfMap) {
            const item = document.createElement("div");
            item.className = cls;
            selfHost.appendChild(item);
            results.push({
              label: `.${cls} align-self`,
              actual: getComputedStyle(item).alignSelf,
              expected,
            });
          }

          const betweenRow = document.createElement("div");
          betweenRow.className = "row justify-between";
          betweenRow.style.inlineSize = "400px";
          const first = document.createElement("span");
          first.textContent = "A";
          const last = document.createElement("span");
          last.textContent = "B";
          betweenRow.append(first, last);
          section.appendChild(betweenRow);
          const rowRect = betweenRow.getBoundingClientRect();
          const firstRect = first.getBoundingClientRect();
          const lastRect = last.getBoundingClientRect();
          const spaceBetweenWorks =
            Math.abs(firstRect.left - rowRect.left) < 2 &&
            Math.abs(lastRect.right - rowRect.right) < 2 &&
            lastRect.left > firstRect.right + 100;

          return { results, spaceBetweenWorks };
        });

        for (const check of checks.results) {
          assert.equal(
            check.actual,
            check.expected,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: "alignment utility computed value",
              section: `#utilities (${check.label})`,
              detail: `actual=${check.actual}, expected=${check.expected}`,
            })
          );
        }

        assert.equal(
          checks.spaceBetweenWorks,
          true,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: ".justify-between spreads children to container edges",
            section: "#utilities",
            detail: `spaceBetweenWorks=${checks.spaceBetweenWorks}`,
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it("scopes .xs–.xl density modifiers to interactive controls with control-appropriate sizing", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const result = await page.evaluate(() => {
          const section = document.querySelector("#utilities")!;
          const sizes = ["xs", "sm", "md", "lg", "xl"] as const;

          const controlSelectors = [
            { tag: "button", attrs: { type: "button" } },
            { tag: "a", attrs: { role: "button", href: "#utilities" } },
            { tag: "input", attrs: { type: "text" } },
            { tag: "select", attrs: {} },
            { tag: "textarea", attrs: {} },
          ];

          const controlMeasurements: Array<{
            control: string;
            fontSizes: number[];
          }> = [];

          for (const spec of controlSelectors) {
            const fontSizes: number[] = [];
            for (const size of sizes) {
              const el = document.createElement(spec.tag);
              el.className = size;
              for (const [key, value] of Object.entries(spec.attrs)) {
                el.setAttribute(key, value);
              }
              if (spec.tag === "button" || spec.tag === "a") {
                el.textContent = size.toUpperCase();
              }
              section.appendChild(el);
              fontSizes.push(parseFloat(getComputedStyle(el).fontSize));
            }
            controlMeasurements.push({
              control: spec.tag === "a" ? 'a[role="button"]' : spec.tag,
              fontSizes,
            });
          }

          const baselineDiv = document.createElement("div");
          baselineDiv.textContent = "Plain container";
          section.appendChild(baselineDiv);
          const baselineStyle = getComputedStyle(baselineDiv);

          const nonControlChecks = sizes.map((size) => {
            const div = document.createElement("div");
            div.className = size;
            div.textContent = `Container ${size}`;
            section.appendChild(div);
            const style = getComputedStyle(div);
            return {
              size,
              fontSize: style.fontSize,
              paddingBlock: `${style.paddingBlockStart} ${style.paddingBlockEnd}`,
              paddingInline: `${style.paddingInlineStart} ${style.paddingInlineEnd}`,
            };
          });

          return {
            controlMeasurements,
            baseline: {
              fontSize: baselineStyle.fontSize,
              paddingBlock: `${baselineStyle.paddingBlockStart} ${baselineStyle.paddingBlockEnd}`,
              paddingInline: `${baselineStyle.paddingInlineStart} ${baselineStyle.paddingInlineEnd}`,
            },
            nonControlChecks,
          };
        });

        for (const measurement of result.controlMeasurements) {
          const [xs, sm, md, lg, xl] = measurement.fontSizes;
          assert.ok(
            xs < sm && sm < md && md < lg && lg < xl,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: "control density font sizes scale monotonically",
              section: `#utilities (${measurement.control})`,
              detail: `fontSizes=[${measurement.fontSizes.join(", ")}]`,
            })
          );
          assert.ok(
            xs >= 11 && xl <= 20,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant:
                "control density font sizes stay in control-appropriate range (not heading clamp)",
              section: `#utilities (${measurement.control})`,
              detail: `xs=${xs}px, xl=${xl}px`,
            })
          );
        }

        for (const check of result.nonControlChecks) {
          assert.equal(
            check.fontSize,
            result.baseline.fontSize,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant:
                "density modifier does not alter non-control font-size",
              section: `#utilities (div.${check.size})`,
              detail: `actual=${check.fontSize}, baseline=${result.baseline.fontSize}`,
            })
          );
          assert.equal(
            check.paddingBlock,
            result.baseline.paddingBlock,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant:
                "density modifier does not alter non-control padding-block",
              section: `#utilities (div.${check.size})`,
              detail: `actual=${check.paddingBlock}, baseline=${result.baseline.paddingBlock}`,
            })
          );
          assert.equal(
            check.paddingInline,
            result.baseline.paddingInline,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant:
                "density modifier does not alter non-control padding-inline",
              section: `#utilities (div.${check.size})`,
              detail: `actual=${check.paddingInline}, baseline=${result.baseline.paddingInline}`,
            })
          );
        }
      } finally {
        await context.close();
      }
    }
  });

  it("renders #utilities without horizontal overflow across viewports and themes", async () => {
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
            const overflow = await page.evaluate(() => {
              const doc = document.documentElement;
              return {
                scrollWidth: doc.scrollWidth,
                clientWidth: doc.clientWidth,
              };
            });
            assert.ok(
              overflow.scrollWidth <= overflow.clientWidth + 1,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: "no horizontal overflow",
                section: "#utilities",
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
});
