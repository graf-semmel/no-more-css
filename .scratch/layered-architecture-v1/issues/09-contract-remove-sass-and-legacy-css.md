# 09: Contract — remove Sass and legacy flat stylesheets

**What to build:** Complete the expand–contract migration by removing Sass completely and deleting obsolete legacy flat stylesheets once no documentation page or entry point imports them. Remove Sass build scripts and `sass` dependencies from both the root and docs packages, delete all `.scss` sources and superseded flat duplicate CSS files, and tighten the contract test suite to permanently enforce zero `.scss` files and zero Sass dependencies across the repository.

**Blocked by:** 08 (Migrate documentation site to native Core + Components and standard HTML)

**Status:** done
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [x] Zero `.scss` files remain anywhere in the repository, and all superseded flat duplicate legacy CSS files are removed.
- [x] `sass` dependencies and Sass compilation scripts are removed from both root and docs package manifests.
- [x] Contract tests explicitly assert that zero `.scss` files exist and no Sass dependency is declared in package manifests.
- [x] `npm run check` passes completely green (TypeScript typecheck, root LightningCSS build, Astro docs build, Prettier format check, and `node --test`).

## Comments

- Deleted all 5 `.scss` files (`src/all.scss`, `src/dimension.scss`, `src/size.scss`, `src/spacing.scss`, `src/utilities.scss`), all 27 superseded flat legacy CSS files in `src/` (`all`, `aside`, `base`, `button`, `card`, `code`, `color`, `container`, `dimension`, `flex`, `form`, `grid`, `input`, `layout`, `link`, `list`, `media`, `nav`, `size`, `spacing`, `style`, `switch`, `table`, `tabs`, `theme`, `tokens`, `typo`), and the legacy `src/all.test.ts` test file.
- Removed `build:scss` script from root `package.json` and uninstalled `sass` offline from both root (`package.json`, `package-lock.json`) and `docs/` (`docs/package.json`, `docs/package-lock.json`).
- Tightened `src/contracts.test.ts` with three permanent assertions: zero `.scss` files anywhere in the repo, only the 4 native CSS entry points (`index.css`, `core.css`, `components.css`, `colors.css`) at the top level of `src/`, and zero `sass` dependencies or Sass scripts in `package.json` and `docs/package.json`.
- Kept `src/colors.css`, `src/colors/*.css`, `src/build-colors.ts`, `src/build-css.ts`, `src/stylesheet-contract.ts`, `src/core/`, `src/components/`, and all active tests intact.
