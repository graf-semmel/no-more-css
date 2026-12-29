import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Page } from "playwright";
import {
  THEMES,
  VIEWPORTS,
  VIEWPORT_ENTRIES,
  formatFailure,
  openKitchenSinkPage,
  setupRenderedSuite,
} from "./harness.ts";

interface FocusState {
  tagName: string;
  isActive: boolean;
  matchesFocusVisible: boolean;
  outlineStyle: string;
  outlineWidth: number;
  outlineColor: string;
}

async function readFocusState(
  page: Page,
  selector: string
): Promise<FocusState> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) {
      throw new Error(`Missing element for selector: ${sel}`);
    }
    const style = getComputedStyle(el);
    return {
      tagName: el.tagName.toLowerCase(),
      isActive: document.activeElement === el,
      matchesFocusVisible: el.matches(":focus-visible"),
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth),
      outlineColor: style.outlineColor,
    };
  }, selector);
}

async function tabToSelector(
  page: Page,
  targetSelector: string,
  startSelector?: string
): Promise<void> {
  if (startSelector) {
    await page.locator(startSelector).focus();
  }
  const maxTabs = 20;
  for (let i = 0; i < maxTabs; i += 1) {
    await page.keyboard.press("Tab");
    const reached = await page.evaluate(
      (sel) => document.activeElement === document.querySelector(sel),
      targetSelector
    );
    if (reached) {
      return;
    }
  }
  const activeDesc = await page.evaluate(() => {
    const el = document.activeElement;
    return el ? `${el.tagName.toLowerCase()}#${el.id}.${el.className}` : "none";
  });
  throw new Error(
    `Failed to reach ${targetSelector} via keyboard Tab (activeElement=${activeDesc})`
  );
}

interface BorderMetrics {
  topStyle: string;
  topWidth: number;
  topColor: string;
  rightStyle: string;
  rightWidth: number;
  bottomStyle: string;
  bottomWidth: number;
  leftStyle: string;
  leftWidth: number;
}

function isTransparentColor(color: string): boolean {
  const normalized = color.trim().toLowerCase();
  return (
    normalized === "transparent" ||
    normalized === "rgba(0, 0, 0, 0)" ||
    /\/\s*0\s*\)$/.test(normalized)
  );
}

async function readBorderMetrics(
  page: Page,
  selector: string
): Promise<BorderMetrics> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) {
      throw new Error(`Missing element for selector: ${sel}`);
    }
    const style = getComputedStyle(el);
    return {
      topStyle: style.borderTopStyle,
      topWidth: Number.parseFloat(style.borderTopWidth),
      topColor: style.borderTopColor,
      rightStyle: style.borderRightStyle,
      rightWidth: Number.parseFloat(style.borderRightWidth),
      bottomStyle: style.borderBottomStyle,
      bottomWidth: Number.parseFloat(style.borderBottomWidth),
      leftStyle: style.borderLeftStyle,
      leftWidth: Number.parseFloat(style.borderLeftWidth),
    };
  }, selector);
}

describe("Core rendered invariants — focus-visible, forced-colors, and RTL", () => {
  const suite = setupRenderedSuite();
  const { browsers, browserNames } = suite;

  it("shows a visible :focus-visible outline on keyboard Tab and stays visually quiet on pointer click", async () => {
    const keyboardTargets: readonly {
      label: string;
      selector: string;
      startBefore?: string;
    }[] = [
      {
        label: "header nav link",
        selector: 'header nav a[aria-current="page"]',
      },
      {
        label: "primary button",
        selector: "#buttons-intents > div:first-of-type > button.primary",
        startBefore:
          "#buttons-intents > div:first-of-type > button:first-child",
      },
      {
        label: "switch checkbox",
        selector: '#forms-wrapped input[type="checkbox"][role="switch"]',
        startBefore: '#forms-wrapped input[type="radio"][value="free"]',
      },
      {
        label: "disclosure summary",
        selector: "#primitives details summary",
        startBefore: '#forms-sibling fieldset[role="group"] button',
      },
    ];

    const pointerTargets: readonly { label: string; selector: string }[] = [
      {
        label: "header nav link",
        selector: 'header nav a[href="#links-lists"]',
      },
      {
        label: "primary button",
        selector: "#buttons-intents > div:first-of-type > button.primary",
      },
      {
        label: "disclosure summary",
        selector: "#primitives details summary",
      },
    ];

    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const theme of THEMES) {
        const { context, page } = await openKitchenSinkPage(
          browser,
          suite.server.fixtureUrl,
          { viewport: VIEWPORTS.desktop, theme }
        );
        try {
          for (const target of keyboardTargets) {
            await tabToSelector(page, target.selector, target.startBefore);
            const state = await readFocusState(page, target.selector);

            assert.equal(
              state.isActive,
              true,
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: `keyboard Tab focuses ${target.label}`,
                section: target.selector,
                detail: `isActive=${state.isActive}`,
              })
            );
            assert.equal(
              state.matchesFocusVisible,
              true,
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: `keyboard Tab triggers :focus-visible on ${target.label}`,
                section: target.selector,
                detail: `matchesFocusVisible=${state.matchesFocusVisible}`,
              })
            );
            assert.ok(
              state.outlineStyle !== "none" && state.outlineWidth >= 1,
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: `keyboard Tab renders visible outline on ${target.label}`,
                section: target.selector,
                detail: `outlineStyle=${state.outlineStyle}, outlineWidth=${state.outlineWidth}px`,
              })
            );
          }

          for (const target of pointerTargets) {
            await page.locator(target.selector).click();
            const state = await readFocusState(page, target.selector);

            assert.equal(
              state.matchesFocusVisible,
              false,
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: `pointer click does not trigger :focus-visible on ${target.label}`,
                section: target.selector,
                detail: `matchesFocusVisible=${state.matchesFocusVisible}`,
              })
            );
            assert.ok(
              state.outlineStyle === "none" || state.outlineWidth === 0,
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: `pointer click leaves focus outline quiet on ${target.label}`,
                section: target.selector,
                detail: `outlineStyle=${state.outlineStyle}, outlineWidth=${state.outlineWidth}px`,
              })
            );
          }
        } finally {
          await context.close();
        }
      }
    }
  });

  it("preserves visible :focus-visible outlines and .outline / .muted surface boundaries under forced-colors: active", async () => {
    const surfaceTargets: readonly {
      label: string;
      selector: string;
      requiresForcedColorsMedia: boolean;
    }[] = [
      {
        label: "primary .outline button",
        selector: "#buttons-intents button.primary.outline",
        requiresForcedColorsMedia: false,
      },
      {
        label: "danger .outline button",
        selector: "#buttons-intents button.danger.outline",
        requiresForcedColorsMedia: false,
      },
      {
        label: "primary .muted button",
        selector: "#buttons-intents button.primary.muted",
        requiresForcedColorsMedia: true,
      },
      {
        label: "success .muted button",
        selector: "#buttons-intents button.success.muted",
        requiresForcedColorsMedia: true,
      },
    ];

    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const theme of THEMES) {
        const { context, page } = await openKitchenSinkPage(
          browser,
          suite.server.fixtureUrl,
          { viewport: VIEWPORTS.desktop, theme, forcedColors: "active" }
        );
        try {
          const forcedColorsMatches = await page.evaluate(
            () => window.matchMedia("(forced-colors: active)").matches
          );

          if (browserName !== "webkit") {
            assert.equal(
              forcedColorsMatches,
              true,
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: "forced-colors: active media query matches",
                section: "document",
                detail: `matches=${forcedColorsMatches}`,
              })
            );
          }

          // Verify keyboard :focus-visible outline remains solid and non-transparent
          const focusTargets: readonly {
            label: string;
            selector: string;
            startBefore?: string;
          }[] = [
            {
              label: "header nav link",
              selector: 'header nav a[aria-current="page"]',
            },
            {
              label: "primary button",
              selector: "#buttons-intents > div:first-of-type > button.primary",
              startBefore:
                "#buttons-intents > div:first-of-type > button:first-child",
            },
          ];

          for (const target of focusTargets) {
            await tabToSelector(page, target.selector, target.startBefore);
            const focusState = await readFocusState(page, target.selector);
            assert.equal(
              focusState.matchesFocusVisible,
              true,
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: `forced-colors :focus-visible matches on ${target.label}`,
                section: target.selector,
                detail: `matchesFocusVisible=${focusState.matchesFocusVisible}`,
              })
            );
            assert.ok(
              focusState.outlineStyle === "solid" &&
                focusState.outlineWidth >= 1 &&
                !isTransparentColor(focusState.outlineColor),
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: `forced-colors :focus-visible renders visible solid outline on ${target.label}`,
                section: target.selector,
                detail: `outlineStyle=${focusState.outlineStyle}, outlineWidth=${focusState.outlineWidth}px, outlineColor=${focusState.outlineColor}`,
              })
            );
          }

          // Mount non-button .outline and .muted containers too so non-button surface modifiers are verified
          await page.evaluate(() => {
            const container = document.createElement("div");
            container.id = "forced-colors-surface-probe";
            container.innerHTML =
              '<div id="probe-outline" class="primary outline">Outline box</div>' +
              '<div id="probe-muted" class="primary muted">Muted box</div>';
            document.querySelector("main")!.append(container);
          });

          const allSurfaceTargets = [
            ...surfaceTargets,
            {
              label: "non-button .outline container",
              selector: "#probe-outline",
              requiresForcedColorsMedia: false,
            },
            {
              label: "non-button .muted container",
              selector: "#probe-muted",
              requiresForcedColorsMedia: true,
            },
          ];

          for (const target of allSurfaceTargets) {
            if (target.requiresForcedColorsMedia && !forcedColorsMatches) {
              continue;
            }
            const borders = await readBorderMetrics(page, target.selector);
            assert.ok(
              borders.topStyle === "solid" &&
                borders.rightStyle === "solid" &&
                borders.bottomStyle === "solid" &&
                borders.leftStyle === "solid" &&
                borders.topWidth >= 1 &&
                borders.rightWidth >= 1 &&
                borders.bottomWidth >= 1 &&
                borders.leftWidth >= 1 &&
                !isTransparentColor(borders.topColor),
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: `forced-colors preserves visible solid border on ${target.label}`,
                section: target.selector,
                detail: JSON.stringify(borders),
              })
            );
          }
        } finally {
          await context.close();
        }
      }
    }
  });

  it('mirrors logical-property layouts cleanly under dir="rtl" with zero horizontal overflow across viewports', async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const [viewportName, viewport] of VIEWPORT_ENTRIES) {
        for (const theme of THEMES) {
          const { context, page } = await openKitchenSinkPage(
            browser,
            suite.server.fixtureUrl,
            { viewport, theme, dir: "rtl" }
          );
          try {
            const overflow = await page.evaluate(() => ({
              dir: getComputedStyle(document.documentElement).direction,
              scrollWidth: document.documentElement.scrollWidth,
              clientWidth: document.documentElement.clientWidth,
            }));

            assert.equal(
              overflow.dir,
              "rtl",
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: "document direction resolves to rtl",
                section: "document",
                detail: `direction=${overflow.dir}`,
              })
            );
            assert.ok(
              overflow.scrollWidth <= overflow.clientWidth,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: 'zero horizontal overflow under dir="rtl"',
                section: "document",
                detail: `scrollWidth=${overflow.scrollWidth}, clientWidth=${overflow.clientWidth}`,
              })
            );

            // Content aside logical start border mirrors to physical right
            const asideBorders = await readBorderMetrics(
              page,
              "#typography aside"
            );
            assert.ok(
              asideBorders.rightStyle === "solid" &&
                asideBorders.rightWidth >= 3 &&
                asideBorders.leftWidth === 0,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: "content aside border-inline-start mirrors to right",
                section: "#typography aside",
                detail: JSON.stringify(asideBorders),
              })
            );

            // Inline [role="group"] flows right-to-left with mirrored outer radii and inner seam borders
            const group = await page.evaluate(() => {
              const children = Array.from(
                document.querySelectorAll<HTMLElement>(
                  '#forms-sibling fieldset[role="group"] > *'
                )
              );
              return children.map((el) => {
                const rect = el.getBoundingClientRect();
                const style = getComputedStyle(el);
                return {
                  tag: el.tagName.toLowerCase(),
                  left: rect.left,
                  right: rect.right,
                  topLeftRadius: Number.parseFloat(style.borderTopLeftRadius),
                  bottomLeftRadius: Number.parseFloat(
                    style.borderBottomLeftRadius
                  ),
                  topRightRadius: Number.parseFloat(style.borderTopRightRadius),
                  bottomRightRadius: Number.parseFloat(
                    style.borderBottomRightRadius
                  ),
                  borderLeftWidth: Number.parseFloat(style.borderLeftWidth),
                  borderRightWidth: Number.parseFloat(style.borderRightWidth),
                };
              });
            });

            assert.equal(
              group.length,
              3,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: 'inline [role="group"] has 3 controls',
                section: '#forms-sibling fieldset[role="group"]',
                detail: `count=${group.length}`,
              })
            );

            const [first, middle, last] = group;
            assert.ok(
              first.left > middle.left && middle.left > last.left,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: '[role="group"] controls flow right-to-left',
                section: '#forms-sibling fieldset[role="group"]',
                detail: `first.left=${first.left}, middle.left=${middle.left}, last.left=${last.left}`,
              })
            );
            assert.ok(
              first.topRightRadius > 0 &&
                first.bottomRightRadius > 0 &&
                first.topLeftRadius === 0 &&
                first.bottomLeftRadius === 0,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant:
                  '[role="group"] first child outer radii mirror to physical right',
                section: '#forms-sibling fieldset[role="group"]',
                detail: JSON.stringify(first),
              })
            );
            assert.ok(
              middle.topLeftRadius === 0 &&
                middle.bottomLeftRadius === 0 &&
                middle.topRightRadius === 0 &&
                middle.bottomRightRadius === 0,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: '[role="group"] middle child has square corners',
                section: '#forms-sibling fieldset[role="group"]',
                detail: JSON.stringify(middle),
              })
            );
            assert.ok(
              last.topLeftRadius > 0 &&
                last.bottomLeftRadius > 0 &&
                last.topRightRadius === 0 &&
                last.bottomRightRadius === 0,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant:
                  '[role="group"] last child outer radii mirror to physical left',
                section: '#forms-sibling fieldset[role="group"]',
                detail: JSON.stringify(last),
              })
            );
            assert.ok(
              middle.borderRightWidth === 0 && middle.borderLeftWidth >= 1,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant:
                  '[role="group"] inner seam drops physical right border in RTL',
                section: '#forms-sibling fieldset[role="group"]',
                detail: JSON.stringify(middle),
              })
            );

            // <select> chevron indicator aligns with physical-left padding-inline-end in RTL
            const selectChevron = await page.evaluate(() => {
              const select = document.querySelector<HTMLSelectElement>(
                "#forms-wrapped select"
              )!;
              const style = getComputedStyle(select);
              const clientWidth = select.clientWidth;
              const paddingLeft = Number.parseFloat(style.paddingLeft);
              const paddingRight = Number.parseFloat(style.paddingRight);
              const bgSizeFirst = style.backgroundSize
                .split(",")[0]
                .trim()
                .split(/\s+/)[0];
              const bgWidth = Number.parseFloat(bgSizeFirst) || 0;
              const availableWidth = Math.max(0, clientWidth - bgWidth);
              const xTokens = style.backgroundPositionX
                .split(",")
                .map((token) => token.trim());

              // oxlint-disable-next-line unicorn/consistent-function-scoping
              function resolveX(token: string): number {
                if (token.startsWith("calc(") && token.endsWith(")")) {
                  const inner = token.slice(5, -1).trim();
                  const match = /^(-?[\d.]+)%\s*([+-])\s*(-?[\d.]+)px$/.exec(
                    inner
                  );
                  if (match) {
                    const pct = Number.parseFloat(match[1]) / 100;
                    const sign = match[2] === "-" ? -1 : 1;
                    const px = Number.parseFloat(match[3]);
                    return availableWidth * pct + sign * px;
                  }
                }
                if (token.endsWith("%")) {
                  return (availableWidth * Number.parseFloat(token)) / 100;
                }
                return Number.parseFloat(token);
              }

              return {
                clientWidth,
                paddingLeft,
                paddingRight,
                rawPositionX: style.backgroundPositionX,
                resolvedX: xTokens.map((token) => resolveX(token)),
              };
            });

            assert.ok(
              selectChevron.paddingLeft > selectChevron.paddingRight,
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant: "<select> padding-inline-end moves to physical left",
                section: "#forms-wrapped select",
                detail: JSON.stringify(selectChevron),
              })
            );
            assert.ok(
              selectChevron.resolvedX.length === 2 &&
                selectChevron.resolvedX[0] < selectChevron.resolvedX[1] &&
                selectChevron.resolvedX.every(
                  (x) =>
                    Number.isFinite(x) &&
                    x >= 0 &&
                    x < selectChevron.paddingLeft
                ),
              formatFailure({
                browserName,
                viewportName,
                theme,
                invariant:
                  "<select> chevron aligns inside physical-left inline-end padding in RTL",
                section: "#forms-wrapped select",
                detail: JSON.stringify(selectChevron),
              })
            );

            // Horizontal header navigation flows right-to-left on desktop
            if (viewportName === "desktop") {
              const headerFlow = await page.evaluate(() => {
                const brand = document
                  .querySelector("body > header > a")!
                  .getBoundingClientRect();
                const nav = document
                  .querySelector("body > header > nav")!
                  .getBoundingClientRect();
                const links = Array.from(
                  document.querySelectorAll("body > header > nav ul > li")
                ).map((li) => {
                  const r = li.getBoundingClientRect();
                  return { left: r.left, top: r.top };
                });
                return {
                  brandLeft: brand.left,
                  navLeft: nav.left,
                  links,
                };
              });

              assert.ok(
                headerFlow.brandLeft > headerFlow.navLeft,
                formatFailure({
                  browserName,
                  viewportName,
                  theme,
                  invariant:
                    "header brand sits to the right of nav in RTL desktop",
                  section: "body > header",
                  detail: JSON.stringify(headerFlow),
                })
              );

              for (let i = 0; i < headerFlow.links.length - 1; i += 1) {
                const current = headerFlow.links[i];
                const next = headerFlow.links[i + 1];
                assert.ok(
                  Math.abs(current.top - next.top) <= 2 &&
                    current.left > next.left,
                  formatFailure({
                    browserName,
                    viewportName,
                    theme,
                    invariant:
                      "header > nav items flow horizontally right-to-left",
                    section: "body > header > nav",
                    detail: `item[${i}]=${JSON.stringify(current)}, item[${i + 1}]=${JSON.stringify(next)}`,
                  })
                );
              }
            }
          } finally {
            await context.close();
          }
        }
      }
    }
  });
});
