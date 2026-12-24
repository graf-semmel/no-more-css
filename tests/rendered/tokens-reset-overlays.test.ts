import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Browser, Page } from "playwright";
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
} from "./harness.ts";

interface RgbColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

function rgbDistance(a: RgbColor, b: RgbColor): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

async function resolveCssColor(
  page: Page,
  cssColor: string
): Promise<RgbColor> {
  return page.evaluate((value) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = value;
    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    return {
      r: data[0],
      g: data[1],
      b: data[2],
      a: data[3] / 255,
    };
  }, cssColor);
}

async function waitForTransitions(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const animations = document
      .getAnimations()
      .filter((anim) => anim instanceof CSSTransition);
    await Promise.allSettled(animations.map((anim) => anim.finished));
  });
}

describe("Core tokens, reset hygiene, and overlay backdrops", () => {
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

  it("renders distinct, underlined, WCAG-AA links with visible hover shift in light, dark, and nested subtrees", async () => {
    const contexts = [
      { label: "#links-lists", selector: "#links-lists a" },
      { label: "#subtree-dark", selector: "#subtree-dark > p a" },
      {
        label: "#subtree-light-nested",
        selector: "#subtree-light-nested > p a",
      },
    ];

    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const theme of THEMES) {
        const { context, page } = await openKitchenSinkPage(
          browser,
          server.fixtureUrl,
          { viewport: VIEWPORTS.desktop, theme }
        );
        try {
          for (const target of contexts) {
            const link = page.locator(target.selector).first();
            const rest = await link.evaluate((el) => {
              const style = getComputedStyle(el);
              const parentStyle = getComputedStyle(el.parentElement!);
              return {
                color: style.color,
                bodyColor: parentStyle.color,
                decoration: style.textDecorationLine,
              };
            });

            assert.ok(
              rest.decoration.includes("underline"),
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: "inline link keeps permanent underline",
                section: target.label,
                detail: `textDecorationLine=${rest.decoration}`,
              })
            );

            const restRgb = await resolveCssColor(page, rest.color);
            const bodyRgb = await resolveCssColor(page, rest.bodyColor);
            const bodyDist = rgbDistance(restRgb, bodyRgb);
            assert.ok(
              bodyDist > 40,
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant:
                  "inline link color is visually distinct from body copy",
                section: target.label,
                detail: `link=${rest.color}, body=${rest.bodyColor}, rgbDistance=${bodyDist.toFixed(1)}`,
              })
            );

            await link.hover();
            await waitForTransitions(page);
            const hoverColor = await link.evaluate(
              (el) => getComputedStyle(el).color
            );
            const hoverRgb = await resolveCssColor(page, hoverColor);
            const hoverDist = rgbDistance(restRgb, hoverRgb);
            assert.ok(
              hoverDist > 10,
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: "inline link shows visible hover color shift",
                section: target.label,
                detail: `rest=${rest.color}, hover=${hoverColor}, rgbDistance=${hoverDist.toFixed(1)}`,
              })
            );

            // Move pointer away so subsequent checks start unhovered.
            await page.mouse.move(0, 0);
            await waitForTransitions(page);
          }

          const contrastViolations = await runAxeAudit(page, {
            include: "#links-lists",
          });
          assert.deepEqual(
            contrastViolations,
            [],
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant: "axe-core WCAG AA passes on #links-lists",
              section: "#links-lists",
              detail: formatAxeViolations(contrastViolations),
            })
          );

          const subtreeViolations = await runAxeAudit(page, {
            include: "#theme-subtrees",
          });
          assert.deepEqual(
            subtreeViolations,
            [],
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant: "axe-core WCAG AA passes on #theme-subtrees",
              section: "#theme-subtrees",
              detail: formatAxeViolations(subtreeViolations),
            })
          );
        } finally {
          await context.close();
        }
      }
    }
  });

  it("recomputes link and hover colors when --link is overridden (including --link: var(--primary))", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const theme of THEMES) {
        const { context, page } = await openKitchenSinkPage(
          browser,
          server.fixtureUrl,
          { viewport: VIEWPORTS.desktop, theme }
        );
        try {
          const link = page.locator("#links-lists a").first();
          const defaultColor = await link.evaluate(
            (el) => getComputedStyle(el).color
          );

          // Override --link on a subtree to a distinct custom hue.
          await page.evaluate(() => {
            const section = document.querySelector(
              "#links-lists"
            ) as HTMLElement;
            section.style.setProperty(
              "--link",
              "light-dark(oklch(0.45 0.18 320), oklch(0.76 0.16 320))"
            );
          });
          await waitForTransitions(page);

          const customRest = await link.evaluate(
            (el) => getComputedStyle(el).color
          );
          assert.notEqual(
            customRest,
            defaultColor,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant: "subtree --link override changes link color",
              section: "#links-lists",
              detail: `custom=${customRest}, default=${defaultColor}`,
            })
          );

          await link.hover();
          await waitForTransitions(page);
          const customHover = await link.evaluate(
            (el) => getComputedStyle(el).color
          );
          const customDist = rgbDistance(
            await resolveCssColor(page, customRest),
            await resolveCssColor(page, customHover)
          );
          assert.ok(
            customDist > 8,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant: "custom --link override recomputes hover color",
              section: "#links-lists",
              detail: `rest=${customRest}, hover=${customHover}, rgbDistance=${customDist.toFixed(1)}`,
            })
          );

          // Opt into unified monochrome primary links via `--link: var(--primary)`.
          await page.mouse.move(0, 0);
          await page.evaluate(() => {
            document.documentElement.style.setProperty(
              "--link",
              "var(--primary)"
            );
            const section = document.querySelector(
              "#links-lists"
            ) as HTMLElement;
            section.style.removeProperty("--link");
          });
          await waitForTransitions(page);

          const primaryLinkRest = await link.evaluate(
            (el) => getComputedStyle(el).color
          );
          const expectedPrimary = await page.evaluate(() => {
            const probe = document.createElement("span");
            probe.style.color = "var(--primary)";
            document.body.append(probe);
            const resolved = getComputedStyle(probe).color;
            probe.remove();
            return resolved;
          });
          assert.equal(
            primaryLinkRest,
            expectedPrimary,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant: "--link: var(--primary) resolves to primary token",
              section: "#links-lists",
              detail: `got=${primaryLinkRest}, expected=${expectedPrimary}`,
            })
          );

          await link.hover();
          await waitForTransitions(page);
          const primaryLinkHover = await link.evaluate(
            (el) => getComputedStyle(el).color
          );
          assert.notEqual(
            primaryLinkHover,
            primaryLinkRest,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant: "--link: var(--primary) still recomputes hover color",
              section: "#links-lists",
              detail: `rest=${primaryLinkRest}, hover=${primaryLinkHover}`,
            })
          );
        } finally {
          await context.close();
        }
      }
    }
  });

  it("keeps inline <svg> flowing inline while preserving max-inline-size: 100%", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const result = await page.evaluate(() => {
          const svg = document.querySelector("#typography p svg")!;
          const style = getComputedStyle(svg);
          const rect = svg.getBoundingClientRect();
          const parentRect = svg.parentElement!.getBoundingClientRect();
          return {
            display: style.display,
            maxInlineSize: style.maxInlineSize,
            svgWidth: rect.width,
            parentWidth: parentRect.width,
          };
        });

        assert.equal(
          result.display,
          "inline",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "inline <svg> flows inline",
            section: "#typography",
            detail: `display=${result.display}, expected=inline`,
          })
        );
        assert.equal(
          result.maxInlineSize,
          "100%",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "<svg> preserves max-inline-size: 100%",
            section: "#typography",
            detail: `maxInlineSize=${result.maxInlineSize}, expected=100%`,
          })
        );
        assert.ok(
          result.svgWidth < result.parentWidth,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "inline <svg> stays inline-sized inside prose",
            section: "#typography",
            detail: `svgWidth=${result.svgWidth}, parentWidth=${result.parentWidth}`,
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it("zeroes :first-child heading top margin and protects sub/sup line-height", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const headingMargins = await page.evaluate(() => {
          const selectors = [
            "#typography > h1:first-child",
            "#typography aside > h3:first-child",
            "#subtree-dark > h3:first-child",
            "#subtree-light-nested > h4:first-child",
            "#sample-dialog > h3:first-child",
          ];
          return selectors.map((selector) => {
            const el = document.querySelector(selector)!;
            return {
              selector,
              marginBlockStart: getComputedStyle(el).marginBlockStart,
            };
          });
        });

        for (const entry of headingMargins) {
          assert.equal(
            entry.marginBlockStart,
            "0px",
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: ":first-child heading has zero top margin",
              section: entry.selector,
              detail: `marginBlockStart=${entry.marginBlockStart}, expected=0px`,
            })
          );
        }

        const subSup = await page.evaluate(() => {
          const sub = document.querySelector("#typography sub")!;
          const sup = document.querySelector("#typography sup")!;
          return {
            subLineHeight: getComputedStyle(sub).lineHeight,
            supLineHeight: getComputedStyle(sup).lineHeight,
          };
        });

        assert.equal(
          subSup.subLineHeight,
          "0px",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "<sub> sets line-height: 0",
            section: "#typography",
            detail: `lineHeight=${subSup.subLineHeight}, expected=0px`,
          })
        );
        assert.equal(
          subSup.supLineHeight,
          "0px",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "<sup> sets line-height: 0",
            section: "#typography",
            detail: `lineHeight=${subSup.supLineHeight}, expected=0px`,
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it("applies dimmed blurred backdrop to modal <dialog> only and keeps [popover] non-modal", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const theme of THEMES) {
        const { context, page } = await openKitchenSinkPage(
          browser,
          server.fixtureUrl,
          { viewport: VIEWPORTS.desktop, theme }
        );
        try {
          const dialogBackdrop = await page.evaluate(() => {
            const dialog = document.querySelector(
              "#sample-dialog"
            ) as HTMLDialogElement;
            dialog.showModal();
            return new Promise<{
              backgroundColor: string;
              backdropFilter: string;
            }>((resolve) => {
              requestAnimationFrame(() => {
                setTimeout(() => {
                  const style = getComputedStyle(dialog, "::backdrop");
                  const result = {
                    backgroundColor: style.backgroundColor,
                    backdropFilter: style.backdropFilter,
                  };
                  dialog.close();
                  resolve(result);
                }, 250);
              });
            });
          });

          const dialogBg = await resolveCssColor(
            page,
            dialogBackdrop.backgroundColor
          );
          assert.ok(
            dialogBg.a > 0,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant: "modal dialog::backdrop is dimmed",
              section: "#sample-dialog",
              detail: `backgroundColor=${dialogBackdrop.backgroundColor}`,
            })
          );
          assert.ok(
            dialogBackdrop.backdropFilter.includes("blur(") &&
              dialogBackdrop.backdropFilter !== "blur(0px)",
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant: "modal dialog::backdrop is blurred",
              section: "#sample-dialog",
              detail: `backdropFilter=${dialogBackdrop.backdropFilter}`,
            })
          );

          const popoverBackdrop = await page.evaluate(() => {
            const popover = document.querySelector(
              "#sample-popover"
            ) as HTMLElement & {
              showPopover: () => void;
              hidePopover: () => void;
            };
            popover.showPopover();
            return new Promise<{
              backgroundColor: string;
              backdropFilter: string;
            }>((resolve) => {
              requestAnimationFrame(() => {
                setTimeout(() => {
                  const style = getComputedStyle(popover, "::backdrop");
                  const result = {
                    backgroundColor: style.backgroundColor,
                    backdropFilter: style.backdropFilter,
                  };
                  popover.hidePopover();
                  resolve(result);
                }, 250);
              });
            });
          });

          const popoverBg = await resolveCssColor(
            page,
            popoverBackdrop.backgroundColor
          );
          assert.equal(
            popoverBg.a,
            0,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant: "non-modal [popover]::backdrop is transparent",
              section: "#sample-popover",
              detail: `backgroundColor=${popoverBackdrop.backgroundColor}`,
            })
          );
          assert.ok(
            popoverBackdrop.backdropFilter === "none" ||
              popoverBackdrop.backdropFilter === "blur(0px)",
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant: "non-modal [popover]::backdrop has no blur",
              section: "#sample-popover",
              detail: `backdropFilter=${popoverBackdrop.backdropFilter}`,
            })
          );
        } finally {
          await context.close();
        }
      }
    }
  });
});
