#!/usr/bin/env node
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = fileURLToPath(new URL("../", import.meta.url));
const REL_DIR = "docs/engines-coverage";
const L191_TEXT =
  "Given pinned rectangles, hard separation and two competing soft placement preferences, keep pins fixed, satisfy the hard constraint, prefer the higher declared priority and reproduce the coordinates on a second run.";
const READING_SLICE_IDS = new Set(["L285", "L337", "L400"]);
const WAVE_COUNTS = { 1: 103, 2: 61, 3: 108, 4: 201 };
const GALLERY_SECTIONS = [["### JointJS · 77 retained cases", 77, "JointJS"], ["### JointJS+ · 112 retained cases", 112, "JointJS+"], ["### GoJS · 233 retained cases", 233, "GoJS"]];

const fail = (cond, msg) => { if (cond) throw new Error(msg); };
const sha256 = (t) => createHash("sha256").update(t).digest("hex");
const splitCols = (l) => l.split("|").slice(1, -1).map((s) => s.trim());
const evidence = (s) => s.split(" · ").map((x) => x.replace(/^`|`$/g, ""));
const unesc = (s) => s.replace(/\\([[\]])/g, "$1");
const parseLinks = (s) => [...s.matchAll(/\[((?:\\.|[^\]])+)\]\(([^)]+)\)/g)].map((m) => ({ title: unesc(m[1]), url: m[2] }));
const parseLink = (cell) => {
  const m = cell.match(/^\[((?:\\.|[^\]])+)\]\(([^)]+)\)(.*)$/);
  fail(!m, `invalid markdown link: ${cell}`);
  return { title: unesc(m[1]) + (m[3].trim() ? ` ${m[3].trim()}` : ""), url: m[2] };
};

function parseTable(lines, headerPrefix, expected, fn, offset = 0) {
  const idx = lines.findIndex((l) => l.startsWith(headerPrefix));
  fail(idx < 0, `missing table header: ${headerPrefix}`);
  const rows = [];
  for (let i = idx + 2; i < lines.length && lines[i].startsWith("|"); i += 1) rows.push(fn(splitCols(lines[i]), offset + i + 1));
  fail(rows.length !== expected, `baseline table count mismatch for "${headerPrefix}": expected ${expected}, got ${rows.length}`);
  return rows;
}

function parseBaseline(covText) {
  const lines = covText.split("\n");
  const rows = parseTable(lines, "| Engine | Reference use case | Status |", 51, (c, line) => {
    const lk = parseLink(c[1]);
    return { id: `L${line}`, line, kind: "solver", engine: c[0], title: lk.title, sourceUrl: lk.url, family: "Solver / layout", vendorTags: [], baselineStatus: c[2], dsEvidence: evidence(c[3]), coverageBoundary: c[4] };
  });
  for (const [hdr, count, engine] of GALLERY_SECTIONS) {
    const off = lines.findIndex((l) => l.startsWith(hdr));
    fail(off < 0, `missing section: ${hdr}`);
    rows.push(...parseTable(lines.slice(off), "| Use case | Primary family |", count, (c, line) => {
      const lk = parseLink(c[0]);
      const status = c[3].match(/→ \*\*([^*]+)\*\*$/)?.[1];
      fail(!status, `invalid baseline status at L${line}`);
      return { id: `L${line}`, line, kind: "gallery", engine, title: lk.title, sourceUrl: lk.url, family: c[1], vendorTags: c[2] ? c[2].split(", ") : [], baselineStatus: status, dsEvidence: evidence(c[4]), coverageBoundary: c[5] };
    }, off));
  }
  const guidesAll = parseTable(lines, "| Source | Capability category | Public topic |", 112, (c, line) => {
    const lk = parseLink(c[2]);
    const isB = c[3] !== "N-A" && ((c[0] === "GoJS" && /^(Edges and ports|Layout and hierarchy)$/.test(c[1])) || (c[0] === "JointJS family" && c[1] === "Layout"));
    return {
      id: `G${line}`, key: `${c[0]}::${c[1]}::${lk.title}`, source: c[0], category: c[1], topic: lk.title, url: lk.url,
      sourceLocator: `COVERAGE.md:L${line}`, baselineStatus: c[3], dsEvidence: evidence(c[4]), acceptanceBoundary: c[5],
      applicableWave: c[3] === "N-A" ? null : isB ? "B" : "D", applicableDeliveryFamily: c[1],
      linkedRowIds: [], fixtureCheckIds: [], evidenceRevision: null, status: c[3] === "N-A" ? "N-A" : "pending",
    };
  });
  fail(new Set(guidesAll.map((g) => g.key)).size !== 112, "duplicate guide key");
  const guides = guidesAll.filter((g) => g.baselineStatus !== "N-A");
  const contextualGuides = guidesAll.filter((g) => g.baselineStatus === "N-A");
  fail(guides.length !== 106 || contextualGuides.length !== 6, `guide split mismatch: ${guides.length}/${contextualGuides.length}`);
  const gLine = lines.find((l) => l.startsWith("**Groups.** "));
  fail(!gLine, "missing ELK Groups heading line");
  const elkGroups = parseLinks(gLine).map((g, i) => ({ id: `ELK-G${i + 1}`, group: g.title, url: g.url }));
  fail(elkGroups.length !== 60, `ELK group count mismatch: ${elkGroups.length}`);
  const elkOptions = [];
  parseTable(lines, "| First declared group | Options | Option reference", 60, (c, line) => {
    const links = parseLinks(c[2]);
    fail(links.length !== Number(c[1]), `ELK option count mismatch at L${line}: declared ${c[1]}, parsed ${links.length}`);
    for (const lk of links) {
      elkOptions.push({
        id: `elk:${lk.url.split("/").pop().replace(/\.html$/, "")}`, key: lk.url, group: c[0], option: lk.title, url: lk.url,
        sourceLocator: `COVERAGE.md:L${line}`, baselineStatus: "unverified",
        acceptanceBoundary: "Verify option units, defaults and interactions with a dedicated fixture.",
        applicableWave: "B", applicableDeliveryFamily: "Solver / layout", linkedRowIds: [], fixtureCheckIds: [], evidenceRevision: null, status: "pending",
      });
    }
  });
  fail(elkOptions.length !== 286 || new Set(elkOptions.map((o) => o.key)).size !== 286, `ELK option set mismatch: ${elkOptions.length}`);
  return { rows, guides, contextualGuides, elkGroups, elkOptions, lineCount: lines.length - (lines.at(-1) === "" ? 1 : 0) };
}

export function buildLedger(root = DEFAULT_ROOT) {
  const covText = readFileSync(join(root, REL_DIR, "COVERAGE.md"), "utf8");
  const mapText = readFileSync(join(root, REL_DIR, "wave-map.json"), "utf8");
  const base = parseBaseline(covText);
  const map = JSON.parse(mapText);
  fail(map.schemaVersion !== "wave-map/1", `invalid wave-map schemaVersion: ${map.schemaVersion}`);
  const spec = map.specifications?.L191;
  fail(!spec || spec.anchor !== "#spec-l191" || spec.text !== L191_TEXT || spec.sourceKind !== "ds-specification", "L191 specification anchor or text drifted");
  const byId = new Map();
  const slugs = new Set();
  for (const a of map.assignments ?? []) { fail(byId.has(a.id), `duplicate assignment id ${a.id}`); byId.set(a.id, a); }
  const baseIds = new Set(base.rows.map((r) => r.id));
  for (const id of byId.keys()) fail(!baseIds.has(id), `unknown assignment id ${id}`);
  const byWave = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const byEngine = {};
  const byBaselineStatus = {};
  let wave1Full = 0, wave1ReadingSlice = 0;
  const entries = base.rows.map((r) => {
    const a = byId.get(r.id);
    fail(!a, `missing assignment for ${r.id}`);
    fail(a.engine !== r.engine || a.sourceTitle !== r.title || a.sourceUrl !== r.sourceUrl || a.baselineStatus !== r.baselineStatus, `drifted source for ${r.id}`);
    fail(![1, 2, 3, 4].includes(a.wave) || !a.wave1Justification, `invalid assignment for ${r.id}`);
    byWave[a.wave] += 1;
    byEngine[r.engine] = (byEngine[r.engine] ?? 0) + 1;
    byBaselineStatus[r.baselineStatus] = (byBaselineStatus[r.baselineStatus] ?? 0) + 1;
    if (a.wave === 1) {
      fail(!a.lotId || !a.demoSlug, `missing lotId or demoSlug for ${r.id}`);
      fail(slugs.has(a.demoSlug), `duplicate demoSlug ${a.demoSlug}`);
      slugs.add(a.demoSlug);
      const isSlice = READING_SLICE_IDS.has(r.id);
      fail(isSlice && (a.wave1Disposition !== "reading-slice" || a.targetStatus !== "partial"), `BPMN reading-slice ${r.id} cannot be promoted`);
      fail(!isSlice && (a.wave1Disposition !== "full" || a.targetStatus !== "covered"), `invalid wave-1 disposition for ${r.id}`);
      if (isSlice) wave1ReadingSlice += 1; else wave1Full += 1;
    } else fail(a.wave1Disposition !== "excluded" || a.lotId !== null || a.demoSlug !== null || a.targetStatus !== r.baselineStatus, `invalid wave-${a.wave} assignment for ${r.id}`);
    fail(r.id === "L191" && (a.sourceKind !== "ds-specification" || a.publicationAnchor !== "#spec-l191" || a.syntheticSpecification !== L191_TEXT), "L191 metadata drifted");
    return {
      ...r, sourceKind: a.sourceKind ?? "vendor-url", ...(a.publicationAnchor ? { publicationAnchor: a.publicationAnchor } : {}),
      ...(a.syntheticSpecification ? { syntheticSpecification: a.syntheticSpecification } : {}),
      wave: a.wave, wave1Disposition: a.wave1Disposition, targetStatus: a.targetStatus, focusKind: a.focusKind, lotId: a.lotId, demoSlug: a.demoSlug, wave1Justification: a.wave1Justification,
    };
  });
  for (const [w, expected] of Object.entries(WAVE_COUNTS)) fail(byWave[w] !== expected, `wave ${w} mismatch: expected ${expected}, got ${byWave[w]}`);
  const ledger = {
    schemaVersion: "coverage-ledger/1", baselineCommit: map.baselineCommit,
    inputs: { coverageMd: { path: `${REL_DIR}/COVERAGE.md`, sha256: sha256(covText), lines: base.lineCount }, waveMap: { path: `${REL_DIR}/wave-map.json`, sha256: sha256(mapText) } },
    summary: { totalRows: entries.length, byWave, byEngine, byBaselineStatus, wave1Full, wave1ReadingSlice },
    specifications: map.specifications, entries,
    qualifications: { denominatorExcluded: true, guideWaves: { B: base.guides.filter((g) => g.applicableWave === "B").length, D: base.guides.filter((g) => g.applicableWave === "D").length }, guides: base.guides, contextualGuides: base.contextualGuides, elkGroups: base.elkGroups, elkOptions: base.elkOptions },
  };
  return { ledger, json: `${JSON.stringify(ledger, null, 2)}\n` };
}

export function checkLedger(root = DEFAULT_ROOT) {
  const { ledger, json } = buildLedger(root);
  const ledgerPath = join(root, REL_DIR, "coverage-ledger.json");
  fail(!existsSync(ledgerPath) || readFileSync(ledgerPath, "utf8") !== json, "docs/engines-coverage/coverage-ledger.json is out of date or differs; run node scripts/sync-coverage-ledger.mjs");
  return ledger;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.argv.find((a) => a.startsWith("--root="))?.slice("--root=".length) ?? DEFAULT_ROOT;
  try {
    if (process.argv.includes("--check")) {
      const l = checkLedger(resolve(root));
      console.log(`coverage-ledger OK: ${l.summary.totalRows} rows, ${l.qualifications.guides.length} guides, ${l.qualifications.elkOptions.length} ELK options`);
    } else {
      const { ledger, json } = buildLedger(resolve(root));
      writeFileSync(join(resolve(root), REL_DIR, "coverage-ledger.json"), json);
      console.log(`wrote coverage-ledger.json (${ledger.summary.totalRows} rows)`);
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
