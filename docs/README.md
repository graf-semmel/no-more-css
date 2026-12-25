# No More CSS Documentation Website

This is the documentation website for the No More CSS framework. It is built with **Astro**, **Shiki**, and **LightningCSS**, and serves as both a live dogfooding showcase and a reference for using the framework.

## Purpose

- **Dogfood the Framework:** Built with zero client-side UI framework overhead so that layout, typography, forms, and CSS-only interactive components (such as `[role="tablist"]` tabs) are exercised directly on static semantic HTML.
- **Single-Source Live Previews:** Uses `src/components/Preview.astro` (`Astro.slots.render("default")` + build-time `js-beautify` + Shiki `<Code />`) so each HTML example is authored once and rendered both live and as syntax-highlighted code at build time.
- **Uses the Actual CSS:** Imports the CSS framework directly from `../src/` via the `@acss` alias (`@acss/index.css` for **Core** + **Components**, plus `@acss/colors.css` on the Theme page).

## Project Structure

- **src/layouts/Layout.astro** — Shared page structure (`<header>`, `<main>`, `<footer>`) and global `@acss/index.css` import (**Core** + **Components**).
- **src/components/Preview.astro** — Unified live preview + build-time Shiki code block component (`tabs`, `split`, `stack`, and `code-only` modes).
- **src/pages/** — Individual Astro route pages (`index.astro`, `layout.astro`, `layouts.astro`, `interactive.astro`, `form.astro`, `typo.astro`, `components.astro`, `theme.astro`, `breaking-out.astro`).
- **public/** — Static assets (logo/images).
- **astro.config.mjs** — Astro & Vite configuration (`base: "/no-more-css"`, `@acss` alias to `../src`, LightningCSS minification).

## Quirks

- **Stripping Astro Dev Attributes (`src/components/Preview.astro`)**: In `astro dev` mode, Astro injects `data-astro-source-file`, `data-astro-source-loc`, and `data-astro-cid-*` onto slot HTML. `Preview.astro` strips those attributes before running `js-beautify` and Shiki `<Code />`.
- **Zero-Bundle Live Shiki Updates (`src/pages/layout.astro`)**: The Flexbox playgrounds pre-render CSS code blocks at build time via Astro's Shiki `<Code />` component and mutate only the value `<span>` text nodes in vanilla `<script>` on `input` events.

## Development

To run the documentation site locally:

```bash
cd docs
npm install
npm run dev
```

The site will be available at [http://localhost:3000/no-more-css/](http://localhost:3000/no-more-css/) by default.

## Build

To build the static documentation site for production:

```bash
cd docs
npm run build
```

## License

This project is licensed under the [MIT License](../LICENSE).
