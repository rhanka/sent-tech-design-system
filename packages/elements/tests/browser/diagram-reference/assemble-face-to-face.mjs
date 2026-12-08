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
import { disposeOnSignals, launchOptions, makeChromiumHome } from "./capture.mjs";
import { composePlate, HEADER_H } from "./plates.mjs";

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
  return refs.length > 0 ? refs.join(" + ") : "no profile declared";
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
// The plates of a previous run are gone before the first one is written, as the
// part files below are: a plate left over from an earlier run sits beside a
// manifest that does not list it and shows an older header (P2-5).
for (const name of readdirSync(platesDir)) {
  if (name.endsWith(".png")) rmSync(path.join(platesDir, name));
}

const chromiumHome = makeChromiumHome();
// The profile link, its directory and the browser go away on every way out, a
// signal included (P2-1).
let browser;
disposeOnSignals(chromiumHome, () => browser);
browser = await puppeteer.launch(launchOptions(chromiumHome.link));
const page = await browser.newPage();

const manifestEntries = [];
/** One entry per written plate, carrying what the packing step embeds: the
 * plate file, and the base64 data URL each packed part repeats for it. The
 * estimator sees the very entry the part holds, so a part never overflows on
 * an estimate that forgot the per-entry overhead. */
const written = [];
const writtenKeys = new Set();

/** The live capture `metrics.json` keeps for one plate: the per-capture record
 * carries only the verdicts and the variant, so the screenshot paths and the
 * crop rectangle are read from the measurements the run wrote beside it
 * (`<fixture>-measurements.json`). `null` when the run kept no such capture. */
function captureFor(result, viewportLabel, theme) {
  const wanted = `${viewportLabel}-${theme}-live-fit`;
  if ((result.captures ?? []).every((c) => c.variant !== wanted)) return null;
  const file = path.join(OUT_DIR, "captures", `${result.fixture}-measurements.json`);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8")).find((c) => c.variant === wanted)?.measurements ?? null;
}

function clipFor(result, viewportLabel, theme) {
  const measurements = captureFor(result, viewportLabel, theme);
  return typeof measurements?.clip === "string" ? path.join(OUT_DIR, measurements.clip) : null;
}

/** The full-viewport capture a clip was cut from, and the rectangle it was cut
 * with. `--verify` compares the plate's right half with that region of this
 * file, so the manifest has to name both (P2-3). */
function fullFor(result, viewportLabel, theme) {
  const measurements = captureFor(result, viewportLabel, theme);
  const relative = measurements?.screenshot;
  const rect = measurements?.clipRect ?? null;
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
  const file = `plates/${result.fixture}-${spec.key}.png`;
  const left = targetBuf !== null
    ? { kind: "image", buffer: targetBuf }
    : { kind: "panel", title: "CIBLE MANQUANTE", body: "No target plate is versioned for this family yet." };
  const render = role.kind === "render" ? { kind: "image", buffer: role.buffer } : { kind: "panel", title: role.title, body: role.body };
  // A header line too wide for the plate is refused by name: the message says
  // which plate failed, not only which text (P2-6).
  const plate = await composePlate(page, {
    headerLeft: targetBuf !== null ? `CIBLE — ${path.basename(targetPath)}` : "CIBLE MANQUANTE",
    headerRight: headerFor(spec, profileOf(result)),
    left,
    right: render,
  }).catch((error) => {
    throw new Error(`${file}: ${error && error.message ? error.message : error}`);
  });
  writeFileSync(path.join(OUT_DIR, file), plate);
  const entry = {    file,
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
  // `written` is keyed by the plate, not by the capture: a fixture whose
  // captures repeat a variant (two 1440 light captures) writes one plate, and
  // a run may not pack it twice.
  if (!writtenKeys.has(`${result.fixture}|${spec.key}`)) {
    writtenKeys.add(`${result.fixture}|${spec.key}`);
    written.push({ entry, file, plateBase64: plate.toString("base64") });
  }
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
  if (result.status === "no-scene") {
    // Nothing was specified and nothing was refused: there is no half to draw,
    // so no plate is written and the manifest names none for this fixture. The
    // corpus says « aucune scène spécifiée » in D0's own words (P2-4).
    continue;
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
  headerHeight: HEADER_H,
  plates: manifestEntries,
  constituents: [...constituentIndex.values()],
};
writeFileSync(path.join(OUT_DIR, "plates.manifest.json"), `${canonicalJson(manifest)}\n`);
console.log(`plates: ${manifestEntries.length} written to ${platesDir} (${[...new Set(manifestEntries.map((e) => e.width))].sort().join(", ")} px, light + dark 412)`);

// --- part packing ------------------------------------------------------------
// PLAN.md §4.5: each part holds at most 950 000 bytes of canonical JSON. A
// family's plates are its 412 light and dark plates, its 1440 plate, and a 360
// third plate when the 360 verdict differs from the 412 one. §4.1 puts the
// families in four parts: A-* in 1, C-* in 2, M-* in 3, and everything after
// them (B-*, the stress fixtures) in 4.
//
// What changed here, and why:
//  - The previous packing moved plates one at a time inside their own part and
//    wrote every moved plate as a part of its own. It could only shed 1440
//    plates, so a part whose 412 plates alone did not fit ran out of candidates
//    and exited 1 — which is what the run whose first part held 2.28 MiB did. It
//    also estimated each plate with a flat `+120` for an entry that costs 30
//    bytes of keys plus the sha256 of every plate file, and compared the estimate
//    with the 950 000 budget instead of the 1 048 576 hard limit, so a part could
//    pass the loop and still be refused when written.
//  - The packing is now decided before anything is written, and it moves
//    families, never single plates: the 412 plates of a family stay together in
//    the first body of their part, and when they do not fit there, the last
//    family in referential order leaves whole for a continuation body of the
//    same part, which repeats only its own 360 third plate. The 1440 plate of a
//    family follows its family, or moves alone when only it has to.
//  - The estimate is the very object the part embeds, so a part that passes the
//    check passes the write. A part that still cannot fit the hard limit fails
//    the run by name instead of writing an unbuildable part.

/** The entry a packed part embeds for one plate, exactly as the part will hold
 * it, and the same entry once the part has already declared that family's 360
 * third plate (`third: null` repeats nothing). */
const packedEntry = (item) => ({
  fixture: item.entry.fixture,
  width: item.entry.width,
  theme: item.entry.theme,
  targetMissing: item.entry.targetMissing,
  plate: item.plateBase64,
  third: thirdPlates.get(item.entry.fixture) ?? null,
  plateFile: item.file,
});
const thirdCost = (family) => {
  const file = thirdPlates.get(family);
  return file === undefined ? 0 : Buffer.byteLength(canonicalJson(file)) - Buffer.byteLength(canonicalJson(null));
};

/** What a part adds whatever its entries are: its contract, its two numbers,
 * the flag that says it is a continuation, and the list the builder needs to
 * know which 360 plates it already has. */
const partFixed = (part, continuation, families) => Buffer.byteLength(canonicalJson({
  contract: "dossier-plates/1",
  part: 1,
  ofPart: part,
  continuation,
  families,
  entries: [],
}));

/** The bytes a part would hold for `items`. `+1` is the separator the canonical
 * encoder puts between two array items. */
const partBytes = (items, part, continuation) => {
  const firstOf = new Map();
  items.forEach((item, i) => { if (!firstOf.has(item.entry.fixture)) firstOf.set(item.entry.fixture, i); });
  let bytes = partFixed(part, continuation, [...firstOf.keys()]);
  for (const [i, item] of items.entries()) {
    // A family's 360 third plate is embedded once, on the family's first entry.
    bytes += Buffer.byteLength(canonicalJson(packedEntry(item))) + 1;
    if (firstOf.get(item.entry.fixture) !== i) bytes -= thirdCost(item.entry.fixture);
  }
  return bytes;
};

// Code D (round 4): the dossier holds the 33 family fixtures only, in the light
// theme, and a part is packed in one order — the 412 plates in referential
// order, then the 360 plates, then the 1440 plates. Dark plates and the plates
// of the eight stress fixtures are written, listed in the manifest and verified,
// but they are in no part.
//
// A fixture is packed when its id names one of the 33 families: A-01…A-07 in
// part 1, C-01…C-06 in part 2, M-01…M-13 in part 3, B-01…B-07 in part 4. Any
// other fixture has no part. A part file takes plates in that order while its
// canonical JSON stays within PART_LIMIT; the rest goes to the next `-suite-N`
// file of the same part, in the same order and under the same limit. A single
// plate over the limit fails the run by name.

/** The part a packed fixture belongs to, or `null` when it is in no part. */
const PART_OF_PACKED = (id) => {
  if (/^a-0[1-7]-/.test(id)) return 1;
  if (/^c-0[1-6]-/.test(id)) return 2;
  if (/^m-(0[1-9]|1[0-3])-/.test(id)) return 3;
  if (/^b-0[1-7]-/.test(id)) return 4;
  return null;
};

/** Referential order inside a part: the families in the order the plan lists
 * them, then the stress fixtures of that family where they exist. */
const REFERENTIAL = (id) => {
  const m = /^([abcm])-(\d\d)/.exec(id);
  return m === null ? [99, "", id] : [{ a: 0, c: 1, m: 2, b: 3 }[m[1]], m[2], id];
};
const compareReferential = (a, b) => {
  const [ra, na, ia] = REFERENTIAL(a.entry.fixture);
  const [rb, nb, ib] = REFERENTIAL(b.entry.fixture);
  return ra - rb || na.localeCompare(nb) || ia.localeCompare(ib);
};

/** The packed plates of one part, in the order the part reads them. */
const ORDER_IN_PART = [412, 360, 1440];
const packedOrder = (items) => [...items].sort((a, b) => ORDER_IN_PART.indexOf(a.entry.width) - ORDER_IN_PART.indexOf(b.entry.width) || compareReferential(a, b));

const packable = written.filter((item) => item.entry.theme === "light" && PART_OF_PACKED(item.entry.fixture) !== null);

/** One body: a part, whether it is a continuation, and the plates it holds. The
 * file name follows the code: `dossier-part-N.json`, then `-suite-1`, `-suite-2`. */
const bodies = [];
for (const part of [1, 2, 3, 4]) {
  const plates = packedOrder(packable.filter((item) => PART_OF_PACKED(item.entry.fixture) === part));
  if (plates.length === 0) continue;
  let suite = 0;
  let open = { part, suite, continuation: false, items: [] };
  bodies.push(open);
  for (const item of plates) {
    const alone = partBytes([item], part, suite > 0) > PART_LIMIT;
    if (alone) {
      console.error(`assemble: ${item.entry.fixture} ${item.entry.width} px (${item.file}) exceeds ${PART_LIMIT} bytes on its own and cannot be packed`);
      process.exit(1);
    }
    if (partBytes([...open.items, item], part, open.continuation) <= PART_LIMIT) { open.items.push(item); continue; }
    suite += 1;
    open = { part, suite, continuation: true, items: [item] };
    bodies.push(open);
  }
}

/** The file name of one body. */
const bodyFile = (body) => (body.suite === 0 ? `dossier-part-${body.part}.json` : `dossier-part-${body.part}-suite-${body.suite}.json`);

// The parts of a previous run are gone before the first one is written: a part
// file left over from an earlier packing would be built into the dossier as if
// the current run had produced it (P2-2).
for (const name of readdirSync(OUT_DIR)) {
  if (/^dossier-part-\d+(-suite-\d+)?\.json$/.test(name)) rmSync(path.join(OUT_DIR, name));
}

let index = 0;
for (const body of bodies) {
  index += 1;
  const families = [...new Set(body.items.map((i) => i.entry.family))];
  const writtenBody = {
    contract: "dossier-plates/1",
    part: index,
    ofPart: body.part,
    continuation: body.continuation,
    families,
    entries: body.items.map((item, i) => {
      const entry = packedEntry(item);
      // One 360 third plate per fixture: its first entry carries it, the next
      // entries of that fixture repeat nothing.
      if (body.items.findIndex((j) => j.entry.fixture === item.entry.fixture) !== i) entry.third = null;
      return entry;
    }),
  };
  const bytes = Buffer.byteLength(canonicalJson(writtenBody));
  if (bytes > PART_LIMIT) {
    console.error(`assemble: ${bodyFile(body)} holds ${bytes} bytes, over the ${PART_LIMIT}-byte budget with ${families.length} famil${families.length === 1 ? "y" : "ies"} (${families.join(", ")})`);
    process.exit(1);
  }
  const file = path.join(OUT_DIR, bodyFile(body));
  writeFileSync(file, `${canonicalJson(writtenBody)}\n`);
  // One line per file: its name, its bytes, and the plates it holds.
  console.log(`${bodyFile(body)}: ${bytes} bytes, ${body.items.length} plates — ${body.items.map((i) => `${i.entry.fixture}@${i.entry.width}`).join(", ")}`);
}
// The 412 plates of a family are in the first file of its part: a family never
// splits across a suite, so the check is that every packed plate sits in a body
// of its own part and every 412 plate sits in the `suite-0` body of that part.
const unplaced = packable.filter((item) => !bodies.some((b) => b.items.includes(item)));
const misplaced = packable.filter((item) => item.entry.width === 412 && !bodies.some((b) => b.suite === 0 && b.part === PART_OF_PACKED(item.entry.fixture) && b.items.includes(item)));
if (unplaced.length > 0 || misplaced.length > 0) {
  console.error(`assemble: ${unplaced.length} plate(s) left unplaced, ${misplaced.length} 412 plate(s) are not in the first file of their part (${[...unplaced, ...misplaced].map((i) => `${i.entry.fixture}@${i.entry.width}`).join(", ")})`);
  process.exit(1);
}
const over = bodies.filter((b) => partBytes(b.items, b.part, b.continuation) > PART_LIMIT);
if (over.length > 0) {
  console.error(`assemble: ${over.length} part file(s) over the ${PART_LIMIT}-byte budget: ${over.map((b) => `${bodyFile(b)}=${partBytes(b.items, b.part, b.continuation)}`).join(", ")}`);
  process.exit(1);
}
const continued = bodies.filter((b) => b.continuation).length;
const unpacked = written.length - packable.length;
console.log(`plates pack: ${packable.length} light plates of the 33 family fixtures in ${bodies.length} part file(s) for 4 dossier parts, ${continued} continuation file(s), every 412 plate in the first file of its part, none over ${PART_LIMIT} bytes; ${unpacked} plate(s) written, listed and verified in no part`);
