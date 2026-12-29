// From the worktree: node scripts/diagram-view/label-compare.mjs [--seed SCENE_SEED ...]
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "../..");
const source = "packages/diagram-canvas/src";
const baseSeed = 561009;
const sceneCount = 400;
const { values: { seed: replay } } = parseArgs({ options: { seed: { type: "string", multiple: true } } });
const seeds = Array.from({ length: sceneCount }, (_, index) => baseSeed + index);
if (replay?.some(seed => !seeds.includes(Number(seed)))) {
  throw new Error(`Expected a scene seed from ${seeds[0]} to ${seeds.at(-1)}`);
}

function git(...args) {
  return execFileSync("git", args, { cwd: root, maxBuffer: 32 * 1024 * 1024 });
}

async function bundle(tree) {
  const model = join(tree, source, "presentation");
  const { outputFiles } = await build({
    absWorkingDir: root,
    stdin: {
      resolveDir: model,
      contents: [
        'export { layoutScene, resolveSceneAtZoom, shippedSceneRegistry, shippedSceneBindings } from "./diagramSceneModel.ts";',
        'export { cardLineMeasurer } from "./diagramCardModel.ts";',
        ...(tree === root ? ['export { rectsIntersect, rectContainsRect, segmentRectFraction } from "../geometry.ts";'] : []),
        'export { CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_CONTRACT_PIN, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN } from "@sentropic/diagram-core";',
      ].join("\n"),
    },
    alias: { "@sentropic/diagram-core": join(root, "packages/diagram-core/src/index.ts") },
    tsconfigRaw: {},
    bundle: true, write: false, format: "esm", platform: "node", target: "es2022",
  });
  return import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
}

function randomIntegers(seed) {
  // Mulberry32. Each printed seed is sufficient to replay a scene in isolation.
  let state = seed;
  return (min, max) => {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    const fraction = ((bits ^ (bits >>> 14)) >>> 0) / 2 ** 32;
    return min + Math.floor(fraction * (max - min + 1));
  };
}

function fixture(seed, core) {
  const index = seed - baseSeed;
  const integer = randomIntegers(seed);
  const r7 = (index & 1) === 0;
  const targetWidth = (index & 2) === 0 ? 390 : 1440;
  const zoom = (index & 4) === 0 ? 1 : 0.45;
  const folded = (index & 8) !== 0;
  const live = (index & 16) !== 0;
  const cards = index < 16 ? 4 : index >= sceneCount - 16 ? 60 : integer(4, 60);
  const maxLinks = Math.min(200, cards * (cards - 1));
  // Give sparse graphs more coverage while keeping every mode at both extremes.
  const density = integer(0, 999) / 1000;
  const links = index < 16 ? 3 : index >= sceneCount - 16 ? 200 : 3 + Math.floor((maxLinks - 2) * density ** 2);
  const profile = "generic@2";
  const sceneEntities = {};
  const entities = {};
  const relations = {};
  const styles = {};
  const text = value => ({ kind: "text", value });
  function entity(name, type, title) {
    const id = `entity:${name}`;
    entities[id] = { id, profile, type, attributes: { name: text(title) } };
    sceneEntities[`occurrence:e.${name}`] = {
      form: type === "container" ? "container" : "card",
      ...(r7 ? { anatomy: "v2" } : {}),
      text: { title },
    };
    return id;
  }
  function relate(name, type, from, to, attributes = {}) {
    const id = `relation:${name}`;
    const containment = type === "contains";
    relations[id] = {
      id, profile, type, attributes,
      endpoints: [
        { role: containment ? "parent" : "source", target: from },
        { role: containment ? "child" : "target", target: to },
      ],
    };
    return id;
  }
  const zone = entity("zone", "container", "Group");
  const nodes = Array.from({ length: cards }, (_, i) => entity(`card-${i}`, "node", `Card ${i + 1}`));
  for (let i = 0; i < Math.max(2, Math.floor(cards / 4)); i++) {
    relate(`child-${i}`, "contains", zone, nodes[i]);
  }

  const pairs = [];
  for (const from of nodes) for (const to of nodes) if (from !== to) pairs.push([from, to]);
  // Guarantee a labelled link across the group boundary even in the smallest folded case.
  [pairs[cards - 2], pairs[0]] = [pairs[0], pairs[cards - 2]];
  const word = () => Array.from({ length: integer(3, 14) }, () => String.fromCharCode(integer(97, 122))).join("");
  for (let i = 0; i < links; i++) {
    const pick = i === 0 ? 0 : integer(i, pairs.length - 1);
    [pairs[i], pairs[pick]] = [pairs[pick], pairs[i]];
    const [from, to] = pairs[i];
    const label = Array.from({ length: integer(1, 4) }, word).join(" ");
    const id = relate(`link-${i}`, "link", from, to, { label: text(label) });
    if (r7) styles[id] = { strokeStyle: integer(0, 2) === 0 ? "dashed" : "solid", arrowhead: "arrow" };
  }
  return {
    scenario: { seed, cards, links, r7, targetWidth, zoom, folded, live },
    document: {
      documentId: `document:synthetic-${seed}`, schemaVersion: core.CURRENT_SCHEMA_VERSION,
      revision: 1, profileRefs: [profile], typeDefinitions: {},
      entities, relations, ports: {}, resources: {}, extensions: [],
    },
    presentation: {
      contractPin: r7 ? core.DIAGRAM_PRESENTATION_V2_CONTRACT_PIN : core.DIAGRAM_PRESENTATION_CONTRACT_PIN,
      entities: sceneEntities, ...(r7 ? { relations: styles } : {}), legends: {}, categoryTokens: [],
    },
  };
}

function compute(model, fixture, measureLines) {
  const { scenario, document, presentation } = structuredClone(fixture);
  const { seed, r7, targetWidth, zoom, folded } = scenario;
  const input = {
    document, presentation, measureLines, legacyConnectors: !r7, targetWidth, legend: "none",
    registry: model.shippedSceneRegistry, bindings: model.shippedSceneBindings,
    collapsed: folded ? ["occurrence:e.zone"] : [],
  };
  const started = performance.now();
  const result = model.layoutScene(input);
  if (result.status !== "laid-out") throw new Error(`Seed ${seed}: layout status ${result.status}`);
  const scene = model.resolveSceneAtZoom(result, input, zoom, targetWidth);
  const ms = performance.now() - started;
  if (scene.r7Connectors !== r7 || Boolean(scene.nodes.find(node => node.entity === "entity:zone")?.collapsed) !== folded) {
    throw new Error(`Seed ${seed}: connector or fold mode did not take effect`);
  }
  return { result, scene, ms };
}

function splitsWord(text, lines) {
  const letters = value => value.replace(/[^a-z]/gi, "");
  const authored = letters(text);
  if (!authored.startsWith(letters(lines.join("")))) return false;
  const boundaries = new Set();
  let end = 0;
  for (const word of text.match(/[a-z]+/gi) ?? []) {
    end += word.length;
    boundaries.add(end);
  }
  end = 0;
  return lines.slice(0, -1).some(line => {
    end += letters(line).length;
    return end > 0 && end < authored.length && !boundaries.has(end);
  });
}

function arrowTriangle(edge) {
  if (edge.head) {
    const coords = edge.head.path.match(/-?(?:\d*\.)?\d+(?:e[+-]?\d+)?/gi).map(Number);
    return [0, 2, 4].map(i => ({ x: coords[i], y: coords[i + 1] }));
  }
  if (edge.arrowhead === "none" || edge.directed || edge.markers) return undefined;
  // Generic SVG marker: 10.5 world units (legacy: 7 × 1.5 stroke width),
  // viewBox 0 0 10 10, reference point (9, 5), oriented along the final run.
  const tip = edge.points.at(-1);
  const prev = edge.points.findLast(point => point.x !== tip.x || point.y !== tip.y);
  if (!prev) return undefined;
  const length = Math.hypot(tip.x - prev.x, tip.y - prev.y);
  const x = (tip.x - prev.x) / length * 1.05;
  const y = (tip.y - prev.y) / length * 1.05;
  return [
    { x: tip.x + x, y: tip.y + y },
    { x: tip.x - 9 * x - 5 * y, y: tip.y - 9 * y + 5 * x },
    { x: tip.x - 9 * x + 5 * y, y: tip.y - 9 * y - 5 * x },
  ];
}

function metrics(geometry, { scene, result }, { document }) {
  const counts = { splitWord: 0, labelOverLabel: 0, labelOverCard: 0, labelOverHead: 0, leaderAcrossLabel: 0, outsideDrawing: 0 };
  const { rectsIntersect, rectContainsRect, segmentRectFraction } = geometry;
  const cards = scene.nodes.filter(node => node.kind === "card" || node.collapsed).map(node => node.rect);
  // Each triangle is tested against the two box axes and the three triangle normals.
  const heads = scene.edges.flatMap(edge => {
    const triangle = arrowTriangle(edge);
    if (!triangle) return [];
    const axes = [[1, 0], [0, 1], ...triangle.map((point, index) => {
      const next = triangle[(index + 1) % 3];
      return [point.y - next.y, next.x - point.x];
    })];
    return [axes.map(([x, y]) => {
      const dots = triangle.map(point => point.x * x + point.y * y);
      return { x, y, min: Math.min(...dots), max: Math.max(...dots) };
    })];
  });
  for (const [index, label] of scene.labels.entries()) {
    const { occurrence, lines, box, leader } = label;
    const bundle = result.edgeBundles?.[occurrence];
    const relation = result.view.relationOccurrences[occurrence]?.relation;
    const authored = bundle?.label ?? document.relations[relation]?.attributes.label?.value ?? "";
    const split = bundle?.relations && label.bundle?.groups.length
      ? bundle.relations.some((row, i) => splitsWord(row, label.bundle.groups[i]?.lines ?? []))
      : splitsWord(authored, lines);
    counts.splitWord += Number(split);
    counts.labelOverCard += cards.filter(card => rectsIntersect(box, card)).length;
    counts.labelOverHead += heads.filter(axes => axes.every(({ x, y, min, max }) => {
      const origin = box.x * x + box.y * y;
      const dx = box.width * x, dy = box.height * y;
      return origin + Math.min(0, dx) + Math.min(0, dy) < max
        && origin + Math.max(0, dx) + Math.max(0, dy) > min;
    })).length;
    counts.outsideDrawing += Number(!scene.bounds || !rectContainsRect(scene.bounds, box));
    for (const [otherIndex, other] of scene.labels.entries()) {
      if (otherIndex > index && rectsIntersect(box, other.box)) counts.labelOverLabel++;
      if (otherIndex !== index && leader?.some((point, i) =>
        i > 0 && segmentRectFraction(leader[i - 1], point, other.box) > 0)) counts.leaderAcrossLabel++;
    }
  }
  return counts;
}

const mainCommit = git("rev-parse", "origin/main").toString().trim();
const tmp = join(root, "tmp");
mkdirSync(tmp, { recursive: true });
const mainTree = mkdtempSync(join(tmp, "label-compare-"));
let main;
try {
  execFileSync("tar", ["-xf", "-", "-C", mainTree], { input: git("archive", mainCommit, source) });
  main = await bundle(mainTree);
} finally {
  rmSync(mainTree, { recursive: true, force: true });
}

const branch = await bundle(root);
const measure = main.cardLineMeasurer();
const liveMeasure = Object.assign(request => measure(request), { version: "computed-font:synthetic" });
const selected = replay?.map(Number) ?? seeds;
const totals = { main: { labels: 0, ms: 0 }, branch: { labels: 0, ms: 0 } };
let worseScenes = 0;
let slowScenes = 0;

// Warm both copies before collecting timings. Rotate which revision runs first.
for (const model of [main, branch]) compute(model, fixture(baseSeed, main), measure);
console.log(JSON.stringify({ mainCommit, baseSeed, scenes: selected.length }));
for (const [index, seed] of selected.entries()) {
  const test = fixture(seed, main);
  const measurer = test.scenario.live ? liveMeasure : measure;
  const timings = { main: [], branch: [] };
  const samples = {};
  function pair(reverse) {
    for (const name of reverse ? ["branch", "main"] : ["main", "branch"]) {
      samples[name] = compute(name === "main" ? main : branch, test, measurer);
      timings[name].push(samples[name].ms);
    }
  }
  const reverse = seed % 3 === 0;
  pair(reverse);
  // Confirm a timing failure with paired repeats to reduce JIT and scheduling noise.
  if (timings.branch[0] > 50 && timings.branch[0] > 2 * timings.main[0]) {
    pair(!reverse);
    pair(reverse);
  }
  const before = metrics(branch, samples.main, test);
  const after = metrics(branch, samples.branch, test);
  const worse = {};
  for (const key of Object.keys(before)) {
    totals.main[key] = (totals.main[key] ?? 0) + before[key];
    totals.branch[key] = (totals.branch[key] ?? 0) + after[key];
    if (after[key] > before[key]) worse[key] = [before[key], after[key]];
  }
  const ms = {};
  for (const name of ["main", "branch"]) {
    const times = timings[name].sort((a, b) => a - b);
    ms[name] = times[Math.floor(times.length / 2)];
    totals[name].ms += ms[name];
    totals[name].labels += samples[name].scene.labels.length;
  }
  const slow = ms.branch > 50 && ms.branch > 2 * ms.main;
  if (Object.keys(worse).length) worseScenes++;
  if (slow) slowScenes++;
  if (slow || Object.keys(worse).length || replay !== undefined) {
    console.log(JSON.stringify({ ...test.scenario, worse, main: before, branch: after,
      mainMs: +ms.main.toFixed(2), branchMs: +ms.branch.toFixed(2), slow }));
  }
  if (replay === undefined && (index + 1) % 20 === 0) {
    console.log(JSON.stringify({ completed: index + 1 }));
  }
}
for (const side of Object.values(totals)) side.ms = +side.ms.toFixed(2);
console.table(totals);
console.log(`Worse on a count: ${worseScenes}/${selected.length}. Over 50 ms and twice main: ${slowScenes}/${selected.length}.`);
if (worseScenes || slowScenes) process.exitCode = 1;
