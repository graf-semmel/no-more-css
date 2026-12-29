import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { Browser } from "playwright";
import { REPO_ROOT } from "../tests/rendered/fixture-paths.ts";
import {
  assertCoreDistExists,
  launchBrowser,
  resolveBrowserNames,
} from "../tests/rendered/harness.ts";
import {
  formatScreenshotReport,
  inspectSection,
  parseInspectArgs,
} from "./inspect-section.ts";

describe("scripts/inspect-section.ts", () => {
  describe("parseInspectArgs", () => {
    it("parses positional section anchor with defaults and .inspect output path", () => {
      assert.deepEqual(parseInspectArgs(["#forms-sibling"]), {
        section: "#forms-sibling",
        theme: "light",
        width: 1280,
        height: 800,
        browser: "chromium",
        outPath: path.join(
          REPO_ROOT,
          ".inspect",
          "forms-sibling-light-1280x800.png"
        ),
        snapshot: false,
        hover: undefined,
        focus: undefined,
        open: undefined,
        forcedColors: false,
        dir: "ltr",
      });
    });

    it("normalizes missing # prefix and accepts --section flag", () => {
      const fromPositional = parseInspectArgs(["buttons-intents"]);
      assert.equal(fromPositional.section, "#buttons-intents");
      assert.equal(
        fromPositional.outPath,
        path.join(REPO_ROOT, ".inspect", "buttons-intents-light-1280x800.png")
      );

      const fromFlag = parseInspectArgs(["--section=primitives"]);
      assert.equal(fromFlag.section, "#primitives");
      assert.equal(
        fromFlag.outPath,
        path.join(REPO_ROOT, ".inspect", "primitives-light-1280x800.png")
      );
    });

    it("parses all explicit flags in = and space-separated forms", () => {
      const equalsForm = parseInspectArgs([
        "--section=#primitives",
        "--theme=dark",
        "--viewport=375x812",
        "--browser=webkit",
        "--out=custom/shot.png",
        "--snapshot",
        "--hover=button.primary",
        "--focus=summary",
        "--open=#sample-dialog",
        "--forced-colors",
        "--dir=rtl",
      ]);

      assert.deepEqual(equalsForm, {
        section: "#primitives",
        theme: "dark",
        width: 375,
        height: 812,
        browser: "webkit",
        outPath: path.resolve(REPO_ROOT, "custom/shot.png"),
        snapshot: true,
        hover: "button.primary",
        focus: "summary",
        open: "#sample-dialog",
        forcedColors: true,
        dir: "rtl",
      });

      const spaceForm = parseInspectArgs([
        "#typography",
        "--theme",
        "dark",
        "--viewport",
        "640x480",
        "--browser",
        "firefox",
        "--out",
        "/tmp/explicit.png",
        "--dir",
        "ltr",
      ]);

      assert.equal(spaceForm.section, "#typography");
      assert.equal(spaceForm.theme, "dark");
      assert.equal(spaceForm.width, 640);
      assert.equal(spaceForm.height, 480);
      assert.equal(spaceForm.browser, "firefox");
      assert.equal(spaceForm.outPath, "/tmp/explicit.png");
      assert.equal(spaceForm.dir, "ltr");
    });

    it("rejects missing, bare, duplicate, or extra section arguments", () => {
      assert.throws(() => parseInspectArgs([]), /Missing fixture section/i);
      assert.throws(() => parseInspectArgs(["#"]), /section/i);
      assert.throws(
        () => parseInspectArgs(["#typography", "--section=#tables"]),
        /section/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "#tables"]),
        /Unexpected argument/i
      );
    });

    it("rejects unknown flags and invalid or empty option values", () => {
      assert.throws(
        () => parseInspectArgs(["#typography", "--unknown"]),
        /Unknown option/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "--theme=sepia"]),
        /--theme/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "--theme="]),
        /--theme/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "--theme", "--snapshot"]),
        /--theme/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "--viewport=wide"]),
        /--viewport/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "--viewport=0x800"]),
        /--viewport/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "--browser=edge"]),
        /--browser/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "--dir=auto"]),
        /--dir/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "--hover="]),
        /--hover/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "--focus="]),
        /--focus/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "--open="]),
        /--open/i
      );
      assert.throws(
        () => parseInspectArgs(["#typography", "--out="]),
        /--out/i
      );
    });
  });

  describe("formatScreenshotReport", () => {
    it("formats single-line summary with zero warnings within soft budgets", () => {
      const report = formatScreenshotReport({
        outPath: "/tmp/example.png",
        width: 1280,
        height: 420,
        bytes: 10240,
      });

      assert.equal(
        report.summary,
        "Saved /tmp/example.png (1280x420px, 10240 bytes / 10.0 KiB)"
      );
      assert.deepEqual(report.warnings, []);
    });

    it("warns when payload exceeds 250 KiB or dimensions exceed 1600px", () => {
      const heavy = formatScreenshotReport({
        outPath: "/tmp/heavy.png",
        width: 1280,
        height: 800,
        bytes: 260 * 1024,
      });
      assert.equal(heavy.warnings.length, 1);
      assert.match(heavy.warnings[0], /260\.0 KiB.*250 KiB/);

      const tall = formatScreenshotReport({
        outPath: "/tmp/tall.png",
        width: 1280,
        height: 1650,
        bytes: 50 * 1024,
      });
      assert.equal(tall.warnings.length, 1);
      assert.match(tall.warnings[0], /1280x1650px.*1600px/);

      const both = formatScreenshotReport({
        outPath: "/tmp/both.png",
        width: 1700,
        height: 900,
        bytes: 300 * 1024,
      });
      assert.equal(both.warnings.length, 2);
    });
  });

  for (const browserName of resolveBrowserNames()) {
    describe(`inspectSection (headless ${browserName} via virtual origin)`, () => {
      let browser: Browser;
      let tempDir: string;

      before(async () => {
        assertCoreDistExists();
        browser = await launchBrowser(browserName);
        tempDir = await fs.mkdtemp(
          path.join(os.tmpdir(), `no-more-css-inspect-${browserName}-`)
        );
      });

      after(async () => {
        await browser?.close();
        if (tempDir) {
          await fs.rm(tempDir, { recursive: true, force: true });
        }
      });

      it("returns compact YAML ARIA snapshot in --snapshot mode without writing a PNG file", async () => {
        const outPath = path.join(tempDir, "should-not-exist.png");
        const options = parseInspectArgs([
          "#buttons-intents",
          "--snapshot",
          `--out=${outPath}`,
        ]);

        const result = await inspectSection(options, { browser });
        assert.equal(result.mode, "snapshot");
        assert.match(result.snapshot, /heading "Buttons & Semantic Intents"/);
        assert.match(result.snapshot, /button "Primary"/);
        assert.match(result.snapshot, /button "Disabled" \[disabled\]/);

        await assert.rejects(() => fs.access(outPath), /ENOENT/);
      });

      it("fails clearly when the target section does not exist in the fixture", async () => {
        const options = parseInspectArgs(["#does-not-exist", "--snapshot"]);
        await assert.rejects(
          () => inspectSection(options, { browser }),
          /#does-not-exist/i
        );
      });

      it("captures a section-scoped PNG screenshot with concise summary and changes pixels for --hover, --focus, --forced-colors, and --dir=rtl", async () => {
        const restPath = path.join(tempDir, "buttons-rest.png");
        const hoverPath = path.join(tempDir, "buttons-hover.png");
        const focusPath = path.join(tempDir, "buttons-focus.png");
        const forcedPath = path.join(tempDir, "buttons-forced.png");
        const ltrPath = path.join(tempDir, "typo-ltr.png");
        const rtlPath = path.join(tempDir, "typo-rtl.png");

        const rest = await inspectSection(
          parseInspectArgs(["#buttons-intents", `--out=${restPath}`]),
          { browser }
        );
        assert.equal(rest.mode, "screenshot");
        assert.equal(rest.captureScope, "section");
        assert.equal(rest.outPath, restPath);
        assert.ok(rest.width > 0 && rest.height > 0);
        assert.ok(
          rest.height < 800,
          `Expected section capture height < viewport 800px, got ${rest.height}`
        );
        assert.ok(rest.bytes > 0);
        assert.match(
          rest.summary,
          new RegExp(
            `^Saved ${restPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`
          )
        );

        const hovered = await inspectSection(
          parseInspectArgs([
            "#buttons-intents",
            "--hover=#buttons-intents button.primary",
            `--out=${hoverPath}`,
          ]),
          { browser }
        );
        assert.equal(hovered.mode, "screenshot");

        const focused = await inspectSection(
          parseInspectArgs([
            "#buttons-intents",
            "--focus=#buttons-intents button.primary",
            `--out=${focusPath}`,
          ]),
          { browser }
        );
        assert.equal(focused.mode, "screenshot");

        const forced = await inspectSection(
          parseInspectArgs([
            "#buttons-intents",
            "--forced-colors",
            `--out=${forcedPath}`,
          ]),
          { browser }
        );
        assert.equal(forced.mode, "screenshot");

        const [restBuf, hoverBuf, focusBuf, forcedBuf] = await Promise.all([
          fs.readFile(restPath),
          fs.readFile(hoverPath),
          fs.readFile(focusPath),
          fs.readFile(forcedPath),
        ]);

        assert.equal(
          restBuf.equals(hoverBuf),
          false,
          "Expected --hover capture to differ visually from resting capture"
        );
        assert.equal(
          restBuf.equals(focusBuf),
          false,
          "Expected --focus (:focus-visible) capture to differ visually from resting capture"
        );
        assert.equal(
          restBuf.equals(forcedBuf),
          false,
          "Expected --forced-colors capture to differ visually from resting capture"
        );

        await inspectSection(
          parseInspectArgs(["#typography", "--dir=ltr", `--out=${ltrPath}`]),
          { browser }
        );
        await inspectSection(
          parseInspectArgs(["#typography", "--dir=rtl", `--out=${rtlPath}`]),
          { browser }
        );
        const [ltrBuf, rtlBuf] = await Promise.all([
          fs.readFile(ltrPath),
          fs.readFile(rtlPath),
        ]);
        assert.equal(
          ltrBuf.equals(rtlBuf),
          false,
          "Expected --dir=rtl capture to differ visually from --dir=ltr capture"
        );
      });

      it("fails clearly when --hover or --focus targets a missing selector", async () => {
        await assert.rejects(
          () =>
            inspectSection(
              parseInspectArgs([
                "#buttons-intents",
                "--hover=#no-such-el",
                "--snapshot",
              ]),
              { browser }
            ),
          /#no-such-el/i
        );

        await assert.rejects(
          () =>
            inspectSection(
              parseInspectArgs([
                "#buttons-intents",
                "--focus=#no-such-el",
                "--snapshot",
              ]),
              { browser }
            ),
          /#no-such-el/i
        );
      });

      it("fails clearly when --focus targets a non-focusable or disabled element", async () => {
        await assert.rejects(
          () =>
            inspectSection(
              parseInspectArgs([
                "#buttons-intents",
                "--focus=#buttons-intents h2",
                "--snapshot",
              ]),
              { browser }
            ),
          /#buttons-intents h2.*:focus-visible/i
        );

        await assert.rejects(
          () =>
            inspectSection(
              parseInspectArgs([
                "#buttons-intents",
                "--focus=#buttons-intents button[disabled]",
                "--snapshot",
              ]),
              { browser }
            ),
          /#buttons-intents button\[disabled\].*:focus-visible/i
        );
      });

      it("opens <details> via --open while keeping screenshot scoped to the section", async () => {
        const closedSnap = await inspectSection(
          parseInspectArgs(["#primitives", "--snapshot"]),
          { browser }
        );
        assert.equal(closedSnap.mode, "snapshot");
        assert.doesNotMatch(
          closedSnap.snapshot,
          /Native disclosure content toggled without JavaScript/
        );

        const openSnap = await inspectSection(
          parseInspectArgs([
            "#primitives",
            "--open=#primitives details",
            "--snapshot",
          ]),
          { browser }
        );
        assert.equal(openSnap.mode, "snapshot");
        assert.match(
          openSnap.snapshot,
          /Native disclosure content toggled without JavaScript/
        );

        const detailsPng = path.join(tempDir, "details-open.png");
        const shot = await inspectSection(
          parseInspectArgs([
            "#primitives",
            "--open=#primitives details",
            "--viewport=1280x800",
            `--out=${detailsPng}`,
          ]),
          { browser }
        );
        assert.equal(shot.mode, "screenshot");
        assert.equal(shot.captureScope, "section");
        assert.ok(
          shot.height < 800,
          `Expected <details> capture to stay section-scoped (< 800px), got ${shot.height}px`
        );
      });

      it("opens Top Layer <dialog> and [popover] via --open and captures the full viewport", async () => {
        const dialogSnap = await inspectSection(
          parseInspectArgs([
            "#primitives",
            "--open=#sample-dialog",
            "--snapshot",
          ]),
          { browser }
        );
        assert.equal(dialogSnap.mode, "snapshot");
        assert.match(dialogSnap.snapshot, /dialog/i);
        assert.match(dialogSnap.snapshot, /Modal Dialog/);

        const dialogPng = path.join(tempDir, "dialog-open.png");
        const dialogShot = await inspectSection(
          parseInspectArgs([
            "#primitives",
            "--open=#sample-dialog",
            "--viewport=800x600",
            `--out=${dialogPng}`,
          ]),
          { browser }
        );
        assert.equal(dialogShot.mode, "screenshot");
        assert.equal(dialogShot.captureScope, "viewport");
        assert.equal(dialogShot.width, 800);
        assert.equal(dialogShot.height, 600);

        const popoverSnap = await inspectSection(
          parseInspectArgs([
            "#primitives",
            "--open=#sample-popover",
            "--snapshot",
          ]),
          { browser }
        );
        assert.equal(popoverSnap.mode, "snapshot");
        assert.match(popoverSnap.snapshot, /Non-modal popover content/);

        const popoverPng = path.join(tempDir, "popover-open.png");
        const popoverShot = await inspectSection(
          parseInspectArgs([
            "#primitives",
            "--open=#sample-popover",
            "--viewport=800x600",
            `--out=${popoverPng}`,
          ]),
          { browser }
        );
        assert.equal(popoverShot.mode, "screenshot");
        assert.equal(popoverShot.captureScope, "viewport");
        assert.equal(popoverShot.width, 800);
        assert.equal(popoverShot.height, 600);
      });

      it("rejects --open when the selector is missing or not a <dialog>, [popover], or <details>", async () => {
        await assert.rejects(
          () =>
            inspectSection(
              parseInspectArgs([
                "#primitives",
                "--open=#missing-overlay",
                "--snapshot",
              ]),
              { browser }
            ),
          /#missing-overlay/i
        );

        await assert.rejects(
          () =>
            inspectSection(
              parseInspectArgs([
                "#buttons-intents",
                "--open=#buttons-intents h2",
                "--snapshot",
              ]),
              { browser }
            ),
          /<dialog>.*\[popover\].*<details>/i
        );
      });
    });
  }
});
