# Release

Sent Tech Design System releases public npm packages from this private workspace root:

- `@sentropic/design-system-tokens`, `@sentropic/design-system-themes` (tag `core-v<version>`, published tokens first, then themes, via the `core-v` run of `npm-publish.yml`)
- `@sentropic/design-system-svelte`
- `@sentropic/design-system-skills`
- `@sentropic/design-system-react`
- `@sentropic/design-system-preact` (tag `preact-v<version>`, its own release line through `preact-publish.yml`; the JSX source of truth for the Preact and the emitted React builds, first published at `0.1.0`)
- `@sentropic/design-system-vue`
- `@sentropic/design-system-angular`
- `@sentropic/design-system-theme-canada`
- `@sentropic/design-system-theme-dsfr`
- `@sentropic/design-system-theme-games` (tag `theme-games-v<version>`, via `games-publish.yml`)
- `@sentropic/design-system-theme-quebec`
- `@sentropic/decision-dossier` (tag `decision-dossier-v<version>`, via `decision-dossier-publish.yml`)
- `@sentropic/design-system-theme-latex`
- `@sentropic/design-system-codemirror`
- `@sentropic/graph` (tag `graph-v<version>`)
- `@sentropic/sound` (tag `sound-v<version>`, independent of the other DS packages)
- `@sentropic/scene` (tag `scene-v<version>`, independent of the other DS packages)
- `@sentropic/dataviz-core`, `@sentropic/dataviz-svelte`, `@sentropic/dataviz-react`, `@sentropic/dataviz-vue`, `@sentropic/dataviz-angular` (family tag `dataviz-v<version>`, independent adapter tags `dataviz-svelte-v<version>` and `dataviz-vue-v<version>`)
- `@sentropic/design-system-rich-text` (tag `rich-text-v<version>`)
- `@sentropic/design-system-review-core` (tag `review-core-v<version>`, before `svelte`)
- `@sentropic/design-system-elements` (tag `elements-v<version>`)
- `@sentropic/design-system-citation-core` (tag `citation-core-v<version>`, independent of the other DS packages)
- `@sentropic/diagram-core` (tag `diagram-core-v<version>`)
- `@sentropic/diagram-canvas` (tag `diagram-canvas-v<version>`, after `diagram-core`, before `svelte`)
- `@sentropic/diagram-codecs` (tag `diagram-codecs-v<version>`, after `diagram-canvas`)

The release model follows Engram: GitHub Actions verifies the repo, packs the npm artifacts, guards the tag, publishes through npm Trusted Publishing, waits until npm registry propagation is visible, then installs the published packages back from npm.

### Comment screens of Pages in Svelte

Svelte gains the comment screens of Pages. Review Core 0.4.1 is published first.

| Order | Tag | Workflow | Required on npm before publishing |
| --- | --- | --- | --- |
| 1 | `review-core-v0.4.1` | `review-core-publish.yml` | No new prerequisite. |
| 2 | `svelte-v0.80.0` | `svelte-publish.yml` | Review Core 0.4.1 |
| 3 | `elements-v0.30.0` | `elements-publish.yml` | Review Core 0.4.1 and Svelte 0.80.0 |
| 4 | `vue-v0.70.0-next.2` on `next` | `vue-publish.yml` | The optional Elements 0.30.0 peer |

### BPMN editing in the component packages

The six component packages move together to Diagram Canvas 0.40.0.

| Order | Tag | Workflow | Required on npm before publishing |
| --- | --- | --- | --- |
| 1 | `svelte-v0.79.0` | `svelte-publish.yml` | Diagram Canvas 0.40.0 |
| 2 | `react-v0.44.0` | `react-publish.yml` | Diagram Canvas 0.40.0 |
| 3 | `preact-v0.5.0` | `preact-publish.yml` | Diagram Canvas 0.40.0 and React 0.44.0 for the build checks |
| 4 | `angular-v0.44.0` | `angular-publish.yml` | Diagram Canvas 0.40.0 and Preact 0.5.0 |
| 5 | `elements-v0.29.0` | `elements-publish.yml` | Diagram Canvas 0.40.0 and Svelte 0.79.0 |
| 6 | `vue-v0.70.0-next.1` on `next` | `vue-publish.yml` | Diagram Canvas 0.40.0 and the optional Elements 0.29.0 peer |

### BPMN editing, Diagram Core 0.25.0 and Diagram Canvas 0.40.0

Published. The component packages take Diagram Canvas 0.40.0 in the group above.

| Order | Tag | Workflow | Required on npm before publishing |
| --- | --- | --- | --- |
| 1 | `diagram-core-v0.25.0` | `diagram-core-publish.yml` | No new prerequisite. |
| 2 | `diagram-canvas-v0.40.0` | `diagram-canvas-publish.yml` | Diagram Core 0.25.0 |

### Svelte 0.78.0, Diagram Canvas 0.39.0 and badge colours

This group ships the Svelte package and the dependencies needed for its badge colours and DiagramView. The other framework and Elements versions keep their existing release lines.

| Order | Tag | Workflow | Required on npm before publishing |
| --- | --- | --- | --- |
| 1 | `diagram-canvas-v0.39.0` | `diagram-canvas-publish.yml` | Diagram Core 0.24.0 |
| 2 | `core-v0.23.4` | `npm-publish.yml` | No new prerequisite. The workflow publishes Tokens before Themes. |
| 3 | `svelte-v0.78.0` | `svelte-publish.yml` | Themes 0.23.4 and Diagram Canvas 0.39.0, plus the existing Review Core 0.2.1, Rich Text 0.1.1, Graph 0.6.0 and DSFR 0.2.2 pins. |

### DiagramView and diagram display sizes

The five framework packages expose `DiagramView` through `./diagram-view`. The editor loads on request for retained Atlas and ArchiMate architecture drawings. BPMN import is read-only. The shared camera treats 100% as the display limit for the notation, including exported SVG.

| Order | Release | Direct requirements |
| --- | --- | --- |
| 1 | `diagram-core-v0.24.0` | — |
| 2 | `diagram-canvas-v0.38.0` | Diagram Core 0.24.0 |
| 3 | `svelte-v0.77.0` | Canvas 0.38.0 and Graph 0.6.0 (published) |
| 4 | `react-v0.43.0` | Canvas 0.38.0 |
| 5 | `preact-v0.4.0` | Canvas 0.38.0 and React 0.43.0 for the build checks |
| 6 | `angular-v0.43.0` | Canvas 0.38.0 and Preact 0.4.0 |
| 7 | `elements-v0.28.0` | Canvas 0.38.0 and Svelte 0.77.0 |
| 8 | `vue-v0.70.0-next.0` on `next` | Canvas 0.38.0, Graph 0.6.0 (published) and the optional Elements 0.28.0 peer |

The other workspaces take the updated pins on their next release. Citation Svelte adds `^0.77.0` to its existing peer ranges.

### Bilingual diagrams and complete Atlas titles

These published versions added language inputs and complete card titles across the five frameworks. The table records their release order.

| Order | Release | Direct requirements for this group |
| --- | --- | --- |
| 1 | `diagram-canvas-v0.37.0` | Diagram Core 0.23.0 is already published. |
| 2 | `svelte-v0.76.0` | Canvas 0.37.0 |
| 3 | `react-v0.42.0` | Canvas 0.37.0 |
| 4 | `preact-v0.3.0` | Canvas 0.37.0 and React 0.42.0 for the build checks |
| 5 | `angular-v0.42.0` | Canvas 0.37.0 and Preact 0.3.0 |
| 6 | `elements-v0.27.0` | Canvas 0.37.0 and Svelte 0.76.0 |
| 7 | `vue-v0.69.0-next.0` on `next` | Canvas 0.37.0 and the optional Elements 0.27.0 peer |

Before each release run `node scripts/verify-deps-published.mjs --workspace packages/<directory> --runtime` for the corresponding workspace. Refresh integrity hashes along with any CDN pins for the dossier and Focus kit. Other consumers take the updated pins at their next release. Citation Svelte keeps the previous ranges and adds `^0.76.0`.

### Button labels

The development warning for visible Button labels longer than 15 characters ships in `angular-v0.41.2`, `react-v0.41.2`, `preact-v0.2.2`, `svelte-v0.75.2` and `vue-v0.68.1-next.0` (dist-tag `next`). Publish `svelte-v0.75.2` before `elements-v0.26.0`, which pins it.

### Sound

`sound-publish.yml` uses npm Trusted Publishing with provenance. The GitHub Actions trusted publisher for `@sentropic/sound` is `rhanka/sent-tech-design-system` with workflow `sound-publish.yml`.

For external effects, the release tag is `sound-v0.1.2` on a default-branch commit whose `packages/sound/package.json` version is `0.1.2`. The workflow builds and tests Sound, checks licensing and packed imports, and installs the released version from npm to check its public entry points. Sound has no runtime dependencies.

### Scene 0.1.1

The renderer update uses `scene-publish.yml` and the independent tag `scene-v0.1.1` on a default-branch commit with the matching `packages/scene/package.json` version. The workflow checks the packed ESM imports and verifies every public subpath after publication.

### Scene first release

Sound’s npm history shows a `0.0.0-stage` placeholder, an authenticated `0.1.1-0` prerelease on `next`, and then `0.1.1` from GitHub Actions with provenance. Scene can follow the same staged bootstrap and reserve `0.1.0` for Trusted Publishing. [Sound registry metadata](https://registry.npmjs.org/@sentropic%2fsound) · [Sound workflow run](https://github.com/rhanka/sent-tech-design-system/actions/runs/51960964274)

1. **GitHub maintainer.** After PR #551 merges, identify the commit on the default branch that contains `scene-publish.yml` and sets `packages/scene/package.json` to `0.1.0`. Give the npm owner that SHA. Use `npm view @sentropic/scene versions --json --registry=https://registry.npmjs.org` to check the registry. A 404 calls for the bootstrap in step 2. If the package already exists under the scope’s control, go to step 3.
2. **npm scope owner or authorized npm maintainer.** Use an isolated checkout of that SHA with Node 24 and a current npm 11 CLI that supports `npm stage`. From the repository root, authenticate with `npm login --registry=https://registry.npmjs.org` and run the commands below. Approve the stage ID returned by the last command with `npm stage approve <stage-id> --registry=https://registry.npmjs.org` and complete npm’s 2FA prompt. Check that `npm view @sentropic/scene@next version --registry=https://registry.npmjs.org` returns `0.1.0-0`. Keep the prerelease version change local to this checkout.

   ```sh
   npm ci
   npm version 0.1.0-0 --workspace @sentropic/scene --no-git-tag-version
   npm --workspace @sentropic/scene run build
   npm run dist:import-closure -- --workspaces=@sentropic/scene
   (cd packages/scene && npm stage publish --tag next --access public --registry=https://registry.npmjs.org)
   ```

3. **npm package owner or authorized npm maintainer.** In the package’s npm settings, add a GitHub Actions trusted publisher with organization `rhanka`, repository `sent-tech-design-system`, workflow filename `scene-publish.yml`, and a blank environment. Enable `npm publish` for that publisher. [npm package settings](https://www.npmjs.com/package/@sentropic/scene/access)
4. **GitHub maintainer.** Once the npm owner confirms the publisher is saved, tag the SHA from step 1 with `git tag scene-v0.1.0 <merged-sha>` and push it with `git push origin refs/tags/scene-v0.1.0`. Wait for `post-publish-check` to pass. From an unauthenticated shell, confirm `npm view @sentropic/scene@latest version dist.attestations --registry=https://registry.npmjs.org` reports `0.1.0` and attestation metadata.

### Games theme 0.1.0

`@sentropic/design-system-theme-games` ships the Games overlay and optional fonts.
For a new npm package name, the npm scope owner can follow the Scene staged
bootstrap above. In an isolated checkout of the merged commit, set the Games
workspace to `0.1.0-0`, build it, and stage it from `packages/theme-games` with
the `next` tag. Approve the stage before configuring Trusted Publishing.

Register the GitHub Actions trusted publisher for
`rhanka/sent-tech-design-system` and `games-publish.yml` with a blank environment.
Once it is configured, the release tag is `theme-games-v0.1.0` on a default-branch
commit where `packages/theme-games/package.json` has version `0.1.0`. Confirm
the workflow's `post-publish-check` and the npm version after publication.

### Decision dossier 2.0.0

The package has no runtime dependency. Its committed `dist` is what is published:
the workflow rebuilds it and fails when a byte differs. The first publication of
the name follows the staged bootstrap above with `2.0.0-0` and the `next` tag.
Then register the trusted publisher for `rhanka/sent-tech-design-system` and
`decision-dossier-publish.yml` with a blank environment, and push the tag
`decision-dossier-v2.0.0` on a default-branch commit.

### Graph 0.6.0

`@sentropic/graph@0.6.0` is published on npm. The renamed settings are `ENGRAM_RENDER_BACKEND`, `ENGRAM_LAYOUT` and `ENGRAM_FAST_LAYOUT`. The DS adapter reads only `SENTROPIC_FAST_LAYOUT`. The docs app, Svelte and Vue pin `@sentropic/graph` to `0.6.0`.

### r7 arrows release train (#519)

PR #519 (`01189062b`) keeps the links of wide composed dossiers off the zone walls. It merged after the `0.35.0` / `0.26.0` version bumps and before any of those versions was tagged or published, so the arrows ship in the versions already on `main`. No further bump is needed: the last published versions are Diagram Core `0.22.0`, Diagram Canvas `0.34.1`, Elements `0.25.0`, Svelte `0.74.0` and Vue `0.67.0-next.0`.

The arrows live in Diagram Canvas and in the Elements dossier renderer. Svelte and Vue get them through their exact Canvas pin. Elements also pins Svelte `0.75.1`, which pins Themes `0.23.3` and Graph `0.6.0`, so those two must be published as well. Skip any tag that is already published.

| Order | Tag | Workflow | Requires on npm |
| --- | --- | --- | --- |
| 1 | `core-v0.23.3` | `npm-publish.yml` (Tokens, then Themes) | none |
| 2 | `graph-v0.6.0` | `graph-publish.yml` | none |
| 3 | `diagram-core-v0.23.0` | `diagram-core-publish.yml` | none |
| 4 | `diagram-canvas-v0.36.0` | `diagram-canvas-publish.yml` | Diagram Core `0.23.0` |
| 5 | `svelte-v0.75.1` | `svelte-publish.yml` | Themes `0.23.3`, Graph `0.6.0`, Diagram Canvas `0.36.0` |
| 6 | `elements-v0.26.0` | `elements-publish.yml` | Diagram Canvas `0.36.0`, Svelte `0.75.1` |
| 7 | `vue-v0.68.0-next.0` | `vue-publish.yml` (dist-tag `next`) | Themes `0.23.3`, Graph `0.6.0`, Diagram Canvas `0.36.0`, Elements `0.26.0` (optional peer) |

Push one tag at a time and wait for its `post-publish-check` before the next. Tags 1 to 3 have no `@sentropic/*` dependency that is missing from npm, so their order among themselves is free. `elements-publish.yml` does not run `verify-deps-published`: before pushing `elements-v0.26.0`, run `node scripts/verify-deps-published.mjs --workspace packages/elements --runtime` and stop if it reports a missing version. Diagram Codecs `0.11.1` can follow Canvas, but no arrows consumer needs it.

After the Elements `post-publish-check` passes, hosts that load the dossier from jsDelivr move their pin from `@sentropic/design-system-elements@0.25.0` to `@0.26.0` and refresh any integrity hashes in the same change. The arrows ship in `dist/dossier/dossier-mount.js` and in `dist/focus-kit/`, whose SHA-256 values are in `dist/focus-kit-manifest.json`. The `dist/browser/` catalogue bundle has no diagram layout code. Hosts that embed the Focus kit (`./focus-kit`) upgrade the package to `0.26.0`.

### Diagram Core 0.23.0: retype command and placement size locks

Publish `diagram-core-v0.23.0` (`diagram-core-publish.yml`) first in the diagram chain. It adds the invertible `retype-entity` command and optional `w`/`h` fields on `DiagramPlacementLock`. No `@sentropic/*` dependencies.

### Diagram Canvas 0.35.0: Portrait 9:16, folding and ArchiMate v2 routing

Publish `diagram-canvas-v0.35.0` (`diagram-canvas-publish.yml`) after `diagram-core-v0.23.0` propagates. Run `node scripts/verify-deps-published.mjs --workspace packages/diagram-canvas --runtime` before tagging. Ships Editor Stage 1, Portrait 9:16 compact phone layout, foldable cards, on-route labels (#514), ArchiMate v2 corridor routing / 480 px restack (#515), and r7 arrows on wide composed dossiers (#519). Exact `0.35.0` pins move in `apps/docs`, `packages/components-svelte`, `packages/components-vue`, `packages/diagram-codecs`, `packages/elements`, and `package-lock.json`.

### Diagram Canvas 0.36.0: shared notation adapters and headless decision dossier

Publish `diagram-canvas-v0.36.0` (`diagram-canvas-publish.yml`) once, after both #526 and #528 are merged: both target this version, and a tag pushed between the two merges would publish it without the exports of the other. Diagram Core `0.23.0` is already on npm. Run `node scripts/verify-deps-published.mjs --workspace packages/diagram-canvas --runtime` before tagging. #528 adds the notation adapters and the shared link plan (`sceneNotation`, `sceneElement`, `sceneLinks`, `sceneMarkers`) to the root entry. #526 adds the `./decision-dossier` and `./decision-dossier/scene` subpath exports.

Canvas `0.35.0` is on npm without these exports. Svelte `0.75.1`, Elements `0.26.0`, Vue `0.68.0-next.0` and Diagram Codecs `0.11.1` now pin `0.36.0` exactly, so none of them can be published before it. Where another section of this guide names Canvas `0.35.0` as a prerequisite of those tags, read `0.36.0`.

### Elements 0.26.0: Portrait 9:16 dossier mount and public layout subpath

Publish `elements-v0.26.0` (`elements-publish.yml`) after `diagram-canvas-v0.36.0` and `svelte-v0.75.1` propagate. Run `node scripts/verify-deps-published.mjs --workspace packages/elements --runtime` before tagging. Adds `./diagram-layout` and `./dossier-mount.css`, enables Portrait 9:16, foldable cards and on-route labels in dossier mount (#514), adds `focus-kit` missing-companion errors, and draws the r7 arrows of #519 in the Focus kit and the dossier mount.

### Diagram Codecs 0.11.1: aligned with Diagram Canvas 0.36.0

Publish `diagram-codecs-v0.11.1` (`diagram-codecs-publish.yml`) after `diagram-canvas-v0.36.0` propagates. Run `node scripts/verify-deps-published.mjs --workspace packages/diagram-codecs --runtime` before tagging. Moves `@sentropic/diagram-canvas` to `0.36.0` and supersedes the unpublished `diagram-codecs-v0.11.0` tag (`69c50c13f`, pinned Canvas `0.33.0`, never reached npm — skipped on purpose).

### Vue 0.68.0-next.0: ontology-studio, Portrait 9:16 and ArchiMate parity

Publish `vue-v0.68.0-next.0` (`vue-publish.yml`, dist-tag `next`) after `core-v0.23.3`, `graph-v0.6.0`, `diagram-canvas-v0.36.0`, and `elements-v0.26.0` propagate. Adds `./ontology-studio`, Portrait 9:16 / foldable cards (#514), `archimate@2` Sparx painter, ERD and process parity, and `ThemeProvider` validation.

### React 0.41.1 and Angular 0.41.1: theme validator and typography fixes

Publish `react-v0.41.1` (`react-publish.yml`) and `angular-v0.41.1` (`angular-publish.yml`) after `core-v0.23.3` propagates. Both pin `@sentropic/design-system-themes` `0.23.3` and ship the `ThemeProvider` value validator and base typography review fix; Angular also ships the `Accordion` compiled-dist chevron fix.

### svelte-v0.75.1: pane signs

Patch bump of `@sentropic/design-system-svelte` for the pane signs in `AgentRow` and `ScopePanel`. Publish `svelte-v0.75.1` with `svelte-publish.yml` using the same dependencies as `0.75.0`. Exact pins move to `0.75.1` in `apps/docs`, `packages/artifact-shell`, `packages/dataviz-svelte`, `packages/elements` and `package-lock.json`. The `packages/citation-svelte` workspace peer range now starts at `^0.75.1` for the `0.75.x` line. Publish Elements `0.26.0` after `svelte-v0.75.1` and Vue `0.68.0-next.0` after Elements.

### svelte-v0.75.0: studio views (Graph 0.5.0, Citation Svelte 0.1.0)

Minor bump of `@sentropic/design-system-svelte` (`0.74.0` → `0.75.0`, tag `svelte-v0.75.0`). It ships the commits merged since `svelte-v0.74.0` (including #514 Portrait 9:16/folding and #515 ArchiMate routing), among them the opt-in `./ontology-studio` entry, the diagram-editor editing capability, the chat code mode and the login screen. Its exact pins are `@sentropic/graph` `0.5.0`, `@sentropic/diagram-canvas` `0.36.0`, `@sentropic/design-system-themes` `0.23.3`, `@sentropic/design-system-review-core` `0.2.1`, `@sentropic/design-system-rich-text` `0.1.1` and, as a devDependency, `@sentropic/design-system-theme-dsfr` `0.2.2`.

Exact `0.75.0` pins move with it in `apps/docs`, `packages/artifact-shell` (dev and peer), `packages/dataviz-svelte`, `packages/elements`, and `package-lock.json`. Those consumers ship the `0.75.0` pin at their next version bump. The `packages/citation-svelte` peer range now also accepts `^0.75.0`.

Two companion releases make the studio views installable:

- `@sentropic/graph` `0.5.0` (tag `graph-v0.5.0`, `graph-publish.yml`). The `0.4.0` slot was reserved on purpose for the GL-0 WebGL primitive-parity lot and `0.5.0` for GL-3 (positioned r7 connectors); neither was ever tagged, so both ship in `0.5.0` together with the Studio transplant — the `./scene` projections and the `./studio`, `./studio/canvas` and `./studio.css` subpath exports (types included).
- `@sentropic/design-system-citation-svelte` `0.1.0` (tag `citation-svelte-v0.1.0`, `citation-svelte-publish.yml`), published for the first time. It depends on `@sentropic/design-system-citation-core` `0.2.0` (already on npm) and declares `pdfjs-dist` as an optional peer (`^4.10.38 || ^5.0.0`): the PDF engine imports `pdfjs-dist` lazily, only when a PDF source is opened, so hosts that neutralise PDF rendering (an empty `pdfjs-dist` package, as engram does) can omit it. Being a never-published name, its first publish goes through the temporary `NPM_TOKEN` bootstrap of the checklist below; declare the trusted publisher (`rhanka/sent-tech-design-system` + `citation-svelte-publish.yml`) right after that first publish, then delete the secret and revoke the token.

Superseded tags already on `origin` (do NOT re-push or move them):

- `core-v0.23.1` (`fe5c78b27`, 2026-12-19, run `50451492265`) — tagged but never published to npm (max published `0.23.0`); its `npm-publish.yml` verify job failed in the `Verify workspace` step. `packages/themes/src` had also drifted past it (terminal defaults / `withTerminal()`). Superseded by `core-v0.23.3`.
- `core-v0.23.2` (`4ebd619f6`, 2026-12-21, run `50940233966`) — tagged but never published to npm; its `npm-publish.yml` verify job failed in the `Verify workspace` step: the root `test` script ran every `scripts/*.test.mjs` guard in parallel, so the Elements catalogue guard's `build:node` (whose `prebuild:node` deletes `packages/elements/dist/explorer-static`) raced the tarball guard's `npm pack`, whose `prepack` reads that folder (two AC-L7a tests failed, run `50940233966` log). The root `test` script now runs the guards through `scripts/run-script-guards.mjs`, the runner the main CI licensing job already used. Superseded by `core-v0.23.3`.
- `diagram-codecs-v0.11.0` (`69c50c13f`, 2026-12-18) — never published to npm (max `0.1.1`); manifest drifted (`@sentropic/diagram-canvas` `0.33.0` at the tag vs `0.35.0` at HEAD). Superseded by `diagram-codecs-v0.11.1`.
- `preact-v0.2.0` (`7d9c99fb5`, 2026-12-18) — published to npm on 2026-12-18 with the Themes `0.23.0` pin. Followed by `preact-v0.2.1`.

Publish order for the current workspace pins, waiting for each `post-publish-check` before the next tag (each tag verified against its workflow `tags:` trigger):

0. `core-v0.23.3` (`npm-publish.yml`, trigger `core-v*`, Themes and Preact section below) — publishes Tokens 0.23.3 then Themes 0.23.3. Required by Svelte, Vue, React, Angular, and Preact.
1. `graph-v0.6.0` (`graph-publish.yml`, trigger `graph-v*`) — no exact `@sentropic/*` pins. Required by Svelte and Vue.
2. `diagram-core-v0.23.0` (`diagram-core-publish.yml`, trigger `diagram-core-v*`) — no exact `@sentropic/*` pins. Required by Diagram Canvas 0.36.0.
3. `diagram-canvas-v0.36.0` (`diagram-canvas-publish.yml`, trigger `diagram-canvas-v*`) — requires Diagram Core 0.23.0. Required by Diagram Codecs 0.11.1, Svelte 0.75.1, Elements 0.26.0, and Vue 0.68.0-next.0.
4. `citation-svelte-v0.1.0` (`citation-svelte-publish.yml`, trigger `citation-svelte-v*`) — first publish, bootstrap path above; its only exact `@sentropic/*` pin is citation-core 0.2.0, already on npm.
5. `svelte-v0.75.1` (`svelte-publish.yml`, trigger `svelte-v*`) — requires Themes 0.23.3, Graph 0.6.0, and Diagram Canvas 0.36.0.
6. `elements-v0.26.0` (`elements-publish.yml`, trigger `elements-v*`) — requires Diagram Canvas 0.36.0 and Svelte 0.75.1.
7. `vue-v0.68.0-next.0` (`vue-publish.yml`, trigger `vue-v*`, dist-tag `next`) — requires Themes 0.23.3, Graph 0.6.0, and Diagram Canvas 0.36.0 (optional Elements peer 0.26.0).
8. `react-v0.41.1` (`react-publish.yml`, trigger `react-v*`), `angular-v0.41.1` (`angular-publish.yml`, trigger `angular-v*`), and `preact-v0.2.1` (`preact-publish.yml`, trigger `preact-v*`) — independent after step 0 (`Themes 0.23.3`).
9. `diagram-codecs-v0.11.1` (`diagram-codecs-publish.yml`, trigger `diagram-codecs-v*`) — independent after step 3 (`Diagram Canvas 0.36.0`).

### Themes and Preact base typography

Tokens and Themes move to `0.23.3` so they share the version that the `core-v` tag requires (skipping `core-v0.23.1` and `core-v0.23.2`, which exist on `origin` tagged but never published — see the superseded tags above). Themes pins Tokens `0.23.3`. Preact moves to `0.2.1` (`preact-v0.2.0` is already on npm).

Publish in this order after merge:

1. Push `core-v0.23.3`. `npm-publish.yml` publishes Tokens `0.23.3`, then Themes `0.23.3`. Wait for its `post-publish-check` to pass.
2. Push `preact-v0.2.1` to trigger `preact-publish.yml`. The Preact workflow checks that Themes `0.23.3` is available on npm.

### Diagram Canvas 0.34.1: public ArchiMate Sparx painter

Publish `diagram-canvas-v0.34.1` through `diagram-canvas-publish.yml` after merge, with Diagram Core 0.22.0 and Canvas 0.34.0 already on npm. Before tagging, run `node scripts/verify-deps-published.mjs --workspace packages/diagram-canvas --runtime` to verify the exact Core pin.

The release is an additive patch: the new `@sentropic/diagram-canvas/archimate-sparx` subpath export re-exports the ArchiMate Sparx painter (`renderArchimateSparxCard`, `renderArchimateEdgeSvg`, `archimateTextOverflow`, `archimateRelationOf`, `ARCHIMATE_SPARX_GEOMETRY` and their types) so the ontologies consumer can switch to the npm package. No existing export changes.

The workspace pins in `apps/docs`, `packages/components-svelte`, `packages/components-vue`, `packages/diagram-codecs` and `packages/elements` move to Canvas 0.34.1 with the lockfile. Each publishable consumer ships the new pin at its next version bump, after the Canvas `post-publish-check` passes.

### Elements 0.25.0: chat code mode

Then tag `elements-v0.25.0` (`elements-publish.yml`), which pins Canvas 0.34.1, after Elements 0.24.3 and the Canvas 0.34.1 `post-publish-check`. Run `node scripts/verify-deps-published.mjs --workspace packages/elements --runtime` before tagging. Vue's optional Elements peer moves to 0.25.0 for its next release.

The minor releases the chat code mode merged by #497 and #505: `<st-chat-permission-request>` and the rest of the `@sentropic/design-system-elements/chat-code` entry, with `chat-code.js` shipping minified under its 96 kB budget.

### Folded Focus diagram labels

Publish in this order after merge. Wait for the Canvas post-publish check and registry propagation before tagging Elements.

1. `diagram-canvas-v0.33.2` (`diagram-canvas-publish.yml`), with Diagram Core 0.22.0 already on npm.
2. `elements-v0.24.2` (`elements-publish.yml`), which pins Canvas 0.33.2. Confirm its runtime dependencies with `node scripts/verify-deps-published.mjs --workspace packages/elements --runtime` before tagging.

Exact pins move with it in `apps/docs` (Canvas 0.33.2), `packages/components-svelte` (Canvas 0.33.2), `packages/components-vue` (Canvas 0.33.2 and the optional Elements peer 0.24.2), `packages/diagram-codecs` (Canvas 0.33.2), and `package-lock.json`. Those consumers ship the new pins at their next version bump. No other tag is part of this release.

### CSP-safe login styles

Tag `elements-v0.24.1` (`elements-publish.yml`) at the merge commit for #498, which pins Canvas 0.33.0 and Svelte 0.74.0. Both dependencies are already on npm.

### Shared diagram fold controls

Publish the ArchiMate and login packages in this order after merge. Wait for each workflow’s `post-publish-check` to pass before pushing the next tag.

1. `diagram-core-v0.22.0` (`diagram-core-publish.yml`) ships the new `archimate2` profile digest for nested assessments.
2. `diagram-canvas-v0.33.1` (`diagram-canvas-publish.yml`) requires Core 0.22.0 on npm.
3. `diagram-codecs-v0.11.0` (`diagram-codecs-publish.yml`) requires Canvas 0.33.1 on npm. (Note: `diagram-codecs-v0.11.0` exists on `origin` at `69c50c13f` but was never published; skipped on purpose and superseded by `diagram-codecs-v0.11.1` above.)
4. `elements-v0.24.0` (`elements-publish.yml`) ships `<st-login-screen>` at `@sentropic/design-system-elements/login`. Run `node scripts/verify-deps-published.mjs --workspace packages/elements --runtime` before tagging to confirm Canvas 0.33.1 and the other runtime dependencies are on npm.

Defer Svelte until `@sentropic/graph@0.5.0` is published. Elements pins the published `@sentropic/design-system-svelte@0.74.0`, which uses Graph 0.3.1. Vue’s optional Elements peer moves to 0.24.0 for its next release. This sequence supersedes the earlier diagram release plans below.

### Diagram Canvas 0.34.0: legible ArchiMate sheets

Publish `diagram-canvas-v0.34.0` through `diagram-canvas-publish.yml` after merge, Core 0.22.0 on npm, and the Canvas 0.33.0, 0.33.1 and 0.33.2 releases. Before tagging, run `node scripts/verify-deps-published.mjs --workspace packages/diagram-canvas --runtime` to verify the exact Core pin.

The workspace pins in `apps/docs`, `packages/components-svelte`, `packages/components-vue`, `packages/diagram-codecs` and `packages/elements` move to Canvas 0.34.0 with the lockfile. Each publishable consumer ships the new pin at its next version bump, after the Canvas `post-publish-check` passes.

Then tag `elements-v0.24.3` (`elements-publish.yml`), which pins Canvas 0.34.0, after Elements 0.24.2 and the Canvas 0.34.0 `post-publish-check`. Run `node scripts/verify-deps-published.mjs --workspace packages/elements --runtime` before tagging. Vue’s optional Elements peer moves to 0.24.3 for its next release.

Canvas 0.34.0 also ships the r7 scene card tints from #503: `convertR7Scene` maps an optional `palette.tints` category fill and legend to DS palette tones. The pale card fill is opt-in (`surfaceTint`), enabled only for scenes that declare `palette.tints`; untinted cards keep the theme card surface.

### svelte-v0.74.0: Diagram Canvas 0.32.0 and Themes 0.23.0

Minor bump of `@sentropic/design-system-svelte` (`0.73.0` → `0.74.0`, tag `svelte-v0.74.0`). It replaces the planned `0.73.1` and `0.73.2` patches below, which were never published. It carries the dist-as-JavaScript and deep-import fixes, the Ontology Explorer lot 1 components, the ERD, Archify and ArchiMate diagram fixes, the review localization fixes, and the tenant theme validator in `ThemeProvider`. Its exact pins are `@sentropic/diagram-canvas` `0.32.0` (which pins `@sentropic/diagram-core` `0.21.0`), `@sentropic/design-system-themes` `0.23.0`, `@sentropic/graph` `0.3.1`, `@sentropic/design-system-review-core` `0.2.1`, `@sentropic/design-system-rich-text` `0.1.1` and, as a devDependency, `@sentropic/design-system-theme-dsfr` `0.2.2`. All of them are on npm.

Exact pins move with it in `apps/docs`, `packages/artifact-shell` (dev and peer), `packages/dataviz-svelte`, `packages/elements`, and `package-lock.json`. Those consumers ship the `0.74.0` pin at their next version bump. The `packages/citation-svelte` peer range now also accepts `^0.74.0`. No other tag is part of this release.

Publish order after merge: `svelte-v0.74.0` (`svelte-publish.yml`). Its `verify-deps-published` step fails closed if a pin above is missing from npm.

### core-v0.23.0: tokens 0.23.0 then themes 0.23.0

After merge, `npm-publish.yml` publishes the Explorer lineage, hover-card and ERD card tokens first. Themes pins tokens at `0.23.0` and ships the tenant theme validator and JSON schema from #442.

`core-v0.23.0` also ships the G-DS-4 Office theme registry for Engram PPTX export (#475). Themes exports six light and dark profiles (version `1.0.1`) at `@sentropic/design-system-themes/office/v1/registry.json`, with the [manifest and schema](../packages/themes/office/README.md) for verification.

### Ontology Explorer M1–M3

`@sentropic/design-system-elements` moves from `0.22.0` to `0.23.0` for the `./explorer-static` entry. The Vue package now pins its optional Elements peer to `0.23.0`, and the workspace lockfile records both changes. Elements uses `@sentropic/diagram-canvas/explorer-bridge` for the Core converter, gap join and schema digest.

Publish in this order after merge. Wait for each workflow’s `post-publish-check` to pass before pushing the next tag.

1. `diagram-core-v0.21.0` (`diagram-core-publish.yml`)
2. `diagram-canvas-v0.32.0` (`diagram-canvas-publish.yml`) requires Core `0.21.0` on npm through `verify-deps-published`.
3. `elements-v0.23.0` (`elements-publish.yml`) requires Canvas `0.32.0` on npm. Run `node scripts/verify-deps-published.mjs --workspace packages/elements --runtime` before tagging. The workflow checks packed imports but can use a local tarball for an unpublished workspace dependency.

### Svelte dist as JavaScript, with per-component deep imports

Patch bump of `@sentropic/design-system-svelte` (`0.73.0` → the next patch, `0.73.2`, tag `svelte-v0.73.2`), fixing the two packaging defects a consumer (plume-sillage) reported against the published `0.73.0`: the `dist/*.svelte` files shipped `<script lang="ts">` with annotations (an esbuild-based build failed on the first one, `Expected ")" but found "?"` at `Accordion.svelte:44`), and the exports map refused per-component deep imports (`Missing "./dist/Button.svelte" specifier`). `0.73.1` is **not** this release: hotfix #441 owns that number, which is why this branch bumps no version and `packages/components-svelte/package.json` still reads `0.73.0` — the bump to `0.73.2` happens on the tag commit, after #441 has published. The fix itself is the package's `build` script (`scripts/package-dist.mjs`, which runs `svelte-package` with `SENTROPIC_SVELTE_PACKAGE=1` and strips the script TypeScript, its `lang="ts"` attribute and the typed snippet signatures while keeping the `.d.ts` emission), the `"./*.svelte"` exports entry, and the new `test:dist` gate. No other package is republished and no pin moves: `apps/docs`, `packages/artifact-shell` and `packages/elements` keep their exact `0.73.0` pins until their next bump, which picks `0.73.2` up by moving the pin — publishing `0.73.0` again would only answer `EPUBLISHCONFLICT`.

Publish order after merge: `svelte-v0.73.2` (`svelte-publish.yml`, whose `verify` job now runs `test:dist` against the freshly built dist) — no other tag in this release.

### Focus-bridge occurrenceRef re-export

Minor bump of `@sentropic/diagram-canvas` (`0.31.0` → `0.32.0`, tag `diagram-canvas-v0.32.0`), the next minor above `0.31.0` (no version is reused), carrying `occurrenceRef` in the `./focus-bridge` re-exports from `@sentropic/diagram-core` so every symbol `@sentropic/design-system-svelte` re-exports from that subpath exists in the published tarball. The exact pins move with it in the workspace: `apps/docs`, `components-svelte`, `components-vue`, `diagram-codecs` and `elements` pin canvas `0.32.0`, and `package-lock.json` follows. This entry bumps no consumer version, and no already-published consumer tag is republished: Elements `0.22.0` is already on npm pinning canvas `0.31.0` (tag `elements-v0.22.0` exists), so the Elements `0.32.0` pin above ships only with the next Elements version bump, never at `0.22.0`. The same holds for every other pinning consumer: its `0.32.0` pin ships at its next unpublished version, not by re-pushing a current tag.

Publish order after merge (each waiting for the previous `post-publish-check` to turn green; `scripts/verify-deps-published.mjs` fails closed on unpublished pins where the workflow carries it, so the order below is mandatory):

1. `diagram-canvas-v0.32.0` (`diagram-canvas-publish.yml`; its `verify-deps-published` step requires `@sentropic/diagram-core@0.21.0` for Ontology Explorer M2)
2. `@sentropic/design-system-svelte` at its next version bump and tag (the consumer whose entry re-exports `occurrenceRef`; `svelte-publish.yml` fails closed until canvas `0.32.0` is on npm)
3. The remaining pinning consumers (`vue`, `diagram-codecs`) at their next version bumps. Elements ships its Canvas pin separately in the Ontology Explorer train above.

### Narrow two-up equal widths in canvas

Minor bump of `@sentropic/diagram-canvas` (`0.30.0` → `0.31.0`, tag `diagram-canvas-v0.31.0`), the next minor above `origin/main` (no version is reused), carrying the `measured.ts` narrow two-up equal widths, zone containment and readable phone fit so the published Elements `0.22.0` carries the fix through its exact pin. The exact pins move with it: `apps/docs`, `components-svelte`, `components-vue`, `diagram-codecs` and `elements` pin canvas `0.31.0`, and `package-lock.json` follows. Elements stays `0.22.0`.

Publish order after merge (each waiting for the previous `post-publish-check` to turn green; `scripts/verify-deps-published.mjs` fails closed on unpublished pins, so the order below is mandatory):

1. `diagram-core-v0.20.0` (`diagram-core-publish.yml`) — already on `main`, unpublished.
2. `diagram-canvas-v0.31.0` (`diagram-canvas-publish.yml`)
3. `elements-v0.22.0` (`elements-publish.yml`)

### Narrow two-up in zones and nested subgraphs

Minor bump of `@sentropic/design-system-elements` (`0.21.0` → `0.22.0`, tag `elements-v0.22.0`; `@sentropic/design-system-vue` peer updated to `0.22.0`) restoring two-up sibling cards inside narrow zones/subgraphs when two fit at the readability threshold and containing nested subgraphs inside parent frames. It pins `@sentropic/diagram-canvas@0.31.0`, so it publishes after `diagram-canvas-v0.31.0` (see above).

### Icon-first buttons, FileUploader trigger parity, and UI action icons

Minor bumps across all four published component ports for the icon-first rule, `FileUploader` trigger `Button` parity, `IconButton` ≥ 44 × 44 px hit area, the nine UI action icons, and the Svelte README export fix:

- `@sentropic/design-system-svelte` `0.72.0` → `0.73.0` (tag `svelte-v0.73.0`)
- `@sentropic/design-system-vue` `0.66.0-next.0` → `0.67.0-next.0` (tag `vue-v0.67.0-next.0`)
- `@sentropic/design-system-react` `0.40.0` → `0.41.0` (tag `react-v0.41.0`)
- `@sentropic/design-system-angular` `0.40.0` → `0.41.0` (tag `angular-v0.41.0`)

Exact pins move with them in `apps/docs`, `packages/artifact-shell`, `packages/elements`, `packages/dataviz-svelte`, `packages/dataviz-vue`, `packages/dataviz-angular`, `packages/components-preact`, and `package-lock.json`.

### Kernel K1–K3 for BPMN coverage (Diagram Core 0.20.0)

Minor bump of `@sentropic/diagram-core` (`0.19.0` → `0.20.0`, tag `diagram-core-v0.20.0`) delivering kernel mechanisms K1–K3 (`CE-48`). `@sentropic/diagram-canvas` (`0.30.0`) and `apps/docs` update their exact `@sentropic/diagram-core` pin to `0.20.0`.

### Namespace-aware Office SVG import security guard (Diagram Codecs 0.10.0)

Minor bump of `@sentropic/diagram-codecs` (`0.9.0` → `0.10.0`, tag `diagram-codecs-v0.10.0`) adding the namespace-aware XML/SVG import security guard (`svg-import-security.ts`, lot `CE-22`) while keeping `@sentropic/diagram-canvas@0.30.0` pinned.

### Focus proposed status

Minor bumps for the existing-vs-proposed entity status and the dotted Mermaid
links in a Focus dossier, each the next minor above `origin/main` (no version
is reused): `@sentropic/diagram-canvas` `0.29.0` → `0.30.0` (tag
`diagram-canvas-v0.30.0`) and `@sentropic/design-system-elements` `0.20.0` →
`0.21.0` (tag `elements-v0.21.0`). The canvas learns both status spellings and
the exact pins move with it: `apps/docs`, `components-svelte`,
`components-vue` and `diagram-codecs` pin canvas `0.30.0`, Elements pins it
too, and `components-vue` raises its exact Elements peer to `0.21.0`.
`package-lock.json` follows. Tag order after merge (each waiting for the
previous `post-publish-check` to turn green):

1. `diagram-canvas-v0.30.0` (`diagram-canvas-publish.yml`)
2. `elements-v0.21.0` (`elements-publish.yml`)

The sequence and lifecycle lot below lands with this merge, so this lot takes
the minors directly above it: canvas `0.30.0` and Elements `0.21.0` are the
next free numbers after its `0.29.0` / `0.20.0`. No version is reused.

## One-Time Npm Setup

Configure npm Trusted Publishing for each package:

- Package: `@sentropic/design-system-tokens`
- Package: `@sentropic/design-system-themes`
- Package: `@sentropic/design-system-svelte`
- Package: `@sentropic/design-system-skills`
- Repository: `rhanka/sent-tech-design-system`
- Workflow: `.github/workflows/npm-publish.yml`
- Registry: `https://registry.npmjs.org`

Plus, for the graph/dataviz families:

- Package: `@sentropic/graph`
- Repository: `rhanka/sent-tech-design-system`
- Workflow: `.github/workflows/graph-publish.yml`
- Registry: `https://registry.npmjs.org`

- Package: `@sentropic/dataviz-core`
- Package: `@sentropic/dataviz-svelte`
- Package: `@sentropic/dataviz-react`
- Package: `@sentropic/dataviz-vue`
- Package: `@sentropic/dataviz-angular`
- Repository: `rhanka/sent-tech-design-system`
- Workflow: `.github/workflows/dataviz-publish.yml`
- Registry: `https://registry.npmjs.org`

Plus, for the elements package:

- Package: `@sentropic/design-system-elements`
- Repository: `rhanka/sent-tech-design-system`
- Workflow: `.github/workflows/elements-publish.yml`
- Registry: `https://registry.npmjs.org`

Plus, for the diagram-core package:

- Package: `@sentropic/diagram-core`
- Repository: `rhanka/sent-tech-design-system`
- Workflow: `.github/workflows/diagram-core-publish.yml`
- Registry: `https://registry.npmjs.org`

Plus, for the diagram-canvas package:

- Package: `@sentropic/diagram-canvas`
- Repository: `rhanka/sent-tech-design-system`
- Workflow: `.github/workflows/diagram-canvas-publish.yml`
- Registry: `https://registry.npmjs.org`

Plus, for the diagram-codecs package:

- Package: `@sentropic/diagram-codecs`
- Repository: `rhanka/sent-tech-design-system`
- Workflow: `.github/workflows/diagram-codecs-publish.yml`
- Registry: `https://registry.npmjs.org`

Plus, for the review-core package:

- Package: `@sentropic/design-system-review-core`
- Repository: `rhanka/sent-tech-design-system`
- Workflow: `.github/workflows/review-core-publish.yml`
- Registry: `https://registry.npmjs.org`

Plus, for the citation-core package:

- Package: `@sentropic/design-system-citation-core`
- Repository: `rhanka/sent-tech-design-system`
- Workflow: `.github/workflows/citation-core-publish.yml`
- Registry: `https://registry.npmjs.org`

The packages are scoped and public. Keep `publishConfig.access = "public"` in each publishable workspace.

All Dataviz tags use `dataviz-publish.yml`, preserving its npm Trusted Publisher identity. The independent Svelte tag publishes only Svelte against its exact core pin. The independent Vue tag publishes only Vue against its exact core pin and requires a prerelease. A family release omits Svelte on a higher major or minor line and Vue on a higher prerelease line. The selected packages must match the tag exactly. The publish and post-publish checks use the same guarded package selection. Prereleases use their first identifier as dist-tag (`next`, `beta`, `rc`). The guard rejects `latest` for prereleases. Every selected package retains its npm-existence guard, and Vue additionally requires the registry-only packed closure check before publication.

Before the first release, confirm the npm `@sentropic` scope is owned by the publishing account or organization.

## Owner Prerequisites Before the First Graph/Dataviz Tag

Nothing below is automated; the owner performs each step once, before pushing `graph-v*` or `dataviz-v*` for the first time:

1. Confirm on npm that the DS versions the adapters depend on exist: `design-system-svelte@0.35.0`, `design-system-react@0.37.0`, `design-system-vue@0.37.0`, `design-system-angular@0.37.1`, `design-system-themes@0.11.0`.
2. For `graph`, `dataviz-core`, `-svelte`, `-react` and `-vue`: declare the DS repository and the publishing workflow as a trusted publisher on npmjs.com.
3. For `dataviz-angular` (never published): bootstrap with a temporary token following the checklist below, then declare the trusted publisher and revoke the token.
4. On the `rhanka/dataviz` side: remove the trusted publisher of the `rhanka/dataviz` repository and freeze its `v*` tags **before** the first DS tag (otherwise a source-side `v0.5.0` would permanently pin 0.5.0 on npm). On the engram side, publication is manual (`PUBLISHING.md`); stop it by discipline once the DS publishes `graph`.

Each package manifest must keep its `repository.url` pointed at `git+https://github.com/rhanka/sent-tech-design-system.git`; npm uses that metadata when validating GitHub trusted publishing.

## Local Pre-Release Checks

Run from the repository root:

```bash
npm ci
npm run verify
npm run pack:smoke
engram portable-check .engram
git diff --check
git status --short --branch
```

`npm run pack:smoke` verifies nineteen package tarballs (the design-system ports including `rich-text`, `review-core` and `elements`, `graph`, `diagram-core`, `diagram-canvas`, `diagram-codecs` and the five `dataviz-*`) and installs them together in a clean temporary project.

`npm run dist:import-closure` additionally packs **every publishable workspace** and installs each candidate in its own temporary consumer outside the repository. Dependencies come from npm, including already-published siblings. Only an exact sibling version missing from the registry may use a local tarball, reported as `UNPUBLISHED SIBLING`; authentication or network failures fail the gate. `--workspaces=<comma-separated package names>` selects release candidates. Every `*-publish.yml` runs this gate in the publish job before publication; CI verify runs it for all publishable packages.

The gate imports every JavaScript public export and every concrete wildcard export, and resolves/reads public assets (JSON exports are imported as JSON). It runs Node with workspace resolution disabled. Svelte source is compiled to server JavaScript by the installed Svelte compiler, with extension resolution for component-source imports only; CSS is resolved/read with an empty Node module adapter. Published JavaScript retains Node's strict resolution. Angular partial output uses the registry compiler peer for JIT. Vue classic entries run against stable Vue in Node, then all entries, including `/vapor`, run against the registry Vue version matching the workspace's Vapor compiler, using its ESM runtime. Missing modules or named exports fail the process. No browser is involved.

The diagram release repair publishes core **0.2.0**, canvas **0.2.2**, Svelte **0.41.2**, and Vue **0.41.0-next.4** (under `next`), in that dependency order (Svelte and Vue can follow canvas independently). The connector patch that follows it publishes canvas **0.2.3**, Svelte **0.41.3**, and Vue **0.41.0-next.5** (under `next`) against the same core 0.2.0, in the same order: it paints connectors above expanded zone frames and ships the fit and painted-bounds fixes merged after 0.41.2. The layout-hint vocabulary release publishes core **0.3.0** (`ds-layout-hints@1` schema, validator and pin, and `DIAGRAM_NOTATION_PIN`), then canvas **0.2.4**, Svelte **0.41.4**, and Vue **0.41.0-next.6** (under `next`), in that order: canvas, Svelte and Vue carry no code change and only move their exact pins onto core 0.3.0. Core 0.1.0 on npm lacks `flowIndex`, `validateFlows`, `relationBaseType`, `erdEntityOccurrence`, and `erdPortOccurrence`, which canvas 0.2.0 imports. The regression test installs that published canvas against registry core 0.1.0 and requires the import to fail, then checks the repaired candidate. The existing registry-presence gates still require dependencies to be published before downstream releases; local sibling allowances are explicitly pre-release verification evidence.

Release commits must include the current portable `.engram` artifacts: `graph.json`, `graph.html`, `GRAPH_REPORT.md`, `manifest.json`, `cost.json`, and `.engram_runtime.json`. Do not commit local lifecycle files such as `.engram/cache/`, `.engram/branch.json`, `.engram/worktree.json`, or `.engram/needs_update`.

## Licensing Gate

`npm run licensing:check` is a release blocker, not a report. For **every** workspace whose manifest is not `private: true` it requires, and fails without:

- a non-placeholder `license` field in the manifest;
- a `LICENSE` file at the package root;
- a `LICENSE.THIRD-PARTY.md` at the package root, matching what `scripts/generate-third-party-notices.mjs` re-derives from `package-lock.json` and the installed upstreams;
- both files actually present in the tarball, measured with `npm pack --dry-run --json` rather than assumed.

It runs in three places, so no release path skips it:

- the `licensing` job in `.github/workflows/verify.yml`, unsharded, on every PR;
- the head of `npm run pack:smoke`, over all publishable packages whatever `--workspaces` selects;
- `npm run verify`.

The second of those is the one that covers a release, and it covers a release only if **every** publish workflow runs it. Measured on the fifteen `*-publish.yml` workflows: each has a `verify` job whose last step is `npm run pack:smoke`, and each `publish` job reaches that job through `needs: release-guard` → `needs: verify`.

That was not true before: `skills-publish.yml` and `themes-publish.yml` ran neither `pack:smoke`, nor `licensing:check`, nor `npm run verify` — they built and tested their own workspace and nothing else. Being tag-triggered, they do not run the `licensing` job in `verify.yml` either. So `@sentropic/design-system-skills` (45 packages in its transitive closure, 8 licence families) and `@sentropic/design-system-theme-dsfr` (a transcription of a state design system, whose shipped notices must carry its upstream attribution) were the two packages that could reach npm with no licensing gate at all. Both workflows now run the same `npm run build` + `npm run pack:smoke` pair as every other publish workflow.

Adding a publishable package, adding or bumping a runtime dependency, or changing the inlined icon path data all change what must be disclosed. Run `npm run notices:generate` in the same change; the gate fails on stale notices. Policy, open questions, and everything the generator cannot derive live in `THIRD-PARTY-NOTICES.md` at the repository root — that file is documentation only and ships in nothing, by design.

## Versioning

The release tag must match every publishable package version.

For `v0.7.0`, these manifests must all contain `"version": "0.7.0"`:

- `packages/tokens/package.json`
- `packages/themes/package.json`
- `packages/components-svelte/package.json`
- `packages/skills/package.json`

Internal dependencies must match the same version:

- `@sentropic/design-system-themes` depends on `@sentropic/design-system-tokens`.
- `@sentropic/design-system-svelte` depends on `@sentropic/design-system-themes`.

Graph and Dataviz use their own tags. A `graph-v0.3.0` tag requires version `0.3.0` in `packages/graph/package.json`. A `dataviz-v0.5.0` tag requires version `0.5.0` and exact internal Dataviz pins in every selected manifest. The Dataviz release guard applies the independent adapter rules above.

## Publish

The first publication used a temporary bootstrap token because npm Trusted Publishing can only be configured after each package exists.

Bootstrap checklist, only needed if a package has never been published:

1. Create a temporary npm granular access token with read/write access to the `@sentropic` scope.
2. Store it as the GitHub repository secret `NPM_TOKEN`.
3. Push the release tag.
4. Configure Trusted Publishing on the created packages.
5. Delete the `NPM_TOKEN` repository secret and revoke or let the temporary npm token expire.

For normal releases, Trusted Publishing handles `npm publish` through OIDC. The workflow must keep `permissions.id-token = "write"` on the publish job and must not require an npm token secret. A bootstrap step guarded by `if: ${{ env.NPM_TOKEN != '' }}` does not make the token required — with no secret set, the step is skipped and the publish is pure OIDC. `scripts/verify-workflow-invariants.test.mjs` enforces that reading: a token reference in a `*-publish.yml` is accepted only when it is conditioned that way, named in a bootstrap comment, and declared in that guard's `DECLARED_TOKEN_BOOTSTRAPS` with the condition for removing it.

### Names that have never been published

Measured on 2026-09-25 against the registry (`npm view <name> version` for each of the 21 workspaces publishable at that date, counting `@sentropic/diagram-core` since L7b-a; `@sentropic/diagram-canvas`, publishable since DC-2a L4, is the 22nd and was not part of that measurement):

| Package | Repository version | Registry | Path to the first publish |
|---|---|---|---|
| `@sentropic/dataviz-angular` | 0.5.0 | E404 | bootstrap in `dataviz-publish.yml` |
| `@sentropic/design-system-theme-latex` | 0.1.0 | E404 | bootstrap in `latex-publish.yml` |
| `@sentropic/design-system-theme-quebec` | 0.1.0 | E404 | bootstrap in `quebec-publish.yml` |
| `@sentropic/design-system-rich-text` | 0.1.0 | E404 (measured 2026-10-30) | bootstrap in `rich-text-publish.yml`, tag `rich-text-v<version>` |
| `@sentropic/diagram-core` | 0.1.0 | E404 (measured 2026-11-03) | bootstrap in `diagram-core-publish.yml`, tag `diagram-core-v<version>` |
| `@sentropic/diagram-canvas` | 0.1.0 | unverified (not measured; `private: true` in this repository until DC-2a L4, 2026-11-11, so no workflow here ever published it — run `npm view @sentropic/diagram-canvas version` before the first tag) | bootstrap in `diagram-canvas-publish.yml`, tag `diagram-canvas-v<version>` |
| `@sentropic/design-system-review-core` | 0.1.0 | E404 (measured 2026-11-20) | bootstrap in `review-core-publish.yml`, tag `review-core-v<version>` |
| `@sentropic/diagram-codecs` | 0.1.0 | unverified (new package, lot E2; `npm view @sentropic/diagram-codecs version` returns E404 until the first tag) | bootstrap in `diagram-codecs-publish.yml`, tag `diagram-codecs-v<version>` |
| `@sentropic/design-system-citation-core` | 0.2.0 | E404 (measured 2026-12-05) | bootstrap in `citation-core-publish.yml`, tag `citation-core-v<version>` |

For the packages in the table (`@sentropic/diagram-canvas` and `@sentropic/diagram-codecs` pending their registry measurement), follow the bootstrap checklist above. The seven names whose registry version is behind the repository (`design-system-angular`, `dataviz-core`, `dataviz-react`, `dataviz-svelte`, `dataviz-vue`, `graph`, `design-system-skills`) exist on npm and need nothing but their tag, with the trusted publisher declared.

### The Preact publication gate

Preact 0.2.0 (`preact-v0.2.0`, published 2026-12-18) introduced Hero and fixes to site content and stylesheet coverage. Preact 0.2.1 updates its Themes pin to 0.23.3 for base typography and terminal defaults. The Themes package pins Tokens 0.23.3. Preact also depends on `lucide-preact@0.562.0`.

Preact also depends on `@sentropic/diagram-canvas` for its diagram figure: the pinned Canvas version must be on npm first.

Build tokens, themes, Diagram Core, Diagram Canvas, graph, then Preact. Only the opt-in `./ontology-studio` entry requires `@sentropic/graph >= 0.5.0`. The packed main entry must load without graph. The Studio check uses a local graph tarball until a compatible version reaches npm. Graph retains its own release gates.

The trusted publisher for Preact is `rhanka/sent-tech-design-system` and `preact-publish.yml`. The publish job uses OIDC only. Run `npm run test:dist -w packages/components-preact` after building to check the shipped root selectors.

`preact-publish.yml`'s `verify` job is a prerequisite of both `release-guard` and `publish`, and it now ends with the browser checks, run against the built `dist` in a pinned Chrome for Testing (`browser-actions/setup-chrome`, `CHROME_BIN`): `npm --workspace @sentropic/design-system-preact run test:browser` renders the two screens from the package and from the Svelte baselines at 1440 and 412, compares the geometry and the computed styles (a stylesheet-less negative control must diverge), and writes the PNGs; `... run test:browser:a11y` reads the Search field's computed accessible name from Chromium before and after typing; `... run test:browser:diagram` compares the diagram figure with its Svelte baseline at 1440 and 390, open, folded and after a fold. All are local `npm run` commands too, but the gate is the point: a screen that shipped unstyled, drifted, or a field whose accessible name absorbed the clear button can no longer reach a tag. `scripts/verify-workflow-invariants.test.mjs` fails if either step loses its pinned Chrome setup or its `CHROME_BIN`.

### Verifying the Preact provenance attestation

The publish job uses npm 11.6.2 with `--provenance` and `id-token: write`. Verify the registry attestation after publication.

```bash
npm view @sentropic/design-system-preact@<version> dist.attestations
```

It must print an attestation `url` and `"predicateType": "https://slsa.dev/provenance/v1"` — proof that the registry holds a SLSA provenance attestation for that exact version. No output means the publication was not signed, so the release is not accepted. Two deeper checks, when needed:

- `npm audit signatures`, run in a project that installed the package: verifies the registry signature and the provenance attestation of every installed package, binding the installed tarball bytes to the signed statement.
- `gh attestation verify <tarball> --repo rhanka/sent-tech-design-system` (gh 2.6x): verifies a GitHub *artifact* attestation for a local file; it only applies once the packed tarball carries one (an `actions/attest-build-provenance` step), which the npm publication does not create. Until then the attestation lives on the registry, and the two `npm` commands are the ones that settle it.

### citation-core

`@sentropic/design-system-citation-core` (workspace `packages/citation-core`) has its own version line and its own publish workflow, `.github/workflows/citation-core-publish.yml`, triggered by a tag `citation-core-v<version>`. The workflow is modelled on `diagram-codecs-publish.yml`: `verify` (build, `check`, tests, licensing gate, pack smoke), `release-guard` (the tag must be an ancestor of the default branch and must match `packages/citation-core/package.json`), `publish` through npm Trusted Publishing (OIDC) with provenance, and `post-publish-check` waiting for registry visibility.

The package has no runtime or peer dependency, so no other DS package has to be published before it.

One-time owner setup on npmjs.com, before the first `citation-core-v<version>` tag:

1. Declare the trusted publisher for `@sentropic/design-system-citation-core` — repository `rhanka/sent-tech-design-system`, workflow `citation-core-publish.yml`, registry `https://registry.npmjs.org`. npm only allows this on a package that already exists, so the first publication goes through the temporary `NPM_TOKEN` bootstrap of the checklist above; declare the trusted publisher right after that first publish, then delete the secret and revoke the token.
2. Confirm `packages/citation-core/package.json` keeps `publishConfig.access = "public"`, its `files` and `exports` fields, `repository.directory = "packages/citation-core"`, `license = "MIT"`, and no `private` flag.
3. Push the tag: `git tag citation-core-v<version> && git push origin citation-core-v<version>`.

### The eight whose version number is already taken

The remaining eight workspaces carry a version that npm already holds, so the tag for that version would be refused — and their content is not the published content. Measured on 2026-09-25: the publish timestamp comes from `npm view <name> time`, and the drift is `git log --since=<that timestamp> origin/main -- packages/<dir>/src packages/<dir>/package.json`.

| Package | Version (local = registry) | Published | Commits since, touching src or manifest | What drifted |
|---|---|---|---|---|
| `design-system-tokens` | 0.11.0 | 2026-06-06 | 11 | additive tokens (Badge circle, Collapsible trailing snippet, SelectableRow caption, link-hover geometry, card-hover background, icon stroke/colour), a lollipop overflow fix, licensing notices |
| `design-system-themes` | 0.11.0 | 2026-06-06 | 6 | functional dark mode at theme level, icon tokens, size→font scale, licensing notices |
| `design-system-theme-dsfr` | 0.2.2 | 2026-05-31 | 12 | phase-2 anatomy tokens (switch/toggle, card hover, link hover), usage-terms chronology, licensing notices |
| `design-system-theme-canada` | 0.1.0 | 2026-06-11 | 3 | licensing only (upstream attribution, third-party notices) |
| `design-system-svelte` | 0.35.0 | 2026-08-16 | 6 | the `ForceGraph` layout delegation to `@sentropic/graph/processing` (#113), PriorityMatrix, Icon cascade layer, licensing notices |
| `design-system-react` | 0.37.0 | 2026-08-16 | 5 | PriorityMatrix, Icon cascade layer and token-driven stroke, licensing notices |
| `design-system-vue` | 0.37.0 | 2026-08-16 | 5 | same set as react |
| `design-system-codemirror` | 0.1.0 | 2026-06-05 | 3 | licensing notices, dev-dependency bumps |

Measured consequence: **no publishable workspace currently matches its published counterpart** — five names do not exist, seven are behind, eight have a number that is taken.

### Why this state is not fixed by bumping all eight at once

Commit `7c731257` records the failure that produces: base packages were bumped ahead of their tags, and the publish smoke test broke with `No matching version theme-carbon@0.2.3`, because dependents had those versions in `dependencies` at runtime. Every dependent still pins the **published** base version exactly (`@sentropic/design-system-tokens` and `-themes` at `0.11.0` in `themes`, `theme-dsfr`, `theme-canada` and the four component packages). So a bump only becomes safe for the dependents once the base version it names exists on npm, and the train has to run one step at a time:

1. `graph` 0.3.0 — exists on npm at 0.2.0, needs only its tag. It gates `design-system-svelte`, whose manifest pins `@sentropic/graph: 0.3.0`: publishing svelte first would ship a dependency npm cannot resolve.
2. `design-system-tokens`, then `design-system-themes` — bump, tag `core-v<version>`, publish via the `core-v` run of `npm-publish.yml` (tokens first, then themes); only then move the pins in the packages that name them. `svelte-publish.yml` fails closed on any `@sentropic/*` pin that is not yet on npm (`scripts/verify-deps-published.mjs`), so svelte can only be tagged after this step is visible on the registry. The same gate covers `@sentropic/diagram-canvas`, which the svelte manifest pins exactly since DC-2a L4: see §Release order for the scene host below.
3. `design-system-theme-dsfr` and `-theme-canada` — bump after their base pins move; `-theme-quebec` and `-theme-latex` take the bootstrap path above instead, being first publishes.
4. `design-system-svelte`, `-react`, `-vue` — bump after step 2 is on npm (svelte also needs step 1); `design-system-angular` is already at 0.37.1 and needs only its tag.
5. `dataviz-core`, `-svelte`, `-react`, `-vue` — already at 0.5.0, tags pending; `dataviz-angular` is a first publish, bootstrap path.
6. `design-system-skills` (0.3.2, tag pending) and `design-system-codemirror` (bump then tag).

Each step is: bump that package only → tag → let its workflow publish → then move the pins that name it. That is the order the commit above was written to protect.

Publish by pushing `main`, then creating and pushing a tag:

```bash
git push origin main
git tag v0.7.0
git push origin v0.7.0
```

The workflow publishes in dependency order:

```bash
npm publish --workspace @sentropic/design-system-tokens --access public
npm publish --workspace @sentropic/design-system-themes --access public
npm publish --workspace @sentropic/design-system-svelte --access public
npm publish --workspace @sentropic/design-system-skills --access public
```

Publish the core packages (tokens, then themes) on their own line, without svelte, by pushing the `core-v<version>` tag. Both manifests must carry that exact version. The tag is handled by `npm-publish.yml` itself — the same workflow that is the npm trusted publisher declared for tokens and themes (§One-Time Npm Setup), so no second publishing workflow and no second OIDC identity is involved: on a `core-v<version>` tag its `release-guard` checks only the tokens and themes manifests, its `publish` job publishes tokens first, then themes (the svelte publish is skipped), and its `post-publish-check` waits until both are visible on npm:

```bash
git push origin main
git tag core-v0.12.0
git push origin core-v0.12.0
```

Conductor tag order for a core bump that svelte already pins (current state: tokens/themes `0.12.0`, svelte `0.37.0`):

1. Push `main`, then `git tag core-v0.12.0 && git push origin core-v0.12.0`. Wait for the `npm-publish.yml` run on `core-v0.12.0` to go green — its `post-publish-check` only passes once `npm view @sentropic/design-system-tokens@0.12.0` and `@sentropic/design-system-themes@0.12.0` both resolve.
2. Only then `git tag svelte-v0.37.0 && git push origin svelte-v0.37.0`. Its publish job runs `node scripts/verify-deps-published.mjs --workspace packages/components-svelte` after checkout and before `npm publish`, failing closed unless every pinned `@sentropic/*` version (themes `0.12.0`, rich-text `0.1.0`, graph `0.3.0`, theme-dsfr `0.2.2`, diagram-canvas `0.1.0`) is already on npm — so pushing the svelte tag before the core tag can never publish a broken dependency.

The same `npm-publish.yml` also keeps the `v<version>` lockstep path unchanged: on a `v<version>` tag it still requires tokens, themes and svelte to share that one version and publishes all three in dependency order; use `core-v<version>` whenever the core line moves ahead of the component lines.

Publish the graph family by pushing the `graph-v<version>` tag:

```bash
git push origin main
git tag graph-v0.3.0
git push origin graph-v0.3.0
```

Publish the dataviz family by pushing the `dataviz-v<version>` tag. The workflow publishes in dependency order — `core` first, then `svelte`, `react`, `vue`, `angular`:

```bash
git push origin main
git tag dataviz-v0.5.0
git push origin dataviz-v0.5.0
```

```bash
npm publish --workspace @sentropic/dataviz-core --access public
npm publish --workspace @sentropic/dataviz-svelte --access public
npm publish --workspace @sentropic/dataviz-react --access public
npm publish --workspace @sentropic/dataviz-vue --access public
npm publish --workspace @sentropic/dataviz-angular --access public
```

Publish the diagram-core package by pushing the `diagram-core-v<version>` tag (first, before elements):

```bash
git push origin main
git tag diagram-core-v0.1.0
git push origin diagram-core-v0.1.0
```

Publish the diagram-canvas package by pushing the `diagram-canvas-v<version>` tag, once `@sentropic/diagram-core` at the version its manifest pins is visible on npm (its `publish` job runs `node scripts/verify-deps-published.mjs --workspace packages/diagram-canvas` and fails closed otherwise):

```bash
git push origin main
git tag diagram-canvas-v0.1.0
git push origin diagram-canvas-v0.1.0
```

Publish the diagram-codecs package by pushing the `diagram-codecs-v<version>` tag, once `@sentropic/diagram-canvas` at the version its manifest pins is visible on npm (its `publish` job runs `node scripts/verify-deps-published.mjs --workspace packages/diagram-codecs` and fails closed otherwise):

```bash
git push origin main
git tag diagram-codecs-v0.1.0
git push origin diagram-codecs-v0.1.0
```

### Release order for the scene host (DC-2a)

`@sentropic/design-system-svelte` pins `@sentropic/diagram-canvas` exactly (the `DiagramSceneFigure` host), and `@sentropic/diagram-canvas` pins `@sentropic/diagram-core` exactly. Publication goes through CI only — no local `npm publish` — in this order, each tag pushed only after the previous run's `post-publish-check` is green:

1. `diagram-core-v<version>` — only if that version is not on npm yet.
2. `diagram-canvas-v<version>` — `diagram-canvas-publish.yml`; refuses while the pinned `diagram-core` version is absent from the registry.
3. `core-v<version>` — only if tokens/themes changed (DC-2a adds tokens, so the svelte pin moves with them); tokens first, then themes, via `npm-publish.yml`.
4. `svelte-v<version>` — `svelte-publish.yml`; its fail-closed step refuses while any pinned `@sentropic/*` version, `@sentropic/diagram-canvas` included, is absent from the registry. Pushing the svelte tag early therefore fails the run instead of shipping an unresolvable dependency.
5. `diagram-codecs-v<version>` — `diagram-codecs-publish.yml`; refuses while the pinned `@sentropic/diagram-canvas` version is absent from the registry (lot E2, wave 2; first publish bootstraps with the temporary token, then the OIDC validation patch follows).

Guards: `scripts/verify-deps-published.test.mjs` (both gates, their position before `npm publish`, and the exact pin on `diagram-canvas`) and `scripts/verify-workflow-invariants.test.mjs` (OIDC, declared bootstrap, tag-on-default-branch).

### `r7` on-link labels (Diagram Canvas 0.28.0)

`@sentropic/diagram-canvas@0.28.0` centres `r7` link labels on their own tracks
in the live figures and `renderSceneSvg` (`REQ-R7-33`). Every label stays
centred on its own path at every width: dense parallel routes spread into one
lane per label and the figure grows taller at phone widths when that is needed.
Canvas uses `@sentropic/diagram-core@0.16.0`. Workspace consumers pin canvas `0.28.0`.
When releasing, wait for `diagram-canvas-v0.28.0` to pass `post-publish-check`
before tagging `svelte-v0.71.0`, `elements-v0.19.0` or
`diagram-codecs-v0.8.0`. Tag `vue-v0.65.0-next.0` after Elements passes
`post-publish-check`. Dataviz Svelte `0.7.0` and Dataviz Vue `0.10.0-next.0`
pin these host versions. [Governance comparison](link-labels-on-line/)

### Complete container cards and depth contrast

Diagram core `0.15.0` extends `generic@2` with optional container kicker and
description attributes. Canvas `0.22.0` shares the measured folded and
unfolded headers across the live hosts and SVG export. Tokens and themes
`0.21.0` increase contrast between the two existing depth surfaces.
[Themed previews](container-complete-cards/)

Publish `diagram-core-v0.15.0` and `core-v0.21.0` for tokens and themes.
The [fold-click release order](#fold-click-perf-diagram-canvas-0230-svelte-0640-vue-0570-next0)
covers the canvas, live hosts, Elements and codecs on the combined release.

### ArchiMate element notation (Diagram Canvas 0.17.0, AN-L4)

`@sentropic/diagram-canvas@0.17.0` exposes headless measurement, SVG element
rendering and an accessible HTML table through `./diagram-render`. It uses
the `diagramArchimate` tokens from themes `0.20.0` with inline SVG colour
fallbacks. Exact workspace consumer pins move to canvas `0.17.0`.

The `diagram-canvas-v0.17.0` tag uses `diagram-canvas-publish.yml` and requires
`@sentropic/diagram-core@0.13.0` on the registry. Future tags for consumers
that pin canvas `0.17.0` follow the successful canvas `post-publish-check`.

### `r7` Category Tones & Configurable Palette (Diagram Canvas 0.16.0, Elements 0.11.0, Svelte 0.59.0, Vue 0.52.0-next.0)

Minor bumps for unified `r7` category coloring across cards, zones, and
legend swatches (`diagramTone` tokens in light & dark modes), view-level
configurable `palette`, and `diagramTone` CSS defaults in `renderSceneSvg`
coexisting with the fixed world-unit stroke rapport and narrow-restack paint:
`diagram-canvas` `0.16.0` (keeping `@sentropic/diagram-core@0.13.0`
unchanged), `design-system-elements` `0.11.0`,
`design-system-svelte` `0.59.0`, and `design-system-vue` `0.52.0-next.0` on the
`next` dist-tag, along with consumer pins in `diagram-codecs`,
`artifact-shell`, `dataviz-svelte`, `dataviz-vue`, and `apps/docs`
(`tokens`/`themes` stay `0.20.0`, `theme-devmtl` `0.1.0` pins aligned).
Preserves `v1` frozen semantics (`REQ-R7-28`) and byte-identical anatomy
contracts. Tag order after merge (each waiting for the previous
`post-publish-check` to clear):

1. `diagram-canvas-v0.16.0` (`diagram-canvas-publish.yml`, requires `@sentropic/diagram-core@0.13.0`)
2. `elements-v0.11.0` (`elements-publish.yml`), then `svelte-v0.59.0` (`svelte-publish.yml`) and `vue-v0.52.0-next.0` (`vue-publish.yml`, peers `@sentropic/design-system-elements@0.11.0`), and `diagram-codecs-v0.5.0` (`diagram-codecs-publish.yml`)

### Sequence diagrams and lifecycle state machines (Diagram Core 0.19.0, Diagram Canvas 0.30.0, Svelte 0.72.0, Elements 0.21.0, Vue 0.66.0-next.0, Dataviz Svelte 0.8.0, Dataviz Vue 0.11.0-next.0, Diagram Codecs 0.9.0)

The same lot carries `sequence@1` (Archify type 3): `diagram-core` `0.19.0`
declares lifelines, messages, activations and `alt`/`loop` frames,
`diagram-canvas` `0.29.0` adds `layoutSequence`, `sequenceGeometry`,
`renderSequenceSvg` and `renderSequenceTable`, and both hosts paint the
matrix through `DiagramSceneFigure`. Purely additive: `generic@1`, the frozen
`@1`/`@2` profiles and every r7 suite keep their bytes. Worked example:
[`docs/diagram-library/SEQUENCE.md`](diagram-library/SEQUENCE.md); Docs site
page: `apps/docs/src/routes/components/diagram-sequence`.

`@sentropic/diagram-core@0.19.0` adds the `state@1` profile and
`@sentropic/diagram-canvas@0.29.0` lays it out and paints it. `@sentropic/design-system-elements@0.20.0`
pins the new canvas and holds the Focus kit gzip budget at 336 KiB for both
families (the sequence matrix and the lifecycle layout together; the raw budget
is unchanged), so the publish order is the usual one:

1. `diagram-core-v0.19.0` (`diagram-core-publish.yml`)
2. `diagram-canvas-v0.29.0` (`diagram-canvas-publish.yml`, pins `@sentropic/diagram-core@0.19.0`)
3. `svelte-v0.72.0` (`svelte-publish.yml`, pins `@sentropic/diagram-canvas@0.29.0`), then `diagram-codecs-v0.9.0` (`diagram-codecs-publish.yml`, pins `@sentropic/diagram-canvas@0.29.0`) and `dataviz-svelte-v0.8.0` (`dataviz-publish.yml`, pins Svelte `0.72.0`)
4. `elements-v0.20.0` (`elements-publish.yml`, pins Svelte `0.72.0`), then `vue-v0.66.0-next.0`
   (`vue-publish.yml`, npm dist-tag `next`, peers `@sentropic/design-system-elements@0.20.0`),
   then `dataviz-vue-v0.11.0-next.0` (`dataviz-vue-publish.yml`, pins Vue `0.66.0-next.0`)

The published Svelte 0.68.0 pins `@sentropic/diagram-canvas@0.26.0`, which has no
lifecycle layout, and `origin/main` already claimed `0.71.0`, so the Svelte
host of `state@1` ships as `0.72.0`. Vue reaches the family in `0.66.0-next.0`.

A composite state is drawn as a titled frame and its `substate` children are
laid out inside it, as a nested machine of their own, below the header band and
inside the frame's padding; the frame grows to hold them.

### Live Focus dossier diagrams and evaluation provenance (Elements 0.18.0, Vue 0.62.0-next.0, Dataviz Vue 0.8.0-next.0)

The offline Focus kit and `dossier-mount` export embed the published
`DiagramSceneFigure` from `@sentropic/design-system-svelte@0.68.0` with
`@sentropic/design-system-review-core@0.2.1` and
`@sentropic/diagram-canvas@0.26.0`. Vue 0.62.0-next.0 pins Elements
0.18.0 as an exact optional peer. The Docs app and generated component index
follow the new Vue version. Dataviz Vue 0.8.0-next.0 pins Vue 0.62.0-next.0
and keeps its exact Dataviz Core 0.5.1 dependency. The
package build enforces 1,280 KiB raw and 320 KiB gzip for the HTML shell, JS
and CSS, excluding individual dossier content and SVG fallbacks. Elements
0.18.0 (from `0.17.0`) also ships evaluation provenance and the offline
examples. See
[Evaluation score provenance](eval-lineage.md).

After merge, wait for the `review-core-v0.2.1`, `diagram-canvas-v0.26.0`
and `svelte-v0.68.0` post-publish checks. Then publish in this order,
waiting for each post-publish check:

1. `elements-v0.18.0` (`elements-publish.yml`).
2. `vue-v0.62.0-next.0` (`vue-publish.yml`, npm dist-tag `next`).
3. `dataviz-vue-v0.8.0-next.0` (`dataviz-publish.yml`, npm dist-tag `next`).

### Two-line package footers (Diagram Canvas 0.28.0, Svelte 0.71.0, Vue 0.65.0-next.0)

Publish `diagram-canvas-v0.28.0` and then `svelte-v0.71.0`, waiting for each post-publish check. Confirm that Elements 0.18.0 is available before publishing `vue-v0.65.0-next.0`, whose exact Elements peer is 0.18.0. After the Vue post-publish check passes, publish `dataviz-vue-v0.9.0-next.0`.

### Elements 0.12.0 (workflow family guard)

Minor bump of `@sentropic/design-system-elements` (`0.11.0` -> `0.12.0`,
after the category-tone lot, tag `elements-v0.12.0`)
shipping the workflow family guard: a `process@1` (or untyped `flowchart`
rendered as workflow) scene whose node labels or kinds denote components is
refused with a message naming the architecture profile to use (`generic@2` +
`diagram-presentation@2` with r7 component cards and named call arrows). The
deterministic French and English vocabulary (with plurals including `bases
de donnees`, `files`, `queues`, `caches`, `journals`; empty `name` falls back
to `label`) and the explicit threshold (strict majority of node labels match,
or any relation label is a call verb) are tested, and existing workflow
fixtures stay accepted. Consumes `@sentropic/diagram-canvas@0.16.0`.
Aligns `@sentropic/design-system-vue`'s optional peer pin
(`@sentropic/design-system-elements@0.12.0`), `packages/elements/README.md`,
and `package-lock.json`. Tag order after merge (each waiting for the
previous `post-publish-check` to clear):

1. `elements-v0.12.0` (`elements-publish.yml`)
### Svelte 0.56.0 & Vue 0.50.0-next.0 (portfolio pane: AgentRow and ScopePanel)

Minor bumps of `@sentropic/design-system-svelte` (`0.55.0` → `0.56.0`, tag
`svelte-v0.56.0`) and `@sentropic/design-system-vue` (`0.48.0-next.0` →
`0.50.0-next.0` on the `next` dist-tag, tag `vue-v0.50.0-next.0`) adding the
portfolio pane pair in parity: `AgentRow` (compact one-line agent row — status
dot, declared role defaulting to `agent`, ellipsed name, folded-children
counter, bubbled `Bloquante`/`Attendue` decision badge via
`mostSevereDecision`, pin marker, chevron separate from the name button) and
`ScopePanel` (bottom Décisions/Tracking tabs filtered by the selected
portfolio/workspace/agent scope, CONTROLLED scope and tab props, empty
distinct from `Indisponible`, direct answer or full dossier per decision),
plus the contract amendment (Svelte/Vue parity): `AgentRow` third opt-in
action `Ouvrir la conversation`, `ScopePanel` rows-per-tab input with
`answer`/`open-dossier` intents and post-answer focus (same scope list, next
pending decision or the `Décisions` heading), and `Drawer` `contained` mode
bounding panel and backdrop inside a positioned parent (default unchanged,
`REQ-R7-28`).
Aligns the `artifact-shell`, `dataviz-svelte`, `dataviz-vue`, and docs pins,
`package-lock.json`, `component-index`, docs pages, and `CHANGELOG.md`. Tag
order after merge (each waiting for the previous `post-publish-check` to turn
green):

1. `svelte-v0.56.0` (`svelte-publish.yml`)
2. `vue-v0.50.0-next.0` (`vue-publish.yml`)

### process@1 stage lanes + dataflow@1 (Diagram Core 0.11.0, Diagram Canvas 0.13.0, Svelte 0.54.0, Vue 0.48.0-next.0, Elements 0.9.0)

Minor bumps for `process@1` stage lanes keeping the merged `origin/main`
`dataflow@1` profile, each the next minor above `origin/main` (no version
reuse, slot PR 366): `diagram-core` `0.11.0` (optional `category` key on
`process@1` steps, plus the merged `origin/main` `dataflow@1` profile),
`diagram-canvas` `0.13.0` (one horizontal band per stage, steps ranked inside
their lane, centred cards with step number and category tint, thin `2.5px`
`r7` arrows with pill labels, role legend with one colour per role from the
ordered category slots, synthetic 6-step and 14-step fixtures across 5 stages,
plus the merged `dataflow@1` shapes, flow layout and `renderDataFlowTable`;
pins `@sentropic/diagram-core@0.11.0`), `design-system-svelte` `0.54.0` and
`design-system-vue` `0.48.0-next.0` on the `next` dist-tag (stage lanes, pill
labels, thin process edges, role legend, plus `dataflow@1` 1:1 flow scenes and
lineage table; pin `@sentropic/diagram-canvas@0.13.0`),
`design-system-elements` `0.9.0` (merge `origin/main` `dataflow@1` Focus
support and pin `@sentropic/diagram-canvas@0.13.0`). Preserves `v1`
frozen semantics (`REQ-R7-28`). Before/after captures:
`docs/dataflow-l4d/` `before`/`after` at 390 and 1280 px. (The
`docs/process-stage-lanes/` captures of the never-validated `process@1`
swimlane model were removed when the model was unpublished on the owner's
request, 21/12.)
Publish set (tagged) versus pin-only alignment (no tag — a package whose pins
change is either bumped or listed here): tagged are `diagram-core`,
`diagram-canvas`, `design-system-svelte`, `design-system-vue`, and
`design-system-elements`; pin-only (not published in this train) are
`@sentropic/diagram-canvas@0.13.0` in `diagram-codecs`,
`@sentropic/design-system-vue@0.48.0-next.0` in `dataviz-vue`,
`@sentropic/design-system-svelte@0.54.0` in `artifact-shell`, dataviz-svelte
and `apps/docs` (plus `@sentropic/design-system-vue@0.48.0-next.0` in
`apps/docs`). Tag order after merge (each waiting for the previous
`post-publish-check` to turn green):

1. `diagram-core-v0.11.0` (`diagram-core-publish.yml`)
2. `diagram-canvas-v0.13.0` (`diagram-canvas-publish.yml`, pins `@sentropic/diagram-core@0.11.0`)
3. `svelte-v0.54.0` (`svelte-publish.yml`) and `vue-v0.48.0-next.0` (`vue-publish.yml`, pins `@sentropic/diagram-canvas@0.13.0`)
4. `elements-v0.9.0` (`elements-publish.yml`, pins `@sentropic/diagram-canvas@0.13.0`)
### ArchiMate Layer & Geometry Tokens (`AN-L3`)

Minor bumps for adding `diagramArchimate` world-unit geometry and ArchiMate 3.2
light/dark layer colour tokens adapted at the margin to theme polarity/surfaces
while preserving `diagramScene.linkEmphasisStrokeWidth: "5px"` and `v1` frozen
anatomy (`REQ-R7-28`): `tokens` `0.20.0`, `themes` `0.20.0` (`theme-devmtl` `0.1.0`
pins and `devmtl.css` aligned), `design-system-svelte` `0.52.0`, and
`design-system-vue` `0.46.0-next.0` on the `next` dist-tag (`artifact-shell`,
`dataviz-svelte`, `dataviz-vue`, and `apps/docs` pins aligned). Tag order after
merge (each waiting for the previous `post-publish-check` to turn green):

1. `core-v0.20.0` (`npm-publish.yml`: `@sentropic/design-system-tokens` then `@sentropic/design-system-themes`)
2. `svelte-v0.52.0` (`svelte-publish.yml`) and `vue-v0.46.0-next.0` (`vue-publish.yml`)

### Diagram Core 0.9.0 (ArchiMate AN-L1)

Minor bump of `@sentropic/diagram-core` (`0.8.0` → `0.9.0`, tag
`diagram-core-v0.9.0`), aligning `@sentropic/diagram-canvas`'s exact
`@sentropic/diagram-core@0.9.0` pin: publishes `diagram-notation@2`
(`DIAGRAM_NOTATION_V2_PIN`, preserving `diagram-notation@1` and `archimate@2`
digests unchanged), adds `validateNotation`, `validateViewNotation`, and
`resolveNotation` with `archimate2Notation` (61 concepts + 12 relations), extends
`withFlowTypes` for single-profile `archimate@2`, and admits `notationAllowsHolds`
in `validateView` fold bindings (`REQ-R7-02`, `REQ-R7-28`). Tag order:
`diagram-core-v0.9.0` must publish before any downstream `diagram-canvas` tag
that carries the `@sentropic/diagram-core@0.9.0` pin.

### Elements 0.7.0 (`diagram-svg` static foldable diagrams)

Minor bump of `@sentropic/design-system-elements` (`0.6.0` → `0.7.0`, tag
`elements-v0.7.0`) adding the pure, DOM-free `./diagram-svg` subpath export
(`renderDossierDiagramSvg`) for static `<details>` foldable diagrams without
JavaScript (narrow `< 900 px` and wide standalone SVG variants byte-identical
to the live Focus reader across `generic@1`, `generic@2`, `process@1`,
`archimate@2`, and `erd@1`). Aligns `@sentropic/design-system-vue`'s optional
peer pin (`@sentropic/design-system-elements@0.7.0`),
`packages/elements/README.md`, `package-lock.json`, `component-index`, and
third-party notices. Tag after merge: `elements-v0.7.0`
(`elements-publish.yml`).

### Engram pivot M1 part 1 (fixture, placement, skill, notation, first paint)

Minor bumps shipping milestone 1 lots M1.1–M1.4b: `diagram-core` `0.12.0`
(synthetic accepted/refused ArchiMate fixture pair + raw-byte manifest as the
EG0 stand-in with packed fixture subpaths, `ds:diagram-placement/1` locks and
view-head manifest), `diagram-canvas` `0.14.0` (pins
`@sentropic/diagram-core@0.12.0`; ArchiMate notation slice, standard marks
without the diamond in the static renderer with token-reused strokes and hues
pinned in the specimen, `projectArchimateM1Scene`
first-paint helper), `design-system-skills` `0.4.0` (dependency-free
`./author-diagram` leaf + `design diagram` CLI; deviation: no diagram-core
dependency, respecting the layering guard and `skills-publish.yml`), and
`design-system-svelte` `0.55.0` (pins `@sentropic/diagram-canvas@0.14.0`;
`DiagramCardHeader` ArchiMate branch; demo kept route-local in docs
`components/diagram-scheduling`, no barrel change). Consumer pins
(`elements`, `components-vue`, `diagram-codecs`, `artifact-shell`,
`dataviz-svelte`, docs) and `package-lock.json` aligned. No tag in this lane.
Tag order after merge (each waiting for the previous `post-publish-check` to
turn green):

1. `diagram-core-v0.12.0` (`diagram-core-publish.yml`)
2. `diagram-canvas-v0.14.0` (`diagram-canvas-publish.yml`, pins `@sentropic/diagram-core@0.12.0`)
3. `skills-v0.4.0` (`skills-publish.yml`)
4. `svelte-v0.55.0` (`svelte-publish.yml`, pins `@sentropic/diagram-canvas@0.14.0`)

### EG0 fixture swap (Diagram Core 0.13.0)

Minor bump of `@sentropic/diagram-core` (`0.12.0` → `0.13.0`) swapping the
synthetic M1 stand-in under `fixtures/archimate-m1/` for the real Engram EG0
corpus (`engram:archimate-m1-corpus/1`, digest
`df455dd3b51e44990b2d899a400a4d974474a7f2e09e364130af801d3287b251`),
mirrored byte for byte from `rhanka/engram` commit
`708ed51e88769f6423492cc3e36f5949e4e98ca1`. The M1.1 loader reads past the
corpus schema 2.0 major (preserved for inspection; this build writes 1.1).
Align `@sentropic/diagram-canvas` and `apps/docs` pins on
`@sentropic/diagram-core@0.13.0` and `package-lock.json`. Tag order after
merge (each waiting for the previous `post-publish-check` to turn green):

1. `diagram-core-v0.13.0` (`diagram-core-publish.yml`)

### ArchiMate connector registry (Diagram Core 0.16.0, Diagram Canvas 0.24.0)

Lot AN-L2 adds the closed ArchiMate marker vocabulary and optional source
marker to `@sentropic/diagram-core`. The package exports the canonical
`schemas/diagram-view-schema-5.json` with link style defaults and relation
presentation overrides, plus its SHA-256 digest alongside the earlier exact
pins. Canvas `0.24.0` and the docs workspace pin Core `0.16.0`. Exact workspace
consumer pins move to Canvas `0.24.0`.

1. `diagram-core-v0.16.0` (`diagram-core-publish.yml`)
2. `diagram-canvas-v0.24.0` (`diagram-canvas-publish.yml`, after Core `0.16.0` is published), from the ArchiMate merge commit.

### Narrow restack + fixed stroke ratio (Diagram Canvas 0.15.0, Elements 0.10.0, Svelte 0.57.0, Vue 0.51.0-next.0)

Minor bumps shipping the narrow phone restack (F1/F2), the western detour
bound (F3, `xmin >= -2` below the phone width), the fixed r7 stroke rapport
(`3.5/2` resting, `5/2` emphasis, world-unit shafts/heads, paint-zoom heads,
readable floor with horizontal scroll), and the full-width dossier page
(prose-only `~72ch` measure). `diagram-canvas` `0.14.0` → `0.15.0`,
`elements` `0.9.0` → `0.10.0`, `svelte` `0.56.0` → `0.57.0`, `vue`
`0.50.0-next.0` → `0.51.0-next.0` (cascade only, pins
`@sentropic/diagram-canvas@0.15.0`). Align `artifact-shell`,
`dataviz-svelte`, `dataviz-vue`, `diagram-codecs`, `apps/docs`,
`package-lock.json`, and component-index artifacts. Tag order after merge
(each waiting for the previous `post-publish-check` to turn green):

1. `diagram-canvas-v0.15.0` (`diagram-canvas-publish.yml`, pins `@sentropic/diagram-core@0.13.0`)
2. `elements-v0.10.0` (`elements-publish.yml`, pins `@sentropic/diagram-canvas@0.15.0`)
3. `svelte-v0.57.0` (`svelte-publish.yml`, pins `@sentropic/diagram-canvas@0.15.0`)
4. `vue-v0.51.0-next.0` (`vue-publish.yml`, pins `@sentropic/diagram-canvas@0.15.0` and `@sentropic/design-system-elements@0.10.0`)

### ERD card quality (Diagram Canvas 0.28.0, Svelte 0.71.0, Vue 0.65.0-next.0)

Minor bump of `@sentropic/diagram-canvas` (`0.27.0` → `0.28.0`) shipping the erd@1 card quality lot, with the host cascade `@sentropic/design-system-svelte` (`0.70.0` → `0.71.0`) and `@sentropic/design-system-vue` (`0.64.0-next.0` → `0.65.0-next.0`, npm dist-tag `next`). Square table cards with a left accent border, no empty key gutter, orthogonal self-reference loops, and a 12 CSS px floor on ERD relation labels under `fitToWindow` shared by the Svelte and Vue figures. Exact consumer pins (`apps/docs`, `artifact-shell`, `dataviz-svelte`, `dataviz-vue`, `diagram-codecs`, `elements`) and the lockfile follow `0.28.0` / `0.71.0` / `0.65.0-next.0`; the diagram-canvas release guard tracks this train. Tag order after merge (each waiting for the previous `post-publish-check` to turn green):

1. `diagram-canvas-v0.28.0` (`diagram-canvas-publish.yml`)
2. `svelte-v0.71.0` (`svelte-publish.yml`, pins `@sentropic/diagram-canvas@0.28.0`)
3. `vue-v0.65.0-next.0` (`vue-publish.yml`, npm dist-tag `next`, pins `@sentropic/diagram-canvas@0.28.0`)

### Site marketing primitives (Themes and Tokens 0.22.0, Svelte 0.71.0, Vue 0.65.0-next.0)

The public website rebuilds with DS components only, with no site CSS, while keeping its current header and hero look (owner decision 2026-11-06): Svelte first. `@sentropic/design-system-themes` and `@sentropic/design-system-tokens` add the Forge semantic gradients and the Hero, Section and Badge component tokens. `@sentropic/design-system-svelte` adds the `Hero` and `Section` primitives, the Badge gradient icon chip, the site icon names, and the AppShell SiteConfig `headerBackground` and `mobileMenu` keys. Hero and Section are recorded as Svelte source of truth in the parity and contract baselines; the Badge site variant, the Icon site names and the AppShell SiteConfig keys are Svelte-only follow-ups recorded in the component-index README ("Svelte only, Vue follows").

After merge, tag in this order (each waiting for the previous `post-publish-check` to turn green):

1. `core-v0.22.0` (`npm-publish.yml` publishes tokens, then themes)
2. `svelte-v0.71.0` (`svelte-publish.yml`, waits until themes 0.22.0 is on npm)
3. `vue-v0.65.0-next.0` (`vue-publish.yml`, npm dist-tag `next`; moves only its themes pin to 0.22.0, two minors past the portrait number)

### Two-card portrait diagrams (Canvas 0.26.0, Svelte 0.68.0, Vue 0.62.0-next.0)

The live diagram figures select the portrait target at figure widths up to 480 CSS px unless the caller supplies `targetWidth`. Automatic levels place two adjacent cards per row when they fit at the readability floor. The portrait camera fits by width and scrolls tall scenes inside the figure. Card fields wrap in full. The existing wide 16:9 layout and staged composition rules retain their geometry.

After merge, confirm `diagram-core-v0.16.0` is published before tagging `diagram-canvas-v0.26.0`. Release `svelte-v0.68.0` after Canvas 0.26.0 is published, then follow the [Focus release order](#live-focus-dossier-diagrams-and-evaluation-provenance-elements-0150-vue-0620-next0-dataviz-vue-080-next0) for `vue-v0.62.0-next.0` and its Elements peer. Both hosts pin Canvas 0.26.0. Workspace consumer pins and the lockfile are aligned.

### Dossier diagram preset (Svelte 0.71.0)

Minor bump of `@sentropic/design-system-svelte` (`0.69.0` → `0.70.0`) shipping
the « dossier » preset: `dossierDiagramPreset` (fit-to-window, right
link-style legend, default depth parity) spread onto `DiagramSceneFigure`, and
`dossierLayoutComposition`, the recommended `ds-layout-hints@2` composition
words (`aspect: "free"` until `fix/aspect-reserve-gutters` (PR #409) moves the 16:9
reserve into the outer gutters; `fanIn`/`fanOut` separate; the `legend` word
undeclared so it lowers to `"host"`). New scoped test
`DiagramSceneFigure.dossierPreset.test.ts` and the English option reference
`docs/diagram-dossier-preset.md`. Exact consumer pins (`apps/docs`,
`elements`, `artifact-shell`, `dataviz-svelte`), the lockfile, the
component-index artifacts and the svelte version guards (frame-layer browser
suite, Elements `dossier-review` and browser suite, Vue `MenuCascade`) follow
`0.71.0`; the diagram-canvas release guard now tracks this train. Tag order
after merge: `svelte-v0.71.0` (`svelte-publish.yml`),
after the `svelte-v0.69.0` post-publish checks; no other package changes.

### Aspect reserve in stage-columns gutters (Diagram Core 0.18.0, Diagram Canvas 0.28.0)

The `16:9` σ reserve is spent in the gutters between stage columns — real space that moves the columns apart — and, for a lone stage column with no boundary, in the scene margin (half the share each side). The reserve never widens a column, so zone boxes stay at content plus inset on every variant. When the target aspect cannot be reached within the cap, the reserve is dropped entirely and the scene keeps its natural size (`aspect-unreached` still reports the miss). A cell spanning several stage columns defaults to `center`, and on fresh v2 scenes a zone header wider than its content wraps instead of widening the column; r7-migrated scenes keep their source-anchored measures. Core `0.16.0` → `0.18.0` documents the `LayoutCell` placement contract in `layout-hints-v2`. Canvas `0.26.0` → `0.28.0` carries the layout change and pins Core `0.18.0`. PR 393 landed Canvas 0.27.0 on `main` first, so this lot takes the next free minors.

After merge, confirm `diagram-core-v0.18.0` is published before tagging `diagram-canvas-v0.28.0`. The hosts and the docs workspace keep their versions and re-pin Canvas 0.28.0. Workspace consumer pins and the lockfile are aligned.

### Live-host stroke ratio (Svelte 0.60.0, Vue 0.53.0-next.0)

Minor bumps extending the owner `r7` rule (« rapport fixe + défilement ») to the live Svelte and Vue diagram hosts: `r7` shafts, leaders and legend swatches paint in world units (no `non-scaling-stroke` on `r7` paint), keeping the `3.5/2` resting and `5/2` emphasis ratios across zoom/fit states, collapsed and expanded groups; heads resolve at the paint zoom through the shared `resolveSceneAtPaintZoom` helper; the `0.30` readability floor holds native scale with scroll instead of shrinking further. `v1` / flow / process paths keep their current paint (`REQ-R7-28`). `svelte` `0.59.0` → `0.60.0`, `vue` `0.52.0-next.0` → `0.53.0-next.0` (pins `@sentropic/diagram-canvas@0.16.0` and `@sentropic/design-system-elements@0.12.0` after the family-guard lot; no `diagram-canvas` change, slot `0.17.0` not consumed). Align `artifact-shell`, `dataviz-svelte`, `dataviz-vue`, `apps/docs`, `package-lock.json`. Tag order after merge (each waiting for the previous `post-publish-check` to turn green):

1. `svelte-v0.60.0` (`svelte-publish.yml`, pins `@sentropic/diagram-canvas@0.16.0`)
2. `vue-v0.53.0-next.0` (`vue-publish.yml`, pins `@sentropic/diagram-canvas@0.16.0` and `@sentropic/design-system-elements@0.12.0`)

### Review-core 0.2.1 (agent script-asset export)

Patch bump of `@sentropic/design-system-review-core` (`0.2.0` → `0.2.1`):
the `./agent` subpath is a script asset, not an ESM import — it resolves
through the `default` condition (no `import` condition) to the self-contained
IIFE `dist/agent.js` (global `StReviewAgent`, no network requests of its
own), with `./agent.js` as the same asset path; `types` still describes the
global shape. The README documents the loading contract: serve the file from
the content origin with `<script defer src>` (response CSP nonce), never
`import` it — loading IS the single start signal. Tag order after merge
(waiting for the `post-publish-check` to turn green):

1. `review-core-v0.2.1` (`review-core-publish.yml`)

### Review-core 0.2.2 (deferred agent self-start)

Patch bump of `@sentropic/design-system-review-core` (`0.2.1` → `0.2.2`):
the agent bundle (`dist/agent.js`, inline-safe bytes with no `<script`,
`</script` or `<!--` sequence) is inlined in `<head>`, where the review root
does not exist yet and `document.readyState` is still `"loading"` — so the
self-start defers to `DOMContentLoaded` (`{ once: true }`) in that state and
starts immediately once the document is `interactive` or `complete`, never
twice. `frame-agent` never auto-started and is unchanged. No consumer pin
moves in this commit: `svelte` and `elements` keep their exact
`@sentropic/design-system-review-core@0.2.1` pin (already published) and move
it onto `0.2.2` in their own bumps. Tag order after merge (waiting for the
`post-publish-check` to turn green):

1. `review-core-v0.2.2` (`review-core-publish.yml`)

### Combobox selection callbacks (Svelte 0.61.0, Vue 0.54.0-next.0)

Minor bumps fixing the two tracked consumer defects: Svelte
`ComboboxProps` omits `onselect` from the inherited input attributes (the
single-string `onselect` handler type-checks again) and `selectOption`
notifies `onselect`/`onchange` with the full option before overwriting the
input (server-search consumers keep the selection); Vue mirrors the ordering
fix only (`select`/`change` carry the option as second emit argument — no
typing defect there, Vue uses emits). `svelte` `0.60.0` → `0.61.0` (pins
exact `@sentropic/design-system-review-core@0.2.1`), `vue` `0.53.0-next.0` →
`0.54.0-next.0`. Align `artifact-shell`, `dataviz-svelte`, `dataviz-vue`,
`apps/docs`, `package-lock.json`, and component-index artifacts. Tag order
after merge (each waiting for the previous `post-publish-check` to turn
green):

1. `review-core-v0.2.1` (`review-core-publish.yml`)
2. `svelte-v0.61.0` (`svelte-publish.yml`, refuses while the exact pinned
   core `0.2.1` is absent from the registry)
3. `vue-v0.54.0-next.0` (`vue-publish.yml`)

### Fold click perf (Diagram Canvas 0.25.0, Svelte 0.67.0, Vue 0.60.0-next.0)

Minor bumps for fold/unfold and preset-click latency on live diagrams.
`diagram-canvas` `0.24.0` → `0.25.0`: the outer gutter loop of
`layoutMeasured` runs at most 4 south-U-only passes once gutter widening has
converged. Label detours prune impossible candidates in the original order.
Conflict repair reuses route searches with identical inputs. `svelte`
`0.66.0` → `0.67.0` and `vue` `0.59.0-next.0` → `0.60.0-next.0` (pins
`@sentropic/diagram-canvas@0.25.0`): `DiagramSceneFigure` runs fold layouts
on a browser worker. It shares a bounded cache between clicks and idle
precomputation of one-click states and optional `foldPresets`. The cache evicts
the least recently used layout. The Svelte and standard Vue hosts reuse the
first orientation seed on revisits so the previous frame fit is restored.
The numbered Vue host still keys v1 layouts by the incoming orientation.
Idle text measurement yields to the host between batches.
Align `apps/docs`, `artifact-shell`, `dataviz-svelte`, `dataviz-vue`,
`diagram-codecs` and `elements` (pin only, no version bump),
`package-lock.json`, and component-index artifacts. Tag order after merge
(each waiting for the previous `post-publish-check` to turn green):

1. `diagram-canvas-v0.25.0` (`diagram-canvas-publish.yml`, after Core `0.16.0` is published)
2. `elements-v0.13.0` and `diagram-codecs-v0.6.0` at their existing versions, both pinned to Canvas `0.25.0`.
3. `svelte-v0.67.0` (`svelte-publish.yml`, pins `@sentropic/diagram-canvas@0.25.0`)
4. `vue-v0.60.0-next.0` (`vue-publish.yml`, pins `@sentropic/diagram-canvas@0.25.0` and `@sentropic/design-system-elements@0.13.0`)

If still unpublished, tag `dataviz-svelte-v0.6.0` after Svelte `0.67.0` and
`dataviz-vue-v0.7.0-next.0` after Vue `0.60.0-next.0` using this release’s pins.

### Decision timelines (Svelte 0.66.0, Vue 0.59.0-next.0)

Release `StatusMatrixTimeline` and `SwimlaneTimeline` in the Svelte and Vue
packages. Vue includes both components in `styles.css` and exposes their styles
separately under `@sentropic/design-system-vue/timelines.css`. To release
from the Decision timelines merge commit,
verify that the exact runtime dependencies are on npm,
including Diagram Canvas `0.24.0` (pinned to Diagram Core `0.16.0`),
Elements `0.13.0`, themes `0.21.0` and Dataviz Core `0.5.1`.
Wait for each component release's post-publish check before tagging its adapter.

| Component release | Dependent adapter release |
| --- | --- |
| `svelte-v0.66.0` (`latest`) | `dataviz-svelte-v0.6.0` (`latest`) |
| `vue-v0.59.0-next.0` (`next`) | `dataviz-vue-v0.7.0-next.0` (`next`) |

Use the independent Dataviz tags for these adapter updates. The private
artifact shell (`0.2.0`), docs (`0.11.0`) and component index (`0.3.0`) need
no npm tags.

### Review-core 0.2.0 (Pages pinned-comments bridge PR 1)

Minor bump of `@sentropic/design-system-review-core` (`0.1.2` → `0.2.0`)
carrying the bridge PR 1 lot: the browser agent as a separately loadable
asset (`./agent`, `dist/agent.js`, 22,630 bytes / 7,334 bytes gzip,
self-contained, no network requests), the typed parent port controller, the
shared DOM resolver and validators, and the message limits and rate budget
from the design. The parent-side edition guard, the codec-aligned stable-id
validation, and the explicitly stated residual deception risk (any script in
the child realm can forge geometry and picks; the parent trusts anchors and
rects for pin placement only, never content; human composer confirmation
stays the only integrity barrier) are part of this lot. Tag order after
merge (waiting for the `post-publish-check` to turn green):

1. `review-core-v0.2.0` (`review-core-publish.yml`)

PR 2 (`svelte`, pinning exact core `0.2.0`) tags only once `0.2.0` is
visible on npm. Do not move a published tag unless the npm publish failed
before creating any package version.

### Svelte 0.58.0 (Pages pinned-comments bridge PR 2)

Minor bump of `@sentropic/design-system-svelte` (`0.56.0` → `0.58.0`,
reserving `0.57.0` for the narrow+stroke lot) with an exact
`@sentropic/design-system-review-core@0.2.0` dependency, carrying the
bridge PR 2 lot: the virtual `anchorSource` frame source for `CommentLayer`
(mutually exclusive with the DOM root), block-level element anchors only
(legacy text/region anchors stay list-only), and a read-only picking guard
(`canComment`, default `true`). The frame path uses numeric SVG geometry
attributes (`x`, `y`, `width`, `height`) plus external static classes only —
no `style` attribute, runtime `<style>` tag, or CSSOM mutation anywhere in
the layer, composer, panel, or authorship subtree — so pins render under a
parent CSP of `script-src 'self'; style-src 'self'` with no `unsafe-inline`
(CSP3 governs `style-src-attr`/`style-src-elem` CSS text only, not SVG
geometry attributes; external `shell.css` classes stay allowed by `'self'`).
Actor colours move to a finite 8-tone external palette and floating
popover/trigger/composer dialogs move to shell flow (visible behaviour
change, no inline positioning). The existing root/slot entry points and
their tests are unchanged. Aligns the `artifact-shell`, `dataviz-svelte`,
and `apps/docs` pins, `package-lock.json`, and `component-index` artifacts.
Tag order after merge (each waiting for the previous `post-publish-check`
to turn green, after `svelte-v0.57.0` of the narrow+stroke lot is published):

1. `review-core-v0.2.0` (`review-core-publish.yml`)
2. `svelte-v0.58.0` (`svelte-publish.yml`, refuses while the exact pinned
   core `0.2.0` is absent from the registry)

### Elements 0.6.0 (Archify lot 2, L2a–L2b)

Minor bump of `@sentropic/design-system-elements` (`0.5.0` → `0.6.0`, tag
`elements-v0.6.0`, requiring `@sentropic/diagram-canvas@0.11.0`, itself built on
`@sentropic/diagram-core@0.8.0`) shipping Archify lot 2 (`L2a` `erd@1` +
`erDiagram` + `renderErdTable` fallback, and `L2b` `generic@2` / `archimate@2` +
opt-in `diagram-presentation@2` & `ds-layout-hints@2` while keeping `generic@1`
local and unchanged). Aligns `@sentropic/design-system-vue`'s optional peer pin
(`@sentropic/design-system-elements@0.6.0`), `packages/elements/README.md`,
`package-lock.json`, `component-index`, and third-party notices. Tag order after
merge (each waiting for the previous `post-publish-check` to clear):

1. `diagram-core-v0.8.0` (`diagram-core-publish.yml`)
2. `diagram-canvas-v0.11.0` (`diagram-canvas-publish.yml`, pins `@sentropic/diagram-core@0.8.0` and `@sentropic/design-system-tokens@0.19.0`)
3. `elements-v0.6.0` (`elements-publish.yml`, pins `@sentropic/diagram-canvas@0.11.0`)

### Diagram `dataflow@1` (Archify lot 4, L4d)

Minor bumps shipping the `dataflow@1` profile with document and store
shapes: `diagram-core` `0.10.0` (new profile + `diagram-notation@1` block,
`DIAGRAM_NOTATION_PIN` unchanged), `diagram-canvas` `0.12.0` (flow layout
dispatch, cylinder / folded-corner / parallelogram shapes,
`renderDataFlowTable`, `r7` arrows with auto legend), `elements` `0.8.0`
(Focus inline-scene allowlist, 640 px flow layout, lineage table, carrying
the `renderDossierDiagramSvg` export from `0.7.0`),
`design-system-svelte` `0.53.0`, and `design-system-vue`
`0.47.0-next.0` on the `next` dist-tag (1:1 flow scenes in both hosts,
optional `elements@0.8.0` peer pin aligned). Aligns workspace pins
(`artifact-shell`, `dataviz-svelte`, `dataviz-vue`, `diagram-codecs`,
`apps/docs`), `package-lock.json`, `packages/elements/README.md`, and
`component-index` artifacts. Preserves `v1` frozen semantics (`REQ-R7-28`)
and `process@1` bytes. Tag order after merge (each waiting for the previous
`post-publish-check` to clear):

1. `diagram-core-v0.10.0` (`diagram-core-publish.yml`)
2. `diagram-canvas-v0.12.0` (`diagram-canvas-publish.yml`, pins `@sentropic/diagram-core@0.10.0`)
3. `svelte-v0.53.0` (`svelte-publish.yml`, pins `@sentropic/diagram-canvas@0.12.0`)
4. `elements-v0.8.0` (`elements-publish.yml`, pins `@sentropic/diagram-canvas@0.12.0`)

### Diagram Core 0.8.0 (engram findings)

Minor bump of `@sentropic/diagram-core` (`0.7.0` → `0.8.0`, tag
`diagram-core-v0.8.0`), aligning `@sentropic/diagram-canvas`'s exact
`@sentropic/diagram-core@0.8.0` pin: makes `foldable` declarable on abstract
entity types and inherited by concrete subtypes and document refinements (with
profile and view validation diagnostics), returns structured diagnostics instead
of `TypeError` for collections of `struct`, and memoises `digestProfile` in
`createTypeResolver` with identity/shape and revision invalidation. Preserves
`v1` frozen semantics (`REQ-R7-28`) and existing profiles unchanged. Tag order:
`diagram-core-v0.8.0` must publish before any downstream `diagram-canvas` tag
that carries the `@sentropic/diagram-core@0.8.0` pin.

### DE-3 Milestone 3 (`REQ-R7-34`, `DE3-L6`)

Minor bumps for removing unjustified vertical gaps on `r7` (`DE3-L6a1` `V-S1`/
`V-S6`/`V-S8`, `DE3-L6a2` `V-S3`/`V-S4`, `DE3-L6b` `V-S2` `T-30`, and `DE3-L6c`
hardening + vertical-economy gates): `tokens` `0.19.0`, `themes` `0.19.0`
(`theme-devmtl` `0.1.0` pins aligned), `diagram-canvas` `0.11.0` (with
`@sentropic/diagram-core@0.7.0` unchanged), `diagram-codecs` `0.4.0`,
`design-system-svelte` `0.51.0`, and `design-system-vue` `0.45.0-next.0` on the
`next` dist-tag (`elements@0.5.0` pin aligned to `@sentropic/diagram-canvas@0.11.0`).
Keeps `v1` frozen semantics and non-composed `DE-2` auto-pack byte-identical.
Tag order after merge (each waiting for the previous `post-publish-check` to
turn green):

1. `core-v0.19.0` (`npm-publish.yml`: `@sentropic/design-system-tokens` then `@sentropic/design-system-themes`)
2. `diagram-canvas-v0.11.0` (`diagram-canvas-publish.yml`)
3. `svelte-v0.51.0` (`svelte-publish.yml`) and `vue-v0.45.0-next.0` (`vue-publish.yml`)
4. `diagram-codecs-v0.4.0` (`diagram-codecs-publish.yml`, requires `@sentropic/diagram-canvas@0.11.0`)

### DE-3 Milestone 2 (`DE3-L1b`, `DE3-L2b`, `D-DE3-1`)

Minor bumps for compact `r7` legend anatomy and D2D M1 feedback (`DE3-L1b`),
trimmed weight-tiered clamped arrowheads, `r=16` rounded elbows, and `5 px`
emphasis links (`DE3-L2b`, owner decision `D-DE3-1`): `tokens` `0.18.0`,
`themes` `0.18.0` (`theme-devmtl` `0.1.0` pins aligned), `diagram-canvas`
`0.10.0` (with `@sentropic/diagram-core@0.7.0` unchanged), `diagram-codecs`
`0.3.0`, `design-system-svelte` `0.50.0`, and `design-system-vue`
`0.44.0-next.0` on the `next` dist-tag (`elements@0.5.0` pin aligned to
`@sentropic/diagram-canvas@0.10.0`). Keeps `v1` frozen semantics byte-identical.
Tag order after merge (each waiting for the previous `post-publish-check` to
turn green):

1. `core-v0.18.0` (`npm-publish.yml`: `@sentropic/design-system-tokens` then `@sentropic/design-system-themes`)
2. `diagram-canvas-v0.10.0` (`diagram-canvas-publish.yml`)
3. `svelte-v0.50.0` (`svelte-publish.yml`) and `vue-v0.44.0-next.0` (`vue-publish.yml`)
4. `diagram-codecs-v0.3.0` (`diagram-codecs-publish.yml`, requires `@sentropic/diagram-canvas@0.10.0`)

### Diagram Core 0.7.0 & Diagram Canvas 0.9.0 (`DE3-L7` centring & refused-diagnostic guard)

Minor bumps of `@sentropic/diagram-core` (`0.6.1` → `0.7.0`, tag
`diagram-core-v0.7.0`) and `@sentropic/diagram-canvas` (`0.8.0` → `0.9.0`, tag
`diagram-canvas-v0.9.0`, requiring published `@sentropic/diagram-core@0.7.0`):
centres inner boxes horizontally inside widened non-inheriting stacked zones and
nested sub-zones (`DE3-L7`), refuses `align: "stretch"` on card-bearing column
stacks at both `validateLayoutHintsV2` and layout, and guarantees every
`status: "refused"` `LayoutResult` carries at least one `Diagnostic`.
Tag order: `diagram-core-v0.7.0` must publish before `diagram-canvas-v0.9.0`,
and `diagram-canvas-v0.9.0` before downstream `elements`, `svelte`, `vue`, and
`diagram-codecs` pins (`0.9.0`).

### Svelte 0.49.0 (Survey lot S-3b: SurveyDefinition v2 questionnaire)

Minor release of `@sentropic/design-system-svelte` (`0.48.0` → `0.49.0`) publishing survey lot S-3b (PR #349) on top of `0.48.0`:

- S-3b (#349): `SurveyDefinition` v2 (`schemaVersion: 1 | 2`, `fromKeynoteQuestionnaire` v2 adapter), single multi-orientation questionnaire (`entry_scope`, `entry_depth`, `deep_themes` milestone, optional closing open feedback), per-question `contextual` orientation toggle on `SurveyQuestionCard`, dual-answer `both` mode, symmetric bipolar `LikertScale` with neutral midpoint and separated `nonSubstantive` (`"I don't know"`) option, `ai_effect` question type, and `aria-describedby` (`errorText` / `helperText`) wiring on `Textarea`.

The other runtime `@sentropic/*` pins in `packages/components-svelte/package.json` (`themes@0.17.0`, `graph@0.3.1`, `rich-text@0.1.1`, `theme-dsfr@0.2.2`, `review-core@0.1.0`) are already published on npm; wait for `@sentropic/diagram-canvas@0.8.0` (`diagram-canvas-v0.8.0`) to be visible on npm before tagging `svelte-v0.49.0` once this release commit is merged to `main`:

```bash
git push origin main
git tag svelte-v0.49.0
git push origin svelte-v0.49.0
```

### Diagram Canvas 0.8.0 (`@sentropic/diagram-canvas/focus-bridge`)

Minor bump of `@sentropic/diagram-canvas` (`0.7.0` → `0.8.0`, tag
`diagram-canvas-v0.8.0`, requiring published `@sentropic/diagram-core@0.6.1`)
adding the publishable, DOM-free, side-effect-free subpath export
`@sentropic/diagram-canvas/focus-bridge` (`validateSceneDocument`,
`layoutScene`, `renderProcessTable`, `shippedSceneRegistry`,
`shippedSceneBindings`, and scene types), switching
`@sentropic/design-system-elements` Focus dossier imports to that subpath, and
aligning the exact workspace `@sentropic/diagram-canvas` pins (`0.8.0`) in
`elements`, `components-svelte`, `components-vue`, and `diagram-codecs`.
Follows `diagram-canvas-v0.7.0` before downstream `elements`, `svelte`, `vue`,
and `diagram-codecs` tags.

### Svelte 0.48.0 (Survey kit S-1..S-4 for the keynote)

Minor release of `@sentropic/design-system-svelte` (`0.47.0` → `0.48.0`) publishing the Svelte-only keynote survey kit merged on `main` across lots S-1..S-4 (PRs #347, #348, #345, #346):

- S-1 (#347): `LikertScale`, `Radio`/`RadioGroup` and `Checkbox`/`CheckboxGroup` `card` variants, `exclusiveValues`, `minSelections`/`maxSelections`, and validation wiring.
- S-2 (#348): `SurveyQuestionCard`, `SurveyNav`, `SurveyPrivacyNotice`, `Stepper` (`compactMobile`), and `Input` (`aria-describedby`).
- S-3 (#345): `SurveyForm` and `survey-types` / `survey-storage` / `survey-flow` helpers.
- S-4 (#346): `SurveyResults` and `survey-results-model`, `BarChart` (`labelPlacement`, `labelFontSize`), and `GraphLegend` (`size`, `variant`).

All runtime `@sentropic/*` pins in `packages/components-svelte/package.json` (`themes@0.17.0`, `diagram-canvas@0.7.0`, `graph@0.3.1`, `rich-text@0.1.1`, `theme-dsfr@0.2.2`, `review-core@0.1.0`) are already published on npm, so `svelte-v0.48.0` can be tagged directly once this release commit is merged to `main`:

```bash
git push origin main
git tag svelte-v0.48.0
git push origin svelte-v0.48.0
```

### DE-3 Milestone 1 (`DE3-L1a`, `DE3-L2a`)

Minor bumps for changed `r7` token/link defaults and single-legend authority
(`tokens` `0.17.0`, `themes` `0.17.0`, `diagram-canvas` `0.7.0`, `diagram-codecs`
`0.2.0`, `design-system-elements` `0.5.0`, `design-system-svelte` `0.47.0`
coordinated above PR #350's `0.46.1` Stepper patch, and `design-system-vue`
`0.43.0-next.0` on the `next` dist-tag). Keep `v1` frozen semantics
(`edgeStroke` `#64748b`, `1.5 px` strokes, `v1` `<marker>` and draw.io)
byte-identical and `process@1` at `2.5 px` `edgeStroke`. Tag order after merge
(each waiting for the previous `post-publish-check` to turn green):

1. `core-v0.17.0` (`npm-publish.yml`: `@sentropic/design-system-tokens` then `@sentropic/design-system-themes`)
2. `diagram-canvas-v0.7.0` (`diagram-canvas-publish.yml`, requires `@sentropic/diagram-core@0.6.1`, already on npm)
3. `elements-v0.5.0` (`elements-publish.yml`, requires `@sentropic/diagram-canvas@0.7.0`; must precede `vue-v0.43.0-next.0` because `vue-publish.yml` checks `@sentropic/design-system-elements@0.5.0` via `verify-deps-published.mjs --runtime`)
4. `svelte-v0.47.0` (`svelte-publish.yml`, following `svelte-v0.46.1` from PR #350) and `vue-v0.43.0-next.0` (`vue-publish.yml`, requires `@sentropic/design-system-elements@0.5.0`, `@sentropic/design-system-themes@0.17.0`, and `@sentropic/diagram-canvas@0.7.0`)
5. `diagram-codecs-v0.2.0` (`diagram-codecs-publish.yml`, requires `@sentropic/diagram-canvas@0.7.0`)

### Svelte 0.46.1 (Stepper horizontal alignment fix)

Patch release of `@sentropic/design-system-svelte` (`0.46.0` → `0.46.1`) shipping PR #344 (`fix(stepper): centre connectors on bubbles and join the last step`), already tagged on `main` (`svelte-v0.46.1`, superseded by `0.47.0` in DE-3 Milestone 1 above). All runtime `@sentropic/*` pins in `packages/components-svelte/package.json` (`themes@0.16.1`, `diagram-canvas@0.6.0`, `graph@0.3.1`, `rich-text@0.1.1`, `theme-dsfr@0.2.2`, `review-core@0.1.0`) were already on npm:

```bash
git push origin main
git tag svelte-v0.46.1
git push origin svelte-v0.46.1
```

### Diagram Core 0.6.1, Diagram Canvas 0.6.0, Elements 0.4.0, Svelte 0.46.0, Vue 0.42.0-next.0 (Archify lot 1)

Release tag order for the `process@1` simple-box release train (L1a–L1e), already published on `main` (superseded for `diagram-canvas`, `elements`, `svelte`, `vue`, and `diagram-codecs` by DE-3 Milestone 1 above and PR #350 `svelte-v0.46.1`):

1. `diagram-core-v0.6.1` — `process@1` profile + `diagram-notation@1` minimal resolver (`notation-resolve.ts`) + validated `sentropic:process-flow` extension.
2. `diagram-canvas-v0.6.0` — `layout/process.ts` (DFS cycle-break, global step ranking, barycentre swimlanes, `P-R1` fit), `presentation/process.ts`, `renderSceneSvg` dispatch, and `validateSceneDocument` bridge; pins `@sentropic/diagram-core@0.6.1`.
3. `elements-v0.4.0` — L1d Focus `process@1` lowering (`relation:<from>.<to>` + `.2`/`.3` parallel) & `validateSceneDocument` bridge (`generic@1` kept local via `foldableGenericProfile`), `FOCUS_PROCESS_TARGET_WIDTH = 640`, accessible `renderProcessTable` fallback, and 390/820/1280 px Chromium checks; pins `@sentropic/diagram-canvas@0.6.0`.
4. `svelte-v0.46.0` — L1e `node.kind === "process"` rendering and `renderProcessTable` fallback in `DiagramSceneFigure.svelte`; pins `@sentropic/diagram-canvas@0.6.0`.
5. `vue-v0.42.0-next.0` (under `next`) — L1e `DiagramProcessNode.vue` + `DiagramSceneFallback.vue` (`process@1` parity across Classic and Vapor); pins `@sentropic/diagram-canvas@0.6.0` and optional BPMN peer `@sentropic/design-system-elements@0.4.0`.
6. `diagram-codecs-v0.1.2` — cascades the `@sentropic/diagram-canvas@0.6.0` pin.

```bash
git push origin main
git tag diagram-core-v0.6.1 && git push origin diagram-core-v0.6.1
git tag diagram-canvas-v0.6.0 && git push origin diagram-canvas-v0.6.0
git tag elements-v0.4.0 && git push origin elements-v0.4.0
git tag svelte-v0.46.0 && git push origin svelte-v0.46.0
git tag vue-v0.42.0-next.0 && git push origin vue-v0.42.0-next.0
git tag diagram-codecs-v0.1.2 && git push origin diagram-codecs-v0.1.2
```

The browser bundle for `elements@0.4.0` is served from the pinned CDN base:

```
https://cdn.jsdelivr.net/npm/@sentropic/design-system-elements@0.4.0/dist/browser/
```

### Elements 0.3.3

`0.3.3` ships the `0.3.2` package content, plus the Focus static kit sizing
fix (owner feedback 24/11, track 01M85JMWB3YWBM69DAKPMZ9KX8): every
`var(--st-semantic-*)` in the kit CSS now carries the design-system
light-theme literal as its fallback, Focus diagrams render at their natural
size and are never enlarged, and every diagram carries a `Tout voir`
toggle with the same behaviour and wording as the DiagramSceneFigure
`Tout voir` mode (whole scene with no scroll, `Plein écran` offered while
view-all stands, pinch zoom kept, Escape and `aria-pressed` throughout). The
elements browser suite measures a 5-box diagram at 390, 820 and 1280 px:
never wider than its natural width, large diagram fitting the column.
`0.3.2` was published on npm, so this is a normal patch release. Publish
Elements `0.3.3` before tagging `@sentropic/design-system-vue` `0.41.0-next.16`,
which carries its updated optional BPMN peer pin (`0.3.3`).

#### Vue `0.41.0-next.16` (peer pin only, no code change)

`@sentropic/design-system-vue` `0.41.0-next.16` carries the updated optional
BPMN peer pin (`@sentropic/design-system-elements@0.3.3`, with no code
change) as `0.41.0-next.16` (`vue-v0.41.0-next.16`, under `next`) once
`elements-v0.3.3` is visible on npm.

`@sentropic/design-system-review-core` was bumped to `0.1.2` in the `0.3.0`
release prep because DS-7 (#320) changed `packages/review-core/src/fixture-adapter.ts`
after `review-core-v0.1.1` was published. `@sentropic/design-system-elements`
keeps its exact runtime pin on published `@sentropic/design-system-review-core@0.1.1`,
so `elements-v0.3.3` can be tagged independently on the merged default-branch
commit.

On the merged default-branch commit, push the `elements-v0.3.3` tag. The
elements publish job grants `id-token: write` and uses npm 11 with the public
npm registry. Confirm the package's npm Trusted Publisher names
`rhanka/sent-tech-design-system` and `elements-publish.yml`.

```bash
git push origin main
git tag elements-v0.3.3
git push origin elements-v0.3.3
```

The browser bundle is served from the CDN base (exact version pinned, §7 — never a range, never `latest`):

```
https://cdn.jsdelivr.net/npm/@sentropic/design-system-elements@0.3.3/dist/browser/
```

Once jsDelivr visibly serves the pinned version, run the post-publish CDN check (also wired into each publish workflow's `post-publish-check` job):

```bash
node scripts/verify-jsdelivr-published.mjs --package @sentropic/design-system-elements --version 0.3.3
node scripts/verify-jsdelivr-published.mjs --package @sentropic/diagram-core --version 0.1.0
node scripts/verify-jsdelivr-published.mjs --package @sentropic/diagram-canvas --version 0.1.0
```

A mismatch is reported and never fixed by republishing the same version — npm versions are immutable, so the correction is a new patch version.

Follow-up, promptly after the owner's trusted-publisher declaration (npm marks a newly declared trusted publisher "pending validation" and expires it if no OIDC publish happens within ~48 h): remove the bootstrap step from `diagram-core-publish.yml` and its `DECLARED_TOKEN_BOOTSTRAPS` entry; delete the `NPM_TOKEN` secret only when no remaining bootstrap workflow needs it and revoke the temporary token; then tag `diagram-core-v0.1.1`, published through OIDC to validate the publisher. The same follow-up applies to `diagram-canvas-publish.yml` after its first publish: declare the trusted publisher, remove the bootstrap step and its `DECLARED_TOKEN_BOOTSTRAPS` entry, then validate with an OIDC patch publish.

Do not move a published tag unless the npm publish failed before creating any package version. npm versions are immutable after publication.

## Consuming From Forge

After publication, replace Forge local file dependencies with npm versions:

```bash
npm install \
  @sentropic/design-system-tokens@0.7.0 \
  @sentropic/design-system-themes@0.7.0 \
  @sentropic/design-system-svelte@0.7.0 \
  @sentropic/design-system-skills@0.7.0
```

Keep `svelte` installed in consuming apps. `@sentropic/design-system-svelte` declares Svelte as a peer dependency.
