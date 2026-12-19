# Office theme registry v1

Import the array directly from `@sentropic/design-system-themes/office/v1/registry.json`.
Choose one approved `{id, version, contentDigest}` for the whole deck. Match all
three fields against an independent allowlist and verify the digest before use.
Each digest covers the RFC 8785 canonical UTF-8 bytes of `body`, including the
nested notation pin. Keep the release manifest separate from the resolver input.

For a selected entry, use `body.rgb[body.colours[slot]]` for Office colours,
`body.rgb[body.layers[layer]]` for ArchiMate fills and
`body.faces[body.fonts[slot]]` for Latin typefaces. Emit the slots in Office order.
In either mode, `dk1` is ink and `lt1` is paper. The dark slide needs a dark
background. The `folHlink` binding uses the primary hover colour.

## Release checks

Build Tokens and Themes first. With Node 22.22.1 in this workspace, run
`npm run build:office` to regenerate the data and the closed draft 2020-12
schema at `schema/office-registry-1.json`. After building Diagram Core, run
`npm run verify:office` to check the committed bytes, notation, layer vocabulary,
digests and imports from the packed package.

In `office/v1/manifest.json`, `schemaPin` hashes the canonical schema.
`registrySha256` and `cssSha256` hash the raw published files.
`compilerRevision` hashes a canonical map of compiler source paths to their
SHA-256 hashes. All digests use SHA-256 with lowercase hex encoding.

Issue a fresh profile version when either source version, mapping, conversion
or output changes. Review the new goldens and retain the previous approved
registry for replay. The 0.1.0 compatibility vector remains a test fixture.
