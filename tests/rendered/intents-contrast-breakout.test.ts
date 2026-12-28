import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Page } from "playwright";
import {
  contrastRatio,
  resolveCssColor,
  resolveElementColors,
  rgbDistance,
  waitForElementTransitions,
  type ElementColors,
} from "./color-utils.ts";
import {
  THEMES,
  VIEWPORTS,
  formatAxeViolations,
  formatFailure,
  openKitchenSinkPage,
  runAxeAudit,
  setupRenderedSuite,
  type ThemeMode,
} from "./harness.ts";

const ALL_SEMANTIC_INTENTS = [
  "primary",
  "secondary",
  "success",
  "danger",
  "warning",
  "info",
  "surface",
  "disabled",
] as const;

const ACTIVE_SEMANTIC_INTENTS = ALL_SEMANTIC_INTENTS.filter(
  (intent) => intent !== "disabled"
);

const SURFACE_MODIFIERS = ["solid", "outline", "muted"] as const;

type SemanticIntent = (typeof ALL_SEMANTIC_INTENTS)[number];
type SurfaceModifier = (typeof SURFACE_MODIFIERS)[number];

const WCAG_AA_NORMAL_TEXT = 4.5;
const MIN_HOVER_RGB_SHIFT = 8;

async function mountIntentMatrix(
  page: Page,
  options: {
    containerId: string;
    nestedTheme?: ThemeMode;
  }
): Promise<void> {
  await page.evaluate(
    ({ containerId, nestedTheme, intents, surfaces }) => {
      document.getElementById(containerId)?.remove();

      const section = document.createElement("section");
      section.id = containerId;
      if (nestedTheme) {
        section.setAttribute("data-theme", nestedTheme);
        section.className = "p-md";
      }

      const heading = document.createElement("h2");
      heading.textContent = nestedTheme
        ? `Intent Matrix (Nested ${nestedTheme})`
        : "Intent Matrix";
      section.appendChild(heading);

      for (const surface of surfaces) {
        const row = document.createElement("div");
        row.className = "row wrap gap-sm";

        for (const intent of intents) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = surface === "solid" ? intent : `${intent} ${surface}`;
          btn.dataset.intent = intent;
          btn.dataset.surface = surface;
          if (intent === "disabled") {
            btn.disabled = true;
          }
          btn.textContent = `${intent} ${surface}`;
          row.appendChild(btn);
        }

        section.appendChild(row);
      }

      document.querySelector("main")!.appendChild(section);
    },
    {
      containerId: options.containerId,
      nestedTheme: options.nestedTheme,
      intents: ALL_SEMANTIC_INTENTS,
      surfaces: SURFACE_MODIFIERS,
    }
  );
}

describe("Core Semantic intent contrast matrix and consumer breakout invariants", () => {
  const suite = setupRenderedSuite();
  const { browsers, browserNames } = suite;

  it("mounts all 8 Semantic intents across solid, .outline, and .muted in light, dark, and nested inverted subtrees with zero resting axe-core violations", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const theme of THEMES) {
        const invertedTheme: ThemeMode = theme === "light" ? "dark" : "light";
        const { context, page } = await openKitchenSinkPage(
          browser,
          suite.server.fixtureUrl,
          { viewport: VIEWPORTS.desktop, theme }
        );
        try {
          await mountIntentMatrix(page, { containerId: "matrix-page" });
          await mountIntentMatrix(page, {
            containerId: "matrix-nested-inverted",
            nestedTheme: invertedTheme,
          });

          const contexts = [
            { id: "#matrix-page", label: `page (${theme})` },
            {
              id: "#matrix-nested-inverted",
              label: `nested [data-theme="${invertedTheme}"] inside ${theme}`,
            },
          ];

          for (const ctx of contexts) {
            const count = await page.locator(`${ctx.id} button`).count();
            assert.equal(
              count,
              ALL_SEMANTIC_INTENTS.length * SURFACE_MODIFIERS.length,
              `expected 24 mounted buttons in ${ctx.label}`
            );

            const violations = await runAxeAudit(page, { include: ctx.id });
            assert.deepEqual(
              violations,
              [],
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: `zero resting axe-core violations across 8 intents × 3 surfaces (${ctx.label})`,
                section: ctx.id,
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

  it("maintains WCAG AA >= 4.5:1 contrast at rest and on :hover with visible hover shift for every non-disabled intent × surface across light, dark, and nested subtrees", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const theme of THEMES) {
        const invertedTheme: ThemeMode = theme === "light" ? "dark" : "light";
        const { context, page } = await openKitchenSinkPage(
          browser,
          suite.server.fixtureUrl,
          { viewport: VIEWPORTS.desktop, theme }
        );
        try {
          // Disable transition delay so the 84-state hover sweep settles immediately without altering colors.
          await page.emulateMedia({ reducedMotion: "reduce" });
          await mountIntentMatrix(page, { containerId: "matrix-page" });
          await mountIntentMatrix(page, {
            containerId: "matrix-nested-inverted",
            nestedTheme: invertedTheme,
          });

          const contexts = [
            { id: "#matrix-page", label: theme },
            {
              id: "#matrix-nested-inverted",
              label: `nested-${invertedTheme}-in-${theme}`,
            },
          ];

          const failures: string[] = [];

          for (const ctx of contexts) {
            await page.mouse.move(0, 0);

            // Measure all resting colors before triggering any hover transitions.
            const resting = new Map<string, ElementColors>();
            for (const surface of SURFACE_MODIFIERS as readonly SurfaceModifier[]) {
              for (const intent of ACTIVE_SEMANTIC_INTENTS as readonly SemanticIntent[]) {
                const key = `${intent}:${surface}`;
                const selector = `${ctx.id} button[data-intent="${intent}"][data-surface="${surface}"]`;
                const rest = await resolveElementColors(page.locator(selector));
                resting.set(key, rest);

                const restRatio = contrastRatio(rest.fg, rest.bg);
                if (restRatio < WCAG_AA_NORMAL_TEXT) {
                  failures.push(
                    `[${ctx.label}] .${intent}${surface === "solid" ? "" : `.${surface}`} REST contrast ${restRatio.toFixed(2)}:1 < ${WCAG_AA_NORMAL_TEXT}:1 (fg=${rest.rawFg}, bg=${rest.rawBg})`
                  );
                }
              }
            }

            // Hover each control and verify visible shift + WCAG AA hover contrast.
            for (const surface of SURFACE_MODIFIERS as readonly SurfaceModifier[]) {
              for (const intent of ACTIVE_SEMANTIC_INTENTS as readonly SemanticIntent[]) {
                const key = `${intent}:${surface}`;
                const rest = resting.get(key)!;
                const selector = `${ctx.id} button[data-intent="${intent}"][data-surface="${surface}"]`;
                const button = page.locator(selector);

                await button.hover();
                await waitForElementTransitions(button);
                const hover = await resolveElementColors(button);
                const hoverRatio = contrastRatio(hover.fg, hover.bg);

                const bgShift = rgbDistance(rest.bg, hover.bg);
                const fgShift = rgbDistance(rest.fg, hover.fg);
                const maxShift = Math.max(bgShift, fgShift);

                if (maxShift < MIN_HOVER_RGB_SHIFT) {
                  failures.push(
                    `[${ctx.label}] .${intent}${surface === "solid" ? "" : `.${surface}`} HOVER shift too small: bgShift=${bgShift.toFixed(1)}, fgShift=${fgShift.toFixed(1)} (restBg=${rest.rawBg}, hoverBg=${hover.rawBg})`
                  );
                }

                if (hoverRatio < WCAG_AA_NORMAL_TEXT) {
                  failures.push(
                    `[${ctx.label}] .${intent}${surface === "solid" ? "" : `.${surface}`} HOVER contrast ${hoverRatio.toFixed(2)}:1 < ${WCAG_AA_NORMAL_TEXT}:1 (fg=${hover.rawFg}, bg=${hover.rawBg})`
                  );
                }
              }
            }
          }

          assert.deepEqual(
            failures,
            [],
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme,
              invariant:
                "all non-disabled Semantic intents × Surface modifiers pass resting & hover WCAG AA (>= 4.5:1) and hover shift",
              section: "#matrix-page / #matrix-nested-inverted",
              detail: `\n  - ${failures.join("\n  - ")}`,
            })
          );
        } finally {
          await context.close();
        }
      }
    }
  });

  it("lets unlayered consumer CSS override @layer theme, base, and utilities without !important (ADR-0002)", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        suite.server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        // Prepend unlayered consumer CSS BEFORE Core's <link> so winning proves
        // true @layer cascade breakout rather than source order or specificity.
        await page.evaluate(() => {
          const style = document.createElement("style");
          style.id = "consumer-breakout-style";
          style.textContent = `
            /* Overrides @layer theme without !important */
            :root {
              --primary: rgb(18, 52, 86);
              --radius: 2px;
            }

            /* Lower-specificity unlayered rules beat higher-specificity @layer base rules */
            a {
              text-decoration-line: none;
            }
            button {
              padding: 18px 28px;
            }

            /* Overrides @layer utilities rules (including higher-specificity combos) without !important */
            .p-md {
              padding: 5px;
            }
            .danger {
              background-color: rgb(20, 40, 60);
              color: rgb(245, 245, 245);
            }
          `;
          document.head.prepend(style);

          const probe = document.createElement("section");
          probe.id = "breakout-probe";
          probe.innerHTML = `
            <a id="breakout-link" href="#breakout-probe">Breakout link</a>
            <button id="breakout-primary" type="button" class="primary">Primary</button>
            <button id="breakout-danger-outline" type="button" class="danger outline">Danger Outline</button>
            <div id="breakout-padded" class="p-md">Padded utility</div>
          `;
          document.querySelector("main")!.appendChild(probe);
        });

        const styles = await page.evaluate(() => {
          const link = document.getElementById("breakout-link")!;
          const primaryBtn = document.getElementById("breakout-primary")!;
          const dangerOutline = document.getElementById(
            "breakout-danger-outline"
          )!;
          const padded = document.getElementById("breakout-padded")!;

          const linkStyle = getComputedStyle(link);
          const primaryStyle = getComputedStyle(primaryBtn);
          const dangerStyle = getComputedStyle(dangerOutline);
          const paddedStyle = getComputedStyle(padded);

          return {
            linkDecoration: linkStyle.textDecorationLine,
            primaryBg: primaryStyle.backgroundColor,
            primaryRadius: primaryStyle.borderRadius,
            primaryPadding: primaryStyle.padding,
            dangerBg: dangerStyle.backgroundColor,
            dangerColor: dangerStyle.color,
            paddedPadding: paddedStyle.padding,
          };
        });

        assert.equal(
          styles.linkDecoration,
          "none",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              'unlayered `a` beats higher-specificity `@layer base` `a:not([role="button"])`',
            section: "#breakout-probe",
            detail: `textDecorationLine=${styles.linkDecoration}`,
          })
        );
        assert.equal(
          styles.primaryBg,
          "rgb(18, 52, 86)",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              "unlayered `:root { --primary }` overrides `@layer theme` even when declared before Core",
            section: "#breakout-probe",
            detail: `backgroundColor=${styles.primaryBg}`,
          })
        );
        assert.equal(
          styles.primaryRadius,
          "2px",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              "unlayered `:root { --radius }` overrides `@layer theme`",
            section: "#breakout-probe",
            detail: `borderRadius=${styles.primaryRadius}`,
          })
        );
        assert.equal(
          styles.primaryPadding,
          "18px 28px",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "unlayered `button` overrides `@layer base` padding",
            section: "#breakout-probe",
            detail: `padding=${styles.primaryPadding}`,
          })
        );
        assert.equal(
          styles.dangerBg,
          "rgb(20, 40, 60)",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              "unlayered `.danger` overrides `@layer utilities` `.danger.outline` background without !important",
            section: "#breakout-probe",
            detail: `backgroundColor=${styles.dangerBg}`,
          })
        );
        assert.equal(
          styles.dangerColor,
          "rgb(245, 245, 245)",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              "unlayered `.danger` overrides `@layer utilities` `.danger.outline` text color without !important",
            section: "#breakout-probe",
            detail: `color=${styles.dangerColor}`,
          })
        );
        assert.equal(
          styles.paddedPadding,
          "5px",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              "unlayered `.p-md` overrides `@layer utilities` `.p-md` without !important",
            section: "#breakout-probe",
            detail: `padding=${styles.paddedPadding}`,
          })
        );

        // Verify unlayered `--primary` override still feeds Derived override token hover math.
        const primaryBtn = page.locator("#breakout-primary");
        const restColors = await resolveElementColors(primaryBtn);
        await primaryBtn.hover();
        await waitForElementTransitions(primaryBtn);
        const hoverColors = await resolveElementColors(primaryBtn);
        const shift = rgbDistance(restColors.bg, hoverColors.bg);
        assert.ok(
          shift >= MIN_HOVER_RGB_SHIFT,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              "unlayered `--primary` override still recomputes hover color via color-mix()",
            section: "#breakout-probe",
            detail: `restBg=${restColors.rawBg}, hoverBg=${hoverColors.rawBg}, rgbShift=${shift.toFixed(1)}`,
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it("composes the optional colors bundle alongside Core without breaking cascade layer priority", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      for (const loadOrder of ["after-core", "before-core"] as const) {
        const { context, page } = await openKitchenSinkPage(
          browser,
          suite.server.fixtureUrl,
          { viewport: VIEWPORTS.desktop, theme: "light" }
        );
        try {
          // Confirm Core alone does not define optional 18-hue palette tokens.
          const beforeLoad = await page.evaluate(() => ({
            blue600: getComputedStyle(document.documentElement)
              .getPropertyValue("--blue-600")
              .trim(),
            emerald500: getComputedStyle(document.documentElement)
              .getPropertyValue("--emerald-500")
              .trim(),
          }));
          assert.equal(beforeLoad.blue600, "");
          assert.equal(beforeLoad.emerald500, "");

          // Load dist/colors.min.css either before or after Core's stylesheet.
          const colorsUrl = `${suite.server.baseUrl}/dist/colors.min.css`;
          await page.evaluate(
            async ({ url, order }) => {
              const link = document.createElement("link");
              link.rel = "stylesheet";
              link.href = url;
              await new Promise<void>((resolve, reject) => {
                link.addEventListener("load", () => resolve(), { once: true });
                link.addEventListener(
                  "error",
                  () => reject(new Error(`Failed to load ${url}`)),
                  { once: true }
                );
                if (order === "before-core") {
                  document.head.prepend(link);
                } else {
                  document.head.appendChild(link);
                }
              });
            },
            { url: colorsUrl, order: loadOrder }
          );

          const paletteProbe = await page.evaluate(() => {
            const rootStyle = getComputedStyle(document.documentElement);
            const blue600 = rootStyle.getPropertyValue("--blue-600").trim();
            const emerald500 = rootStyle
              .getPropertyValue("--emerald-500")
              .trim();
            const rose600 = rootStyle.getPropertyValue("--rose-600").trim();

            const section = document.createElement("section");
            section.id = "colors-composition-probe";
            section.innerHTML = `
              <button id="palette-primary" type="button" class="primary" style="--primary: var(--blue-600);">Palette Primary</button>
              <button id="palette-danger-outline" type="button" class="danger outline">Danger Outline</button>
              <div id="palette-override-probe" style="background-color: var(--rose-600);">Rose Probe</div>
            `;
            document.querySelector("main")!.appendChild(section);

            const blueSwatch = document.createElement("div");
            blueSwatch.style.backgroundColor = "var(--blue-600)";
            document.body.appendChild(blueSwatch);
            const expectedBlue = getComputedStyle(blueSwatch).backgroundColor;
            blueSwatch.remove();

            const btn = document.getElementById("palette-primary")!;
            const outlineBtn = document.getElementById(
              "palette-danger-outline"
            )!;
            return {
              blue600,
              emerald500,
              rose600,
              expectedBlue,
              primaryBg: getComputedStyle(btn).backgroundColor,
              outlineBg: getComputedStyle(outlineBtn).backgroundColor,
            };
          });

          assert.match(
            paletteProbe.blue600,
            /oklch\(/,
            `colors.min.css (${loadOrder}) must expose --blue-600 in oklch()`
          );
          assert.match(
            paletteProbe.emerald500,
            /oklch\(/,
            `colors.min.css (${loadOrder}) must expose --emerald-500 in oklch()`
          );
          assert.match(
            paletteProbe.rose600,
            /oklch\(/,
            `colors.min.css (${loadOrder}) must expose --rose-600 in oklch()`
          );
          assert.equal(
            paletteProbe.primaryBg,
            paletteProbe.expectedBlue,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: `mapping --primary: var(--blue-600) resolves cleanly (${loadOrder})`,
              section: "#colors-composition-probe",
              detail: `got=${paletteProbe.primaryBg}, expected=${paletteProbe.expectedBlue}`,
            })
          );

          // Verify Core `@layer utilities` `.outline` still beats `@layer base` `button` background.
          const outlineBgRgb = await resolveCssColor(
            page,
            paletteProbe.outlineBg
          );
          assert.equal(
            outlineBgRgb.a,
            0,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: `Core @layer utilities still beats @layer base after loading colors.min.css (${loadOrder})`,
              section: "#colors-composition-probe",
              detail: `outlineBg=${paletteProbe.outlineBg}`,
            })
          );

          // Verify unlayered consumer CSS still overrides colors.min.css (@layer theme) without !important.
          const overriddenRose = await page.evaluate(() => {
            const style = document.createElement("style");
            style.textContent = ":root { --rose-600: rgb(11, 22, 33); }";
            document.head.prepend(style);
            const probe = document.getElementById("palette-override-probe")!;
            return getComputedStyle(probe).backgroundColor;
          });
          assert.equal(
            overriddenRose,
            "rgb(11, 22, 33)",
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: `unlayered consumer token overrides colors.min.css @layer theme without !important (${loadOrder})`,
              section: "#colors-composition-probe",
              detail: `got=${overriddenRose}`,
            })
          );

          // Verify hover derivation works when --primary points at an optional palette token.
          const paletteBtn = page.locator("#palette-primary");
          const restColors = await resolveElementColors(paletteBtn);
          await paletteBtn.hover();
          await waitForElementTransitions(paletteBtn);
          const hoverColors = await resolveElementColors(paletteBtn);
          const shift = rgbDistance(restColors.bg, hoverColors.bg);
          assert.ok(
            shift >= MIN_HOVER_RGB_SHIFT,
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: `palette-backed --primary recomputes hover color cleanly (${loadOrder})`,
              section: "#colors-composition-probe",
              detail: `restBg=${restColors.rawBg}, hoverBg=${hoverColors.rawBg}, rgbShift=${shift.toFixed(1)}`,
            })
          );
        } finally {
          await context.close();
        }
      }
    }
  });
});
