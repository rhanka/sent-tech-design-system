// AC-R0a guard (3D framing lot R0a, design.md §13.2 and §13.6): the elements
// BROWSER build must not inject style elements at run time. Under the linked
// policies of §13.6 (style-src without 'unsafe-inline') an injected <style>
// is a violation; the linked build adopts constructable style sheets fed from
// the external style file instead. The inlined offline packaging (the
// standalone Focus kit) keeps its hashed styles and is out of this guard's
// scope.
//
// SCOPE (review r1, accurate statement): this guard covers SVELTE's
// append_styles injection in OUR components — the helper that queries
// '#' + hash, creates a <style> element and appends it, and the per-component
// { hash, code } CSS payload waiting to be injected. Two PRE-EXISTING
// non-Svelte <style> creation sites remain in lazy chunks and are NOT
// covered here: @sentropic/bpmn-canvas's mount chunk
// (chunks/bpmn-mount-*.js, an unconditional createElement('style')) and the
// dossier-styles fallback in the focus renderer (chunks/focus-renderer-*.js,
// used only when adoptedStyleSheets fails). Both are tracked for the §13.6
// strict-CSP compliance pass on lazy engines before full compliance is
// declared; this guard must not be read as proving their absence.
//
// WHAT IT ASSERTS
//   1. The browser build is present (dist/browser/elements.js + chunks). This
//      guard never builds — same unbuilt-precondition pattern as
//      scripts/elements-browser-artifacts.test.mjs: an unbuilt tree reports
//      NOT RUN, a built tree with an injecting bundle fails.
//   2. No built chunk carries Svelte's runtime style injection: neither the
//      append_styles helper (which creates a <style> element in the shadow
//      root or the document head) nor a per-component { hash, code } CSS
//      payload waiting to be injected. Minification-proof: the helper is
//      recognised by its behaviour (querySelector('#' + hash) then
//      create_element('style')), not by its minified name.
//   3. The component styles the bundle used to inject are still delivered:
//      the build emits them as an external stylesheet asset (elements.css)
//      listed in dist/browser/sri.json, so the linked page can carry it with
//      an integrity value (§13.3 rule 3) and the shadow roots adopt it
//      through constructable style sheets.
//   4. The standalone Focus kit is untouched by this change: dist/focus-kit
//      still ships renderer/dossier.css and the focus-kit manifest still
//      lists it (the inlined packaging keeps its hashed styles, §13.2).
//
// 0 Python. Node only. Run by scripts/run-script-guards.mjs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const elementsDir = join(repoRoot, "packages", "elements");
const browserDir = join(elementsDir, "dist", "browser");
const focusKitDir = join(elementsDir, "dist", "focus-kit");

function builtChunks() {
  if (!existsSync(join(browserDir, "elements.js"))) return null;
  const files = [join(browserDir, "elements.js")];
  const chunksDir = join(browserDir, "chunks");
  if (existsSync(chunksDir)) {
    for (const name of readdirSync(chunksDir)) {
      if (name.endsWith(".js")) files.push(join(chunksDir, name));
    }
  }
  return files;
}

/** Svelte's append_styles helper, recognised by behaviour, not by name. */
function injectsStyleElements(js) {
  // the helper queries the target root for '#' + hash, then creates a
  // <style> element, sets its textContent and appends it
  const createsStyle = /create_element\(["'`]style["'`]\)|createElement\(["'`]style["'`]\)|["'`]style["'`]\s*\)/.test(js);
  const queriesHash = /querySelector\(["'`]#["'`]\s*\+/.test(js);
  const appendsToHead = /\.head\?\?|ownerDocument\.head|appendChild\(/.test(js);
  return createsStyle && queriesHash && appendsToHead;
}

/** A per-component { hash: 'svelte-…', code: '…' } CSS payload. */
function carriesCssPayload(js) {
  return /hash\s*:\s*["'`]svelte-[a-z0-9]+["'`]\s*,\s*code\s*:/.test(js);
}

test("R0a: the elements browser build is present (NOT RUN when unbuilt)", () => {
  const files = builtChunks();
  if (files === null) {
    console.log("NOT RUN: dist/browser/elements.js is absent — run npm run build:browser -w @sentropic/design-system-elements first");
    return;
  }
  assert.ok(files.length > 1, "the browser build emits an entry and chunks");
});

test("R0a §13.2: no built chunk injects style elements at run time", () => {
  const files = builtChunks();
  if (files === null) {
    console.log("NOT RUN: dist/browser is absent");
    return;
  }
  for (const file of files) {
    const js = readFileSync(file, "utf8");
    assert.ok(
      !injectsStyleElements(js),
      `${file} still carries Svelte's append_styles helper (creates a <style> element): the linked build must adopt constructable style sheets instead (§13.2)`,
    );
    assert.ok(
      !carriesCssPayload(js),
      `${file} still carries a per-component { hash, code } CSS payload waiting to be injected (§13.2)`,
    );
  }
});

test("R0a §13.2: the component styles ship as an external stylesheet listed in sri.json", () => {
  const files = builtChunks();
  if (files === null) {
    console.log("NOT RUN: dist/browser is absent");
    return;
  }
  const sriPath = join(browserDir, "sri.json");
  assert.ok(existsSync(sriPath), "dist/browser/sri.json exists");
  const sri = JSON.parse(readFileSync(sriPath, "utf8"));
  const cssFiles = Object.keys(sri.files).filter((rel) => rel.endsWith(".css"));
  assert.ok(
    cssFiles.length > 0,
    "the browser build emits its component styles as an external .css file listed in sri.json (the linked page carries it with an integrity value, §13.3 rule 3)",
  );
  for (const rel of cssFiles) {
    assert.ok(existsSync(join(browserDir, rel)), `${rel} listed in sri.json exists on disk`);
    assert.match(sri.files[rel].integrity, /^sha384-/, `${rel} carries a sha384 integrity value`);
  }
});

test("R0a §13.2: the standalone Focus kit keeps its hashed styles (inlined packaging untouched)", () => {
  if (!existsSync(focusKitDir)) {
    console.log("NOT RUN: dist/focus-kit is absent — run the elements build first");
    return;
  }
  const cssPath = join(focusKitDir, "renderer", "dossier.css");
  assert.ok(existsSync(cssPath), "the Focus kit still ships renderer/dossier.css");
  const manifestPath = join(elementsDir, "dist", "focus-kit-manifest.json");
  assert.ok(existsSync(manifestPath), "dist/focus-kit-manifest.json exists");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const listed = manifest.files.map((f) => f.path);
  assert.ok(listed.includes("renderer/dossier.css"), "the focus-kit manifest still lists renderer/dossier.css");
});

test("R0a §13.2: every scoped component style is adopted, not orphaned", () => {
  const files = builtChunks();
  if (files === null) {
    console.log("NOT RUN: dist/browser is absent");
    return;
  }
  // Every svelte-<hash> scoping class the bundle's templates carry must have
  // a corresponding adoption call (fn(anchor, `svelte-<hash>`, `css`)) — a
  // regular component compiled with css: "external" emits no style handling
  // of its own, so without the build-time injection its CSS would be orphaned
  // in an unreferenced asset and the component would render unstyled inside
  // the wrapper's shadow root (a document <link> cannot pierce it).
  // Review r1: the scan covers EVERY built chunk, not only elements.js — a
  // scoped class whose component was split into a lazy chunk would otherwise
  // be invisible to the orphan check.
  const scopedHashes = new Set();
  const adoptedHashes = new Set();
  // An adoption call looks like: fn(anchor, `svelte-<hash>`, `css text`)
  // — the hash is the second argument, the CSS text the third.
  // NB: written as new RegExp from a string — a regex literal with backtick
  // character classes behaves inconsistently across JS engines.
  const adoptionCallRe = new RegExp(
    "[A-Za-z_$][A-Za-z0-9_$]*\\([a-zA-Z_$][a-zA-Z0-9_$]*,[\x60\"]svelte-[a-z0-9]+[\x60\"],[\x60\"]",
    "g",
  );
  for (const file of files) {
    const js = readFileSync(file, "utf8");
    // Component scoping hashes appear as CSS class names in the compiled
    // templates (class="… svelte-xxx" or .svelte-xxx{…}). Svelte internals
    // like the trusted-types policy name (svelte-trusted-html) are excluded by
    // requiring the hash to follow a class-name context: a space inside a
    // class attribute or a CSS selector dot.
    for (const m of js.matchAll(/[ .]svelte-[a-z0-9]+/g)) {
      scopedHashes.add(m[0].slice(1));
    }
    for (const m of js.matchAll(adoptionCallRe)) {
      const hash = m[0].match(/svelte-[a-z0-9]+/);
      if (hash !== null) adoptedHashes.add(hash[0]);
    }
  }
  assert.ok(scopedHashes.size > 0, "the bundle carries scoped component classes");
  assert.ok(adoptedHashes.size > 0, "the bundle carries constructable-sheet adoption calls");
  const orphaned = [...scopedHashes].filter((h) => !adoptedHashes.has(h));
  assert.deepEqual(
    orphaned,
    [],
    `every scoped component hash has an adoption call — orphaned: ${orphaned.join(", ")}`,
  );
});
