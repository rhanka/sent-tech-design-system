# Studio checks

Verify runs the packed consumer on the Svelte test shard. The docs shard runs the pack, parity and showcase checks after the docs build. A manual Verify dispatch also compares the showcase to the live deployment and uploads the HTML preview and screenshots.

Run these commands from the repository root with the workspace packages already built. The pack check reads the six files staged by the docs prebuild. To stage just those files, run `node apps/docs/scripts/studio-pack.mjs`.

```sh
npm run test:studio -w @sentropic/design-system-svelte
npm run test:studio:pack -w @sentropic/design-system-docs
npm run test:studio:parity -w @sentropic/design-system-docs
```

Browser checks use one Chromium page at a time. Set `CHROME_BIN` to a Chrome executable, use Playwright's installed Chromium, or set `STUDIO_CDP=http://127.0.0.1:9333` to connect to an existing browser. The showcase and comparison need a served docs build. Start `node scripts/serve-built-docs.mjs apps/docs/build 4173` in another terminal.

```sh
export STUDIO_URL=http://127.0.0.1:4173/studio
npm run test:studio:showcase -w @sentropic/design-system-docs
export STUDIO_COMPARE_DIR="$HOME/studio-comparison"
npm run test:studio:compare -w @sentropic/design-system-docs
```

The comparison visits the public Mystery Sagas deployment. Open `index.html` in the comparison directory to inspect the pairs.
