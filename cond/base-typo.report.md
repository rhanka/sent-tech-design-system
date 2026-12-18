# Base typography on the theme scope

Draft PR [#496](https://github.com/rhanka/sent-tech-design-system/pull/496) targets `main` from `fix/base-typography`.

Svelte, React, Vue, and Angular call the same theme compiler with a theme ID selector. Preact calls it with the theme ID and namespace. Elements adopts the generated built-in CSS inside its shadow roots. The compiler now applies the sans-serif token, a unitless line height of 1.5, and the primary text color on the theme scope. Svelte ships the shell CSS in `AppShell.svelte`. React, Vue, and Angular copy each package’s `src/styles.css` into its build. Preact uses `scripts/build-styles.mjs` to compose and package its stylesheet from Svelte styles and port-specific rules. Existing component font declarations take precedence by inheritance.

For edge-to-edge sites, the getting-started guide documents importing `@sentropic/design-system-themes/styles/base.css` at the application entry point. The stylesheet resets the body margin and uses theme tokens when they are available on the body or document root.

## Chromium measurements

The fixture mounted the built Preact `ThemeProvider(sentTechTheme) > AppShell(variant="site")` with Hero and Alert. The baseline substituted the compiler from `origin/main` into the same fixture. Values come from `getComputedStyle`.

| Element | Before | After |
| --- | --- | --- |
| Hero subtitle | `"Times New Roman"` | `Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` |
| Alert title | `"Times New Roman"` | `Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` |
| Alert message | `"Times New Roman"` | `Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` |
| Hero title | `Inter, system-ui, sans-serif` | `Inter, system-ui, sans-serif` |
| Host text outside ThemeProvider | `"Times New Roman"` | `"Times New Roman"` |

The theme scope line height changed from `normal` to `24px` at the browser default font size. The default body margin measured `8px`. Importing the opt-in stylesheet reduced it to `0px`.

## Files changed

- `packages/themes/src/compile.ts`
- `packages/themes/src/compile.test.ts`
- `packages/themes/css/base.css`
- `packages/themes/css/entropic.css`
- `packages/themes/css/forge.css`
- `packages/themes/css/sent-tech.css`
- `packages/themes/package.json`
- `packages/components-preact/package.json`
- `packages/components-preact/tests/packaging/dist-styles-coverage.test.mjs`
- `packages/components-preact/tests/browser/base-typography.browser.test.mjs`
- `packages/components-preact/tests/browser/fixtures/base-typography/index.html`
- `packages/components-preact/tests/browser/fixtures/base-typography/main.js`
- `apps/docs/src/routes/getting-started/+page.svelte`
- `cond/base-typo.report.md`

## Verification

Workspace builds passed for Tokens, Themes, Svelte, React, Vue, Angular, Preact, and Elements. Required workspace dependencies were built separately where the worktree had no build output. The getting-started page also compiled with the Svelte compiler.

Vitest ran through workspace-scoped `npm run test` commands with a two-worker limit and `RAYON_NUM_THREADS=2`. Preact’s nested Vitest invocations received their limit through `VITEST_MAX_WORKERS=2`.

| Scoped check | Result |
| --- | --- |
| Themes unit suite | 785 passed |
| React unit suite | 1,413 passed |
| Angular unit suite | 562 passed |
| Preact unit suite | 452 Preact tests and 1,710 emitted React tests passed. Emitter and scaffold checks also passed. |
| Preact `test:dist` | 15 passed |
| Preact `test:browser:typography` | Passed in one Chromium page. The same fixture reproduced the serif fallback with the original compiler. |
| Vue unit suite | 3,058 passed |
| Svelte unit suite | 2,658 passed |
| Elements unit suite | 805 passed on the full run. One ArchiMate cross-host parity case hit its existing 5-second timeout and passed on a focused retry with the same timeout. |
