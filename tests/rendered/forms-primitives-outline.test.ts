import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  THEMES,
  VIEWPORTS,
  formatAxeViolations,
  formatFailure,
  openKitchenSinkPage,
  runAxeAudit,
  setupRenderedSuite,
} from "./harness.ts";

describe("Core forms, single-element primitives, and non-destructive .outline", () => {
  const suite = setupRenderedSuite();
  const { browsers, browserNames } = suite;

  it("renders switch checkboxes directly in Core with toggle, intent, and disabled states", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        suite.server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        await page.emulateMedia({ reducedMotion: "reduce" });
        const switchState = await page.evaluate(() => {
          const sw = document.querySelector<HTMLInputElement>(
            '#forms-sibling input[type="checkbox"][role="switch"]'
          )!;
          const beforeStyle = getComputedStyle(sw);
          const beforeRect = sw.getBoundingClientRect();

          sw.classList.add("success");
          sw.checked = true;
          const checkedStyle = getComputedStyle(sw);
          const checkedThumb = getComputedStyle(sw, "::before");
          const thumbHeight = Number.parseFloat(checkedThumb.height);
          const thumbTop = Number.parseFloat(checkedThumb.top);
          const thumbBottomMargin = Number.parseFloat(
            checkedThumb.marginBottom
          );
          const thumbTopMargin = Number.parseFloat(checkedThumb.marginTop);
          const trackInnerHeight =
            beforeRect.height -
            Number.parseFloat(checkedStyle.borderTopWidth) -
            Number.parseFloat(checkedStyle.borderBottomWidth);
          const hasTranslateY =
            checkedThumb.transform !== "none" &&
            checkedThumb.transform.includes("matrix");
          const thumbCenteredByBox =
            Math.abs(thumbTop) <= 1 &&
            Math.abs(Number.parseFloat(checkedThumb.bottom)) <= 1 &&
            Math.abs(thumbTopMargin - thumbBottomMargin) <= 1;
          const thumbCenteredVertically =
            hasTranslateY ||
            thumbCenteredByBox ||
            Math.abs(thumbTop + thumbHeight / 2 - trackInnerHeight / 2) <= 1.5;

          const disabled = document.createElement("input");
          disabled.type = "checkbox";
          disabled.setAttribute("role", "switch");
          disabled.disabled = true;
          document.querySelector("#forms-sibling form")!.appendChild(disabled);
          const disabledStyle = getComputedStyle(disabled);

          const probe = document.createElement("div");
          probe.className = "success";
          probe.style.backgroundColor = "var(--background-color)";
          document.body.appendChild(probe);
          const expectedSuccessBg = getComputedStyle(probe).backgroundColor;
          probe.remove();

          return {
            width: beforeRect.width,
            height: beforeRect.height,
            uncheckedBg: beforeStyle.backgroundColor,
            checkedBg: checkedStyle.backgroundColor,
            expectedSuccessBg,
            disabledCursor: disabledStyle.cursor,
            disabledBg: disabledStyle.backgroundColor,
            thumbCenteredVertically,
            thumbDebug: {
              top: checkedThumb.top,
              bottom: checkedThumb.bottom,
              height: checkedThumb.height,
              transform: checkedThumb.transform,
              trackInnerHeight,
            },
          };
        });

        assert.ok(
          switchState.width > switchState.height,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "switch track is pill-shaped (wider than tall)",
            section: "#forms-sibling",
            detail: `width=${switchState.width}, height=${switchState.height}`,
          })
        );
        assert.equal(
          switchState.checkedBg,
          switchState.expectedSuccessBg,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "checked switch consumes semantic intent background",
            section: "#forms-sibling",
            detail: `checkedBg=${switchState.checkedBg}, expected=${switchState.expectedSuccessBg}`,
          })
        );
        assert.equal(
          switchState.disabledCursor,
          "not-allowed",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "disabled switch reports not-allowed cursor",
            section: "#forms-sibling",
            detail: `cursor=${switchState.disabledCursor}`,
          })
        );
        assert.ok(
          switchState.thumbCenteredVertically,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "checked switch thumb remains vertically centered",
            section: "#forms-sibling",
            detail: JSON.stringify(switchState.thumbDebug),
          })
        );

        const wrappedSwitch = page.locator(
          '#forms-wrapped input[type="checkbox"][role="switch"]'
        );
        const initialChecked = await wrappedSwitch.isChecked();
        await wrappedSwitch.click();
        assert.equal(
          await wrappedSwitch.isChecked(),
          !initialChecked,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "switch toggles on click",
            section: "#forms-wrapped",
            detail: `expected checked=${!initialChecked}`,
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it('gives a[role="button"] full visual parity with native buttons across intents and disabled states', async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        suite.server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const parity = await page.evaluate(() => {
          const btn = document.querySelector<HTMLButtonElement>(
            "#buttons-intents button.primary"
          )!;
          const linkBtn = document.querySelector<HTMLAnchorElement>(
            '#buttons-intents a[role="button"].primary'
          )!;
          const disabledBtn = document.querySelector<HTMLButtonElement>(
            "#buttons-intents button[disabled]"
          )!;
          const ariaDisabledLink = document.createElement("a");
          ariaDisabledLink.href = "#buttons-intents";
          ariaDisabledLink.setAttribute("role", "button");
          ariaDisabledLink.setAttribute("aria-disabled", "true");
          ariaDisabledLink.textContent = "Disabled Link";
          document
            .querySelector("#buttons-intents .row")!
            .appendChild(ariaDisabledLink);

          const btnStyle = getComputedStyle(btn);
          const linkStyle = getComputedStyle(linkBtn);
          const disabledBtnStyle = getComputedStyle(disabledBtn);
          const disabledLinkStyle = getComputedStyle(ariaDisabledLink);

          return {
            btn: {
              display: btnStyle.display,
              padding: btnStyle.padding,
              borderRadius: btnStyle.borderRadius,
              fontWeight: btnStyle.fontWeight,
              textDecorationLine: btnStyle.textDecorationLine,
              bg: btnStyle.backgroundColor,
              color: btnStyle.color,
            },
            link: {
              display: linkStyle.display,
              padding: linkStyle.padding,
              borderRadius: linkStyle.borderRadius,
              fontWeight: linkStyle.fontWeight,
              textDecorationLine: linkStyle.textDecorationLine,
              bg: linkStyle.backgroundColor,
              color: linkStyle.color,
            },
            disabledBtnBg: disabledBtnStyle.backgroundColor,
            disabledBtnCursor: disabledBtnStyle.cursor,
            disabledLinkBg: disabledLinkStyle.backgroundColor,
            disabledLinkCursor: disabledLinkStyle.cursor,
          };
        });

        assert.deepEqual(
          parity.link,
          parity.btn,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: 'a[role="button"] matches <button> computed styles',
            section: "#buttons-intents",
            detail: `link=${JSON.stringify(parity.link)}, btn=${JSON.stringify(parity.btn)}`,
          })
        );
        assert.equal(parity.link.textDecorationLine, "none");
        assert.equal(parity.disabledLinkBg, parity.disabledBtnBg);
        assert.equal(parity.disabledLinkCursor, parity.disabledBtnCursor);

        const linkLocator = page.locator(
          '#buttons-intents a[role="button"].primary'
        );
        await linkLocator.hover();
        const hoverColor = await linkLocator.evaluate((el) => {
          return {
            color: getComputedStyle(el).color,
            textDecorationLine: getComputedStyle(el).textDecorationLine,
          };
        });
        assert.equal(
          hoverColor.color,
          parity.btn.color,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              'a[role="button"]:hover preserves button foreground color',
            section: "#buttons-intents",
            detail: `hover=${hoverColor.color}, expected=${parity.btn.color}`,
          })
        );
        assert.equal(hoverColor.textDecorationLine, "none");
      } finally {
        await context.close();
      }
    }
  });

  it('joins inline [role="group"] controls into a single row with shared borders and outer radii', async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        suite.server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const groupInfo = await page.evaluate(() => {
          const group = document.querySelector<HTMLElement>(
            '#forms-sibling fieldset[role="group"]'
          )!;
          const groupStyle = getComputedStyle(group);
          const input = group.querySelector("input")!;
          const select = group.querySelector("select")!;
          const button = group.querySelector("button")!;

          const inputRect = input.getBoundingClientRect();
          const selectRect = select.getBoundingClientRect();
          const buttonRect = button.getBoundingClientRect();

          const inputStyle = getComputedStyle(input);
          const selectStyle = getComputedStyle(select);
          const buttonStyle = getComputedStyle(button);

          return {
            groupBorderTop: groupStyle.borderTopWidth,
            groupPaddingTop: groupStyle.paddingTop,
            centers: [
              inputRect.top + inputRect.height / 2,
              selectRect.top + selectRect.height / 2,
              buttonRect.top + buttonRect.height / 2,
            ],
            leftToRight:
              inputRect.left < selectRect.left &&
              selectRect.left < buttonRect.left,
            inputEndStartRadius: inputStyle.borderStartEndRadius,
            inputStartStartRadius: inputStyle.borderStartStartRadius,
            selectStartStartRadius: selectStyle.borderStartStartRadius,
            selectEndStartRadius: selectStyle.borderStartEndRadius,
            buttonStartStartRadius: buttonStyle.borderStartStartRadius,
            buttonEndStartRadius: buttonStyle.borderStartEndRadius,
          };
        });

        assert.equal(groupInfo.groupBorderTop, "0px");
        assert.equal(groupInfo.groupPaddingTop, "0px");
        assert.equal(
          groupInfo.leftToRight,
          true,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "[role=group] lays out controls horizontally",
            section: "#forms-sibling",
            detail: `leftToRight=${groupInfo.leftToRight}`,
          })
        );
        const maxCenterDelta =
          Math.max(...groupInfo.centers) - Math.min(...groupInfo.centers);
        assert.ok(
          maxCenterDelta <= 2,
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant: "[role=group] vertically aligns controls on one row",
            section: "#forms-sibling",
            detail: `centers=${groupInfo.centers.join(", ")}, delta=${maxCenterDelta}`,
          })
        );
        assert.notEqual(groupInfo.inputStartStartRadius, "0px");
        assert.equal(groupInfo.inputEndStartRadius, "0px");
        assert.equal(groupInfo.selectStartStartRadius, "0px");
        assert.equal(groupInfo.selectEndStartRadius, "0px");
        assert.equal(groupInfo.buttonStartStartRadius, "0px");
        assert.notEqual(groupInfo.buttonEndStartRadius, "0px");
      } finally {
        await context.close();
      }
    }
  });

  it("styles indeterminate <progress> and respects prefers-reduced-motion", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        suite.server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const motionState = await page.evaluate(() => {
          const indet =
            document.querySelector<HTMLProgressElement>("#prog-indet")!;
          const style = getComputedStyle(indet);
          const rect = indet.getBoundingClientRect();
          return {
            width: rect.width,
            height: rect.height,
            animationName: style.animationName,
            backgroundImage: style.backgroundImage,
          };
        });

        assert.ok(motionState.width > 0 && motionState.height > 0);
        assert.notEqual(
          motionState.backgroundImage,
          "none",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              "indeterminate progress renders animated indicator track",
            section: "#primitives",
            detail: `backgroundImage=${motionState.backgroundImage}`,
          })
        );

        await page.emulateMedia({ reducedMotion: "reduce" });
        const reducedState = await page.evaluate(() => {
          const indet =
            document.querySelector<HTMLProgressElement>("#prog-indet")!;
          return {
            animationName: getComputedStyle(indet).animationName,
          };
        });
        assert.equal(
          reducedState.animationName,
          "none",
          formatFailure({
            browserName,
            viewportName: "desktop",
            theme: "light",
            invariant:
              "indeterminate progress disables animation under reduced motion",
            section: "#primitives",
            detail: `animationName=${reducedState.animationName}`,
          })
        );
      } finally {
        await context.close();
      }
    }
  });

  it("removes decorative wrapped field icons, renders select indicator directly, and handles validation states", async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        suite.server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        const formAudit = await page.evaluate(() => {
          const decorativeTypes = ["email", "password", "tel", "url", "number"];
          const labelAfterContents = decorativeTypes.map((type) => {
            const input = document.querySelector(
              `#forms-wrapped input[type="${type}"]`
            )!;
            const label = input.closest("label")!;
            return {
              type,
              content: getComputedStyle(label, "::after").content,
            };
          });

          const wrappedSelect = document.querySelector(
            "#forms-wrapped select"
          )!;
          const siblingSelect = document.querySelector(
            "#forms-sibling select"
          )!;
          const wrappedSelectStyle = getComputedStyle(wrappedSelect);
          const siblingSelectStyle = getComputedStyle(siblingSelect);

          const defaultInput = document.querySelector(
            '#forms-wrapped input[name="w-name"]'
          )!;
          const invalidInput = document.querySelector(
            '#forms-wrapped input[aria-invalid="true"]'
          )!;
          const validInput = document.querySelector(
            '#forms-wrapped input[aria-invalid="false"]'
          )!;

          // oxlint-disable-next-line unicorn/consistent-function-scoping -- serialized into browser page.evaluate()
          function makeProbe(cssVar: string): string {
            const el = document.createElement("div");
            el.style.borderTopColor = `var(${cssVar})`;
            el.style.borderTopStyle = "solid";
            el.style.borderTopWidth = "1px";
            document.body.appendChild(el);
            const val = getComputedStyle(el).borderTopColor;
            el.remove();
            return val;
          }

          return {
            labelAfterContents,
            wrappedSelectBgImage: wrappedSelectStyle.backgroundImage,
            siblingSelectBgImage: siblingSelectStyle.backgroundImage,
            wrappedSelectPadEnd: wrappedSelectStyle.paddingInlineEnd,
            siblingSelectPadEnd: siblingSelectStyle.paddingInlineEnd,
            defaultBorder: getComputedStyle(defaultInput).borderTopColor,
            invalidBorder: getComputedStyle(invalidInput).borderTopColor,
            validBorder: getComputedStyle(validInput).borderTopColor,
            dangerColor: makeProbe("--danger"),
            successColor: makeProbe("--success"),
          };
        });

        for (const item of formAudit.labelAfterContents) {
          assert.equal(
            item.content,
            "none",
            formatFailure({
              browserName,
              viewportName: "desktop",
              theme: "light",
              invariant: `no decorative label::after icon on input[type="${item.type}"]`,
              section: "#forms-wrapped",
              detail: `content=${item.content}`,
            })
          );
        }

        assert.notEqual(
          formAudit.wrappedSelectBgImage,
          "none",
          "wrapped <select> must render its dropdown indicator directly"
        );
        assert.notEqual(
          formAudit.siblingSelectBgImage,
          "none",
          "sibling <select> must render its dropdown indicator directly"
        );
        assert.equal(
          formAudit.wrappedSelectBgImage,
          formAudit.siblingSelectBgImage,
          "wrapped and sibling <select> indicators must match identically"
        );
        assert.equal(
          formAudit.wrappedSelectPadEnd,
          formAudit.siblingSelectPadEnd
        );

        assert.equal(
          formAudit.invalidBorder,
          formAudit.dangerColor,
          "[aria-invalid='true'] must use --danger border"
        );
        assert.equal(
          formAudit.validBorder,
          formAudit.successColor,
          "[aria-invalid='false'] must use --success border"
        );
        assert.notEqual(
          formAudit.defaultBorder,
          formAudit.successColor,
          "untouched fields must not automatically turn green"
        );
        assert.notEqual(
          formAudit.defaultBorder,
          formAudit.dangerColor,
          "untouched fields must not automatically turn red"
        );

        const requiredMarkers = await page.evaluate(() => {
          const wrappedInput = document.querySelector(
            "#forms-wrapped input[required]"
          )!;
          const wrappedLabel = wrappedInput.closest("label")!;
          const siblingInput = document.querySelector(
            "#forms-sibling input[required]"
          )!;
          const siblingLabel = document.querySelector(
            `#forms-sibling label[for="${siblingInput.id}"]`
          )!;
          const wrappedAfter = getComputedStyle(wrappedLabel, "::after");
          const siblingAfter = getComputedStyle(siblingLabel, "::after");
          return {
            wrapped: {
              content: wrappedAfter.content,
              position: wrappedAfter.position,
              color: wrappedAfter.color,
              insetBlockStart: wrappedAfter.insetBlockStart,
              insetInlineEnd: wrappedAfter.insetInlineEnd,
            },
            sibling: {
              content: siblingAfter.content,
              position: siblingAfter.position,
              color: siblingAfter.color,
              insetBlockStart: siblingAfter.insetBlockStart,
              insetInlineEnd: siblingAfter.insetInlineEnd,
            },
          };
        });

        assert.equal(
          requiredMarkers.wrapped.content,
          requiredMarkers.sibling.content,
          "wrapped and sibling required indicators must use matching marker content"
        );
        assert.equal(
          requiredMarkers.wrapped.position,
          requiredMarkers.sibling.position,
          "wrapped and sibling required indicators must use matching positioning"
        );
        assert.equal(
          requiredMarkers.wrapped.color,
          requiredMarkers.sibling.color,
          "wrapped and sibling required indicators must share the same color"
        );
        assert.equal(
          requiredMarkers.wrapped.insetBlockStart,
          requiredMarkers.sibling.insetBlockStart,
          "wrapped and sibling required indicators must align vertically"
        );
        assert.equal(
          requiredMarkers.wrapped.insetInlineEnd,
          requiredMarkers.sibling.insetInlineEnd,
          "wrapped and sibling required indicators must align horizontally"
        );
      } finally {
        await context.close();
      }
    }
  });

  it('keeps .outline non-destructive so [role="alert"] preserves its asymmetric start border', async () => {
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)!;
      const { context, page } = await openKitchenSinkPage(
        browser,
        suite.server.fixtureUrl,
        { viewport: VIEWPORTS.desktop, theme: "light" }
      );
      try {
        await page.addStyleTag({
          url: `${suite.server.baseUrl}/dist/components.min.css`,
        });

        const alertBorders = await page.evaluate(() => {
          const alert = document.createElement("div");
          alert.setAttribute("role", "alert");
          alert.className = "warning outline";
          alert.textContent = "Caution: outline preserves border widths.";
          document.querySelector("main")!.appendChild(alert);
          const style = getComputedStyle(alert);
          const res = {
            bg: style.backgroundColor,
            inlineStartWidth: style.borderInlineStartWidth,
            blockStartWidth: style.borderBlockStartWidth,
            inlineEndWidth: style.borderInlineEndWidth,
            blockEndWidth: style.borderBlockEndWidth,
            borderStyle: style.borderTopStyle,
          };
          alert.remove();
          return res;
        });

        assert.equal(alertBorders.bg, "rgba(0, 0, 0, 0)");
        assert.equal(alertBorders.inlineStartWidth, "4px");
        assert.equal(alertBorders.blockStartWidth, "1px");
        assert.equal(alertBorders.inlineEndWidth, "1px");
        assert.equal(alertBorders.blockEndWidth, "1px");
        assert.equal(alertBorders.borderStyle, "solid");

        const bareOutline = await page.evaluate(() => {
          const span = document.createElement("span");
          span.className = "outline primary";
          span.textContent = "Outline tag";
          document.querySelector("main")!.appendChild(span);
          const style = getComputedStyle(span);
          const res = {
            bg: style.backgroundColor,
            topWidth: style.borderTopWidth,
            rightWidth: style.borderRightWidth,
            bottomWidth: style.borderBottomWidth,
            leftWidth: style.borderLeftWidth,
            borderStyle: style.borderTopStyle,
          };
          span.remove();
          return res;
        });

        assert.equal(bareOutline.bg, "rgba(0, 0, 0, 0)");
        assert.equal(bareOutline.topWidth, "1px");
        assert.equal(bareOutline.rightWidth, "1px");
        assert.equal(bareOutline.bottomWidth, "1px");
        assert.equal(bareOutline.leftWidth, "1px");
        assert.equal(bareOutline.borderStyle, "solid");
      } finally {
        await context.close();
      }
    }
  });

  it("passes axe-core WCAG AA checks across forms, buttons, and primitives in light and dark modes", async () => {
    const sections = [
      "#buttons-intents",
      "#forms-wrapped",
      "#forms-sibling",
      "#primitives",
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
          for (const section of sections) {
            const violations = await runAxeAudit(page, { include: section });
            assert.deepEqual(
              violations,
              [],
              formatFailure({
                browserName,
                viewportName: "desktop",
                theme,
                invariant: "zero WCAG AA axe-core violations",
                section,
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
