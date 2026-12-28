import type { Locator, Page } from "playwright";

export interface RgbColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface ElementColors {
  fg: RgbColor;
  bg: RgbColor;
  rawFg: string;
  rawBg: string;
}

export function rgbDistance(a: RgbColor, b: RgbColor): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

export function compositeOver(fg: RgbColor, bg: RgbColor): RgbColor {
  const outA = fg.a + bg.a * (1 - fg.a);
  if (outA === 0) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  return {
    r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / outA,
    g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / outA,
    b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / outA,
    a: outA,
  };
}

function linearizeChannel(channel255: number): number {
  const srgb = channel255 / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

/**
 * WCAG 2.1 relative luminance for an opaque sRGB color.
 */
export function relativeLuminance(color: RgbColor): number {
  const r = linearizeChannel(color.r);
  const g = linearizeChannel(color.g);
  const b = linearizeChannel(color.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * WCAG 2.1 contrast ratio between foreground and opaque background sRGB colors.
 */
export function contrastRatio(fg: RgbColor, bg: RgbColor): number {
  const effectiveFg = fg.a < 1 ? compositeOver(fg, bg) : fg;
  const l1 = relativeLuminance(effectiveFg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export async function resolveCssColor(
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

/**
 * Resolves an element's rendered foreground and composited ancestor background
 * into sRGB using the browser's 2D canvas color engine.
 */
export async function resolveElementColors(
  locator: Locator
): Promise<ElementColors> {
  const layers = await locator.evaluate((el) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d")!;

    // oxlint-disable-next-line unicorn/consistent-function-scoping -- serialized into browser evaluate()
    function parse(cssColor: string): RgbColor {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = cssColor;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return {
        r: data[0],
        g: data[1],
        b: data[2],
        a: data[3] / 255,
      };
    }

    const chain: Element[] = [];
    let current: Element | null = el;
    while (current) {
      chain.unshift(current);
      current = current.parentElement;
    }

    const bgLayers = chain.map((node) =>
      parse(getComputedStyle(node).backgroundColor)
    );
    const elStyle = getComputedStyle(el);
    return {
      fg: parse(elStyle.color),
      bgLayers,
      rawFg: elStyle.color,
      rawBg: elStyle.backgroundColor,
    };
  });

  // Start from an opaque white browser canvas fallback beneath `<html>`.
  let effectiveBg: RgbColor = { r: 255, g: 255, b: 255, a: 1 };
  for (const layer of layers.bgLayers) {
    effectiveBg = compositeOver(layer, effectiveBg);
  }
  const effectiveFg =
    layers.fg.a < 1 ? compositeOver(layers.fg, effectiveBg) : layers.fg;

  return {
    fg: effectiveFg,
    bg: effectiveBg,
    rawFg: layers.rawFg,
    rawBg: layers.rawBg,
  };
}

export async function waitForTransitions(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const animations = document
      .getAnimations()
      .filter((anim) => anim instanceof CSSTransition);
    await Promise.allSettled(animations.map((anim) => anim.finished));
  });
}

export async function waitForElementTransitions(
  locator: Locator
): Promise<void> {
  await locator.evaluate(async (el) => {
    const animations = el
      .getAnimations()
      .filter((anim) => anim instanceof CSSTransition);
    await Promise.allSettled(animations.map((anim) => anim.finished));
  });
}
