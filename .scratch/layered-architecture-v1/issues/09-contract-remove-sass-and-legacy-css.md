# 09: Contract — remove Sass and legacy flat stylesheets

**What to build:** Complete the expand–contract migration by removing Sass completely and deleting obsolete legacy flat stylesheets once no documentation page or entry point imports them. Remove Sass build scripts and `sass` dependencies from both the root and docs packages, delete all `.scss` sources and superseded flat duplicate CSS files, and tighten the contract test suite to permanently enforce zero `.scss` files and zero Sass dependencies across the repository.

**Blocked by:** 08 (Migrate documentation site to native Core + Components and standard HTML)

**Status:** ready
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [ ] Zero `.scss` files remain anywhere in the repository, and all superseded flat duplicate legacy CSS files are removed.
- [ ] `sass` dependencies and Sass compilation scripts are removed from both root and docs package manifests.
- [ ] Contract tests explicitly assert that zero `.scss` files exist and no Sass dependency is declared in package manifests.
- [ ] `npm run check` passes completely green (TypeScript typecheck, root LightningCSS build, Astro docs build, Prettier format check, and `node --test`).
