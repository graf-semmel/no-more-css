# 05: Build Core utilities — flex, intrinsic grid, alignment helpers, and capped T-shirt spacing

**What to build:** Implement Core's `@layer utilities` using standard class selectors only (zero hyphen-less custom HTML tags). Provide flex helpers (`.row`, `.column`, `.wrap`, `.grow`), a single intrinsic responsive `.grid` primitive (`auto-fit` with a `min(var(--grid-min, 16rem), 100%)` guard), shared container and item alignment helpers (`.items-*`, `.content-*`, `.justify-items-*`, `.place-items-*`, `.align-self-*`, `.justify-self-*`), full-width grid span (`.col-span-full`), the concrete 7-step all-sides T-shirt spacing scale (`none`: `0`, `xs`: `0.25rem`, `sm`: `0.5rem`, `md`: `1rem`, `lg`: `1.5rem`, `xl`: `2rem`, `2xl`: `3rem` for `.gap-*`, `.p-*`, `.m-*`), `.w-full`, `.h-full`, and interactive density modifiers (`.xs`..`.xl`). Explicitly omit fixed non-responsive grid track/span classes and directional spacing utility proliferation.

**Blocked by:** 03 (Build Core foundation — reset, theming engine, derived override tokens, and dark mode)

**Status:** ready
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [ ] All Core utility classes live strictly inside `@layer utilities` with zero `!important` and zero hyphen-less custom tag selectors (`<row>`, `<column>`, `<inline-row>`, etc.).
- [ ] Intrinsic `.grid` adapts automatically with `repeat(auto-fit, minmax(min(var(--grid-min, 16rem), 100%), 1fr))` and pairs cleanly with `.col-span-full` and alignment helpers (`.items-*`, `.content-*`, `.justify-items-*`, `.place-items-*`, `.align-self-*`, `.justify-self-*`).
- [ ] Capped 7-step T-shirt spacing tokens (`none`, `xs`, `sm`, `md`, `lg`, `xl`, `2xl`) back all-sides `.gap-*`, `.p-*`, and `.m-*` utilities with concrete values (`0` through `3rem`), without directional spacing (`.px-*`/`.py-*`/`.mx-*`/`.my-*`) or numeric utility creep.
- [ ] Non-responsive fixed grid track/span classes (`.grid-cols-1..12`, `.grid-rows-*`, `.col-span-1..4`, `.row-span-1..4`) are absent from Core.
- [ ] Contract tests assert the utility surface, T-shirt scale, intrinsic grid, and absence of removed legacy utilities, and `npm run check` passes.
