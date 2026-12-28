import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("a DOM consumer resolves a standalone modal module and its handle types", async () => {
  const manifest = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8"));
  assert.ok(manifest.peerDependencies.svelte);
  assert.notEqual(manifest.peerDependenciesMeta?.svelte?.optional, true);
  const name = manifest.name + "/modal";
  const entry = import.meta.resolve(name);
  assert.equal(entry, new URL("../../dist/browser/modal-dom.js", import.meta.url).href);
  const js = await readFile(new URL(entry), "utf8");
  assert.doesNotMatch(js, /\bfrom\s*["'](?:svelte|clsx)|\bimport\s*["'][^"']+\.css["']/);
  assert.equal(typeof (await import(name)).mountModal, "function");
  const types = new URL(manifest.exports["./modal"].types, new URL("../../", import.meta.url));
  const declaration = await readFile(types, "utf8");
  assert.match(declaration, /function mountModal\(/);
  assert.match(declaration, /interface ModalHandle/);
  for (const option of ["lockScroll", "closeOnOutsideClick", "preventDismiss"]) {
    assert.ok(declaration.includes(option + "?: boolean"));
  }
});
