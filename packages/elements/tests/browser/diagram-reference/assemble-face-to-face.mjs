/**
 * Face-to-face dossier assembler (RD-01 harness, PLAN.md §4).
 *
 *   node assemble-face-to-face.mjs [--out <dir>] [--targets <dir>]
 *
 * Reads `metrics.json` + the capture clips produced by `capture.mjs` and:
 *  1. composes, per fixture, the composite plates PLAN.md §4.3 asks for: the
 *     live figure at 412 and at 1440 in light, plus the dark 412 plate G4
 *     reads; the grey « ABSENT » panel with the exact refusal text for a
 *     family the build refuses, « CIBLE MANQUANTE » when no target plate is
 *     versioned. Every plate written is listed in `plates.manifest.json` with
 *     the sha256 of its constituents and of itself;
 *  2. adds the 360 plate when its failing set differs from the 412 one
 *     (PLAN.md §4.6), and lists it in the manifest like any other plate;
 *  3. packs the plates into dossier parts of at most 950 000 bytes of
 *     canonical JSON (limit 1 048 576), per part and in referential order:
 *     the plates of a part that the running part cannot hold become the
 *     continuation part, and the 1440 plates of a part never move into
 *     another part's list.
 *
 * Run `node plates.mjs --verify --out <dir>` afterwards to check every
 * plate pixel for pixel against its constituents.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchOptions, makeChromiumHome } from "./capture.mjs";
import { composePlate } from "./plates.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..", "..", "..", "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1];
};
const OUT_DIR = path.resolve(opt("--out", path.join(REPO_ROOT, "tmp", "diagram-reference")));
const TARGETS_DIR = path.resolve(opt("--targets", path.join(REPO_ROOT, "spec", "diagram-reference", "targets")));
const PART_LIMIT = 950_000;
const LIMIT = 1_048_576;

const { canonicalJson } = await import("@sentropic/focus/editing");
const puppeteer = await import("puppeteer-core");

/** Referential order (§4): A, C, M, B, then stress fixtures. */
const FAMILY_RANK = (id) => {
  if (/^a-/.test(id)) return 0;
  if (/^c-/.test(id)) return 1;
  if (/^m-/.test(id)) return 2;
  if (/^b-/.test(id)) return 3;
  return 4;
};

/** The part of the dossier every fixture belongs to (PLAN.md §4.1). */
const PART_OF = (id) => {
  if (/^a-/.test(id)) return 1;
  if (/^c-/.test(id)) return 2;
  if (/^m-/.test(id)) return 3;
  return 4;
};

/** The plates of one fixture, in the order the plan lists them. */
const PLATE_SPECS = [
  { key: "412", viewportLabel: "412x915", theme: "light", width: 412, profile: "dossier" },
  { key: "1440", viewportLabel: "1440x900", theme: "light", width: 1440, profile: "dossier" },
  // G4 receives the dark 412 plate; it is a whole plate, not a third slot.
  { key: "412-dark", viewportLabel: "412x915", theme: "dark", width: 412, profile: "dossier" },
];

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const metricsPath = path.join(OUT_DIR, "metrics.json");
if (!existsSync(metricsPath)) {
  console.error(`assemble: ${metricsPath} not found — run capture.mjs first.`);
  process.exit(1);
}
const metrics = JSON.parse(readFileSync(metricsPath, "utf8"));
const results = [...(metrics.results ?? [])].sort((a, b) => FAMILY_RANK(a.fixture) - FAMILY_RANK(b.fixture) || a.fixture.localeCompare(b.fixture));

const elements = metrics.elements ?? { version: "unknown", commit: "unknown" };
/** The header of every plate names the profile the figure was rendered with,
 * the package version, the commit and the width (PLAN.md §4.4). */
const headerFor = (spec) => `RENDU ACTUEL — ${spec.viewportLabel}${spec.theme === "dark" ? " sombre" : ""}, ${spec.profile}, elements ${elements.version}, ${String(elements.commit).slice(0, 12)}, ${spec.width}px`;

const platesDir = path.join(OUT_DIR, "plates");
mkdirSync(platesDir, { recursive: true });

const chromiumHome = makeChromiumHome();
const browser = await puppeteer.launch(launchOptions(chromiumHome.link));
const page = await browser.newPage();

const manifestEntries = [];
/** One entry per written plate, carrying what the packing step embeds. */
const written = [];

function clipFor(result, viewportLabel, theme) {
  const wanted = `${viewportLabel}-${theme}-live-fit`;
  const capture = (result.captures ?? []).find((c) => c.variant === wanted);
  return capture?.clip ? path.join(OUT_DIR, capture.clip) : null;
}

/** The failing criteria of one width, as a sorted list: two widths differ when
 * their lists differ, whatever the order the collector walked them in. */
function failingOf(result, viewportLabel) {
  const captures = (result.captures ?? []).filter((c) => typeof c.variant === "string" && c.variant.startsWith(viewportLabel));
  const ids = captures.flatMap((c) => Object.entries(c.verdicts ?? {}).filter(([, v]) => v?.verdict === "fail").map(([k]) => k));
  return [...new Set(ids)].sort();
}

function targetOf(result) {
  const targetPath = result.target ? path.join(TARGETS_DIR, path.basename(result.target)) : null;
  const buffer = targetPath !== null && existsSync(targetPath) ? readFileSync(targetPath) : null;
  return { targetPath, buffer };
}

/** Write one plate and its manifest entry. A plate whose right half is the
 * ABSENT or CIBLE MANQUANTE panel carries that role instead of a render file,
 * so `--verify` compares exactly the halves that came from disk. */
async function writePlate(result, spec, { targetPath, targetBuf, role, refusal }) {
  const left = targetBuf !== null
    ? { kind: "image", buffer: targetBuf }
    : { kind: "panel", title: "CIBLE MANQUANTE", body: "No target plate is versioned for this family yet." };
  const render = role.kind === "render" ? { kind: "image", buffer: role.buffer } : { kind: "panel", title: role.title, body: role.body };
  const plate = await composePlate(page, {
    headerLeft: targetBuf !== null ? `CIBLE — ${path.basename(targetPath)}` : "CIBLE MANQUANTE",
    headerRight: headerFor(spec),
    left,
    right: render,
  });
  const file = `plates/${result.fixture}-${spec.key}.png`;
  writeFileSync(path.join(OUT_DIR, file), plate);
  const entry = {
    file,
    sha256: sha256(plate),
    fixture: result.fixture,
    family: result.family,
    part: PART_OF(result.fixture),
    width: spec.width,
    theme: spec.theme,
    viewport: spec.viewportLabel,
    leftFile: targetBuf !== null ? path.basename(targetPath) : null,
    rightFile: role.kind === "render" ? role.file : null,
    rightPanel: role.kind === "render" ? null : { title: role.title, body: role.body },
    refusal: refusal ?? null,
    targetMissing: targetBuf === null,
  };
  manifestEntries.push(entry);
  written.push({ entry, plateBase64: plate.toString("base64") });
  return entry;
}

for (const result of results) {
  const { targetPath, buffer: targetBuf } = targetOf(result);

  if (result.status !== "rendered") {
    // D0 shows the current DS state, refusals included: the right half of
    // every plate of the family is the refusal the build really gives.
    for (const spec of PLATE_SPECS) {
      await writePlate(result, spec, {
        targetPath,
        targetBuf,
        role: { kind: "panel", title: "ABSENT", body: result.refusal ?? "The build refused this family." },
        refusal: result.refusal ?? null,
      });
    }
    continue;
  }

  for (const spec of PLATE_SPECS) {
    const clipPath = clipFor(result, spec.viewportLabel, spec.theme);
    if (clipPath === null || !existsSync(clipPath)) {
      console.error(`assemble: missing ${spec.viewportLabel} ${spec.theme} live-fit clip for ${result.fixture}`);
      process.exit(1);
    }
    const clipBuf = readFileSync(clipPath);
    await writePlate(result, spec, {
      targetPath,
      targetBuf,
      role: { kind: "render", buffer: clipBuf, file: path.relative(OUT_DIR, clipPath) },
    });
  }
}

// §4.6: the 360 capture is embedded as a third plate only when its failing set
// differs from the 412 one.
const thirdPlates = new Map();
for (const result of results) {
  if (result.status !== "rendered") continue;
  if (failingOf(result, "360x800").join(",") === failingOf(result, "412x915").join(",")) continue;
  const clipPath = clipFor(result, "360x800", "light");
  if (clipPath === null || !existsSync(clipPath)) continue;
  const { targetPath, buffer: targetBuf } = targetOf(result);
  const clipBuf = readFileSync(clipPath);
  const entry = await writePlate(result, { key: "360", viewportLabel: "360x800", theme: "light", width: 360, profile: "dossier" }, {
    targetPath,
    targetBuf,
    role: { kind: "render", buffer: clipBuf, file: path.relative(OUT_DIR, clipPath) },
  });
  thirdPlates.set(result.fixture, entry.file);
}

await browser.close();

const constituentIndex = new Map();
for (const entry of manifestEntries) {
  for (const [role, file] of [["target", entry.leftFile], ["render", entry.rightFile]]) {
    if (file === null || file === undefined) continue;
    const key = `${role}:${file}`;
    if (constituentIndex.has(key)) continue;
    const full = role === "target" ? path.join(TARGETS_DIR, file) : path.join(OUT_DIR, file);
    const buf = readFileSync(full);
    constituentIndex.set(key, { file, role, bytes: buf.length, sha256: sha256(buf) });
  }
}
const manifest = {
  contract: "diagram-reference-plates/1",
  generatedAt: metrics.generatedAt ?? new Date().toISOString(),
  elements,
  gutter: 24,
  headerHeight: 40,
  plates: manifestEntries,
  constituents: [...constituentIndex.values()],
};
writeFileSync(path.join(OUT_DIR, "plates.manifest.json"), `${canonicalJson(manifest)}\n`);
console.log(`plates: ${manifestEntries.length} written to ${platesDir} (${[...new Set(manifestEntries.map((e) => e.width))].sort().join(", ")} px, light + dark 412)`);

// --- part packing ------------------------------------------------------------
// The plates of one part of the dossier stay in that part: while the running
// part stays under the limit it keeps taking plates, in referential order, and
// a plate that overflows opens the continuation part of the same part number.
const parts = [];
let current = null;
const estimateOf = (entries) => Buffer.byteLength(canonicalJson({
  contract: "dossier-plates/1",
  part: current === null ? 1 : current.number,
  entries: entries.map((e) => ({ fixture: e.entry.fixture, width: e.entry.width, theme: e.entry.theme, plate: e.plateBase64, third: thirdPlates.get(e.entry.fixture) ?? null })),
}));
for (const entry of written) {
  const partNumber = entry.entry.part;
  if (current === null || current.part !== partNumber) {
    if (current !== null) parts.push(current);
    current = { part: partNumber, number: parts.length + 1, entries: [] };
  }
  current.entries.push(entry);
  if (estimateOf(current.entries) > PART_LIMIT && current.entries.length > 1) {
    const last = current.entries.pop();
    parts.push(current);
    current = { part: partNumber, number: parts.length + 1, entries: [last] };
  }
}
if (current !== null) parts.push(current);

for (const [index, part] of parts.entries()) {
  const body = {
    contract: "dossier-plates/1",
    part: index + 1,
    ofPart: part.part,
    entries: part.entries.map((e) => ({ fixture: e.entry.fixture, family: e.entry.family, width: e.entry.width, theme: e.entry.theme, targetMissing: e.entry.targetMissing, plate: e.plateBase64, third: thirdPlates.get(e.entry.fixture) ?? null })),
  };
  const bytes = Buffer.byteLength(canonicalJson(body));
  if (bytes > LIMIT) {
    console.error(`assemble: part ${index + 1} exceeds ${LIMIT} (${bytes} bytes)`);
    process.exit(1);
  }
  const file = path.join(OUT_DIR, `dossier-part-${index + 1}.json`);
  writeFileSync(file, `${canonicalJson(body)}\n`);
  console.log(`part ${index + 1} (dossier part ${part.part}): ${part.entries.length} plates, ${bytes} bytes → ${file}`);
}
