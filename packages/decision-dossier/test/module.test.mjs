import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import example from "../example/greenhouse.json" with { type: "json" };
import { build, check, schema } from "../index.mjs";
import { verify } from "../verify.mjs";

const html = await build(example);
const dossierPath = "/root/document";
const change = mutate => {
  const input = structuredClone(example);
  mutate(input.root.document, input);
  return input;
};

test("one envelope builds deterministically and round-trips through the light verifier", async () => {
  assert.equal(schema.properties.contract.const, "2.0");
  assert.deepEqual(await check(example), { ok: true, refusals: [], warnings: [] });
  assert.equal(html, await build(example));
  assert(Buffer.byteLength(html) < 2_243_735);
  const result = verify(Buffer.from(html));
  assert(result.ok);
  assert.equal(result.manifest.component, "DecisionDossier");
  assert.deepEqual(Object.keys(result.manifest.dsVersions), [
    "@sentropic/design-system-svelte", "@sentropic/design-system-themes",
    "@sentropic/diagram-canvas", "@sentropic/diagram-core",
  ]);
  const require = createRequire(import.meta.url);
  assert.equal(require("@sentropic/decision-dossier").build, build);
  assert.equal(require("@sentropic/decision-dossier/verify").verify, verify);
});

for (const [label, edit, code, path, id] of [
  ["legacy", (_d, e) => { e.contract = "1.0"; }, "unsupported-contract", "/contract", "root"],
  ["preview", (_d, e) => { e.mode = "preview"; }, "unsupported-mode", "/mode", "root"],
  ["host options", (_d, e) => { e.locale = "fr"; }, "schema-violation", "/locale", "root"],
  ["unknown field", d => { d.context["x/y~z"] = true; }, "schema-violation", dossierPath + "/context/x~1y~0z", "contexte"],
  ["too few options", d => { d.questions[0].options.pop(); }, "schema-violation", dossierPath + "/questions/0/options", "horaire"],
  ["unknown recommendation", d => { d.questions[0].recommendedOptionId = "missing"; }, "semantic-invalid", dossierPath + "/questions/0/recommendedOptionId", "horaire"],
  ["missing consequence", d => { delete d.questions[0].options[0].consequence; }, "schema-violation", dossierPath + "/questions/0/options/0/consequence", "matin"],
  ["duplicate id", d => { d.questions[0].id = d.context.id; }, "semantic-invalid", dossierPath + "/questions/0/id", "contexte"],
  ["chart", d => { d.context.visuals[0].component = "BarChart"; }, "component-unavailable", dossierPath + "/context/visuals/0/component", "atlas"],
  ["not foldable", d => { for (const card of d.context.visuals[0].data.scene.cards) { delete card.parent; delete card.container; } }, "semantic-invalid", dossierPath + "/context/visuals/0/data/scene/cards", "atlas"],
  ["foreign URL", d => { d.context.visuals.push({ id: "image", kind: "component", component: "Image", data: { src: "https://example.org/image.png", alt: "Image" } }); },
    "schema-violation", dossierPath + "/context/visuals/1/data/src", "image"],
]) {
  test(`check and build share the ${label} refusal`, async () => {
    const input = change(edit);
    const result = await check(input);
    assert.equal(result.ok, false);
    assert(result.refusals.some(entry => entry.code === code && entry.path === path && entry.detail.blockId === id), JSON.stringify(result));
    await assert.rejects(build(input), error => { assert.deepEqual(error.result, result); return true; });
  });
}

test("length elicits advice and dossier text is escaped", async () => {
  const input = change(d => {
    d.title = "<img onerror=alert(1)>" + "x".repeat(180);
    d.context.body = "</script><script>alert(1)</script>";
    d.context.visuals[0].data.scene.links[0].label = "one two three four";
  });
  const result = await check(input);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.deepEqual(result.warnings.map(entry => entry.code).sort(), ["length-advice", "word-count-advice"]);
  const escaped = await build(input, { locale: "fr", colorScheme: "dark" });
  assert(!escaped.includes(input.root.document.context.body));
  assert(escaped.includes("&lt;img onerror=alert(1)&gt;"));
  assert(verify(escaped).ok);
});

const manifest = html.match(/<script id="dossier-manifest" type="application\/json">[^\n]+\n/)[0];
for (const [code, value] of [
  ["content-digest-mismatch", html.replace("<title>A", "<title>B")],
  ["missing-manifest", html.replace(manifest, "")],
  ["foreign-page", "<!doctype html><html><body>Hand-written.</body></html>"],
  ["truncated-page", html.slice(0, -15)],
  ["duplicate-manifest", html.replace(manifest, manifest.repeat(2))],
  ["unsupported-format-version", html.replace(manifest, manifest.replace('"formatVersion":"2.0"', '"formatVersion":"9.0"'))],
  ["invalid-manifest", html.replace(manifest, manifest.replace("</script>", " </script>"))],
  ["unsupported-renderer-version", html.replace(manifest, manifest.replace('"moduleVersion":"2.0.0"', '"moduleVersion":"2.0.1"'))],
]) {
  test(`verify refuses ${code}`, () => assert.equal(verify(value).refusals[0]?.code, code));
}

function cli(args, input) {
  return spawnSync(process.execPath, [new URL("../cli.mjs", import.meta.url).pathname, ...args], {
    input, encoding: "utf8", maxBuffer: 3_000_000,
  });
}
test("CLI exit codes, channels and streaming", () => {
  const source = readFileSync(new URL("../example/greenhouse.json", import.meta.url));
  const good = cli(["check", "-"], source);
  assert.equal(good.status, 0);
  assert.equal(JSON.parse(good.stdout).ok, true);
  assert.equal(good.stderr, "");
  const bad = cli(["check", "-"], "{}");
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stdout).ok, false);
  assert.match(bad.stderr, /Block "root", field "\/contract"\. Add this required field\./);
  for (const args of [["check"], ["check", "missing-input-file.json"], ["unknown"]]) {
    const misuse = cli(args);
    assert.equal(misuse.status, 2);
    assert.equal(JSON.parse(misuse.stdout).ok, false);
    assert(misuse.stderr.length);
  }
  const built = cli(["build", "-", "-"], source);
  assert.equal(built.status, 0, built.stderr);
  assert.equal(built.stdout, html);
  assert.equal(cli(["verify", "-"], built.stdout).status, 0);
  const changed = cli(["verify", "-"], built.stdout.replace("<title>A", "<title>B"));
  assert.equal(changed.status, 1);
  assert.equal(JSON.parse(changed.stdout).refusals[0].code, "content-digest-mismatch");
});
