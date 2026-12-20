// Test-first spec for the DS loader helper (3D framing lot R0a, design.md
// §13.3 rules 3, 3a, 3b and 7): the build-time Node helper that turns
// "these packages at these versions" into the tags with integrity values —
// eager <script>/<link> tags carrying sha384 integrity, and ONE inline import
// map whose integrity section lists the lazy chunks — and that never writes
// a static preload for a lazy chunk.
//
// RED HISTORY: written before tools/release-tree/loader.mjs existed; every
// test failed at import ("Cannot find module …/loader.mjs").

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildReleaseTree } from "./release-tree.mjs";
import { renderLoaderTags } from "./loader.mjs";

function fixtureTree() {
  const root = mkdtempSync(join(tmpdir(), "ds-loader-"));
  const dist = join(root, "dist");
  mkdirSync(dist, { recursive: true });
  // entry statically imports shared.js, lazily imports chunks/lazy.js
  writeFileSync(join(dist, "shared.js"), "export const s = 1;\n");
  mkdirSync(join(dist, "chunks"), { recursive: true });
  writeFileSync(join(dist, "chunks", "lazy.js"), "export const l = 1;\n");
  writeFileSync(
    join(dist, "elements.js"),
    'import "./shared.js";\nexport async function load() { return import("./chunks/lazy.js"); }\n',
  );
  writeFileSync(join(dist, "elements.css"), ".st-root{display:block}\n");
  const out = join(root, "out");
  buildReleaseTree(
    [{ name: "@sentropic/design-system-elements", version: "0.25.0", root: dist, entry: "elements.js" }],
    { outDir: out },
  );
  return { root, out };
}

test("eager files get script/link tags with sha384 integrity and crossorigin", () => {
  const { root, out } = fixtureTree();
  try {
    const { html } = renderLoaderTags(out, {
      base: "/ds",
      packages: [{ name: "@sentropic/design-system-elements", version: "0.25.0" }],
      styles: [{ name: "@sentropic/design-system-elements", version: "0.25.0", file: "elements.css" }],
      crossOrigin: true,
    });
    // the eager closure: entry + its static imports, each with integrity
    assert.match(html, /<script type="module" src="\/ds\/elements\/0\.25\.0\/elements\.js" integrity="sha384-[^"]+" crossorigin="anonymous"><\/script>/);
    assert.match(html, /<link rel="stylesheet" href="\/ds\/elements\/0\.25\.0\/elements\.css" integrity="sha384-[^"]+" crossorigin="anonymous">/);
    // the static import rides along as a modulepreload of an EAGER file
    assert.match(html, /<link rel="modulepreload" href="\/ds\/elements\/0\.25\.0\/shared\.js" integrity="sha384-[^"]+" crossorigin="anonymous">/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("lazy chunks appear ONLY in the import map integrity section, never as a static preload", () => {
  const { root, out } = fixtureTree();
  try {
    const { html } = renderLoaderTags(out, {
      base: "/ds",
      packages: [{ name: "@sentropic/design-system-elements", version: "0.25.0" }],
    });
    // no modulepreload, no script tag, no link of any kind for the lazy chunk
    assert.doesNotMatch(html, /<link[^>]*lazy\.js/);
    assert.doesNotMatch(html, /<script[^>]*lazy\.js/);
    // the import map maps the lazy specifier and carries its integrity
    assert.match(html, /<script type="importmap">/);
    const mapMatch = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    assert.ok(mapMatch, "an inline import map is written");
    const map = JSON.parse(mapMatch[1]);
    assert.equal(map.imports["/ds/elements/0.25.0/chunks/lazy.js"], "/ds/elements/0.25.0/chunks/lazy.js");
    assert.equal(typeof map.integrity["/ds/elements/0.25.0/chunks/lazy.js"], "string");
    assert.match(map.integrity["/ds/elements/0.25.0/chunks/lazy.js"], /^sha384-/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the import map is one inline script whose sha256 hash the helper reports for the page CSP", () => {
  const { root, out } = fixtureTree();
  try {
    const { html } = renderLoaderTags(out, {
      base: "/ds",
      packages: [{ name: "@sentropic/design-system-elements", version: "0.25.0" }],
    });
    const mapMatch = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    assert.ok(mapMatch);
    const result = renderLoaderTags(out, {
      base: "/ds",
      packages: [{ name: "@sentropic/design-system-elements", version: "0.25.0" }],
    });
    // the helper returns the CSP hash of the inline import map (§13.3 rule 3b)
    assert.match(result.cspScriptHashes, /'sha256-[A-Za-z0-9+/]+={0,2}'/);
    // and the hash is of the exact inline bytes
    const expected = `'sha256-${createHash("sha256").update(mapMatch[1]).digest("base64")}'`;
    assert.ok(result.cspScriptHashes.includes(expected));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("same-origin mode drops crossorigin; a missing version fails closed", () => {
  const { root, out } = fixtureTree();
  try {
    const { html } = renderLoaderTags(out, {
      base: "/ds",
      packages: [{ name: "@sentropic/design-system-elements", version: "0.25.0" }],
      crossOrigin: false,
    });
    assert.doesNotMatch(html, /crossorigin/);
    assert.throws(
      () => renderLoaderTags(out, {
        base: "/ds",
        packages: [{ name: "@sentropic/design-system-elements", version: "9.9.9" }],
      }),
      /not published|no manifest/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// --- Review r1 (Helium) finding 3: an entry listed in manifest.eager or
// manifest.lazy but absent from manifest.files must fail closed, naming the
// package, version and path — never be silently skipped. ---

/** Build a tree, then corrupt its manifest so `rel` is listed in `field`
 *  but missing from manifest.files (the tamper the review flagged). */
function fixtureWithMissingFileEntry(field, rel) {
  const root = mkdtempSync(join(tmpdir(), "ds-loader-missing-"));
  const dist = join(root, "dist");
  mkdirSync(join(dist, "chunks"), { recursive: true });
  writeFileSync(join(dist, "shared.js"), "export const s = 1;\n");
  writeFileSync(join(dist, "chunks", "lazy.js"), "export const l = 1;\n");
  writeFileSync(
    join(dist, "elements.js"),
    'import "./shared.js";\nexport async function load() { return import("./chunks/lazy.js"); }\n',
  );
  const out = join(root, "out");
  buildReleaseTree(
    [{ name: "@sentropic/design-system-elements", version: "0.25.0", root: dist, entry: "elements.js" }],
    { outDir: out },
  );
  const manifestPath = join(out, "ds", "elements", "0.25.0", "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  delete manifest.files[rel];
  // keep the closures consistent with the tamper: the entry stays listed in
  // the closure field under test, only manifest.files loses it
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return { root, out, manifest };
}

test("an eager entry missing from manifest.files throws, naming package, version and path", () => {
  const { root, out } = fixtureWithMissingFileEntry("eager", "shared.js");
  try {
    assert.throws(
      () => renderLoaderTags(out, {
        base: "/ds",
        packages: [{ name: "@sentropic/design-system-elements", version: "0.25.0" }],
      }),
      (err) => {
        assert.match(err.message, /@sentropic\/design-system-elements/);
        assert.match(err.message, /0\.25\.0/);
        assert.match(err.message, /shared\.js/);
        return true;
      },
      "a missing eager file must fail closed with package, version and path",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a lazy entry missing from manifest.files throws, naming package, version and path", () => {
  const { root, out } = fixtureWithMissingFileEntry("lazy", "chunks/lazy.js");
  try {
    assert.throws(
      () => renderLoaderTags(out, {
        base: "/ds",
        packages: [{ name: "@sentropic/design-system-elements", version: "0.25.0" }],
      }),
      (err) => {
        assert.match(err.message, /@sentropic\/design-system-elements/);
        assert.match(err.message, /0\.25\.0/);
        assert.match(err.message, /chunks\/lazy\.js/);
        return true;
      },
      "a missing lazy chunk must fail closed with package, version and path",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
