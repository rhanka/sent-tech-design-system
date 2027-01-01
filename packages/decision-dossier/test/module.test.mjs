import assert from "node:assert/strict";
import { phoneCards, phoneProblems } from "../dist/validation.mjs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm, symlink, truncate, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import test from "node:test";
import Ajv2020 from "ajv/dist/2020.js";
import { hashContent } from "@sentropic/diagram-core";
import example from "../example/greenhouse.json" with { type: "json" };
import documentSchema from "../dossier.document.json" with { type: "json" };
import nativeDiagram from "./fixtures/native-diagram.json" with { type: "json" };
import { build, check, schema } from "../index.mjs";
import { verify } from "../verify.mjs";

const imageBaseDir = fileURLToPath(new URL("../example/", import.meta.url));
const images = { imageBaseDir };
const html = await build(example, images);
const imagePath = "/root/document/context/visuals/1/data/src";
const screenshot = join(imageBaseDir, "greenhouse-reservoir.png");
const dossierPath = "/root/document";
const change = mutate => {
  const input = structuredClone(example);
  mutate(input.root.document, input);
  return input;
};

test("one envelope builds deterministically and round-trips through the light verifier", async () => {
  assert.equal(schema.properties.contract.const, "2.0");
  assert.deepEqual(await check(example, images), { ok: true, refusals: [], warnings: [] });
  assert.equal(html, await build(example, images));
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

test("the declaration is unique, follows the charset and must match the source even after rehashing", () => {
  const tag = html.match(/<meta charset="utf-8">\n(<meta name="pages-decision-v1" content="([\w-]+)">\n)/u);
  assert(tag);
  assert.equal(html.match(/<meta name="pages-decision-v1"/gu).length, 1);
  const document = example.root.document;
  const declaration = JSON.parse(Buffer.from(tag[2], "base64url"));
  assert.deepEqual(declaration, {
    schema: "pages-decision-v1", ref: document.ref, round: document.round,
    questions: document.questions.map(question => ({
      id: question.id, text: question.question, recommended: question.recommendedOptionId,
      options: question.options.map(({ id, label, consequence }) => ({ id, label, consequence })),
    })),
  });
  const manifestTag = /<script id="dossier-manifest" type="application\/json">[^<]+<\/script>\n/u;
  for (const modified of [html.replace(tag[1], ""), html.replace(tag[1], tag[1].repeat(2)), html.replace(tag[2], "e30")]) {
    assert.equal(verify(modified).refusals[0].code, "content-digest-mismatch");
    const contentDigest = createHash("sha256").update(modified.replace(manifestTag, "")).digest("hex");
    const rehashed = modified.replace(manifestTag, tag => tag.replace(verify(html).manifest.contentDigest, contentDigest));
    assert.equal(verify(rehashed).refusals[0].code, "native-renderer-required");
  }
});

test("native Diagram Core visuals build at each block level with their scene extensions intact", async () => {
  const input = change(document => {
    for (const block of [document.context, document.questions[0], document.questions[0].options[0], document.annexes[0]]) {
      block.visuals = [{ ...nativeDiagram, id: block.id + "-network" }];
    }
  });
  const validateDocument = new Ajv2020({ strict: false }).compile(documentSchema);
  assert(validateDocument(input.root.document), JSON.stringify(validateDocument.errors));
  assert.deepEqual(await check(input), { ok: true, refusals: [], warnings: [] });
  const page = await build(input);
  assert(verify(page).ok);
  const serialized = page.match(/<script id="dossier-data" type="application\/json">([^<]*)<\/script>/u)[1];
  assert.deepEqual(JSON.parse(serialized).envelope, input);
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
  ["option id differing only by case", d => { d.questions[0].options[1].id = "MATIN"; },
    "semantic-invalid", dossierPath + "/questions/0/options/1/id", "MATIN"],
  ["false askAgain", d => { d.questions[0].askAgain = false; },
    "schema-violation", dossierPath + "/questions/0/askAgain", "horaire"],
  ["chart", d => { d.context.visuals[0].component = "BarChart"; }, "component-unavailable", dossierPath + "/context/visuals/0/component", "atlas"],
  ["native diagram with missing alt", d => { d.context.visuals[0] = structuredClone(nativeDiagram); delete d.context.visuals[0].alt; },
    "schema-violation", dossierPath + "/context/visuals/0/alt", nativeDiagram.id],
  ["native diagram with invalid extension JSON", d => {
    d.context.visuals[0] = structuredClone(nativeDiagram);
    d.context.visuals[0].scene.extensions[0].source = "{";
  }, "invalid-diagram-scene", dossierPath + "/context/visuals/0/scene", nativeDiagram.id],
  ["native diagram refused by the engine", d => {
    d.context.visuals[0] = structuredClone(nativeDiagram);
    d.context.visuals[0].scene.relations["relation:reading"].endpoints[1].target = "entity:missing";
  }, "diagram-scene-refused", dossierPath + "/context/visuals/0/scene", nativeDiagram.id],
  ["empty container", d => { delete d.context.visuals[0].data.scene.cards[2].parent; },
    "semantic-invalid", dossierPath + "/context/visuals/0/data/scene/cards/0/container", "atlas"],
  ["foreign URL", d => { d.context.visuals[1].data.src = "https://example.org/image.png"; },
    "invalid-image", imagePath, "reserve-capture"],
]) {
  test(`check and build share the ${label} refusal`, async () => {
    const input = change(edit);
    const result = await check(input, images);
    assert.equal(result.ok, false);
    assert(result.refusals.some(entry => entry.code === code && entry.path === path && entry.detail.blockId === id), JSON.stringify(result));
    await assert.rejects(build(input, images), error => { assert.deepEqual(error.result, result); return true; });
  });
}

test("length elicits advice and dossier text is escaped", async () => {
  const input = change(d => {
    d.title = "<img onerror=alert(1)>" + "x".repeat(180);
    d.context.body = "</script><script>alert(1)</script>";
    d.context.visuals[0].data.scene.links[0].label = "one two three four";
  });
  const result = await check(input, images);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.deepEqual(result.warnings.map(entry => entry.code).sort(), ["length-advice", "word-count-advice"]);
  const escaped = await build(input, { ...images, locale: "fr", colorScheme: "dark" });
  assert(!escaped.includes(input.root.document.context.body));
  assert(escaped.includes("&lt;img onerror=alert(1)&gt;"));
  assert(verify(escaped).ok);
});

test("body links and pipe tables render as escaped HTML", async () => {
  const input = change(d => {
    d.context.body = [
      "[Detailed <plan>](https://example.org/plan?a=1&b=2)",
      "[Unsafe](javascript:alert) <img src=x>",
      "| Area | Link |", "| --- | --- |", "| **North** | [Map](https://example.org/map) |",
    ].join("\n");
  });
  const page = await build(input, images);
  const markup = page.slice(page.indexOf("<body>"), page.indexOf('<script id="dossier-data"'));
  assert.match(markup, /href="https:\/\/example.org\/plan\?a=1&(?:amp|#38);b=2"/);
  assert.match(markup, /Detailed &lt;plan/);
  assert.match(markup, /<table[\s\S]*<strong[^>]*>North<\/strong>[\s\S]*href="https:\/\/example.org\/map"/);
  assert(!markup.includes('href="javascript:'));
  assert(!markup.includes("<img src=x>"));
  input.root.document.context.body = "[Link](http://example.org)";
  assert((await check(input, images)).refusals.some(({ code, path }) => code === "semantic-invalid" && path.endsWith("/body")));
});

test("images from paths and embedded bytes produce the same verifiable source", async () => {
  const inline = change(d => {
    d.context.visuals[1].data.src = "data:image/png;base64," + readFileSync(screenshot).toString("base64");
  });
  assert.equal(html, await build(inline));
  const sourceDigest = createHash("sha256").update(JSON.stringify(inline)).digest("hex");
  assert.equal(verify(html).manifest.sourceDigest, sourceDigest);
  assert.equal(example.root.document.context.visuals[1].data.src, "greenhouse-reservoir.png");

  const allLevels = change(d => {
    for (const block of [d.questions[0], d.questions[0].options[0], d.annexes[0]]) {
      block.visuals ??= [];
      block.visuals.push({ ...d.context.visuals[1], id: block.id + "-capture" });
    }
  });
  const result = await check(allLevels, images);
  assert(result.ok);
  assert.deepEqual(result.warnings.map(entry => entry.code), Array(3).fill("repeated-image"));
  assert(verify(await build(allLevels, images)).ok);
});

test("the minified envelope budget includes embedded bytes", async () => {
  const input = change(d => { d.context.body = "x"; });
  const limit = schema["x-sentropic"].limitBytes;
  input.root.document.context.body += "x".repeat(limit - Buffer.byteLength(JSON.stringify(input)));
  assert.equal(Buffer.byteLength(JSON.stringify(input)), limit);
  const result = await check(input, images);
  assert(result.refusals.some(({ code }) => code === "payload-too-large"));
});

test("file images stay within their directory and respect type and byte limits", async t => {
  const work = new URL("../../../tmp/decision-dossier/", import.meta.url);
  await mkdir(work, { recursive: true });
  const directory = await mkdtemp(join(fileURLToPath(work), "images-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const base = join(directory, "assets");
  await mkdir(base);
  const outside = join(directory, "outside.png");
  await copyFile(screenshot, outside);
  await copyFile(screenshot, join(base, "actual.PNG"));
  await copyFile(screenshot, join(base, "wrong.jpg"));
  await symlink("actual.PNG", join(base, "inside.png"));
  await symlink(outside, join(base, "escape.png"));
  await symlink(directory, join(base, "up"));
  const oversized = join(base, "big.png");
  await writeFile(oversized, "");
  await truncate(oversized, schema.$defs.imageData.properties.src["x-sentropic"].maxBytes + 1);
  const withSource = source => change(d => { d.context.visuals[1].data.src = source; });
  for (const source of ["inside.png", "actual.PNG"]) {
    assert.equal(await build(withSource(source), { imageBaseDir: base }), html);
  }
  for (const [source, message] of [
    [outside, /relative file path/], ["C:\\capture.png", /relative file path/],
    ["file:///capture.png", /relative file path/], ["../outside.png", /inside the image directory/],
    ["escape.png", /inside the image directory/], ["up/outside.png", /inside the image directory/],
    ["wrong.jpg", /declared JPEG/], ["big.png", /at most .* bytes/], ["missing.png", /readable/],
  ]) {
    const input = withSource(source);
    const result = await check(input, { imageBaseDir: base });
    const [entry] = result.refusals;
    assert.equal(entry.code, "invalid-image");
    assert.equal(entry.path, imagePath);
    assert.equal(entry.detail.blockId, "reserve-capture");
    assert.match(entry.message, message);
    await assert.rejects(build(input, { imageBaseDir: base }), error => {
      assert.deepEqual(error.result, result);
      return true;
    });
  }
});

test("drawing counts above the old caps warn and the measured ceilings still refuse", async () => {
  const input = change(d => {
    const { scene } = d.context.visuals[0].data;
    for (let i = 0; i < 10; i++) {
      const parent = "group-" + i;
      scene.cards.push({ id: parent, title: "Group " + i, type: "container" });
      for (let j = 0; j < 4; j++) {
        const from = parent + "-" + j;
        scene.cards.push({ id: from, title: "Extra " + j, type: "node", parent });
        for (const step of [1, 2]) {
          const to = parent + "-" + ((j + step) % 4);
          scene.links.push({ id: from + "-link-" + step, from, to, type: "link", label: "Flow" });
        }
      }
    }
  });
  const accepted = await check(input, images);
  assert(accepted.ok, JSON.stringify(accepted));
  assert.deepEqual(accepted.warnings.map(entry => [entry.code, entry.path.split("/").at(-1)]), [
    ["drawing-size-advice", "cards"], ["drawing-size-advice", "links"],
  ]);
  for (const field of ["cards", "links"]) {
    const excessive = structuredClone(input);
    const items = excessive.root.document.context.visuals[0].data.scene[field];
    const { maxItems } = schema.$defs.scene.properties[field];
    while (items.length <= maxItems) items.push(items[0]);
    const result = await check(excessive, images);
    assert(result.refusals.some(entry => entry.code === "schema-violation" &&
      entry.path.endsWith("/scene/" + field) && entry.detail.blockId === "atlas"));
  }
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
]) {
  test(`verify refuses ${code}`, () => assert.equal(verify(value).refusals[0]?.code, code));
}

test("verify checks decoded interaction code and the complete page bytes", () => {
  const tag = /(<script id="dossier-interactions" type="application\/octet-stream">)([^<]+)/u;
  const [, , encoded] = html.match(tag);
  const code = gunzipSync(Buffer.from(encoded, "base64"));
  const recompressed = gzipSync(code, { level: 1 }).toString("base64");
  assert.notEqual(encoded, recompressed);

  const replaceInteractions = value => html.replace(tag, (_match, opening) => opening + value);
  const updateManifest = page => {
    const contentDigest = createHash("sha256").update(page.replace(manifest, "")).digest("hex");
    return page.replace(manifest, manifest.replace(/"contentDigest":"[a-f0-9]+"/u, `"contentDigest":"${contentDigest}"`));
  };
  const repacked = replaceInteractions(recompressed);
  assert.equal(verify(repacked).refusals[0]?.code, "content-digest-mismatch");
  assert.equal(verify(updateManifest(repacked)).ok, true);

  const changedCode = Buffer.from(code);
  changedCode[0] ^= 1;
  const changed = gzipSync(changedCode).toString("base64");
  for (const value of [changed, "AAAA"]) {
    const result = verify(updateManifest(replaceInteractions(value)));
    assert.equal(result.refusals[0]?.code, "native-renderer-required");
  }
});

function cli(args, input) {
  return spawnSync(process.execPath, [new URL("../cli.mjs", import.meta.url).pathname, ...args], {
    input, encoding: "utf8", maxBuffer: 3_000_000,
  });
}
test("CLI exit codes, channels and streaming", () => {
  const file = join(imageBaseDir, "greenhouse.json");
  const source = readFileSync(file);
  const good = cli(["check", "-", "--images", imageBaseDir], source);
  assert.equal(good.status, 0);
  assert.equal(JSON.parse(good.stdout).ok, true);
  assert.equal(good.stderr, "");
  const bad = cli(["check", "-"], "{}");
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stdout).ok, false);
  assert.match(bad.stderr, /Block "root", field "\/contract"\. Add this required field\./);
  const invalidJson = cli(["check", "-"], "{");
  assert.equal(invalidJson.status, 1);
  assert.equal(JSON.parse(invalidJson.stdout).refusals[0].code, "invalid-json");
  const formatted = cli(["check", "-", "--images", imageBaseDir], " ".repeat(schema["x-sentropic"].limitBytes) + source);
  assert.equal(formatted.status, 0, formatted.stderr);
  for (const args of [["check"], ["check", "missing-input-file.json"], ["unknown"]]) {
    const misuse = cli(args);
    assert.equal(misuse.status, 2);
    assert.equal(JSON.parse(misuse.stdout).ok, false);
    assert(misuse.stderr.length);
  }
  const noImages = cli(["check", "-"], source);
  assert.equal(noImages.status, 1);
  assert.match(noImages.stderr, /Block "reserve-capture".*--images/);
  const built = cli(["build", "-", "-", "--images", imageBaseDir], source);
  assert.equal(built.status, 0, built.stderr);
  assert.equal(built.stdout, html);
  assert.equal(cli(["build", file, "-"]).stdout, html);
  assert.equal(cli(["check", file, "--images", imageBaseDir]).status, 0);
  assert.equal(cli(["verify", "-"], built.stdout).status, 0);
  const changed = cli(["verify", "-"], built.stdout.replace("<title>A", "<title>B"));
  assert.equal(changed.status, 1);
  assert.equal(JSON.parse(changed.stdout).refusals[0].code, "content-digest-mismatch");
});

test("verify distinguishes a different renderer release from altered page content", () => {
  const other = html.replace(manifest, manifest.replace('"moduleVersion":"2.0.0"', '"moduleVersion":"2.0.1"'));
  const altered = html.replace("<title>A", "<title>B");
  assert.equal(verify(other).refusals[0].code, "unsupported-renderer-version");
  assert.equal(verify(altered).refusals[0].code, "content-digest-mismatch");
  const reported = cli(["verify", "-"], other);
  assert.equal(reported.status, 1);
  assert.equal(JSON.parse(reported.stdout).refusals[0].code, "unsupported-renderer-version");
});

test("both drawing contracts validate phoneScene and include its static content in the digest", async () => {
  const input = change(document => {
    const view = document.context.visuals[0].data;
    view.phoneScene = structuredClone(view.scene);
    view.phoneScene.cards[0].title = "Abri bis";
    const native = structuredClone(nativeDiagram);
    native.phoneScene = structuredClone(native.scene);
    const extension = native.phoneScene.extensions[0];
    extension.source = extension.source.replace("Float gauge", "Phone gauge");
    extension.contentHash = hashContent(extension.source);
    document.context.visuals.push(native);
  });
  const page = await build(input, images);
  const staticHtml = page.slice(0, page.indexOf('<script id="dossier-data"'));
  assert(staticHtml.includes("Abri bis"));
  assert(staticHtml.includes("Phone gauge"));
  assert.equal(staticHtml.match(/data-variant="phone"/g)?.length, 4);
  assert(verify(page).ok);
  assert.equal(verify(page.replace("Phone gauge", "Replaced gauge")).refusals[0].code, "content-digest-mismatch");

  const wrongView = structuredClone(input);
  wrongView.root.document.context.visuals[0].data.phoneScene.links[0].to = "unknown";
  assert((await check(wrongView, images)).refusals.some(issue => issue.path.endsWith("/data/phoneScene/links/0/to")));

  const wrongNative = structuredClone(input);
  wrongNative.root.document.context.visuals.at(-1).phoneScene.extensions[0].source = "{";
  assert((await check(wrongNative, images)).refusals.some(issue => issue.path.endsWith("/phoneScene")));
});

test("phones get the drawing as cards, two across, with the link targets", async () => {
  const input = change(document => {
    document.context.visuals.push(structuredClone(nativeDiagram));
  });
  const page = await build(input, images);
  const phone = id => page.slice(page.indexOf(`data-dossier-drawing="${id}" data-variant="phone"`)).split("</details>")[0].replace(/<!--.*?-->/g, "").replace(/\s+/g, " ");
  for (const id of ["atlas", "water-network"]) {
    assert(!phone(id).includes("<svg"), "the phone view holds no scaled drawing");
    assert.match(phone(id), /--dossier-phone-title:15px;--dossier-phone-text:13px;--dossier-phone-kicker:12px;--dossier-phone-link:12.5px/);
  }
  assert.match(phone("atlas"), /data-phone-link="eau">Eau → <b>Bac<\/b>/);
  assert.match(phone("water-network"), /Water level → <b>Rain tank<\/b>/);
  assert(phone("water-network").indexOf("Rain tank") < phone("water-network").indexOf("Potting shed"), "the authored root order is kept");
  assert(verify(page).ok);
});

test("phone link lines use the label authored in the presentation", () => {
  const visual = structuredClone(nativeDiagram);
  const extension = visual.scene.extensions[0];
  extension.source = JSON.stringify({ ...JSON.parse(extension.source), relations: { "relation:reading": { label: "Depth" } } });
  const [, shed] = phoneCards(visual);
  assert.deepEqual(shed.children[0].links, [{ id: "relation:reading", label: "Depth", target: "Rain tank" }]);
});

test("phone cards pair up, and a small or single-column view is refused", () => {
  const card = (id, parent) => ({ id, title: id, type: "node", parent });
  const visual = cards => ({ kind: "component", data: { scene: { cards, links: [] } } });
  const nodes = phoneCards(visual([card("a"), card("zone"), card("b", "zone"), card("c", "zone"), card("d"), card("e")]));
  assert.deepEqual(nodes.map(node => [node.id, node.wide]), [["a", true], ["zone", true], ["d", false], ["e", false]]);
  assert.deepEqual(nodes[1].children.map(node => node.wide), [false, false]);
  const single = phoneCards(visual([card("north"), card("oak", "north"), card("south"), card("elm", "south")]));
  assert.deepEqual(single.map(node => node.wide), [false, false], "zones with one card share a row");
  assert.deepEqual(phoneProblems(nodes), []);
  assert.deepEqual(phoneProblems(phoneCards(visual([card("alone")]))), []);
  assert.deepEqual(phoneProblems(nodes, { title: 13, text: 11, kicker: 11, link: 10 }).map(problem => problem.code), Array(4).fill("phone-text-size"));
  assert.deepEqual(phoneProblems(single.map(node => ({ ...node, wide: true, children: [] }))).map(problem => problem.code), ["phone-columns"]);
});

test("phone cards number sequence messages in step order and keep participants in theirs", () => {
  const participant = (id, order) => ({ id: "entity:" + id, profile: "sequence@1", type: "participant",
    attributes: { name: { kind: "text", value: id }, order: { kind: "quantity", value: order, unit: "index" } } });
  const message = (from, to, label, step) => ({ id: "relation:" + label, profile: "sequence@1", type: "message",
    endpoints: [{ role: "from", target: "entity:" + from }, { role: "to", target: "entity:" + to }],
    attributes: { label: { kind: "text", value: label }, kind: { kind: "enum", value: "sync" }, step: { kind: "quantity", value: step, unit: "index" } } });
  const byId = records => Object.fromEntries(records.map(record => [record.id, record]));
  const scene = { ...nativeDiagram.scene, profileRefs: ["sequence@1"], extensions: [],
    entities: byId([participant("gateway", 1), participant("client", 0)]),
    relations: byId([message("gateway", "client", "accepted", 1), message("client", "gateway", "order", 0)]) };
  assert.deepEqual(phoneCards({ ...nativeDiagram, scene }).map(node => [node.title, node.links.map(link => link.label)]),
    [["client", ["1. order"]], ["gateway", ["2. accepted"]]]);
});
