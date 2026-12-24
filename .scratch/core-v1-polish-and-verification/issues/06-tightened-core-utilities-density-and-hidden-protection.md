# 06: Tightened Core utilities, `.visually-hidden`, scoped `.xs`–`.xl` density, and `[hidden]` protection

**What to build:** Focus **Core**'s curated utility layer on high-leverage helpers that behave predictably across Flex and Grid, eliminate Flexbox alignment no-op footguns, add a screen-reader visibility utility, scope density modifiers strictly to interactive controls, and ensure the standard HTML `hidden` attribute always hides flex and grid utility containers without `!important`.

**Blocked by:** 02 (Standalone Core kitchen-sink fixture and Playwright + `axe-core` verification seam)

**Status:** done

- [x] Alignment utilities are tightened to the 15 high-leverage essentials (`.items-*`, `.justify-*` renamed from `.content-*`, `.place-items-center`, and `.self-start/center/end`), removing Flexbox no-op utilities and redundant defaults, with documentation references updated accordingly.
- [x] **Core** provides a `.visually-hidden` utility that hides content visually while keeping it accessible to assistive technology.
- [x] `[hidden]` reliably hides elements even when combined with flex or grid layout utilities, achieved via cascade layer ordering at the end of `@layer utilities` with zero `!important` declarations.
- [x] Density modifiers (`.xs` through `.xl`) are scoped to interactive controls (native buttons, button-role links, inputs, selects, and textareas) with control-appropriate font sizes rather than fluid heading sizes.
- [x] Rendered Playwright + `axe-core` tests verify `[hidden]` hiding flex and grid utility containers, `.visually-hidden` geometry and accessibility, alignment behavior, and scoped control density sizing without adding brittle utility-count tombstone assertions.
- [x] Repository check suite passes green.

## Comments

- `67c05b6` — tightened Core alignment utilities, added `.visually-hidden`, scoped `.xs`–`.xl` density to interactive controls, protected `[hidden]` at the end of `@layer utilities`, and added rendered Playwright + `axe-core` verification.
