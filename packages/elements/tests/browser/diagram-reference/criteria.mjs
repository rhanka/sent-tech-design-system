/**
 * Diagram reference criteria (REFERENTIEL.md §3–§4): one exported function per
 * criterion ID. Every function is pure over the `measurements` object that
 * `capture.mjs` collects from the painted page (M-2), and returns
 * `{ verdict: "pass" | "fail" | "na", evidence }`.
 *
 * Contract of a `measurements` object (painted CSS px unless a name ends in
 * `World`, which is the drawing's authored unit):
 *
 *   fixtureId, family, type, variant, profile, viewportLabel, viewport, theme,
 *   deviceScaleFactor, offline, reducedMotion, pageUrl, pageShows, screenshot,
 *   clip, zoom, zoomsAvailable, scrollWidthProof, frame, column, cardGap
 *   nodes[]   { occurrence, kind, attrs, attrVariant, rect, rectWorld,
 *               displayed, clipped, borderWidth, shapeRadius, circleR, shape,
 *               text[], isStep, isLane, cylinder, documentShape, textTopGap,
 *               parallelogram, slant, paintedScale, declaredWidth,
 *               declaredHeight, headerH, rowH, titleFont, rowFont,
 *               compartments, archimate, status, statusBadge }
 *   edges[]   { occurrence, role, owner, hasLabel, message, emphasis, kind,
 *               headKind, relationType, dashStyle, strokeWorld, stroke,
 *               vectorEffect, points, pointsLocal, finalSegment, clearance,
 *               crossesParticipant }
 *   heads[]   { for, kind, length, width, widthPerpendicular, rect, tip,
 *               baseMid, tipGap, target, overshoot, entersNode, stroke }
 *   markers[] { for, cardinality, gap, stroke }
 *   labels[]  { for, rect, text, style, fontSize, fontSizeWorld, height,
 *               radius, radiusRaw, borderWidth, above, centred,
 *               distanceToEdge, headBaseGap, attached, detached }
 *   legends[] { occurrence, rect, corner, placement, position, folded,
 *               overlaps[], entries[{ key, status, kind }] }
 *   texts[]   { value, size, paintedSize, owner, role, chrome, clipped,
 *               wordSplit }
 *   statuses[], layers[], relations[], linkStyles[], notes[],
 *   outsideFigure[], layoutDiagnostics[], cardGroups[], lanes[], nestedZones[],
 *   paintRows[], cards{ count, perRow, perColumn, scales },
 *   viewBoxIncludesStrokes, figureInnerWidth, refusalCodes[]
 *
 * A verdict is "fail" when an applicable item violates the rule, "na" when the
 * figure carries nothing the rule applies to. "na" is recorded, never dropped:
 * the gate only ratchets on pass and fail, and never treats "na" as a pass.
 */

const TOL = 0.001;
const round3 = (n) => Math.round(n * 1000) / 1000;
const finite = (n) => typeof n === "number" && Number.isFinite(n);
/** Painted size of a measured text: the collector reports `paintedSize` when it
 * can tell a fixed-size text from a scaled one, and `size` otherwise. */
const paintedSizeOf = (t) => (finite(t.paintedSize) ? t.paintedSize : t.size);

function verdict(fail, evidence) {
  return { verdict: fail === null ? "na" : fail ? "fail" : "pass", evidence };
}
const na = (reason, extra = {}) => verdict(null, { reason, ...(String(reason).startsWith("not measured") ? { notMeasured: true } : {}), ...extra });
const ok = (evidence = {}) => verdict(false, evidence);
const bad = (evidence = {}) => verdict(true, evidence);

/** Worst verdict of several criteria: fail > not measured > pass > na. A rule
 * that lists a not-measured sub-criterion is not measured itself, so the
 * verdict a family quotes never rests on the rules that were not read. */
export function combine(results) {
  const verdicts = Object.fromEntries(results.map((r, i) => [i, r?.verdict ?? "na"]));
  const failing = results.filter((r) => r?.verdict === "fail");
  if (failing.length > 0) return bad({ ...verdicts, sub: failing.map((r) => r.evidence) });
  const unread = results.filter((r) => r?.evidence?.notMeasured === true);
  if (unread.length > 0) return na("not measured: a listed rule is not measured in this capture", { ...verdicts, sub: unread.map((r) => r.evidence.reason) });
  if (!results.some((r) => r?.verdict === "pass")) return na("no applicable sub-criterion", { sub: Object.values(verdicts) });
  return ok(verdicts);
}

// ----------------------------------------------------------------- classes

const R7_FAMILY = /^M-\d\d$/;
const COMPACT = new Set(["A-02", "A-04", "A-05"]);
const TABLE = new Set(["A-06", "A-07"]);

/** §3.2 stroke class of a family. A fixture may override it (`strokeClass`). */
export function classifyFamily(family, override) {
  if (override !== undefined) return override;
  if (family === "A-01" || family === "M-00" || R7_FAMILY.test(family)) return "r7";
  if (COMPACT.has(family)) return "compact";
  if (family === "A-03") return "sequence";
  if (TABLE.has(family)) return "table";
  if (family.startsWith("B-")) return "bpmn";
  return "chart";
}

/** §3.2 nominal values per class: shape border, link at rest, link emphasis. */
const STROKE_NOMINAL = {
  r7: { shape: 2, rest: 3.5, emphasis: 5, ratios: { rest: 1.75, emphasis: 2.5 } },
  compact: { shape: [1, 2], rest: 2.5, emphasis: 2.5 },
  sequence: { shape: [1.5, 2], rest: 2, emphasis: 2 },
  table: { shape: [1, 1.5], rest: 1.5, emphasis: 1.5 },
  bpmn: { shape: [1.5, 2], rest: [1.5, 2], emphasis: null },
  chart: null,
};

/** §3.3 nominal painted head per painted stroke. */
const HEAD_NOMINAL = [
  { stroke: 2, length: 10, width: 10, pullback: null },
  { stroke: 2.5, length: 10.5, width: 8.8, pullback: 9 },
  { stroke: 3.5, length: 14.8, width: 12.4, pullback: 13.5 },
  { stroke: 5, length: 17, width: 14.3, pullback: 15.5 },
];
/** The nominal row of a painted stroke: the NEAREST row of the table, never the
 * first one within a tolerance — a 2.5 stroke is graded against 10.5 × 8.8 and
 * not against 10 × 10. */
const nominalFor = (stroke) => {
  if (!finite(stroke)) return null;
  // §3.3: a table stroke (1.5) has no nominal head — its end symbols belong to
  // the family entry of §4, graded by H-7 and ERD-4; a BPMN end symbol likewise.
  if (stroke < 2 - 0.25 - TOL) return null;
  const rows = [...HEAD_NOMINAL].sort((a, b) => Math.abs(a.stroke - stroke) - Math.abs(b.stroke - stroke));
  return rows.length === 0 ? null : rows[0];
};

// --------------------------------------------------------------- selectors

const edgesOf = (m) => (m.edges ?? []).filter((e) => e.role !== "leader");
const leadersOf = (m) => (m.edges ?? []).filter((e) => e.role === "leader");
const cardsOf = (m) => (m.nodes ?? []).filter((n) => n.kind === "card" && n.rect);
const zonesOf = (m) => (m.nodes ?? []).filter((n) => n.kind === "zone" && n.rect);
/** Display scale of a card or a zone: the collector reports it under
 * `paintedScale` (painted width ÷ layout width) and under `displayScale`. */
const scaleOf = (n) => (finite(n.displayScale) ? n.displayScale : n.paintedScale);
/** Header lines of a card or zone: `textLines` when the collector split the
 * header, else the flat `text` list of the subtree. A subtree that concatenates
 * its spans repeats the title — a join artifact, not a fourth line — so the
 * flat list is counted as a set of distinct values. */
const linesOf = (n) => (Array.isArray(n.textLines) && n.textLines.length > 0 ? n.textLines : (n.text ?? []));
const stateRects = (m) => (m.nodes ?? []).filter((n) => n.kind === "state" && n.shape === "rect");
const stateMarkers = (m) => (m.nodes ?? []).filter((n) => n.kind === "state" && n.shape !== "rect");
const attrVariantOf = (n) => n.attrVariant ?? n.attrs?.variant;
const storeNodes = (m) => (m.nodes ?? []).filter((n) => n.cylinder !== undefined || attrVariantOf(n) === "store");
const docNodes = (m) => (m.nodes ?? []).filter((n) => n.documentShape !== undefined || attrVariantOf(n) === "document");
const trfNodes = (m) => (m.nodes ?? []).filter((n) => attrVariantOf(n) === "transform");
const extNodes = (m) => (m.nodes ?? []).filter((n) => ["source", "sink"].includes(attrVariantOf(n)));
const headsOf = (m) => (m.heads ?? []).filter((h) => finite(h.length) && finite(h.width));
const labelsOf = (m) => (m.labels ?? []).filter((l) => l.rect);
const strokeOfHead = (m, head) => (finite(head.stroke) ? head.stroke : edgesOf(m).find((e) => e.occurrence === head.for)?.stroke);

const rectOverlap = (a, b) => !!a && !!b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const unionRect = (rects) => {
  if (rects.length === 0) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.w));
  const bottom = Math.max(...rects.map((r) => r.y + r.h));
  return { x, y, w: right - x, h: bottom - y };
};
const median = (values) => {
  if (values.length === 0) return Number.NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
};

// ------------------------------------------------------- M-1…M-5 framework

/** M-1: 360×800, 412×915, 1440×900, device scale factor 1, offline, reduced
 * motion; light at the three widths, dark at 412 and 1440. */
function M1(m) {
  const WANT = { "360x800": ["light"], "412x915": ["light", "dark"], "1440x900": ["light", "dark"] };
  if (m.variant?.startsWith("static")) return na("static variant: no viewport capture", { variant: m.variant });
  const themes = WANT[m.viewportLabel];
  const problems = [];
  if (themes === undefined) problems.push(`unexpected viewport ${m.viewportLabel}`);
  if (m.deviceScaleFactor !== 1) problems.push(`deviceScaleFactor ${m.deviceScaleFactor}`);
  // An attestation the page did not give is a failure, never an absence: M-1
  // is what proves the capture matrix, so it may not pass on a default.
  if (m.offline !== true) problems.push(m.offline === undefined ? "offline not measured" : "network not blocked");
  if (m.reducedMotion !== true) problems.push(m.reducedMotion === undefined ? "reduced motion not measured" : "reduced motion not emulated");
  if (themes !== undefined && !themes.includes(m.theme)) problems.push(`theme ${m.theme} not in ${themes.join("/")}`);
  return problems.length > 0 ? bad({ problems }) : ok({ viewport: m.viewportLabel, theme: m.theme });
}

/** M-2: every length is painted (attribute × screen CTM), never the source
 * constant. Attested by the strokes that carry both values, and by the page
 * itself: a capture that reports unblocked requests or a device scale other
 * than 1 does not prove the method it claims. */
function M2(m) {
  const edges = edgesOf(m).filter((e) => finite(e.stroke) && finite(e.strokeWorld));
  if (edges.length === 0) return na("no stroked edge measured", {});
  const samples = edges.slice(0, 4).map((e) => ({
    occurrence: e.occurrence,
    strokeWorld: round3(e.strokeWorld),
    painted: round3(e.stroke),
    scale: round3(e.stroke / e.strokeWorld),
    vectorEffect: e.vectorEffect ?? null,
  }));
  const problems = [];
  if (m.deviceScaleFactor !== 1) problems.push({ problem: "device-scale", value: m.deviceScaleFactor ?? null });
  if (m.offline === false) problems.push({ problem: "network-not-blocked", requests: m.blockedRequests ?? null });
  if (m.reducedMotion === false) problems.push({ problem: "reduced-motion-not-matched", transitions: m.transitionRunning ?? null });
  return problems.length > 0 ? bad({ samples, method: "getBoundingClientRect + getScreenCTM", problems }) : ok({ samples, method: "getBoundingClientRect + getScreenCTM" });
}

/** M-3: static wide, static narrow, live at fit; where the live figure zooms,
 * also zoom ×0.5 and ×2. A figure that can leave its fit must have left it:
 * the two off-fit captures are the only proof that the control strip and the
 * camera agree, so a missing step is a failure, not an absence of evidence.
 * The fit capture carries that verdict too, because a skipped step contributes
 * no capture to grade and a figure whose zoom-in is enabled but which produced
 * no ×2 capture would otherwise pass unread (P1-4). */
function M3(m) {
  if (m.variant?.startsWith("static")) return ok({ variant: m.variant });
  if (m.variant?.includes("live-fit")) {
    const evidence = m.zoomEvidence ?? {};
    // A figure that can leave its fit must have left it: a zoom-in control the
    // figure reports enabled, with no capture at 1.25× the fit or more, is a
    // zoom that never happened (P2-1).
    const factors = Array.isArray(evidence.factors) ? evidence.factors.filter((f) => finite(f)) : [];
    if (evidence.zoomInEnabled === true && !factors.some((f) => f >= 1.25 - TOL)) {
      return bad({ variant: m.variant, zoom: m.zoom, reason: "the zoom-in control is enabled but no capture reached 1.25× the fit zoom", evidence });
    }
    return ok({ variant: m.variant, zoom: m.zoom, evidence });
  }
  const offFit = m.variant?.includes("live-half") || m.variant?.includes("live-double");
  if (!offFit) return bad({ variant: m.variant });
  if (m.zoomsAvailable === false) {
    return na("figure does not zoom: the display maximum is its fit zoom", { variant: m.variant, zoom: m.zoom });
  }
  if (!finite(m.zoom) || !finite(m.fitZoom) || Math.abs(m.zoom - m.fitZoom) < 1e-3) {
    return bad({ variant: m.variant, zoom: m.zoom, fitZoom: m.fitZoom, reason: "the capture stayed at the fit zoom" });
  }
  return ok({ variant: m.variant, zoom: m.zoom, fitZoom: m.fitZoom });
}

/** M-4: a Focus dossier built by the standard elements build and loaded from
 * file://; never an isolated SVG, never a mock-up. */
function M4(m) {
  if (m.variant?.startsWith("static")) return na("static variant: no dossier page", { variant: m.variant });
  if (typeof m.pageUrl !== "string" || !m.pageUrl.startsWith("file://")) return bad({ pageUrl: m.pageUrl ?? null });
  if (m.pageShows !== "focus-dossier") return bad({ pageShows: m.pageShows ?? null });
  return ok({ pageUrl: m.pageUrl, pageShows: m.pageShows });
}

/** M-5: full-viewport screenshot at each width plus the scroll-width proof,
 * and a figure the viewport could hold. A figure taller than its viewport is
 * cut by the page, not by the renderer, so the capture carries the fact instead
 * of a plate with a missing bottom (P1-8). */
function M5(m) {
  if (m.variant?.startsWith("static")) return na("static variant: no page screenshot", { variant: m.variant });
  const proof = m.scrollWidthProof;
  if (typeof m.screenshot !== "string" || m.screenshot === "") return bad({ screenshot: m.screenshot ?? null });
  if (!proof || !finite(proof.scrollWidth) || !finite(proof.innerWidth)) return bad({ reason: "scroll width not read", proof: proof ?? null });
  const cut = m.viewportFitsFigure === false;
  return verdict(proof.scrollWidth > proof.innerWidth || cut, {
    screenshot: m.screenshot,
    scrollWidth: proof.scrollWidth,
    innerWidth: proof.innerWidth,
    viewportFitsFigure: m.viewportFitsFigure ?? null,
    figureHeight: finite(m.figureHeight) ? round3(m.figureHeight) : null,
  });
}

// ------------------------------------------------------------ S-1, S-2

const inRange = (value, nominal) => (Array.isArray(nominal)
  ? value >= nominal[0] - 0.25 - TOL && value <= nominal[1] + 0.25 + TOL
  : Math.abs(value - nominal) <= 0.25 + TOL);

/** S-1: r7 keeps the link/border ratios 1.75 and 2.5 within ±5 % at every
 * viewport, zoom and fold state; the other classes keep each stroke's CSS value
 * within ±0.25 px at every display scale. */
function S1(m) {
  const cls = classifyFamily(m.family, m.strokeClass);
  const nominal = STROKE_NOMINAL[cls];
  if (nominal === null) return na("family outside the stroke classes", { class: cls });
  const links = edgesOf(m).filter((e) => finite(e.stroke));
  const borders = (m.nodes ?? []).filter((n) => finite(n.borderWidth) && n.borderWidth > 0);
  if (cls === "r7") {
    if (links.length === 0) return na("no link stroke measured", { class: cls });
    // A link "at rest" is a plain link; an emphasised one carries a head or an
    // emphasis style. Without a head the archimate scene paints its links at the
    // rest width, so every link counts as rest and the ratio still holds.
    const rest = links.filter((e) => e.end !== "none" || e.emphasis !== true).map((e) => e.stroke);
    const emphasis = links.filter((e) => e.emphasis === true).map((e) => e.stroke);
    const shape = borders.length > 0 ? median(borders.map((b) => b.borderWidth)) : Number.NaN;
    const rows = [];
    if (finite(shape) && rest.length > 0) rows.push({ pair: "link/shape", ratio: median(rest) / shape, expected: nominal.ratios.rest });
    if (finite(shape) && emphasis.length > 0) rows.push({ pair: "emphasis/shape", ratio: median(emphasis) / shape, expected: nominal.ratios.emphasis });
    if (rows.length === 0) return na("no link and border painted together", { class: cls, border: round3(shape) });
    const failing = rows.filter((r) => Math.abs(r.ratio - r.expected) / r.expected > 0.05 + TOL);
    return verdict(failing.length > 0, {
      class: cls,
      shape: round3(shape),
      rows: rows.map((r) => ({ pair: r.pair, ratio: round3(r.ratio), expected: r.expected, error: round3(Math.abs(r.ratio - r.expected) / r.expected) })),
    });
  }
  // The shape border is read off the node box or off its process/state variant
  // group. A symbol drawn by an inner element (a process `end` shape, a BPMN
  // event) paints its own stroke inside the box: it is a symbol stroke, not the
  // class border, and S-1 does not grade it.
  const driftLinks = links.filter((e) => !inRange(e.stroke, nominal.rest));
  const driftBorders = borders.filter((n) => !inRange(n.borderWidth, nominal.shape) && n.symbolBorder !== true);
  const symbolBorders = borders.filter((n) => n.symbolBorder === true);
  if (links.length === 0 && borders.length === 0) return na("no stroke measured", { class: cls });
  return verdict(driftLinks.length + driftBorders.length > 0, {
    class: cls,
    nominal,
    links: links.map((e) => ({ occurrence: e.occurrence, stroke: round3(e.stroke) })),
    driftLinks: driftLinks.map((e) => ({ occurrence: e.occurrence, stroke: round3(e.stroke) })),
    driftBorders: driftBorders.map((n) => ({ occurrence: n.occurrence, border: round3(n.borderWidth) })),
    symbolBorders: symbolBorders.map((n) => ({ occurrence: n.occurrence, border: round3(n.borderWidth) })),
  });
}

/** S-2: a painted link is never thinner than 1.25 px nor thicker than 5 px. */
function S2(m) {
  const links = edgesOf(m).filter((e) => finite(e.stroke));
  if (links.length === 0) return na("no link stroke measured", {});
  const failing = links.filter((e) => e.stroke < 1.25 - TOL || e.stroke > 5 + TOL);
  return verdict(failing.length > 0, {
    min: round3(Math.min(...links.map((e) => e.stroke))),
    max: round3(Math.max(...links.map((e) => e.stroke))),
    bad: failing.map((e) => ({ occurrence: e.occurrence, stroke: round3(e.stroke) })),
  });
}

// ------------------------------------------------------------ H-0…H-7

/** H-0: the painted head equals the nominal of its stroke, ±0.5 px. A stroke
 * with no nominal row (table and BPMN end symbols, §4) is not applicable.
 * An r7 head is sized in world units, so it is graded in world units: the
 * painted length over the world scale of its own stroke, against the nominal
 * row of that world stroke. */
function H0(m) {
  const heads = headsOf(m);
  if (heads.length === 0) return na("no head measured", {});
  if (classifyFamily(m.family, m.strokeClass) === "r7") return H0World(m, heads);
  const rows = heads.map((h) => ({ head: h, stroke: strokeOfHead(m, h) })).map((r) => ({ ...r, nominal: nominalFor(r.stroke) })).filter((r) => r.nominal !== null);
  if (rows.length === 0) return na("no nominal head for any painted stroke", { strokes: [...new Set(heads.map((h) => round3(strokeOfHead(m, h))))] });
  const failing = rows.filter((r) => Math.abs(r.head.length - r.nominal.length) > 0.5 + TOL || Math.abs(r.head.width - r.nominal.width) > 0.5 + TOL);
  return verdict(failing.length > 0, {
    heads: rows.map((r) => ({ for: r.head.for, stroke: round3(r.stroke), length: round3(r.head.length), width: round3(r.head.width), expected: [r.nominal.length, r.nominal.width] })),
  });
}

/** H-0 for the r7 class: `scale` is the painted stroke over the world stroke of
 * the same link, and the head is compared with the nominal of the world stroke
 * once that nominal is scaled back to the screen. */
function H0World(m, heads) {
  const rows = heads
    .map((head) => ({ head, edge: edgesOf(m).find((e) => e.occurrence === head.for) }))
    .filter((r) => r.edge !== undefined && r.edge.vectorEffect !== "non-scaling-stroke" && finite(r.edge.strokeWorld) && finite(r.edge.stroke) && r.edge.strokeWorld > 0)
    .map((r) => ({ ...r, scale: r.edge.stroke / r.edge.strokeWorld, nominal: nominalFor(r.edge.strokeWorld) }))
    .filter((r) => r.nominal !== null);
  if (rows.length === 0) return na("not measured: no r7 head on a world-scaled stroke", {});
  const failing = rows.filter((r) => Math.abs(r.head.length - r.nominal.length * r.scale) > 0.5 + TOL || Math.abs(r.head.width - r.nominal.width * r.scale) > 0.5 + TOL);
  return verdict(failing.length > 0, {
    unit: "world",
    heads: rows.map((r) => ({
      for: r.head.for,
      strokeWorld: round3(r.edge.strokeWorld),
      scale: round3(r.scale),
      length: round3(r.head.length),
      width: round3(r.head.width),
      lengthWorld: round3(r.head.length / r.scale),
      widthWorld: round3(r.head.width / r.scale),
      expected: [r.nominal.length, r.nominal.width],
    })),
  });
}

/** H-1: 2.2 ≤ Lh/w ≤ 5.5 and 2.3 ≤ Wh/w ≤ 5.0, at every zoom. */
function H1(m) {
  const rows = headsOf(m).map((h) => ({ h, stroke: strokeOfHead(m, h) })).filter((r) => finite(r.stroke) && r.stroke > 0);
  if (rows.length === 0) return na("no head with a stroke", {});
  const rowsWithRatio = rows.map(({ h, stroke }) => ({
    for: h.for,
    stroke: round3(stroke),
    length: round3(h.length),
    width: round3(h.widthPerpendicular ?? h.width),
    lr: round3(h.length / stroke),
    wr: round3((h.widthPerpendicular ?? h.width) / stroke),
  }));
  const failing = rowsWithRatio.filter((r) => !(r.lr >= 2.2 - TOL && r.lr <= 5.5 + TOL && r.wr >= 2.3 - TOL && r.wr <= 5.0 + TOL));
  return verdict(failing.length > 0, { bad: failing.map((r) => ({ for: r.for, stroke: r.stroke, length: r.length, width: r.width, lr: r.lr, wr: r.wr })), heads: rows.length });
}

/** H-2: Lh ≤ 20 px and Wh ≤ 17 px at every viewport and zoom. */
function H2(m) {
  const heads = headsOf(m);
  if (heads.length === 0) return na("no head measured", {});
  const failing = heads.filter((h) => h.length > 20 + TOL || (h.widthPerpendicular ?? h.width) > 17 + TOL);
  return verdict(failing.length > 0, {
    maxLength: round3(Math.max(...heads.map((h) => h.length))),
    maxWidth: round3(Math.max(...heads.map((h) => (h.widthPerpendicular ?? h.width)))),
    bad: failing.map((h) => ({ for: h.for, length: round3(h.length), width: round3(h.widthPerpendicular ?? h.width) })),
  });
}

/** H-3: in one figure, heads of edges with the same stroke differ by ≤ 0.5 px,
 * in painted length and in painted width. */
function H3(m) {
  const heads = headsOf(m);
  if (heads.length === 0) return na("no head measured", {});
  const byStroke = new Map();
  for (const h of heads) {
    const stroke = strokeOfHead(m, h);
    const key = finite(stroke) ? round3(stroke) : "none";
    byStroke.set(key, [...(byStroke.get(key) ?? []), h]);
  }
  const failing = [];
  for (const [stroke, list] of byStroke) {
    if (list.length < 2) continue;
    const lengths = list.map((h) => h.length);
    const widths = list.map((h) => h.widthPerpendicular ?? h.width);
    const spreadLength = Math.max(...lengths) - Math.min(...lengths);
    const spreadWidth = Math.max(...widths) - Math.min(...widths);
    if (spreadLength > 0.5 + TOL || spreadWidth > 0.5 + TOL) failing.push({ stroke, spreadLength: round3(spreadLength), spreadWidth: round3(spreadWidth), lengths: lengths.map(round3) });
  }
  return verdict(failing.length > 0, { bad: failing });
}

/** H-4: Lh/w varies by ≤ 5 % between display scales and between zooms ×0.5,
 * ×1 and ×2. A capture is graded against the fit of its own viewport. The
 * reference must be a ratio the figure really painted at another zoom: a
 * figure that never left its fit has nothing to compare with, and comparing
 * the fit ratio with itself passed 95 captures unread (P1-4). */
function H4(m) {
  if (!m.ratios || !finite(m.ratios.current)) return na("no head ratio measured", {});
  const offFit = m.ratios.offFit === true;
  const reference = m.ratios.fit;
  if (!finite(reference) || reference <= 0) return na("no reference ratio", { variant: m.variant });
  if ((m.variant?.includes("live-fit") || m.variant?.includes("live-half") || m.variant?.includes("live-double")) && !offFit) {
    return na("not measured: the figure produced no capture at another zoom", { variant: m.variant, ratio: round3(m.ratios.current) });
  }
  const variation = Math.abs(m.ratios.current - reference) / reference;
  return verdict(variation > 0.05 + TOL, { ratio: round3(m.ratios.current), reference: round3(reference), variation: round3(variation), tol: 0.05, variant: m.variant });
}

/** H-5: Lh ≤ 1/3 of the final straight segment of its edge. */
function H5(m) {
  const heads = headsOf(m);
  if (heads.length === 0) return na("no head measured", {});
  const rows = heads.map((h) => ({ h, edge: edgesOf(m).find((e) => e.occurrence === h.for) })).filter((r) => finite(r.edge?.finalSegment));
  if (rows.length === 0) return na("final segment not measured", {});
  const failing = rows.filter(({ h, edge }) => h.length > edge.finalSegment / 3 + TOL);
  return verdict(failing.length > 0, { bad: failing.map(({ h, edge }) => ({ for: h.for, length: round3(h.length), finalSegment: round3(edge.finalSegment), share: round3(h.length / edge.finalSegment) })) });
}

/** H-6: the tip is ≤ 1 px from the target border, the line ends under the head
 * and never shows past the tip, the head does not enter the node. */
function H6(m) {
  const heads = headsOf(m);
  if (heads.length === 0) return na("no head measured", {});
  // A message head is read against its lifeline or its activation bar, which no
  // collector publishes yet: read against the participant it enters, every
  // message head failed by construction (P1-6 a).
  if (classifyFamily(m.family, m.strokeClass) === "sequence") return na("not measured: the tip of a message is not read against its lifeline", {});
  const failing = heads.filter((h) => !finite(h.tipGap) || h.tipGap > 1 + TOL || h.overshoot === true || h.entersNode === true);
  return verdict(failing.length > 0, {
    heads: heads.map((h) => ({ for: h.for, tipGap: finite(h.tipGap) ? round3(h.tipGap) : null, overshoot: h.overshoot === true, entersNode: h.entersNode === true })),
  });
}

/** H-7: directed flow paints a filled triangle; every other end symbol is sized
 * in stroke units of its family entry and its hollow interior shows the
 * surface. */
function H7(m) {
  const heads = headsOf(m);
  const hollow = edgesOf(m).filter((e) => e.end === "hollow-triangle" || e.end === "open-arrow");
  if (heads.length === 0 && hollow.length === 0) return na("no end symbol measured", {});
  // Each end is graded against the symbol its own family entry names, never
  // against the filled triangle alone: A-03 paints an open chevron on an async
  // or a return message (REFERENTIEL §4 A-03), and a criterion that wanted a
  // filled triangle everywhere failed the family's own notation — CLS-2, built
  // on this function, failed a hollow triangle the same way (P1-6 c).
  const cls = classifyFamily(m.family, m.strokeClass);
  const expectedKind = (h) => {
    if (cls === "sequence") {
      const edge = edgesOf(m).find((e) => e.occurrence === h.for);
      const kind = edge?.messageKind ?? edge?.kind;
      return kind === "async" || kind === "return" ? "open-arrow" : "filled-triangle";
    }
    if (cls === "table" && (m.family === "A-07")) return h.kind === "hollow-triangle" || h.kind === "filled-triangle" ? h.kind : "hollow-triangle";
    return "filled-triangle";
  };
  const failingKind = heads.filter((h) => h.kind !== expectedKind(h));
  const failingHollow = hollow.filter((e) => e.hollowFill !== "surface");
  const rows = heads.map((h) => ({ for: h.for, kind: h.kind ?? null, expected: expectedKind(h) }));
  return verdict(failingKind.length + failingHollow.length > 0, {
    class: cls,
    kinds: [...new Set(heads.map((h) => h.kind ?? null))],
    heads: rows,
    bad: failingKind.map((h) => ({ for: h.for, kind: h.kind ?? null, expected: expectedKind(h) })),
    hollowWithoutSurface: failingHollow.map((e) => e.occurrence),
  });
}

// ------------------------------------------------------------ L-1…L-8

/** L-1: the centre of a label pill is ≤ 1 px from its own edge polyline. The
 * pill is the surface a reader sees, not the invisible box the browser paints
 * around its text: a label whose box is taller than its background reaches a
 * route the pill never touches, and the box centre of a pill standing on its
 * line lands 3.48 px away because of the leading. The centre is therefore the
 * centre of the painted surface when the collector read one, and the reach of
 * that surface must also touch the route: a label moved beside its edge is off
 * its path whichever box is measured. */
function L1(m) {
  const labels = labelsOf(m);
  if (labels.length === 0) return na("no label", {});
  const reachOf = (l) => (finite(l.surfaceEdgeDistance) ? l.surfaceEdgeDistance : finite(l.pillEdgeDistance) ? l.pillEdgeDistance : finite(l.distanceToEdge) ? l.distanceToEdge : null);
  const centreOf = (l) => (finite(l.surfaceCentreToEdge) ? l.surfaceCentreToEdge : l.distanceToEdge);
  const failing = labels.filter((l) => !finite(reachOf(l)) || !finite(centreOf(l)) || reachOf(l) > 1 + TOL || centreOf(l) > 1 + TOL);
  const rows = labels.map((l) => ({
    for: l.for,
    reach: finite(reachOf(l)) ? round3(reachOf(l)) : null,
    centre: finite(centreOf(l)) ? round3(centreOf(l)) : null,
    surface: l.surfaceHeight === undefined ? null : round3(l.surfaceHeight),
    height: finite(l.height) ? round3(l.height) : null,
  }));
  return verdict(failing.length > 0, { labels: rows, bad: failing.map((l) => l.for) });
}

/** L-2: a label is never placed beside its edge and linked by a line. The
 * leader is read off the painted element the host tags `data-scene-leader`,
 * never inferred from a distance: a label whose distance happens to exceed 1 px
 * breaks L-1 alone, it is not a leader. */
function L2(m) {
  const leaders = leadersOf(m);
  return verdict(leaders.length > 0, {
    leaders: leaders.map((l) => ({ occurrence: l.occurrence, stroke: finite(l.stroke) ? round3(l.stroke) : null })),
    labels: labelsOf(m).length,
  });
}

/** L-3: a pill overlaps no node, no other pill and no head, and keeps ≥ 4 px
 * from every foreign edge. A zone, a lane, a fragment and a container are not
 * nodes of the layout: a pill sits inside them by design, so the overlap test is
 * run against the symbols that carry text, never against their frames. */
const CONTAINER_KINDS = new Set(["zone", "lane", "fragment", "container", "group", "legend"]);
const isContainer = (n) => n.isContainer === true || n.isLane === true || CONTAINER_KINDS.has(String(n.kind ?? ""));
function L3(m) {
  const labels = labelsOf(m);
  if (labels.length === 0) return na("no label", {});
  const nodes = (m.nodes ?? []).filter((n) => n.rect && !isContainer(n) && n.isLegend !== true);
  const heads = (m.heads ?? []).filter((h) => h.rect);
  const violations = [];
  for (const label of labels) {
    for (const node of nodes) if (rectOverlap(label.rect, node.rect)) violations.push({ label: label.for, against: node.occurrence, kind: "node-overlap" });
    for (const other of labels) if (other !== label && other.for !== label.for && rectOverlap(label.rect, other.rect)) violations.push({ label: label.for, against: other.for, kind: "pill-overlap" });
    for (const head of heads) if (head.for !== label.for && rectOverlap(label.rect, head.rect)) violations.push({ label: label.for, against: head.for, kind: "head-overlap" });
    for (const edge of edgesOf(m)) {
      if (edge.occurrence === label.for || edge.owner === label.for) continue;
      if (finite(edge.clearance) && edge.clearance < 4 - TOL) violations.push({ label: label.for, against: edge.occurrence, kind: "edge-clearance", clearance: round3(edge.clearance) });
    }
  }
  return verdict(violations.length > 0, { violations: violations.slice(0, 12), labels: labels.length });
}

/** L-4: ≥ 4 px between the pill and the base of the head of its edge. */
function L4(m) {
  const labels = labelsOf(m).filter((l) => l.headBaseGap !== undefined);
  if (labels.length === 0) return na("no label on an headed edge", {});
  const failing = labels.filter((l) => !finite(l.headBaseGap) || l.headBaseGap < 4 - TOL);
  return verdict(failing.length > 0, { violations: failing.map((l) => ({ label: l.for, headBaseGap: round3(l.headBaseGap) })) });
}

/** L-5: compact, sequence and table pills carry text 12 to 13 px, a height of 20
 * to 24 px, a corner radius of half the height, a surface fill and a 1 px
 * border; r7 labels are 18 world units, scaled with the figure. Plain text
 * (sequence messages, end notes) is graded on its size only, and a label whose
 * size the collector could not read is reported as unmeasured instead of
 * passing on a zero. */
function L5(m) {
  const labels = labelsOf(m);
  if (labels.length === 0) return na("no label", {});
  const cls = classifyFamily(m.family, m.strokeClass);
  const violations = [];
  const unmeasured = [];
  for (const label of labels) {
    if (cls === "r7") {
      if (!(finite(label.fontSizeWorld) && label.fontSizeWorld > 0)) unmeasured.push(label.for);
      else if (Math.abs(label.fontSizeWorld - 18) > 0.5) violations.push({ label: label.for, fontSizeWorld: round3(label.fontSizeWorld) });
      continue;
    }
    if (label.style === undefined || label.style === "plain") {
      if (!finite(label.fontSize) || label.fontSize <= 0) unmeasured.push(label.for);
      else if (label.fontSize < 12 - TOL) violations.push({ label: label.for, fontSize: round3(label.fontSize), style: "plain" });
      continue;
    }
    if (!finite(label.fontSize) || label.fontSize <= 0) unmeasured.push(label.for);
    else if (label.fontSize < 12 - TOL || label.fontSize > 13 + TOL) violations.push({ label: label.for, fontSize: round3(label.fontSize) });
    if (finite(label.height) && !(label.height >= 20 - TOL && label.height <= 24 + TOL)) violations.push({ label: label.for, height: round3(label.height) });
    // The radius is painted against the box: a `border-radius: 999px` is a
    // stadium, painted at half the height. It is compared clamped, never raw.
    const paintedRadius = finite(label.radius) && finite(label.height) ? Math.min(label.radius, label.height / 2) : (finite(label.radius) ? label.radius : undefined);
    if (finite(paintedRadius) && finite(label.height) && Math.abs(paintedRadius - label.height / 2) > 1 + TOL) violations.push({ label: label.for, radius: round3(label.radius), paintedRadius: round3(paintedRadius), height: round3(label.height) });
    if (finite(label.borderWidth) && Math.abs(label.borderWidth - 1) > 0.25 + TOL) violations.push({ label: label.for, borderWidth: round3(label.borderWidth) });
  }
  if (violations.length > 0) return bad({ class: cls, violations: violations.slice(0, 12) });
  if (unmeasured.length > 0) return na("not measured: no painted font size on these labels", { class: cls, unmeasured: unmeasured.slice(0, 12) });
  return ok({ class: cls, labels: labels.length });
}

/** L-6: when no on-path position exists the layout lengthens the edge; if it
 * still cannot, the build refuses the figure (`diagram-label-off-path`). The
 * collector never sets `refusalCodes`, so the criterion passed on every capture
 * — including `a-02`, whose labels sit 68.6 px off their edge, while the
 * conformant outcome (a refusal) would have failed it (P1-7 e). The verdict is
 * now read on the labels themselves: a label off its own path in a figure the
 * build accepted is the detachment the rule forbids, and a figure without a
 * label is not applicable. */
function L6(m) {
  const codes = (m.refusalCodes ?? []).filter((c) => typeof c === "string");
  if (codes.length > 0) return bad({ refusalCodes: codes });
  const labels = labelsOf(m);
  if (labels.length === 0) return na("no label", {});
  const detached = labels.filter((l) => {
    const reach = finite(l.surfaceEdgeDistance) ? l.surfaceEdgeDistance : finite(l.pillEdgeDistance) ? l.pillEdgeDistance : l.distanceToEdge;
    return !finite(reach) || reach > 1 + TOL;
  });
  return verdict(detached.length > 0, {
    labels: labels.length,
    detached: detached.map((l) => ({
      for: l.for,
      reach: finite(l.surfaceEdgeDistance) ? round3(l.surfaceEdgeDistance) : finite(l.pillEdgeDistance) ? round3(l.pillEdgeDistance) : finite(l.distanceToEdge) ? round3(l.distanceToEdge) : null,
    })),
  });
}

/** L-7: end notes are plain text ≤ 8 px from the edge end and outside every
 * node; only A-05, A-06 and A-07 use them. */
function L7(m) {
  const notes = m.notes ?? [];
  if (notes.length === 0) return na("not measured: end notes are not collected", {});
  const failing = notes.filter((n) => !finite(n.distanceToEnd) || n.distanceToEnd > 8 + TOL || n.insideNode === true);
  return verdict(failing.length > 0, { notes: notes.map((n) => ({ text: n.text, distanceToEnd: finite(n.distanceToEnd) ? round3(n.distanceToEnd) : null, insideNode: n.insideNode === true })) });
}

/** L-8: a message label is centred on its message span, 4 to 10 px above the
 * line (UML convention). */
function L8(m) {
  const messages = edgesOf(m).filter((e) => e.message === true);
  if (messages.length === 0) return na("no message", {});
  const rows = messages.map((edge) => ({ edge, label: labelsOf(m).find((l) => l.for === edge.occurrence) }));
  const failing = rows.filter(({ label }) => !label || !finite(label.above) || label.above < 4 - TOL || label.above > 10 + TOL || label.centred !== true);
  return verdict(failing.length > 0, { messages: rows.map(({ edge, label }) => ({ for: edge.occurrence, above: finite(label?.above) ? round3(label.above) : null, centred: label?.centred ?? null })) });
}

// ------------------------------------------------------------ Y (§3.5)

/** Y-CYL-1: the bottom centre is lower than the bottom corners by ≥ ry − 1. */
function YCYL1(m) {
  const stores = storeNodes(m);
  if (stores.length === 0) return na("no cylinder", {});
  const failing = stores.filter((n) => !n.cylinder || !finite(n.cylinder.bottomLift) || n.cylinder.bottomLift < n.cylinder.ry - 1 - TOL);
  return verdict(failing.length > 0, { stores: stores.map((n) => ({ occurrence: n.occurrence, cylinder: n.cylinder ?? null })) });
}

/** Y-CYL-2: no text box intersects the top ellipse (text top ≥ 2·ry + 4). The
 * referential states the bound without a slack: a 15 px gap under a 16 px bound
 * was graded `pass` (P1-7 c). */
function YCYL2(m) {
  const stores = storeNodes(m);
  if (stores.length === 0) return na("no cylinder", {});
  const failing = stores.filter((n) => !finite(n.textTopGap) || n.textTopGap < 2 * (n.cylinder?.ry ?? 0) + 4);
  return verdict(failing.length > 0, { stores: stores.map((n) => ({ occurrence: n.occurrence, textTopGap: finite(n.textTopGap) ? round3(n.textTopGap) : null, ry: n.cylinder?.ry ?? null })) });
}

/** Y-CYL-3: top and bottom radii equal within 0.5 px. The top radius is
 * compared with the painted BOTTOM radius; comparing it with `ry`, the value it
 * is copied from, made the criterion pass by construction (P1-7 b). */
function YCYL3(m) {
  const stores = storeNodes(m);
  if (stores.length === 0) return na("no cylinder", {});
  const failing = stores.filter((n) => !n.cylinder || !finite(n.cylinder.topRy) || !finite(n.cylinder.bottomRy) || Math.abs(n.cylinder.topRy - n.cylinder.bottomRy) > 0.5 + TOL);
  return verdict(failing.length > 0, { stores: stores.map((n) => ({ occurrence: n.occurrence, topRy: n.cylinder?.topRy ?? null, bottomRy: n.cylinder?.bottomRy ?? null })) });
}

/** Y-DOC: folded top-right corner (`fold = min(14, 25 % of the short side)`) and
 * a wavy bottom edge (one period, amplitude 4 to 6 px), text above the wave. */
function YDOC(m) {
  const docs = docNodes(m);
  if (docs.length === 0) return na("no document", {});
  const failing = docs.filter((n) => n.documentShape?.fold !== true || n.documentShape?.wave !== true || !finite(n.documentShape?.foldSize) || n.documentShape.foldSize > 14 + TOL || n.documentShape.textBelowWave === true);
  return verdict(failing.length > 0, { documents: docs.map((n) => ({ occurrence: n.occurrence, documentShape: n.documentShape ?? null })) });
}

/** Y-TRF: rounded rectangle, radius 8 to 10. */
function YTRF(m) {
  const nodes = trfNodes(m);
  if (nodes.length === 0) return na("no transform", {});
  const radiusOf = (n) => n.shapeRadius ?? n.borderRadius;
  const failing = nodes.filter((n) => !(finite(radiusOf(n)) && radiusOf(n) >= 8 - TOL && radiusOf(n) <= 10 + TOL));
  return verdict(failing.length > 0, { transforms: nodes.map((n) => ({ occurrence: n.occurrence, radius: radiusOf(n) ?? null })) });
}

/** Y-EXT: parallelogram, slant `min(14, 12 % of W)`. No target plate: kept as
 * is and shown to the owner in the face-to-face dossier. */
function YEXT(m) {
  const nodes = extNodes(m);
  if (nodes.length === 0) return na("no external source or sink", {});
  // `capture.mjs` reads the slant on the top edge, which a parallelogram draws
  // as an upright one: no painted slant ever reaches this rule.
  return na("not measured: the slant is read on the wrong pair of corners", { externals: nodes.length });
}

/** Y-STA: initial = filled dot radius 6 to 8; final = ring radius 9 to 10 with
 * stroke 2 to 2.5 and inner dot radius 4 to 5; state = rounded rectangle radius
 * 10 to 14, not a stadium. */
function YSTA(m) {
  const rects = stateRects(m);
  const markers = stateMarkers(m);
  if (rects.length === 0 && markers.length === 0) return na("no state symbol", {});
  const violations = [];
  for (const node of rects) {
    const radius = node.shapeRadius ?? node.borderRadius;
    const height = node.rect?.h ?? Number.NaN;
    if (!(finite(radius) && radius >= 10 - TOL && radius <= 14 + TOL)) violations.push({ occurrence: node.occurrence, kind: "state-radius", radius: radius ?? null });
    else if (finite(height) && radius > height / 2 - 1 + TOL) violations.push({ occurrence: node.occurrence, kind: "stadium", radius, height });
  }
  for (const node of markers) {
    const role = attrVariantOf(node);
    if (role === "initial") {
      if (!(finite(node.circleR) && node.circleR >= 6 - TOL && node.circleR <= 8 + TOL)) violations.push({ occurrence: node.occurrence, kind: "initial-dot-radius", radius: node.circleR ?? null });
      if (node.fillState !== "filled") violations.push({ occurrence: node.occurrence, kind: "initial-dot-fill", fillState: node.fillState ?? null });
    } else if (role === "final") {
      if (!(finite(node.ringR) && node.ringR >= 9 - TOL && node.ringR <= 10 + TOL)) violations.push({ occurrence: node.occurrence, kind: "final-ring-radius", radius: node.ringR ?? null });
      if (!(finite(node.ringStroke) && node.ringStroke >= 2 - TOL && node.ringStroke <= 2.5 + TOL)) violations.push({ occurrence: node.occurrence, kind: "final-ring-stroke", stroke: node.ringStroke ?? null });
      if (!(finite(node.innerR) && node.innerR >= 4 - TOL && node.innerR <= 5 + TOL)) violations.push({ occurrence: node.occurrence, kind: "final-inner-radius", radius: node.innerR ?? null });
    }
  }
  return verdict(violations.length > 0, {
    states: rects.map((n) => ({ occurrence: n.occurrence, radius: n.shapeRadius ?? n.borderRadius ?? null, height: n.rect?.h ?? null })),
    markers: markers.map((n) => ({ occurrence: n.occurrence, role: attrVariantOf(n) ?? null, radius: n.ringR ?? n.circleR ?? null })),
    violations: violations.slice(0, 12),
  });
}

// --------------------------------------------------------------- K (§3.6)

const STATUSES = new Set(["existing", "new", "third-party", "proposed"]);
const statusKey = (status) => (status === "proposed" ? "new" : status);
const presentStatuses = (m) => new Set((m.statuses ?? []).filter((s) => s.status && s.status !== "existing").map((s) => statusKey(s.status)));

/** K-1: `existing | new | third-party`; `proposed` is accepted as an alias. */
function K1(m) {
  const statuses = (m.statuses ?? []).map((s) => s.status);
  if (statuses.length === 0) return na("no status", {});
  const failing = statuses.filter((s) => !STATUSES.has(s));
  return verdict(failing.length > 0, { statuses: [...new Set(statuses)], bad: [...new Set(failing)] });
}

/** K-2: the paint of each status — fill role, border style and width, badge
 * word in the kicker row. */
function K2(m) {
  const items = (m.statuses ?? []).filter((s) => s.painted === true);
  if (items.length === 0) return na("no painted status", {});
  if (m.variant?.startsWith("static")) return na("not measured: status paint is not read from the static SVG", {});
  const violations = [];
  for (const item of items) {
    if (!STATUSES.has(item.status)) continue;
    const status = statusKey(item.status);
    if (status === "existing") {
      if (item.dashed === true) violations.push({ occurrence: item.occurrence, kind: "existing-dashed" });
      if (item.badge !== undefined && item.badge !== "") violations.push({ occurrence: item.occurrence, kind: "existing-badge", badge: item.badge });
    }
    if (status === "new") {
      if (item.dashed !== true) violations.push({ occurrence: item.occurrence, kind: "new-solid-border" });
      if (!item.badge) violations.push({ occurrence: item.occurrence, kind: "new-without-badge" });
    }
    if (status === "third-party") {
      if (item.dashed === true) violations.push({ occurrence: item.occurrence, kind: "third-party-dashed" });
      if (!item.badge) violations.push({ occurrence: item.occurrence, kind: "third-party-without-badge" });
    }
    if (finite(item.borderWidth) && Math.abs(item.borderWidth - 2) > 0.5 + TOL) violations.push({ occurrence: item.occurrence, kind: "border-width", borderWidth: round3(item.borderWidth) });
    if (item.badgeAt !== undefined && item.badgeAt !== "kicker-right") violations.push({ occurrence: item.occurrence, kind: "badge-position", at: item.badgeAt });
  }
  return verdict(violations.length > 0, { items: items.length, violations: violations.slice(0, 12) });
}

/** K-3: never colour alone — the badge word and the legend carry the status. */
function K3(m) {
  if (presentStatuses(m).size === 0) return na("no new or third-party element", {});
  const entries = new Set((m.legendEntries ?? []).map((e) => e.status));
  const failing = (m.statuses ?? []).filter((s) => statusKey(s.status) !== "existing" && s.painted === true && (!s.badge || !entries.has(statusKey(s.status))));
  return verdict(failing.length > 0, { present: [...presentStatuses(m)], entries: [...entries], bad: failing.map((s) => s.occurrence) });
}

/** K-4: a figure that shows any `new` or `third-party` element has a legend
 * with one entry per status present, plus « Existant ». */
function K4(m) {
  const present = presentStatuses(m);
  if (present.size === 0) return na("no new or third-party element", {});
  const entries = new Set((m.legendEntries ?? []).map((e) => e.status).filter(Boolean));
  const missing = [...present].filter((s) => !entries.has(s));
  if (!entries.has("existing")) missing.push("existing");
  return verdict(missing.length > 0, { present: [...present], entries: [...entries], missing });
}

/** K-5: values come from tokens in light and dark; text on a tint keeps a
 * contrast of at least 4.5:1, a border at least 3:1 against the page. */
function K5(m) {
  const items = (m.statuses ?? []).filter((s) => finite(s.textContrast) || finite(s.borderContrast) || s.varPaint === true);
  if (items.length === 0) return na("no painted status colour", {});
  if (m.variant?.startsWith("static")) return na("not measured: status paint is not read from the static SVG", {});
  const violations = [];
  for (const item of items) {
    if (finite(item.textContrast) && item.textContrast < 4.5 - 0.01) violations.push({ occurrence: item.occurrence, kind: "text-contrast", value: round3(item.textContrast) });
    if (finite(item.borderContrast) && item.borderContrast < 3 - 0.01) violations.push({ occurrence: item.occurrence, kind: "border-contrast", value: round3(item.borderContrast) });
    if (item.varPaint === true && item.hasTokenFallback === false) violations.push({ occurrence: item.occurrence, kind: "hardcoded-colour" });
  }
  return verdict(violations.length > 0, { theme: m.theme, samples: items.length, violations: violations.slice(0, 12) });
}

/** K-6: the category palette colours the accent bar and the icon only; it never
 * colours the fill when statuses are shown. */
function K6(m) {
  const items = (m.statuses ?? []).filter((s) => s.painted === true);
  if (items.length === 0) return na("no painted status", {});
  if (m.variant?.startsWith("static")) return na("not measured: status paint is not read from the static SVG", {});
  const failing = items.filter((s) => s.paletteOnFill === true);
  return verdict(failing.length > 0, { violations: failing.map((s) => s.occurrence) });
}

/** K-7: in an ArchiMate view the fill is the layer; status uses the border style
 * and the badge. */
function K7(m) {
  if (!m.family.startsWith("M-")) return na("not an ArchiMate figure", {});
  const layers = (m.layers ?? []).filter((l) => l.painted === true);
  if (layers.length === 0) return na("no ArchiMate element painted", {});
  const failing = layers.filter((l) => l.fillMatchesLayer !== true);
  return verdict(failing.length > 0, { layers: layers.map((l) => ({ occurrence: l.occurrence, layer: l.layer, fillMatchesLayer: l.fillMatchesLayer ?? null })) });
}

// ---------------------------------------------------------------- G (§3.7)

/** G-1: at most one legend per figure. */
function G1(m) {
  const legends = m.legends ?? [];
  return verdict(legends.length > 1, { legends: legends.length });
}

/** G-2: in a corner of the figure frame (default top-right); it overlaps no
 * node, edge or pill. */
function G2(m) {
  const legends = m.legends ?? [];
  if (legends.length === 0) return na("no legend", {});
  const violations = [];
  for (const legend of legends) {
    if (legend.corner !== true) violations.push({ legend: legend.occurrence ?? "legend", kind: "not-in-corner", placement: legend.placement ?? null });
    if ((legend.overlaps ?? []).length > 0) violations.push({ legend: legend.occurrence ?? "legend", kind: "overlap", overlaps: legend.overlaps });
  }
  return verdict(violations.length > 0, { violations });
}

/** G-3: optional for the author except when K-4 forces it; Focus default is
 * `auto`. */
function G3(m) {
  const forced = presentStatuses(m).size > 0;
  const legends = m.legends ?? [];
  if (!forced) return ok({ forced: false, legends: legends.length });
  return verdict(legends.length === 0, { forced: true, legends: legends.length });
}

/** G-4: entries exist only for what is present — statuses, link styles when
 * there are at least two, ArchiMate layers and relations. */
function G4(m) {
  const entries = (m.legends ?? []).flatMap((l) => l.entries ?? []);
  if (entries.length === 0) return na("no legend entry", {});
  const present = new Set([
    ...(m.statuses ?? []).filter((s) => s.painted === true).map((s) => statusKey(s.status)),
    ...(m.layers ?? []).filter((l) => l.painted === true).map((l) => l.layer),
    ...(m.relations ?? []).map((r) => r.type),
    ...(m.linkStyles ?? []),
  ]);
  const unseen = entries.filter((e) => e.kind !== "status-existing" && !present.has(e.key));
  return verdict(unseen.length > 0, { unseen: unseen.map((e) => e.key), present: [...present].slice(0, 12) });
}

/** G-5: a live figure on a phone folds its legend to an icon that opens it;
 * static and print draw it open. */
function G5(m) {
  const legends = m.legends ?? [];
  if (legends.length === 0) return na("no legend", {});
  const phone = m.viewportLabel === "360x800" || m.viewportLabel === "412x915";
  const live = typeof m.variant === "string" && m.variant.includes("live");
  if (!phone || !live) return ok({ folded: false, reason: "static, wide or print: drawn open" });
  const failing = legends.filter((l) => !(l.position === "icon" || l.folded === true));
  return verdict(failing.length > 0, { folded: legends.map((l) => l.folded === true), positions: legends.map((l) => l.position ?? null) });
}

// --------------------------------------------------------------- D (§3.8)

/** The two card anatomies of §3.8, in world units: 352 × 154 for new views
 * (anatomy v2) and 460 × 200 for views pinned before r7 (v1). */
const CARD_ANATOMY = { v2: { w: 352, h: 154 }, v1: { w: 460, h: 200 } };

/** D-1: 352 × 154 (anatomy v2) for new views, 460 × 200 (v1) for views pinned
 * before r7; border 2, square corners, accent bar on the left. The world size of
 * each card is compared with the anatomy its figure declares, ±1 unit. */
function D1(m) {
  const cards = cardsOf(m);
  if (cards.length === 0) return na("no card", {});
  const anatomy = m.anatomy === "v1" ? "v1" : "v2";
  const wanted = CARD_ANATOMY[anatomy];
  const violations = [];
  const sizes = [];
  for (const card of cards) {
    const world = card.worldSize ?? card.rectWorld;
    if (world === undefined) violations.push({ occurrence: card.occurrence, kind: "no-world-size" });
    else {
      sizes.push({ occurrence: card.occurrence, w: round3(world.w), h: round3(world.h) });
      if (Math.abs(world.w - wanted.w) > 1 + TOL || Math.abs(world.h - wanted.h) > 1 + TOL) {
        violations.push({ occurrence: card.occurrence, kind: "anatomy", world: { w: round3(world.w), h: round3(world.h) }, expected: wanted, anatomy });
      }
    }
    if (!(finite(card.borderWorld) && Math.abs(card.borderWorld - 2) <= 0.5 + TOL)) violations.push({ occurrence: card.occurrence, kind: "border", borderWidth: card.borderWorld ?? null });
    if (finite(card.shapeRadius) && card.shapeRadius > 1 + TOL) violations.push({ occurrence: card.occurrence, kind: "corner-radius", radius: round3(card.shapeRadius) });
    // The accent bar is a painted element of the card: read on the left edge and
    // nowhere else. A card without one is graded by D-2, not by a constant.
    if (card.accentSide !== undefined && card.accentSide !== "left") violations.push({ occurrence: card.occurrence, kind: "accent-side", side: card.accentSide });
  }
  return verdict(violations.length > 0, { cards: cards.length, anatomy, expected: wanted, sizes, violations: violations.slice(0, 12) });
}

/** Header lines of a card or zone as painted: the split blocks when the
 * collector found them, else the canonical parts of the flat subtree. A header
 * of one line that carries its kicker and title is two lines, the description
 * being rendered below the title. */
function headerLineCount(item) {
  const clean = (values) => [...new Set(values.filter((t) => typeof t === "string" && t.trim() !== ""))];
  const split = clean(Array.isArray(item.textLines) ? item.textLines : []);
  const lines = split.length > 0 ? split : clean(item.text ?? []);
  if (lines.length === 0) return 0;
  if (lines.length > 1) return lines.length;
  return lines[0].split(/\s+/).filter(Boolean).length >= 3 ? 2 : 1;
}

/** D-2 counts the ROLES the header paints — kicker, title, then body or
 * subtitle — not the distinct strings it reads. A zone whose title and subtitle
 * both say « Atelier » paints three roles and was counted as two lines; a card
 * flattened by a host always yields two strings and failed with no defect to
 * name (P1-6 i). A role the host publishes is read as painted; the flat
 * fallback only guesses when no role is published at all. */
function headerRoleCount(item) {
  const roles = Array.isArray(item.lineRoles) ? item.lineRoles.filter((r) => typeof r === "string" && r !== "") : [];
  if (roles.length > 0) {
    const present = new Set(roles);
    const body = present.has("body") || present.has("detail") || present.has("subtitle") || present.has("description");
    let count = 0;
    if (present.has("kicker")) count += 1;
    if (present.has("title")) count += 1;
    if (body) count += 1;
    // A zone paints its subtitle and its description as separate roles; a card
    // paints one body or one detail line. Nothing else adds a role.
    return count;
  }
  return headerLineCount(item);
}

/** D-2: kicker, title and description are present and non-empty; a zone has
 * kicker, title and subtitle; an incomplete card is refused by the build. */
function D2(m) {
  const items = [...cardsOf(m), ...zonesOf(m)];
  if (items.length === 0) return na("no card or zone", {});
  // Kicker, title and description: three distinct ROLES of the painted header.
  const incomplete = items.filter((item) => headerRoleCount(item) < 3);
  return verdict(incomplete.length > 0, {
    incomplete: incomplete.map((c) => ({ occurrence: c.occurrence, kind: c.kind, roles: Array.isArray(c.lineRoles) ? c.lineRoles : null, lines: c.text ?? [] })),
    refusalCodes: m.refusalCodes ?? [],
  });
}

/** D-3: a footer line names the managing repository and the granularity
 * `repo › package › symbol`. The footer is its own painted line — the plate
 * shows it as the fourth line of the card, under the corpus description — and it
 * is matched on the grammar of the granularity, not on the mere presence of a
 * chevron anywhere in the card. */
const ORIGIN_FOOTER = /^[^\s›]+\s*›\s*[^\s›]+\s*›\s*\S/;
const footerOf = (card) => {
  const declared = typeof card.footer === "string" ? card.footer.trim() : "";
  if (declared !== "") return declared;
  const lines = (Array.isArray(card.textLines) ? card.textLines : (card.text ?? [])).filter((l) => typeof l === "string").map((l) => l.trim());
  return lines.length === 0 ? "" : lines[lines.length - 1];
};
function D3(m) {
  const cards = cardsOf(m);
  if (cards.length === 0) return na("no card", {});
  const failing = cards.filter((c) => !ORIGIN_FOOTER.test(footerOf(c)));
  return verdict(failing.length > 0, {
    missingOrigin: failing.map((c) => ({ occurrence: c.occurrence, footer: footerOf(c), lines: (c.textLines ?? c.text ?? []).slice(0, 6) })),
    cards: cards.length,
  });
}

/** D-4: display scale between 0.30 and 0.62; painted card width = anatomy width
 * × scale. */
function D4(m) {
  const cards = cardsOf(m).filter((c) => finite(scaleOf(c)));
  if (cards.length === 0) return na("no card with a display scale", {});
  const failing = cards.filter((c) => scaleOf(c) < 0.3 - TOL || scaleOf(c) > 0.62 + TOL);
  return verdict(failing.length > 0, { scales: cards.map((c) => ({ occurrence: c.occurrence, displayScale: round3(scaleOf(c)), painted: round3(c.rect.w) })), bad: failing.map((c) => round3(scaleOf(c))) });
}

/** D-5: all cards of a figure have the same painted width (±1 px), except
 * complete folded containers. */
function D5(m) {
  const cards = cardsOf(m).filter((c) => c.folded !== true);
  if (cards.length < 2) return na("fewer than two cards", {});
  const widths = cards.map((c) => c.rect.w);
  const spread = Math.max(...widths) - Math.min(...widths);
  return verdict(spread > 1 + TOL, { spread: round3(spread), widths: widths.map(round3) });
}

/** D-6: never shortened — no `…`, no clipped title, no clipped stroke. */
function D6(m) {
  const cards = cardsOf(m);
  if (cards.length === 0) return na("no card", {});
  const failing = cards.filter((c) => (c.text ?? []).some((t) => typeof t === "string" && t.includes("…")) || c.clipped === true);
  return verdict(failing.length > 0, { bad: failing.map((c) => ({ occurrence: c.occurrence, clipped: c.clipped === true })) });
}

// ---------------------------------------------------------------- W (§3.9)

const wideFamily = (family) => family === "A-01" || R7_FAMILY.test(family) || family.startsWith("B-");

/** W-1: at 1440 the frame of an A-01, M-* or B-* figure has ratio 16:9 ± 2 %. */
function W1(m) {
  if (!wideFamily(m.family)) return na("family outside the wide-frame rule", {});
  if (m.variant?.startsWith("static")) return na("static variant: no 1440 frame", {});
  if (m.viewportLabel !== "1440x900") return na("not the 1440 viewport", {});
  const frame = m.frame;
  if (!frame || !frame.w || !frame.h) return na("no frame measured", {});
  const ratio = frame.w / frame.h;
  return verdict(Math.abs(ratio - 16 / 9) / (16 / 9) > 0.02 + TOL, { ratio: round3(ratio), expected: round3(16 / 9), frame: { w: round3(frame.w), h: round3(frame.h) } });
}

/** W-2: with at least six cards the content box has a ratio between 4:3 and
 * 21:9, and the layout reports neither `aspect-unreached` nor
 * `composition-unplaced`. The second half is a rule about a diagnostic no
 * renderer publishes: it is `na` when the attribute is absent, never a pass on
 * an empty list (P2-9). */
function W2(m) {
  const cards = cardsOf(m);
  if (cards.length < 6) return na("fewer than six cards", { cards: cards.length });
  if (m.layoutDiagnosticPublished !== true) {
    return na("not measured: no renderer publishes a layout diagnostic", { cards: cards.length, layoutDiagnosticPublished: false });
  }
  const box = unionRect(cards.map((c) => c.rect));
  const ratio = box.w / box.h;
  // The diagnostics are what the renderers publish: a layout diagnostic hook
  // and the truncation / unknown-icon flags a card or a zone carries are the
  // same family of facts, and all of them are read (P1-6, P2-12).
  const diagnostics = [...new Set([
    ...(m.layoutDiagnostics ?? []),
    ...(m.truncations ?? []).map((t) => t.code),
  ])];
  const failingDiagnostics = diagnostics.filter((d) => d === "aspect-unreached" || d === "composition-unplaced" || d === "card-overflow" || d === "zone-overflow");
  return verdict(!(ratio >= 4 / 3 - TOL && ratio <= 21 / 9 + TOL) || failingDiagnostics.length > 0, { ratio: round3(ratio), diagnostics });
}

/** W-3: never a single row with four cards or more; never a single column with
 * two cards or more. Each group is graded on its own members: the maxima of two
 * different zones never combine into a row that no group paints. */
function W3(m) {
  const cards = cardsOf(m);
  if (cards.length < 2) return na("fewer than two cards", {});
  // The column is a property of the group the cards sit in: a zone stacks its
  // own cards, and a figure whose cards live in separate zones has no column.
  const groups = (m.cardGroups ?? []).filter((g) => (g.members ?? 0) >= 2);
  if (groups.length === 0) return na("no group holding two cards", { cards: cards.length });
  const rows = groups.map((g) => {
    const members = g.members ?? 0;
    const perRow = g.perRow ?? 0;
    const perColumn = perRow === 0 ? 0 : Math.ceil(members / perRow);
    return { group: g.group, members, perRow, perColumn, singleRow: perRow === members, singleColumn: perRow === 1 };
  });
  const failing = rows.filter((r) => (r.singleRow && r.members >= 4) || (r.singleColumn && r.members >= 2));
  return verdict(failing.length > 0, { groups: rows, bad: failing });
}

/** W-4: the content fills at least 60 % of the frame width or height. */
function W4(m) {
  const frame = m.frame;
  const nodes = (m.nodes ?? []).filter((n) => n.rect && n.displayed !== false && !String(n.kind ?? "").startsWith("legend"));
  const box = unionRect(nodes.map((n) => n.rect));
  if (!frame?.w || !frame?.h || box === null) return na("no frame or content box", {});
  const fill = Math.max(box.w / frame.w, box.h / frame.h);
  return verdict(fill < 0.6 - TOL, { fill: round3(fill), box: { w: round3(box.w), h: round3(box.h) }, frame: { w: round3(frame.w), h: round3(frame.h) } });
}

/** W-5: compact, sequence and table classes at 1440 are landscape-first (height
 * at most 9/16 of the column width), else they pan inside their frame; the page
 * never scrolls sideways. */
function W5(m) {
  const cls = classifyFamily(m.family, m.strokeClass);
  if (!["compact", "sequence", "table"].includes(cls)) return na("not a compact, sequence or table class", { class: cls });
  if (m.variant?.startsWith("static")) return na("static variant: no column", {});
  if (m.viewportLabel !== "1440x900") return na("not the 1440 viewport", {});
  const frame = m.frame;
  const column = m.column;
  if (!frame?.w || !frame?.h || !column?.w) return na("no figure or column measured", {});
  const landscape = frame.h <= (9 / 16) * column.w + TOL;
  const sideways = (m.scrollWidthProof?.scrollWidth ?? 0) > (m.scrollWidthProof?.innerWidth ?? 0);
  return verdict((!landscape && m.pansInsideFrame !== true) || sideways, { figure: { w: round3(frame.w), h: round3(frame.h) }, column: round3(column.w), landscape, pansInsideFrame: m.pansInsideFrame === true, sideways });
}

// --------------------------------------------------------------- P (§3.10)

/** P-1: `scrollWidth <= innerWidth` at 360, 412 and 1440. */
function P1(m) {
  const proof = m.scrollWidthProof;
  if (!proof || !finite(proof.scrollWidth) || !finite(proof.innerWidth)) return na("scroll width not read (static variant)", {});
  return verdict(proof.scrollWidth > proof.innerWidth, { scrollWidth: proof.scrollWidth, innerWidth: proof.innerWidth, viewport: m.viewportLabel });
}

/** P-2: nothing leaves the figure container, nothing is clipped, the view box
 * includes strokes.
 *
 * Every capture is graded on its own evidence, at every display scale: a figure
 * that is too small to read breaks P-7, which never makes a clipped box or a
 * node outside its frame acceptable. A capture that measures no text at all
 * still grades the boxes and the container. */
function P2(m) {
  const nodes = m.nodes ?? [];
  const clipped = nodes.filter((n) => n.clipped === true);
  const clippedInk = (m.texts ?? []).filter((t) => t.chrome !== true && t.clipped === true);
  const cls = classifyFamily(m.family, m.strokeClass);
  const outside = m.outsideFigure ?? [];
  const evidence = {
    outside,
    clipped: clipped.map((n) => n.occurrence),
    clippedInk: clippedInk.slice(0, 12).map((t) => ({ value: String(t.value).slice(0, 40), owner: t.owner ?? null })),
    class: cls,
    displayScale: round3(finite(m.ctmScale) ? m.ctmScale : 1),
    smallestText: minPaintedSize(m, nodes) === null ? null : round3(minPaintedSize(m, nodes)),
    viewBoxIncludesStrokes: m.viewBoxIncludesStrokes ?? null,
    // The nodes whose clip was not read with the scroll test: their box is
    // painted by SVG, and RD-01b adds the ink-box rule that measures them.
    boxClipNotMeasured: nodes.filter((n) => n.scrollBox !== undefined).length,
    evidence: m.variant?.startsWith("static") ? "static SVG" : "viewport capture",
  };
  const violations = [
    ...outside.map((o) => ({ occurrence: o, kind: "outside-figure" })),
    ...clipped.map((n) => ({ occurrence: n.occurrence, kind: "clipped-box" })),
    ...clippedInk.slice(0, 12).map((t) => ({ occurrence: t.owner ?? null, kind: "clipped-text", value: String(t.value).slice(0, 40) })),
  ];
  if (m.viewBoxIncludesStrokes === false) violations.push({ occurrence: null, kind: "viewBox-excludes-strokes" });
  return verdict(violations.length > 0, { ...evidence, violations: violations.slice(0, 12) });
}

/** Smallest painted text size of the capture, ignoring chrome and the step
 * badges (a badge is 11 px by design in every class). `null` when no text is
 * measured. */
function minPaintedSize(m, nodes) {
  const sizes = (m.texts ?? []).filter((t) => t.chrome !== true && t.role !== "step-badge" && finite(paintedSizeOf(t))).map(paintedSizeOf);
  if (sizes.length === 0) return null;
  // `titleSize` is the size the class prescribes, painted through the display
  // scale between the world and the CSS px of the viewport: below 1 the text is
  // laid out in CSS px and merely clipped, above 1 it is magnified.
  const scale = finite(m.ctmScale) && m.ctmScale > 0 ? m.ctmScale : 1;
  const world = (nodes ?? []).filter((n) => finite(n.titleSize)).map((n) => n.titleSize * Math.min(1, scale));
  return Math.min(...sizes, ...(world.length > 0 ? world : sizes));
}

/** P-3: a group holding two or more cards keeps ONE rhythm — exactly two cards
 * per row, painted at the same width, at 360 and at 412. A group of a single
 * card, or a group whose cards are stacked one per row at a wider view, is out of
 * the rule; a group of three in one column is the banned form. The painted
 * widths are compared whatever the display scale of the figure: a two-up group
 * scales both of its cards by the same factor.
 */
const PHONE_VIEWPORTS = new Set(["360x800", "412x915"]);
function P3(m) {
  const groups = m.cardGroups ?? [];
  const relevant = groups.filter((g) => (g.members ?? 0) >= 2);
  if (relevant.length === 0) return na("no group holding two cards", { groups: groups.length });
  const phone = PHONE_VIEWPORTS.has(m.viewportLabel);
  // §3.9 P-3 is a statement about the painted group, never about the display
  // scale: at 360 and 412 a group of two or more members paints exactly two
  // cards per row (one column of three is the banned form, and two zones of
  // two and four are both wrong for it), and no group shows a width spread
  // anywhere — a card is never narrower than its neighbours of the same group.
  const failing = relevant.filter((g) => (phone ? g.perRow !== 2 : false)
    || (finite(g.widthSpread) && g.widthSpread > 1 + TOL)
    || (!finite(g.widthSpread) && g.members >= 2));
  return verdict(failing.length > 0, {
    viewport: m.viewportLabel,
    phone,
    groups: groups.map((g) => ({ group: g.group, members: g.members, perRow: g.perRow, widthSpread: finite(g.widthSpread) ? round3(g.widthSpread) : null, widths: (g.widths ?? []).map(round3) })),
    bad: failing.map((g) => g.group),
  });
}

/** P-4: no card is wider than `(inner width − gap) / 2`; a lone card keeps that
 * width and is never stretched. The inner width is the width the figure itself
 * fills, read on the figure frame, not the window width. */
function P4(m) {
  const cards = cardsOf(m);
  if (cards.length === 0) return na("no card", {});
  const innerWidth = finite(m.figureInnerWidth) ? m.figureInnerWidth : (m.frame?.w ?? m.scrollWidthProof?.innerWidth ?? m.viewport?.width ?? Number.NaN);
  if (!finite(innerWidth)) return na("inner width not read", {});
  const gap = finite(m.cardGap) ? m.cardGap : 16;
  const bound = (innerWidth - gap) / 2;
  const failing = cards.filter((c) => c.rect.w > bound + TOL);
  return verdict(failing.length > 0, { innerWidth: round3(innerWidth), bound: round3(bound), cards: cards.map((c) => ({ occurrence: c.occurrence, w: round3(c.rect.w) })), bad: failing.map((c) => c.occurrence) });
}

/** P-5: a zone contains its cards and is never narrower than them; nested zones
 * stack vertically. */
function P5(m) {
  const zones = zonesOf(m);
  if (zones.length === 0) return na("no zone", {});
  const violations = [];
  for (const zone of zones) {
    for (const card of cardsOf(m)) {
      if (card.occurrence === zone.occurrence || !rectOverlap(zone.rect, card.rect)) continue;
      if (!(card.rect.x >= zone.rect.x - 1 && card.rect.y >= zone.rect.y - 1 && card.rect.x + card.rect.w <= zone.rect.x + zone.rect.w + 1)) violations.push({ zone: zone.occurrence, card: card.occurrence, kind: "outside-zone" });
    }
  }
  const nestedFailing = (m.nestedZones ?? []).filter((n) => n.stacked !== true);
  return verdict(violations.length > 0 || nestedFailing.length > 0, { violations: violations.slice(0, 12), nested: nestedFailing.map((n) => n.inner) });
}

/** P-6: compact, sequence and table classes have a vertical main axis, no box
 * wider than the view minus 32 px, and two boxes per row inside a lane when two
 * fit. */
function P6(m) {
  const cls = classifyFamily(m.family, m.strokeClass);
  if (!["compact", "sequence", "table"].includes(cls)) return na("not a compact, sequence or table class", { class: cls });
  const nodes = (m.nodes ?? []).filter((n) => n.rect && n.displayed !== false && !String(n.kind ?? "").startsWith("legend"));
  const innerWidth = m.scrollWidthProof?.innerWidth ?? m.viewport?.width ?? Number.NaN;
  if (!finite(innerWidth)) return na("inner width not read", {});
  const bound = innerWidth - 32;
  const tooWide = nodes.filter((n) => n.rect.w > bound + TOL);
  const failingLanes = (m.lanes ?? []).filter((l) => l.twoFit === true && l.perRow !== 2);
  return verdict(tooWide.length + failingLanes.length > 0, {
    class: cls,
    bound: round3(bound),
    tooWide: tooWide.map((n) => ({ occurrence: n.occurrence, w: round3(n.rect.w) })),
    lanes: (m.lanes ?? []).map((l) => ({ lane: l.lane, boxes: l.boxes, perRow: l.perRow, twoFit: l.twoFit === true })),
  });
}

/** P-7: painted text is at least 11 px in the compact, sequence, table, chart
 * and BPMN classes; r7 cards use the largest scale that fits two per row, never
 * below 0.30, and the painted body size is reported. */
function P7(m) {
  const cls = classifyFamily(m.family, m.strokeClass);
  if (cls === "r7") {
    const cards = cardsOf(m).filter((c) => finite(c.displayScale));
    if (cards.length === 0) return na("no r7 card", {});
    const smallest = Math.min(...cards.map((c) => c.displayScale));
    return verdict(smallest < 0.3 - TOL, { smallestScale: round3(smallest), cards: cards.length });
  }
  const texts = (m.texts ?? []).filter((t) => t.chrome !== true && finite(paintedSizeOf(t)));
  if (texts.length === 0) return na("no text measured", { class: cls });
  const failing = texts.filter((t) => paintedSizeOf(t) < 11 - TOL);
  return verdict(failing.length > 0, { class: cls, min: round3(Math.min(...texts.map(paintedSizeOf))), bad: failing.slice(0, 12).map((t) => ({ value: String(t.value).slice(0, 40), size: round3(paintedSizeOf(t)) })) });
}

// ------------------------------------------------------------- X (§3.11)

/** X-T1: every family renders in light and dark from tokens; no hard-coded
 * colour without a token fallback. */
function XT1(m) {
  const rows = m.paintRows ?? [];
  if (rows.length === 0) return na("not measured: no paint sample was read", {});
  // A row that read no token and no literal proves nothing: it is reported as
  // unmeasured rather than counted as a pass.
  const unread = rows.filter((r) => r.hasTokenFallback === undefined);
  const failing = rows.filter((r) => r.hardcoded === true && r.hasTokenFallback === false);
  if (unread.length === rows.length) return na("not measured: no colour declaration was read", { samples: rows.length });
  return verdict(failing.length > 0, { theme: m.theme, samples: rows.length, unmeasured: unread.length, hardcoded: failing.slice(0, 12) });
}

/** X-T2: text never overflows its shape and no word is split, at every scale.
 * A figure shrunk until its text is unreadable breaks P-7; that never makes an
 * overflow of its own ink box acceptable. */
function XT2(m) {
  const texts = m.texts ?? [];
  if (texts.length === 0) return na("no text measured", {});
  const failing = texts.filter((t) => t.clipped === true || t.wordSplit === true);
  return verdict(failing.length > 0, {
    smallestText: minPaintedSize(m, m.nodes) === null ? null : round3(minPaintedSize(m, m.nodes)),
    displayScale: round3(finite(m.ctmScale) ? m.ctmScale : 1),
    violations: failing.slice(0, 12).map((t) => ({ value: String(t.value).slice(0, 40), owner: t.owner ?? null, clipped: t.clipped === true, wordSplit: t.wordSplit === true })),
  });
}

// ------------------------------------------------------ family acceptance

/** A family entry grades the figure only when the fixture belongs to it. */
const family = (id) => (check) => (m) => (m.family === id ? check(m) : na(`not ${id}`, {}));

/** ARCH-1: D-2 holds for every card and zone. */
const ARCH1 = family("A-01")((m) => D2(m));
/** ARCH-2: D-4 and D-5. */
const ARCH2 = family("A-01")((m) => combine([D4(m), D5(m)]));
/** ARCH-3: D-3 on every card. */
const ARCH3 = family("A-01")((m) => D3(m));
/** ARCH-4: K-1…K-6 and G-1…G-5. */
const ARCH4 = family("A-01")((m) => combine([K1(m), K2(m), K3(m), K4(m), K5(m), K6(m), G1(m), G2(m), G3(m), G4(m), G5(m)]));
/** ARCH-5: every link labelled, plus every S, H and L rule of §3: S-1, S-2,
 * H-0…H-7, L-1…L-8. */
const ARCH5 = family("A-01")((m) => {
  const unlabelled = edgesOf(m).filter((e) => e.hasLabel !== true);
  return combine([verdict(unlabelled.length > 0, { unlabelled: unlabelled.map((e) => e.occurrence) }), S1(m), S2(m), H0(m), H1(m), H2(m), H3(m), H4(m), H5(m), H6(m), H7(m), L1(m), L2(m), L3(m), L4(m), L5(m), L6(m), L7(m), L8(m)]);
});
/** ARCH-6: W-1…W-4. */
const ARCH6 = family("A-01")((m) => combine([W1(m), W2(m), W3(m), W4(m)]));
/** ARCH-7: P-1…P-5. */
const ARCH7 = family("A-01")((m) => combine([P1(m), P2(m), P3(m), P4(m), P5(m)]));
/** ARCH-18: on the r7 class two routes keep 24 world units between their
 * parallel runs, and a run keeps 15 world units from a card or zone side it
 * runs along (`REQ-R7-13`, `REQ-R7-14`). Graded in world units: the painted
 * geometry over the world scale of the route's own stroke. */
const ARCH18 = family("A-01")((m) => {
  const ROUTE_SPACING = 24;
  const BORDER_CLEARANCE = 15;
  const routes = edgesOf(m)
    .filter((e) => (e.points ?? []).length > 1)
    .map((e) => {
      const scale = finite(e.stroke) && finite(e.strokeWorld) && e.strokeWorld > 0 ? e.stroke / e.strokeWorld : null;
      return { edge: e, scale };
    })
    .filter((r) => r.scale !== null && r.scale > 0 && r.edge.vectorEffect !== "non-scaling-stroke" && finite(r.edge.strokeWorld) && r.edge.strokeWorld >= 3.25);
  if (routes.length === 0) return na("no r7 route measured", {});

  // Runs of one route: consecutive steps of one orientation, in screen space.
  const runsOf = (route) => {
    const points = route.edge.points;
    const out = [];
    let current = null;
    const flush = () => {
      if (current === null) return;
      if ((current.hi - current.lo) / route.scale >= 8) out.push(current);
      current = null;
    };
    for (let i = 1; i < points.length; i += 1) {
      const from = points[i - 1];
      const to = points[i];
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const horizontal = Math.abs(dy) <= 0.05 && Math.abs(dx) > 0;
      const vertical = Math.abs(dx) <= 0.05 && Math.abs(dy) > 0;
      if (!horizontal && !vertical) {
        flush();
        continue;
      }
      const o = horizontal ? "h" : "v";
      const at = horizontal ? (from.y + to.y) / 2 : (from.x + to.x) / 2;
      const lo = horizontal ? Math.min(from.x, to.x) : Math.min(from.y, to.y);
      const hi = horizontal ? Math.max(from.x, to.x) : Math.max(from.y, to.y);
      if (current !== null && current.o === o && Math.abs(current.at - at) <= 0.5) {
        current.lo = Math.min(current.lo, lo);
        current.hi = Math.max(current.hi, hi);
        current.at = (current.at + at) / 2;
      } else {
        flush();
        current = { o, at, lo, hi, occurrence: route.edge.occurrence, scale: route.scale };
      }
    }
    flush();
    return out;
  };
  const runs = routes.flatMap(runsOf);

  const spacing = [];
  for (let i = 0; i < runs.length; i += 1) {
    for (let j = i + 1; j < runs.length; j += 1) {
      const a = runs[i];
      const b = runs[j];
      if (a.occurrence === b.occurrence || a.o !== b.o) continue;
      const overlap = (Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo)) / Math.max(a.scale, b.scale);
      if (overlap <= 1) continue;
      const gap = Math.abs(a.at - b.at) / Math.max(a.scale, b.scale);
      if (gap < ROUTE_SPACING - 0.5) spacing.push({ a: a.occurrence, b: b.occurrence, orientation: a.o, distance: round3(gap) });
    }
  }

  const borders = [];
  for (const run of runs) {
    for (const node of [...cardsOf(m), ...zonesOf(m)]) {
      const rect = node.rect;
      const sides = run.o === "h"
        ? [{ at: rect.y, lo: rect.x, hi: rect.x + rect.w, side: "top" }, { at: rect.y + rect.h, lo: rect.x, hi: rect.x + rect.w, side: "bottom" }]
        : [{ at: rect.x, lo: rect.y, hi: rect.y + rect.h, side: "left" }, { at: rect.x + rect.w, lo: rect.y, hi: rect.y + rect.h, side: "right" }];
      for (const side of sides) {
        const overlap = (Math.min(run.hi, side.hi) - Math.max(run.lo, side.lo)) / run.scale;
        if (overlap <= 1) continue;
        const distance = Math.abs(run.at - side.at) / run.scale;
        if (distance < BORDER_CLEARANCE - 0.5) borders.push({ occurrence: run.occurrence, node: node.occurrence, orientation: run.o, side: side.side, distance: round3(distance) });
      }
    }
  }

  return verdict(spacing.length > 0 || borders.length > 0, { routes: routes.length, runs: runs.length, spacing, borders });
});

/** WF-1: every step sits in a lane, every lane shows its stage and responsible;
 * a `process@1` scene without lanes is refused (`workflow-lanes-required`). */
const WF1 = family("A-02")((m) => {
  const steps = (m.nodes ?? []).filter((n) => n.isStep === true && n.rect);
  const lanes = (m.nodes ?? []).filter((n) => n.isLane === true && n.rect);
  // A figure without a step is not a workflow: the criterion grades none of
  // its rules (a dataflow scene reuses the process figure).
  if (steps.length === 0) return na("no step in the figure", { lanes: lanes.length });
  const issues = [];
  if (lanes.length === 0) issues.push({ kind: "workflow-lanes-required", steps: steps.length });
  const unlaned = steps.filter((s) => !lanes.some((l) => s.rect.x >= l.rect.x - 1 && s.rect.y >= l.rect.y - 1 && s.rect.x + s.rect.w <= l.rect.x + l.rect.w + 1 && s.rect.y + s.rect.h <= l.rect.y + l.rect.h + 1));
  if (unlaned.length > 0) issues.push({ kind: "step-outside-lane", steps: unlaned.map((s) => s.occurrence) });
  const emptyLanes = lanes.filter((l) => (l.text ?? []).filter((t) => String(t).trim() !== "").length < 2);
  if (emptyLanes.length > 0) issues.push({ kind: "lane-without-stage-and-responsible", lanes: emptyLanes.map((l) => l.occurrence) });
  return verdict(issues.length > 0, { steps: steps.length, lanes: lanes.length, issues });
});
/** WF-2: step is a rounded rectangle (radius 7 to 10, border 1.5, width 140 to
 * 220) whose title is 14 to 16 px. */
const WF2 = family("A-02")((m) => {
  const steps = (m.nodes ?? []).filter((n) => n.isStep === true && n.rect);
  if (steps.length === 0) return na("no step", {});
  const violations = [];
  for (const step of steps) {
    if (!(finite(step.rect.w) && step.rect.w >= 140 && step.rect.w <= 220)) violations.push({ occurrence: step.occurrence, kind: "width", w: round3(step.rect.w) });
    if (!(finite(step.shapeRadius) && step.shapeRadius >= 7 - TOL && step.shapeRadius <= 10 + TOL)) violations.push({ occurrence: step.occurrence, kind: "radius", radius: step.shapeRadius ?? null });
    if (!(finite(step.borderWidth) && Math.abs(step.borderWidth - 1.5) <= 0.25 + TOL)) violations.push({ occurrence: step.occurrence, kind: "border", borderWidth: step.borderWidth ?? null });
    const title = (m.texts ?? []).find((t) => t.owner === step.occurrence && t.role === "step-title");
    if (title && !(title.size >= 14 - TOL && title.size <= 16 + TOL)) violations.push({ occurrence: step.occurrence, kind: "title-size", size: round3(title.size) });
  }
  return verdict(violations.length > 0, { steps: steps.length, violations: violations.slice(0, 12) });
});
/** WF-3: the S, H and L rules of §3; each connector is long enough for its pill
 * and its head. */
const WF3 = family("A-02")((m) => {
  const long = edgesOf(m).map((e) => ({ e, own: labelsOf(m).find((l) => l.for === e.occurrence), head: headsOf(m).find((h) => h.for === e.occurrence) }))
    .filter((r) => r.own !== undefined || r.head !== undefined)
    .map(({ e, own, head }) => {
      const need = (own?.rect.w ?? 0) + (head?.length ?? 0);
      const path = finite(e.finalSegment) ? e.finalSegment : null;
      return { for: e.occurrence, need: round3(need), path };
    })
    .filter((r) => r.path !== null);
  return combine([
    S1(m), S2(m), H0(m), H1(m), H2(m), H3(m), H4(m), H5(m), H6(m), H7(m),
    L1(m), L2(m), L3(m), L4(m), L5(m), L6(m), L7(m), L8(m),
    verdict(long.some((r) => r.path < r.need), { short: long.filter((r) => r.path < r.need) }),
  ]);
});
/** WF-4: W-5 and P-6. */
const WF4 = family("A-02")((m) => combine([W5(m), P6(m)]));
/** WF-5: the component guard still refuses a workflow that describes
 * components. */
const WF5 = family("A-02")((m) => {
  if (m.guard === undefined) return na("guard not exercised", {});
  return verdict(m.guard.describesComponents === true && m.guard.refused !== true, { ...m.guard });
});

/** SEQ-1: H-1, H-2 and H-3. Nothing is graded until the sequence renderer
 * publishes its participants, messages and heads as `data-*` hooks: an empty
 * capture is « not measured », never a pass. */
const SEQ_MEASURED = (m) => (m.sequenceHooks === true) && (m.heads ?? []).length > 0;
const SEQ1 = family("A-03")((m) => (SEQ_MEASURED(m) ? combine([H1(m), H2(m), H3(m)]) : na("not measured: the sequence renderer publishes no data-* hooks", {})));
/** SEQ-2: L-8 for every message. */
const SEQ2 = family("A-03")((m) => (SEQ_MEASURED(m) ? L8(m) : na("not measured: the sequence renderer publishes no data-* hooks", {})));
/** SEQ-3: no message crosses a participant box. */
const SEQ3 = family("A-03")((m) => {
  if (!SEQ_MEASURED(m)) return na("not measured: the sequence renderer publishes no data-* hooks", {});
  const messages = edgesOf(m).filter((e) => e.message === true);
  if (messages.length === 0) return na("no message", {});
  if ((m.nodes ?? []).filter((n) => n.kind === "participant" && n.rect).length === 0) return na("no participant box", {});
  const crossing = messages.filter((e) => e.crossesParticipant === true);
  return verdict(crossing.length > 0, { crossing: crossing.map((e) => e.occurrence) });
});
/** SEQ-4: P-1, P-2 and P-7 at the three widths. A family criterion is `na` when
 * one of its listed rules is not measured, never a pass: `combine` ignores `na`,
 * so P-7 reading no text at all let SEQ-4 pass in 14 captures out of 14 (P1-7 a).
 * RD-15 reads this criterion to decide « no code ». */
const SEQ4 = family("A-03")((m) => {
  if (!SEQ_MEASURED(m)) return na("not measured: the sequence renderer publishes no data-* hooks", {});
  const rules = { "P-1": P1(m), "P-2": P2(m), "P-7": P7(m) };
  const unmeasured = Object.entries(rules).filter(([, v]) => v.verdict === "na").map(([id]) => id);
  if (unmeasured.length > 0) return na(`not measured: ${unmeasured.join(", ")} reads nothing in this capture`, { unmeasured });
  return combine(Object.values(rules));
});

/** DF-1: Y-CYL-1…3. */
const DF1 = family("A-04")((m) => combine([YCYL1(m), YCYL2(m), YCYL3(m)]));
/** DF-2: Y-DOC. */
const DF2 = family("A-04")((m) => YDOC(m));
/** DF-3: the S and H rules of §3, one head size per figure (H-3 and H-0). */
const DF3 = family("A-04")((m) => combine([S1(m), S2(m), H0(m), H1(m), H2(m), H3(m), H4(m), H5(m), H6(m), H7(m)]));
/** DF-4: L-1…L-6; every flow labelled. */
const DF4 = family("A-04")((m) => {
  const unlabelled = edgesOf(m).filter((e) => e.hasLabel !== true);
  return combine([L1(m), L2(m), L3(m), L4(m), L5(m), L6(m), verdict(unlabelled.length > 0, { unlabelled: unlabelled.map((e) => e.occurrence) })]);
});
/** DF-5: W-5 and the P rules. */
const DF5 = family("A-04")((m) => combine([W5(m), P1(m), P2(m), P6(m), P7(m)]));

/** LC-1: Y-STA. */
const LC1 = family("A-05")((m) => YSTA(m));
/** LC-2: the S and H rules of §3. */
const LC2 = family("A-05")((m) => combine([S1(m), S2(m), H0(m), H1(m), H2(m), H3(m), H4(m), H5(m), H6(m), H7(m)]));
/** LC-3: L-1…L-6, back edges and self-loops included. */
const LC3 = family("A-05")((m) => combine([L1(m), L2(m), L3(m), L4(m), L5(m), L6(m)]));
/** LC-4: W-5 and the P rules. */
const LC4 = family("A-05")((m) => combine([W5(m), P1(m), P2(m), P6(m), P7(m)]));

/** ERD-1: no two tables overlap; no label inside a table. */
const ERD1 = family("A-06")((m) => {
  const tables = (m.nodes ?? []).filter((n) => n.kind === "erd" && n.rect);
  if (tables.length === 0) return na("no table", {});
  const overlaps = [];
  for (let i = 0; i < tables.length; i += 1) for (let j = i + 1; j < tables.length; j += 1) {
    if (rectOverlap(tables[i].rect, tables[j].rect)) overlaps.push([tables[i].occurrence, tables[j].occurrence]);
  }
  const labelsInside = labelsOf(m).filter((l) => tables.some((t) => rectOverlap(l.rect, t.rect)));
  return verdict(overlaps.length > 0 || labelsInside.length > 0, { overlaps, labelsInside: labelsInside.map((l) => l.for) });
});
/** ERD-2: the painted table equals its layout box (±1 px), static SVG and live
 * figure alike. */
const ERD2 = family("A-06")((m) => {
  const tables = (m.nodes ?? []).filter((n) => n.kind === "erd" && n.rect);
  if (tables.length === 0) return na("no table", {});
  // The two boxes are independent measures: the table the reader sees, and the
  // box the layout reserved for it. A table whose layout box was not read is
  // unmeasured, never equal by default.
  const rows = tables.map((t) => ({ occurrence: t.occurrence, painted: t.paintedWidth, paintedH: t.paintedHeight, declared: t.declaredWidth, declaredH: t.declaredHeight }));
  if (rows.every((r) => !finite(r.declared) || !finite(r.painted))) return na("not measured: no layout box was read beside the painted table", { tables: rows.length });
  const failing = rows.filter((r) => !finite(r.declared) || !finite(r.painted) || Math.abs(r.painted - r.declared) > 1 + TOL || (finite(r.declaredH) && finite(r.paintedH) && Math.abs(r.paintedH - r.declaredH) > 1 + TOL));
  return verdict(failing.length > 0, { tables: rows.map((r) => ({ occurrence: r.occurrence, painted: finite(r.painted) ? round3(r.painted) : null, declared: finite(r.declared) ? round3(r.declared) : null })) });
});
/** ERD-3: header 1.1 to 1.3 × row height, title font ≤ 1.25 × row font, border
 * 1 to 1.5, square corners. */
const ERD3 = family("A-06")((m) => {
  const tables = (m.nodes ?? []).filter((n) => n.kind === "erd" && n.rect);
  if (tables.length === 0) return na("no table", {});
  const violations = [];
  for (const table of tables) {
    if (finite(table.headerH) && finite(table.rowH)) {
      const ratio = table.headerH / table.rowH;
      if (!(ratio >= 1.1 - TOL && ratio <= 1.3 + TOL)) violations.push({ occurrence: table.occurrence, kind: "header-ratio", ratio: round3(ratio) });
    }
    if (finite(table.titleFont) && finite(table.rowFont) && table.titleFont > 1.25 * table.rowFont + TOL) violations.push({ occurrence: table.occurrence, kind: "title-font", titleFont: round3(table.titleFont), rowFont: round3(table.rowFont) });
    if (finite(table.borderWidth) && !(table.borderWidth >= 1 - TOL && table.borderWidth <= 1.5 + TOL)) violations.push({ occurrence: table.occurrence, kind: "border", borderWidth: round3(table.borderWidth) });
    if (finite(table.shapeRadius) && table.shapeRadius > 4 + TOL) violations.push({ occurrence: table.occurrence, kind: "radius", radius: round3(table.shapeRadius) });
  }
  return verdict(violations.length > 0, { tables: tables.length, violations: violations.slice(0, 12) });
});
/** ERD-4: markers attached (≤ 1 px from the table border), one stroke width. */
const ERD4 = family("A-06")((m) => {
  const markers = (m.markers ?? []).filter((k) => k.painted !== false);
  if (markers.length === 0) return na("not measured: no cardinality marker is painted", {});
  // A marker that is painted but whose distance to its table was not read is
  // unmeasured, never attached by default.
  const unread = markers.filter((k) => !finite(k.gap));
  const detached = markers.filter((k) => finite(k.gap) && k.gap > 1 + TOL);
  if (unread.length === markers.length) return na("not measured: the gap of every cardinality marker is unknown", { markers: markers.length });
  const strokes = markers.map((k) => k.stroke).filter(finite);
  const spread = strokes.length > 1 ? Math.max(...strokes) - Math.min(...strokes) : 0;
  return verdict(detached.length > 0 || unread.length > 0 || spread > 0.25 + TOL, { markers: markers.map((k) => ({ for: k.for, cardinality: k.cardinality, gap: finite(k.gap) ? round3(k.gap) : null, stroke: finite(k.stroke) ? round3(k.stroke) : null })), unmeasured: unread.length });
});
/** ERD-5: L-1…L-7. */
const ERD5 = family("A-06")((m) => combine([L1(m), L2(m), L3(m), L4(m), L5(m), L6(m), L7(m)]));
/** ERD-6: P-1, P-2 and P-7 with six tables at 360. */
const ERD6 = family("A-06")((m) => combine([P1(m), P2(m), P7(m)]));
/** ERD-7: X-T1 — text and fills have token fallbacks. */
const ERD7 = family("A-06")((m) => {
  // D0 quotes this verdict, so a token written with no second argument is a
  // failure here even though X-T1 accepts it: such a declaration has no
  // fallback to paint when the token is not resolved, and the static tree
  // leaves the tables black (P1-2). Capture code that does not publish the
  // fact leaves the rule unmeasured rather than passing it by construction.
  const rows = (m.paintRows ?? []).filter((r) => r.tokenNoFallback !== undefined);
  if ((m.paintRows ?? []).length > 0 && rows.length === 0) return na("not measured: the fallback of a token is not read", {});
  const bare = rows.filter((r) => r.tokenNoFallback === true);
  if (bare.length === 0) return XT1(m);
  return verdict(true, { tokens: rows.length, withoutFallback: bare.slice(0, 12).map((r) => r.occurrence) });
});

/** CLS-1: three compartments. */
const CLS1 = family("A-07")((m) => {
  const classes = (m.nodes ?? []).filter((n) => n.kind === "class");
  if (classes.length === 0) return na("no class symbol", {});
  const failing = classes.filter((c) => c.compartments !== 3);
  return verdict(failing.length > 0, { classes: classes.map((c) => ({ occurrence: c.occurrence, compartments: c.compartments ?? null })) });
});
/** CLS-2: end symbols in stroke units, hollow interiors show the surface. */
const CLS2 = family("A-07")((m) => H7(m));
/** CLS-3: the L rules. */
const CLS3 = family("A-07")((m) => combine([L1(m), L2(m), L3(m), L6(m)]));
/** CLS-4: the P rules. */
const CLS4 = family("A-07")((m) => combine([P1(m), P2(m), P6(m), P7(m)]));

/** CH-1: the chart common rules. */
const CH1 = (m) => {
  if (!m.family.startsWith("C-")) return na("not a chart family", {});
  const colourOnly = (m.statuses ?? []).filter((s) => s.colourOnly === true);
  return combine([P1(m), P2(m), P7(m), verdict(colourOnly.length > 0, { colourOnly: colourOnly.map((s) => s.occurrence) }), verdict(m.textAlternative === false, { textAlternative: m.textAlternative ?? null })]);
};
/** CH-2: the dossier render equals the component render of the same data. */
const CH2 = (m) => {
  if (!m.family.startsWith("C-")) return na("not a chart family", {});
  if (m.staticParity === undefined) return na("static parity not measured", {});
  return verdict(m.staticParity === false, { staticParity: m.staticParity });
};
/** CH-3: P-1 and P-2 at the three widths. */
const CH3 = (m) => (m.family.startsWith("C-") ? combine([P1(m), P2(m)]) : na("not a chart family", {}));

/** AM-1: silhouette, layer fill and upper-left icon of the concept. */
const AM1 = (m) => {
  if (!m.family.startsWith("M-")) return na("not an ArchiMate figure", {});
  const elements = (m.nodes ?? []).filter((n) => (n.kind === "card" || n.kind === "zone") && n.rect);
  if (elements.length === 0) return na("no element", {});
  const failing = elements.filter((n) => n.archimate?.silhouette === undefined || n.archimate?.layerFill === undefined || n.archimate?.iconPosition !== "upper-left");
  return verdict(failing.length > 0, { elements: elements.length, bad: failing.map((n) => ({ occurrence: n.occurrence, archimate: n.archimate ?? null })) });
};
/** AM-2: each relation has the line and ends of the table, in stroke units, at
 * zooms ×0.5, ×1 and ×2. */
const AM2 = (m) => {
  if (!m.family.startsWith("M-")) return na("not an ArchiMate figure", {});
  const relations = (m.relations ?? []).filter((r) => r.painted === true);
  if (relations.length === 0) return na("not measured: no relation is collected", {});
  const failing = relations.filter((r) => r.lineMatches !== true || r.endsMatch !== true);
  return verdict(failing.length > 0, { relations: relations.map((r) => ({ occurrence: r.occurrence, type: r.type, line: r.lineMatches ?? null, ends: r.endsMatch ?? null })) });
};
/** AM-3: r7 strokes (S-1) and labels L-1…L-6. */
const AM3 = (m) => (m.family.startsWith("M-") ? combine([S1(m), S2(m), L1(m), L2(m), L3(m), L4(m), L5(m), L6(m)]) : na("not an ArchiMate figure", {}));
/** AM-4: nesting and fold keep members and endpoints. */
const AM4 = (m) => {
  if (!m.family.startsWith("M-")) return na("not an ArchiMate figure", {});
  if (m.nesting === undefined) return na("not measured: nesting is not collected", {});
  return verdict(m.nesting.membersKept !== true, m.nesting);
};
/** AM-5: the legend rules with the layers and relations present. */
const AM5 = (m) => (m.family.startsWith("M-") ? combine([G1(m), G2(m), G3(m), G4(m), G5(m)]) : na("not an ArchiMate figure", {}));
/** AM-6: W-1…W-4 and P-1…P-5. */
const AM6 = (m) => (m.family.startsWith("M-") ? combine([W1(m), W2(m), W3(m), W4(m), P1(m), P2(m), P3(m), P4(m), P5(m)]) : na("not an ArchiMate figure", {}));
/** AM-7: light and dark match the plates' colours within the token mapping. */
const AM7 = (m) => {
  if (!m.family.startsWith("M-")) return na("not an ArchiMate figure", {});
  const rows = (m.layers ?? []).filter((l) => l.painted === true);
  if (rows.length === 0) return na("not measured: no layer colour is collected", {});
  const failing = rows.filter((l) => l.matchesPlate !== true);
  return verdict(failing.length > 0, { theme: m.theme, bad: failing.map((l) => ({ occurrence: l.occurrence, layer: l.layer, matchesPlate: l.matchesPlate ?? null })) });
};
/** AM-8: no generic r7 card, no card titled `AND` / `OR` for a junction. A card
 * of an ArchiMate figure that publishes no ArchiMate shape at all is the generic
 * card the rule names — the collector only sets `archimate` on an element that
 * publishes a layer, so an absent value was read as a pass (P1-7 d). */
const AM8 = (m) => {
  if (!m.family.startsWith("M-")) return na("not an ArchiMate figure", {});
  const elements = (m.nodes ?? []).filter((n) => (n.kind === "card" || n.kind === "zone") && n.rect);
  if (elements.length === 0) return na("no element", {});
  const failing = elements.filter((n) => n.archimate === undefined
    || n.archimate.silhouette === undefined
    || n.archimate.genericCard === true
    || ["AND", "OR"].includes(String((n.text ?? [])[0] ?? "").trim().toUpperCase()));
  return verdict(failing.length > 0, { bad: failing.map((n) => ({ occurrence: n.occurrence, archimate: n.archimate === undefined ? null : n.archimate.silhouette })) });
};

/** BP-1…BP-4 are not measurable on `main`: no Focus dossier path exists for a
 * BPMN scene (§4.B). The capture records the refusal; the criterion stays
 * `na` and the gate never sees a rendered BPMN page. */
const bpmnAbsent = (id) => (m) => (m.family.startsWith("B-") ? na("BPMN: no Focus dossier path today (§4.B); refused by the build", { criterion: id }) : na("not a BPMN figure", {}));
/** BP-5: W-1, P-1 and P-2 at the three widths. */
const BP5 = (m) => (m.family.startsWith("B-") ? combine([W1(m), P1(m), P2(m)]) : na("not a BPMN figure", {}));
/** BP-6: read, fold and tabs work offline in a dossier. */
const BP6 = (m) => {
  if (!m.family.startsWith("B-")) return na("not a BPMN figure", {});
  if (m.readFoldTabs === undefined) return na("fold and tabs not exercised", {});
  return verdict(m.readFoldTabs.offline !== true, m.readFoldTabs);
};
/** BP-7: the render of a file equals the bpmn-js reference in structure. */
const BP7 = (m) => {
  if (!m.family.startsWith("B-")) return na("not a BPMN figure", {});
  if (m.parityStructure === undefined) return na("parity gates P-A…P-D not run", {});
  return verdict(m.parityStructure === false, { parityStructure: m.parityStructure });
};

// ------------------------------------------------------------- registry

export const CRITERIA = [
  { id: "M-1", check: M1 }, { id: "M-2", check: M2 }, { id: "M-3", check: M3 }, { id: "M-4", check: M4 }, { id: "M-5", check: M5 },
  { id: "S-1", check: S1 }, { id: "S-2", check: S2 },
  { id: "H-0", check: H0 }, { id: "H-1", check: H1 }, { id: "H-2", check: H2 }, { id: "H-3", check: H3 },
  { id: "H-4", check: H4 }, { id: "H-5", check: H5 }, { id: "H-6", check: H6 }, { id: "H-7", check: H7 },
  { id: "L-1", check: L1 }, { id: "L-2", check: L2 }, { id: "L-3", check: L3 }, { id: "L-4", check: L4 },
  { id: "L-5", check: L5 }, { id: "L-6", check: L6 }, { id: "L-7", check: L7 }, { id: "L-8", check: L8 },
  { id: "Y-CYL-1", check: YCYL1 }, { id: "Y-CYL-2", check: YCYL2 }, { id: "Y-CYL-3", check: YCYL3 },
  { id: "Y-DOC", check: YDOC }, { id: "Y-TRF", check: YTRF }, { id: "Y-EXT", check: YEXT }, { id: "Y-STA", check: YSTA },
  { id: "K-1", check: K1 }, { id: "K-2", check: K2 }, { id: "K-3", check: K3 }, { id: "K-4", check: K4 },
  { id: "K-5", check: K5 }, { id: "K-6", check: K6 }, { id: "K-7", check: K7 },
  { id: "G-1", check: G1 }, { id: "G-2", check: G2 }, { id: "G-3", check: G3 }, { id: "G-4", check: G4 }, { id: "G-5", check: G5 },
  { id: "D-1", check: D1 }, { id: "D-2", check: D2 }, { id: "D-3", check: D3 }, { id: "D-4", check: D4 },
  { id: "D-5", check: D5 }, { id: "D-6", check: D6 },
  { id: "W-1", check: W1 }, { id: "W-2", check: W2 }, { id: "W-3", check: W3 }, { id: "W-4", check: W4 }, { id: "W-5", check: W5 },
  { id: "P-1", check: P1 }, { id: "P-2", check: P2 }, { id: "P-3", check: P3 }, { id: "P-4", check: P4 },
  { id: "P-5", check: P5 }, { id: "P-6", check: P6 }, { id: "P-7", check: P7 },
  { id: "X-T1", check: XT1 }, { id: "X-T2", check: XT2 },
  { id: "ARCH-1", check: ARCH1 }, { id: "ARCH-2", check: ARCH2 }, { id: "ARCH-3", check: ARCH3 },
  { id: "ARCH-4", check: ARCH4 }, { id: "ARCH-5", check: ARCH5 }, { id: "ARCH-6", check: ARCH6 }, { id: "ARCH-7", check: ARCH7 },
  { id: "ARCH-18", check: ARCH18 },
  { id: "WF-1", check: WF1 }, { id: "WF-2", check: WF2 }, { id: "WF-3", check: WF3 }, { id: "WF-4", check: WF4 }, { id: "WF-5", check: WF5 },
  { id: "SEQ-1", check: SEQ1 }, { id: "SEQ-2", check: SEQ2 }, { id: "SEQ-3", check: SEQ3 }, { id: "SEQ-4", check: SEQ4 },
  { id: "DF-1", check: DF1 }, { id: "DF-2", check: DF2 }, { id: "DF-3", check: DF3 }, { id: "DF-4", check: DF4 }, { id: "DF-5", check: DF5 },
  { id: "LC-1", check: LC1 }, { id: "LC-2", check: LC2 }, { id: "LC-3", check: LC3 }, { id: "LC-4", check: LC4 },
  { id: "ERD-1", check: ERD1 }, { id: "ERD-2", check: ERD2 }, { id: "ERD-3", check: ERD3 }, { id: "ERD-4", check: ERD4 },
  { id: "ERD-5", check: ERD5 }, { id: "ERD-6", check: ERD6 }, { id: "ERD-7", check: ERD7 },
  { id: "CLS-1", check: CLS1 }, { id: "CLS-2", check: CLS2 }, { id: "CLS-3", check: CLS3 }, { id: "CLS-4", check: CLS4 },
  { id: "CH-1", check: CH1 }, { id: "CH-2", check: CH2 }, { id: "CH-3", check: CH3 },
  { id: "AM-1", check: AM1 }, { id: "AM-2", check: AM2 }, { id: "AM-3", check: AM3 }, { id: "AM-4", check: AM4 },
  { id: "AM-5", check: AM5 }, { id: "AM-6", check: AM6 }, { id: "AM-7", check: AM7 }, { id: "AM-8", check: AM8 },
  { id: "BP-1", check: bpmnAbsent("BP-1") }, { id: "BP-2", check: bpmnAbsent("BP-2") },
  { id: "BP-3", check: bpmnAbsent("BP-3") }, { id: "BP-4", check: bpmnAbsent("BP-4") },
  { id: "BP-5", check: BP5 }, { id: "BP-6", check: BP6 }, { id: "BP-7", check: BP7 },
];

/** Run every criterion over one measurements object. Pure. A capture of a zoom
 * the figure is not expected to be read at (`live-half`, `live-double`) grades
 * only the method rules (M-), the stroke rules (S-) and the head rules (H-);
 * every other rule was graded at fit and returns `na` there. */
const ZOOM_GRADED = /^[MSH]-\d/;
export function runCriteria(measurements) {
  const zoomed = /live-(half|double)/.test(measurements.variant ?? "");
  return Object.fromEntries(CRITERIA.map(({ id, check }) => [id, zoomed && !ZOOM_GRADED.test(id) ? na("graded at fit", {}) : check(measurements)]));
}
