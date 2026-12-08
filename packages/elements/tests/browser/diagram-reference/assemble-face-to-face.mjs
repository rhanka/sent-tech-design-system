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
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { disposeChromiumHome, launchOptions, makeChromiumHome } from "./capture.mjs";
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

/** The plates of one fixture, in the order the plan lists them. The profile is
 * the one the fixture's own scene declares, filled by `profileOf` below: the
 * header said « dossier » on every plate (P2-4). */
const PLATE_SPECS = [
  { key: "412", viewportLabel: "412x915", theme: "light", width: 412 },
  { key: "1440", viewportLabel: "1440x900", theme: "light", width: 1440 },
  // G4 receives the dark 412 plate; it is a whole plate, not a third slot.
  { key: "412-dark", viewportLabel: "412x915", theme: "dark", width: 412 },
];

/** The profile the fixture's scene declares (`process@1`, `generic@2`, …). The
 * capture records the scene it built, so the header names what was rendered. */
function profileOf(result) {
  const declared = result.profile ?? result.measurements?.profile;
  if (typeof declared === "string" && declared !== "") return declared;
  const scene = (result.dossier?.sections ?? []).find((s) => s.kind === "diagram")?.scene;
  const refs = Array.isArray(scene?.profileRefs) ? scene.profileRefs.filter((r) => typeof r === "string") : [];
  return refs.length > 0 ? refs.join(" + ") : "profile not specified by the fixture";
}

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
const headerFor = (spec, profile) => `RENDU ACTUEL — ${spec.viewportLabel}${spec.theme === "dark" ? " sombre" : ""}, ${profile}, elements ${elements.version}, ${String(elements.commit).slice(0, 12)}, ${spec.width}px`;

const platesDir = path.join(OUT_DIR, "plates");
mkdirSync(platesDir, { recursive: true });

const chromiumHome = makeChromiumHome();
// The profile link and its directory go away on every exit path (P2-1).
process.on("exit", () => disposeChromiumHome(chromiumHome));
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

/** The full-viewport capture a clip was cut from, and the rectangle it was cut
 * with. `--verify` compares the plate's right half with that region of this
 * file, so the manifest has to name both (P2-3). */
function fullFor(result, viewportLabel, theme) {
  const wanted = `${viewportLabel}-${theme}-live-fit`;
  const capture = (result.captures ?? []).find((c) => c.variant === wanted);
  const relative = capture?.screenshot;
  const rect = capture?.clipRect ?? null;
  if (typeof relative !== "string" || relative === "" || rect === null) return { file: null, rect: null };
  const full = path.join(OUT_DIR, relative);
  return existsSync(full) ? { file: relative, rect } : { file: null, rect: null };
}

/** The failing criteria of one width, as a sorted list: two widths differ when
 * their lists differ, whatever the order the collector walked them in. */
function failingOf(result, viewportLabel, theme) {
  const captures = (result.captures ?? []).filter((c) => typeof c.variant === "string"
    && (theme === undefined ? c.variant.startsWith(viewportLabel) : c.variant.startsWith(`${viewportLabel}-${theme}-live-fit`)));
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
    headerRight: headerFor(spec, profileOf(result)),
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
    profile: profileOf(result),
    part: PART_OF(result.fixture),
    width: spec.width,
    theme: spec.theme,
    viewport: spec.viewportLabel,
    leftFile: targetBuf !== null ? path.basename(targetPath) : null,
    rightFile: role.kind === "render" ? role.file : null,
    // The full-viewport capture the clip was cut from, and the rectangle it was
    // cut with: `--verify` compares the right half with that region (P2-3).
    rightFullFile: role.kind === "render" ? role.fullFile ?? null : null,
    clipRect: role.kind === "render" ? role.clipRect ?? null : null,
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

  if (result.status === "capture-error" || result.status === "error") {
    // A capture error is a harness failure, never an absence: printing
    // « ABSENT — The build refused this family » over a broken capture would
    // tell the reader the renderer refused a figure it never produced (P2-2).
    console.error(`assemble: ${result.fixture} could not be captured (${result.status}): ${String(result.error ?? result.refusal ?? "").slice(0, 400)}`);
    process.exit(1);
  }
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
    const full = fullFor(result, spec.viewportLabel, spec.theme);
    const clipBuf = readFileSync(clipPath);
    await writePlate(result, spec, {
      targetPath,
      targetBuf,
      role: { kind: "render", buffer: clipBuf, file: path.relative(OUT_DIR, clipPath), fullFile: full.file, clipRect: full.rect },
    });
  }
}

// §4.6: the 360 capture is embedded as a third plate only when its failing set
// differs from the 412 one. Both sets are read on the LIGHT fit capture: the
// comparison mixed the 360 light capture with the 412 light and dark ones, so
// the dark verdicts alone could open a 360 plate that showed nothing new (P2-6).
const thirdPlates = new Map();
for (const result of results) {
  if (result.status !== "rendered") continue;
  if (failingOf(result, "360x800", "light").join(",") === failingOf(result, "412x915", "light").join(",")) continue;
  const clipPath = clipFor(result, "360x800", "light");
  if (clipPath === null || !existsSync(clipPath)) continue;
  const { targetPath, buffer: targetBuf } = targetOf(result);
  const full = fullFor(result, "360x800", "light");
  const clipBuf = readFileSync(clipPath);
  const entry = await writePlate(result, { key: "360", viewportLabel: "360x800", theme: "light", width: 360 }, {
    targetPath,
    targetBuf,
    role: { kind: "render", buffer: clipBuf, file: path.relative(OUT_DIR, clipPath), fullFile: full.file, clipRect: full.rect },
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
// PLAN.md §4.5: each part stays under 950 000 bytes of canonical JSON. The 412
// plates (and the 360 third plate, which is read at 412) belong to the main part
// of their family and never leave it; when a part overflows, what moves to the
// continuation part is the 1440 plates, last family first, in referential order.
// The previous packing split in fixture order, so the 412 plates of every later
// family ended up in a continuation part (P2-5).
const plateEstimate = (e) => Buffer.byteLength(JSON.stringify({
  fixture: e.entry.fixture,
  width: e.entry.width,
  theme: e.entry.theme,
  plate: e.plateBase64,
  third: thirdPlates.get(e.entry.fixture) ?? null,
}));
// `written` is in referential order (results are sorted by family), so the
// families of a part are already ordered last-family-first once reversed.
const moved = new Set();
const parts = new Map();
const packOf = (partNumber) => {
  if (!parts.has(partNumber)) parts.set(partNumber, { part: partNumber, entries: [] });
  return parts.get(partNumber);
};
for (const entry of written) packOf(entry.entry.part).entries.push(entry);

const overLimit = (entries) => entries.reduce((sum, e) => sum + plateEstimate(e) + 2, 0) > PART_LIMIT;
for (const part of parts.values()) {
  const movable = [...part.entries].filter((e) => e.entry.width !== 412).reverse();
  while (overLimit(part.entries) && movable.length > 0) {
    const entry = movable.shift();
    moved.add(entry);
    part.entries = part.entries.filter((e) => e !== entry);
  }
}

/** The plates are written in the part order the plan gives: every main part in
 * referential order, then the continuation parts that took the moved plates,
 * each keeping the order of the families it serves. */
const ordered = [...parts.values()].sort((a, b) => a.part - b.part);
const bodies = ordered.map((part) => ({
  part: part.part,
  entries: part.entries.map(({ entry, plateBase64 }) => ({
    fixture: entry.fixture,
    family: entry.family,
    width: entry.width,
    theme: entry.theme,
    targetMissing: entry.targetMissing,
    plate: plateBase64,
    third: thirdPlates.get(entry.fixture) ?? null,
  })),
}));
for (const entry of written) {
  if (!moved.has(entry)) continue;
  bodies.push({
    part: entry.entry.part,
    continuation: true,
    entries: [{
      fixture: entry.entry.fixture,
      family: entry.entry.family,
      width: entry.entry.width,
      theme: entry.entry.theme,
      targetMissing: entry.entry.targetMissing,
      plate: entry.plateBase64,
      third: thirdPlates.get(entry.fixture) ?? null,
    }],
  });
}

// The parts of a previous run are gone before the first one is written: a part
// file left over from an earlier packing would be built into the dossier as if
// the current run had produced it (P2-2).
for (const name of readdirSync(OUT_DIR)) {
  if (/^dossier-part-\d+\.json$/.test(name)) rmSync(path.join(OUT_DIR, name));
}

for (const [index, body] of bodies.entries()) {
  const writtenBody = {
    contract: "dossier-plates/1",
    part: index + 1,
    ofPart: body.part,
    entries: body.entries,
  };
  const bytes = Buffer.byteLength(canonicalJson(writtenBody));
  if (bytes > LIMIT) {
    console.error(`assemble: part ${index + 1} of dossier part ${body.part} exceeds ${LIMIT} (${bytes} bytes): a single 412 plate does not fit, so it cannot be moved`);
    process.exit(1);
  }
  const file = path.join(OUT_DIR, `dossier-part-${index + 1}.json`);
  writeFileSync(file, `${canonicalJson(writtenBody)}\n`);
  const widths = [...new Set(body.entries.map((e) => e.width))].sort((a, b) => a - b).join(", ");
  console.log(`part ${index + 1} (dossier part ${body.part}${body.continuation ? ", 1440 continuation" : ""}): ${body.entries.length} plates at ${widths} px, ${bytes} bytes → ${file}`);
}
// No 412 plate may leave its main part: that is the rule §4.5 states, and the
// packing above can only move a plate whose width is not 412.
const strays = written.filter((e) => e.entry.width === 412 && moved.has(e));
if (strays.length > 0) {
  console.error(`assemble: ${strays.length} 412 plate(s) left their main part (${strays.map((e) => e.entry.fixture).join(", ")})`);
  process.exit(1);
}
console.log(`plates pack: ${written.length} plates, ${moved.size} 1440 plate(s) moved to a continuation part, every 412 plate kept in its main part`);
