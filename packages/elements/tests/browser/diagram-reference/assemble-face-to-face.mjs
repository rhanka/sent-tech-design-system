/**
 * Face-to-face dossier assembler (RD-01 harness, PLAN.md §4).
 *
 *   node assemble-face-to-face.mjs [--out <dir>] [--targets <dir>]
 *
 * Reads `metrics.json` + the capture clips produced by `capture.mjs` and:
 *  1. composes one composite plate per fixture (1440 live-fit clip against
 *     its target plate; ABSENT panels for families the build refuses;
 *     « CIBLE MANQUANTE » when the target file does not exist), written to
 *     `plates/<fixture>.png` with `plates.manifest.json` carrying the
 *     sha256 of every constituent and every plate;
 *  2. packs the plates into dossier parts of at most 950 000 bytes of
 *     canonical JSON (limit 1 048 576): families are added in referential
 *     order; when the next family would overflow the running part, the
 *     1440 plates of the last families move to a continuation part;
 *  3. embeds the 360 plate as a third plate only when the 360 verdict
 *     differs from the 412 verdict for that fixture.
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

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const metricsPath = path.join(OUT_DIR, "metrics.json");
if (!existsSync(metricsPath)) {
  console.error(`assemble: ${metricsPath} not found — run capture.mjs first.`);
  process.exit(1);
}
const metrics = JSON.parse(readFileSync(metricsPath, "utf8"));
const results = [...(metrics.results ?? [])].sort((a, b) => FAMILY_RANK(a.fixture) - FAMILY_RANK(b.fixture) || a.fixture.localeCompare(b.fixture));

const elements = metrics.elements ?? { version: "unknown", commit: "unknown" };
const headerFor = (width) => `RENDU ACTUEL — elements ${elements.version}, ${String(elements.commit).slice(0, 12)}, ${width}px`;

const platesDir = path.join(OUT_DIR, "plates");
mkdirSync(platesDir, { recursive: true });

const chromiumHome = makeChromiumHome();
const browser = await puppeteer.launch(launchOptions(chromiumHome.link));
const page = await browser.newPage();

const manifestEntries = [];
const packed = [];

function clipFor(result, viewportLabel, theme, zoom) {
  const wanted = `${viewportLabel}-${theme}-${zoom}`;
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

for (const result of results) {
  const targetFile = result.target;
  const targetPath = targetFile ? path.join(TARGETS_DIR, path.basename(targetFile)) : null;
  const targetBuf = targetPath !== null && existsSync(targetPath) ? readFileSync(targetPath) : null;
  const targetMissing = targetPath !== null && targetBuf === null || targetPath === null;

  let plate;
  let constituents = [];
  if (result.status === "absent") {
    plate = await composePlate(page, {
      headerLeft: `CIBLE — ${path.basename(targetFile ?? "aucune cible")}`,
      headerRight: headerFor(1440),
      left: targetBuf !== null && targetBuf !== undefined ? { kind: "image", buffer: targetBuf } : { kind: "panel", title: "CIBLE MANQUANTE", body: "No target plate is versioned for this family yet." },
      right: { kind: "panel", title: "ABSENT", body: result.refusal ?? "The build refused this family." },
    });
    constituents = [{ file: targetPath ? path.basename(targetPath) : null, sha256: targetBuf ? sha256(targetBuf) : null, role: "target" }];
  } else {
    const clipPath = clipFor(result, "1440x900", "light", "live-fit");
    if (clipPath === null || !existsSync(clipPath)) {
      console.error(`assemble: missing 1440 live-fit clip for ${result.fixture}`);
      process.exit(1);
    }
    const clipBuf = readFileSync(clipPath);
    plate = await composePlate(page, {
      headerLeft: targetBuf ? `CIBLE — ${path.basename(targetFile)}` : "CIBLE MANQUANTE",
      headerRight: headerFor(1440),
      left: targetBuf ? { kind: "image", buffer: targetBuf } : { kind: "panel", title: "CIBLE MANQUANTE", body: "No target plate is versioned for this family yet." },
      right: { kind: "image", buffer: clipBuf },
    });
    constituents = [
      { file: targetPath ? path.basename(targetPath) : null, sha256: targetBuf ? sha256(targetBuf) : null, role: "target" },
      { file: path.relative(OUT_DIR, clipPath), sha256: sha256(clipBuf), role: "render" },
    ];
  }
  const plateFile = `plates/${result.fixture}.png`;
  writeFileSync(path.join(OUT_DIR, plateFile), plate);
  // A missing target is not a constituent: the left half is the CIBLE
  // MANQUANTE panel, so the plate carries no left file to check against.
  manifestEntries.push({ file: plateFile, sha256: sha256(plate), leftFile: targetBuf ? constituents[0]?.file ?? null : null, rightFile: constituents.find((c) => c.role === "render")?.file ?? null, fixture: result.fixture, targetMissing });
  packed.push({ result, plate, plateBase64: plate.toString("base64"), targetMissing });

  // 360 third plate when the verdict differs from 412.
  const v360 = failingOf(result, "360x800").join(",");
  const v412 = failingOf(result, "412x915").join(",");
  if (v360 !== v412 && result.status === "rendered") {
    const clip360Path = clipFor(result, "360x800", "light", "live-fit");
    if (clip360Path !== null && existsSync(clip360Path)) {
      const clip360 = readFileSync(clip360Path);
      const third = await composePlate(page, {
        headerLeft: targetBuf ? `CIBLE — ${path.basename(targetFile)}` : "CIBLE MANQUANTE",
        headerRight: headerFor(360),
        left: targetBuf ? { kind: "image", buffer: targetBuf } : { kind: "panel", title: "CIBLE MANQUANTE", body: "No target plate is versioned for this family yet." },
        right: { kind: "image", buffer: clip360 },
      });
      const thirdFile = `plates/${result.fixture}-360.png`;
      writeFileSync(path.join(OUT_DIR, thirdFile), third);
      packed[packed.length - 1].third = { file: thirdFile, base64: third.toString("base64") };
    }
  }
}

await browser.close();

const constituentIndex = new Map();
for (const entry of manifestEntries) {
  for (const [role, file] of [["target", entry.leftFile], ["render", entry.rightFile]]) {
    if (file === null || file === undefined) continue;
    const key = `${role}:${file}`;
    if (constituentIndex.has(key)) continue;
    const full = role === "target" ? path.join(TARGETS_DIR, file) : path.join(OUT_DIR, file);
    constituentIndex.set(key, { file, role, bytes: readFileSync(full).length, sha256: sha256(readFileSync(full)) });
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
console.log(`plates: ${manifestEntries.length} written to ${platesDir}`);

// --- part packing ------------------------------------------------------------
// A part keeps adding families while its canonical estimate stays under the
// limit; a family that overflows moves to the continuation part.
const parts = [];
let current = [];
let estimate = () => {
  const body = { contract: "dossier-plates/1", part: parts.length + 1, entries: current.map((e) => ({ fixture: e.result.fixture, family: e.result.family, targetMissing: e.targetMissing, plate: e.plateBase64, third: e.third ? e.third.file : null })) };
  return Buffer.byteLength(canonicalJson(body));
};
for (const entry of packed) {
  current.push(entry);
  if (estimate() > PART_LIMIT && current.length > 1) {
    current.pop();
    parts.push(current);
    current = [entry];
  }
}
if (current.length > 0) parts.push(current);

for (const [index, entries] of parts.entries()) {
  const body = { contract: "dossier-plates/1", part: index + 1, entries: entries.map((e) => ({ fixture: e.result.fixture, family: e.result.family, targetMissing: e.targetMissing, plate: e.plateBase64, third: e.third ? e.third.file : null })) };
  const bytes = Buffer.byteLength(canonicalJson(body));
  if (bytes > LIMIT) {
    console.error(`assemble: part ${index + 1} exceeds ${LIMIT} (${bytes} bytes)`);
    process.exit(1);
  }
  const file = path.join(OUT_DIR, `dossier-part-${index + 1}.json`);
  writeFileSync(file, `${canonicalJson(body)}\n`);
  console.log(`part ${index + 1}: ${entries.length} plates, ${bytes} bytes → ${file}`);
}
