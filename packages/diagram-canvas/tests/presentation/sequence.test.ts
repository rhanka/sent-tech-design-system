import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  createDocument,
  documentRef,
  enumeration,
  entityRef,
  m3ProfileRegistry,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  boolean,
  quantity,
  reference,
  relationRef,
  SEQUENCE_PROFILE_ID,
  shippedExecutorBindings,
  text,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import {
  sequenceGeometry,
  renderSequenceSvg,
  renderSequenceTable,
  sequenceSceneStyle,
} from "../../src/presentation/sequence.js";
import { FRAME_TAG_INSET, layoutSequence, selfLoopDrop, sequenceTextWidth, SEQUENCE_GEOMETRY, SEQUENCE_TEXT } from "../../src/layout/sequence.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import type { LineMeasurer } from "../../src/layout/measure.js";
import type { SequenceGeometry } from "../../src/layout/sequence.js";
import { flattenTokens } from "../../../tokens/dist/css.js";
import { semantic } from "../../../tokens/dist/semantic.js";
import { semanticDark } from "../../../tokens/dist/semantic.dark.js";
import { resolveSceneAtPaintZoom, sceneFit, type ScenePresentation } from "../../src/presentation/diagramSceneModel.js";

/**
 * Approved reference files, committed under `tests/fixtures/sequence/`. The
 * tests compare the live paint against these bytes and numbers — never a
 * render against itself — so a geometry or paint change has to be a
 * deliberate, reviewable edit of the reference (regenerate the reference, read
 * the diff, and only then accept it).
 */
const fixturePath = (name: string): string => fileURLToPath(new URL(`../fixtures/sequence/${name}`, import.meta.url));
const fixture = (name: string): string => readFileSync(fixturePath(name), "utf8");

/**
 * `SEQUENCE_APPROVE=1` rewrites the reference files from the live paint. It is
 * the only way they change: the run that rewrites them is followed by reading
 * the diff (and the rendered light and dark drawings) before committing.
 */
const approving = process.env["SEQUENCE_APPROVE"] === "1";
const approve = (name: string, content: string): void => {
  if (approving) writeFileSync(fixturePath(name), content);
};

type TokenMap = Readonly<Record<string, string>>;
const themeOf = (semanticTokens: unknown): TokenMap =>
  Object.fromEntries(Object.entries(flattenTokens(semanticTokens as never) as unknown as TokenMap).map(([key, value]) => [`--st-semantic-${key}`, value]));
const LIGHT = themeOf(semantic);
const DARK = themeOf(semanticDark);

/**
 * What a browser computes for the SVG under one theme: every `var(--name,
 * fallback)` becomes the theme's declared value, or the fallback when the
 * theme does not declare the property. Nested fallbacks resolve the same way.
 */
function resolveTheme(source: string, theme: TokenMap): string {
  let out = "";
  let index = 0;
  for (;;) {
    const start = source.indexOf("var(", index);
    if (start === -1) return out + source.slice(index);
    out += source.slice(index, start);
    let depth = 1;
    let end = start + 4;
    while (depth > 0) {
      const character = source[end];
      if (character === undefined) throw new Error("unbalanced var()");
      if (character === "(") depth += 1;
      if (character === ")") depth -= 1;
      end += 1;
    }
    const body = source.slice(start + 4, end - 1);
    const comma = body.indexOf(",");
    const name = (comma === -1 ? body : body.slice(0, comma)).trim();
    const declared = theme[name];
    if (declared !== undefined) out += resolveTheme(declared, theme);
    else if (comma !== -1) out += resolveTheme(body.slice(comma + 1).trim(), theme);
    else throw new Error(`${name} has no value and no fallback`);
    index = end;
  }
}

interface ApprovedGeometry {
  readonly width: number;
  readonly height: number;
  readonly bottomY: number;
  readonly columns: readonly {
    readonly entity: string;
    readonly rank: number;
    readonly order: number;
    readonly header: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
    readonly axisX: number;
    readonly lines: readonly string[];
  }[];
  readonly rows: readonly {
    readonly relation: string;
    readonly step: number;
    readonly kind: string;
    readonly y: number;
    readonly fromX: number;
    readonly toX: number;
    readonly self: boolean;
    readonly lines: readonly string[];
    readonly activation?: { readonly x: number; readonly y: number; readonly height: number };
  }[];
  readonly frames: readonly {
    readonly key: string;
    readonly kind: string;
    readonly label: string;
    readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  }[];
}

const approvedGeometry = (): ApprovedGeometry => JSON.parse(fixture("approved-geometry.json")) as ApprovedGeometry;
const approvedSvg = (): string => fixture("approved-scene.svg");
const approvedDigest = (): string => fixture("approved-scene.sha256").trim();

const emptyPresentation = (): ScenePresentation => ({
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: [],
});

const measured = (): LineMeasurer => cardLineMeasurer();

/** Card-measure bridge, exactly the shape both hosts inject. */
const sequenceMeasure = (measure: LineMeasurer = measured()) =>
  (request: Parameters<LineMeasurer>[0]) => ({ width: measure(request).width });

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

type Participant = { readonly id: string; readonly name: string; readonly kind?: string };
type Message = { readonly id?: string; readonly from: string; readonly to: string; readonly label: string; readonly kind?: string; readonly step?: number; readonly activate?: boolean; readonly fragment?: string };
type Fragment = { readonly id: string; readonly kind: string; readonly label: string };

function sequenceOf(participants: readonly Participant[], messages: readonly Message[], fragments: readonly Fragment[] = []): SemanticDocument {
  const base = createDocument({ documentId: documentRef("seq-checkout"), profileRefs: [SEQUENCE_PROFILE_ID] });
  const entities: Record<string, SemanticDocument["entities"][string]> = {};
  participants.forEach((participant, index) => {
    entities[`entity:${participant.id}`] = {
      id: entityRef(participant.id),
      profile: SEQUENCE_PROFILE_ID,
      type: "participant",
      attributes: {
        name: text(participant.name),
        order: quantity(index, "index"),
        ...(participant.kind === undefined ? {} : { kind: enumeration(participant.kind) }),
      },
    };
  });
  for (const fragment of fragments) {
    entities[`entity:${fragment.id}`] = {
      id: entityRef(fragment.id),
      profile: SEQUENCE_PROFILE_ID,
      type: "fragment",
      attributes: { kind: enumeration(fragment.kind), label: text(fragment.label) },
    };
  }
  const relations: Record<string, SemanticDocument["relations"][string]> = {};
  for (const message of messages) {
    const id = message.id ?? `${message.from}.${message.to}`;
    relations[`relation:${id}`] = {
      id: relationRef(id),
      profile: SEQUENCE_PROFILE_ID,
      type: "message",
      endpoints: [
        { role: "from", target: entityRef(message.from) },
        { role: "to", target: entityRef(message.to) },
      ],
      attributes: {
        label: text(message.label),
        kind: enumeration(message.kind ?? "sync"),
        step: quantity(message.step ?? 0, "index"),
        ...(message.activate === true ? { activate: boolean(true) } : {}),
        ...(message.fragment === undefined ? {} : { fragment: reference(entityRef(message.fragment)) }),
      },
    };
  }
  return { ...base, entities, relations };
}

/** Three lifelines, one sync call, one async notification, one return, one self call. */
const checkoutSequence = (): SemanticDocument =>
  sequenceOf(
    [
      { id: "client", name: "Client" },
      { id: "gateway", name: "Gateway", kind: "service" },
      { id: "store", name: "Store", kind: "store" },
    ],
    [
      { from: "client", to: "gateway", label: "POST /checkout", kind: "sync", step: 0, activate: true },
      { from: "gateway", to: "store", label: "reserve stock", kind: "sync", step: 1 },
      { from: "store", to: "gateway", label: "reserved", kind: "return", step: 2 },
      { from: "gateway", to: "client", label: "202 Accepted", kind: "return", step: 3 },
    ],
  );

/** The document the approved reference fixture was painted from. */
const referenceSequence = (): SemanticDocument =>
  sequenceOf(
    [
      { id: "client", name: "Client" },
      { id: "gateway", name: "Order fulfilment gateway" },
      { id: "store", name: "Stock store" },
    ],
    [
      { id: "call", from: "client", to: "gateway", label: "POST /checkout", kind: "sync", step: 0, activate: true },
      { id: "reserve", from: "gateway", to: "store", label: "reserve stock", kind: "sync", step: 1, fragment: "frag" },
      { id: "notify", from: "gateway", to: "store", label: "notify warehouse", kind: "async", step: 2, fragment: "frag" },
      { id: "reserved", from: "store", to: "gateway", label: "reserved", kind: "return", step: 3, fragment: "frag" },
      { id: "accepted", from: "gateway", to: "client", label: "202 Accepted", kind: "return", step: 4 },
      { id: "retry", from: "gateway", to: "gateway", label: "retry settlement", kind: "self", step: 5 },
    ],
    [{ id: "frag", kind: "alt", label: "stock available" }],
  );

const layoutOptions = (targetWidth = 1440) => ({
  registry: m3ProfileRegistry,
  bindings: shippedExecutorBindings,
  measureText: () => ({ width: 1, height: 1 }),
  targetWidth,
});

const render = (document: SemanticDocument, targetWidth: number) =>
  renderSceneSvg({
    document,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: emptyPresentation(),
    measureLines: measured(),
    collapsed: [],
    targetWidth,
  });

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Geometry as the approved reference stores it: rounded y, sorted keys. */
function comparableGeometry(geometry: SequenceGeometry): ApprovedGeometry {
  return {
    width: geometry.width,
    height: geometry.height,
    bottomY: geometry.bottomY,
    columns: geometry.columns.map((column) => ({
      entity: column.entity,
      rank: column.rank,
      order: column.order,
      header: column.header,
      axisX: column.axisX,
      lines: column.lines,
    })),
    rows: geometry.rows.map((row) => ({
      relation: row.relation,
      step: row.step,
      kind: row.kind,
      y: round3(row.y),
      fromX: row.fromX,
      toX: row.toX,
      self: row.self,
      lines: row.lines,
      ...(row.activation === undefined ? {} : { activation: { ...row.activation, y: round3(row.activation.y) } }),
    })),
    frames: geometry.frames.map((frame) => ({ key: frame.key, kind: frame.kind, label: frame.label, rect: frame.rect })),
  };
}

describe("sequence@1 measured layout and SVG", () => {
  it("lays out participant columns on one level and message rows in authored step order", () => {
    const document = checkoutSequence();
    expect(m3ProfileRegistry.has(SEQUENCE_PROFILE_ID)).toBe(true);
    const result = layoutSequence(document, layoutOptions());
    expect(result.status).toBe("laid-out");
    const geometry = sequenceGeometry(document, sequenceMeasure());
    expect(geometry.columns.map((column) => column.axisX)).toStrictEqual(
      [...geometry.columns.map((column) => column.axisX)].sort((left, right) => left - right),
    );
    expect(geometry.rows.map((row) => row.step)).toStrictEqual([0, 1, 2, 3]);
    expect(geometry.rows.map((row) => row.y)).toStrictEqual([...geometry.rows.map((row) => row.y)].sort((a, b) => a - b));
    for (const row of geometry.rows) expect(row.y).toBeGreaterThan(Math.max(...geometry.columns.map((column) => column.header.height)));
  });

  it("keeps zero crossings: no message row shares a y, no route leaves its own row", () => {
    const geometry = sequenceGeometry(checkoutSequence(), sequenceMeasure());
    expect(new Set(geometry.rows.map((row) => row.y)).size).toBe(geometry.rows.length);
    for (const row of geometry.rows) {
      if (row.self) continue;
      // A message is one horizontal segment: both ends sit on the shared row y.
      expect(row.y).toBeGreaterThan(0);
      expect(row.fromX).not.toBe(row.toX);
    }
  });

  it("gives two participants that share an authored order their own columns", () => {
    // P1 regression: `x` used to come from the authored `order`, so a tie put
    // both lifelines on one column and their call collapsed to a zero-length
    // segment. The rank after the sort decides the column.
    const base = checkoutSequence();
    const tied: SemanticDocument = {
      ...base,
      entities: {
        ...base.entities,
        "entity:gateway": {
          ...base.entities["entity:gateway"]!,
          attributes: { ...base.entities["entity:gateway"]!.attributes, order: quantity(0, "index") },
        },
      },
    };
    const geometry = sequenceGeometry(tied, sequenceMeasure());
    const ranks = geometry.columns.map((column) => column.rank);
    const axes = geometry.columns.map((column) => column.axisX);
    expect(ranks).toStrictEqual([0, 1, 2]);
    expect(new Set(axes).size).toBe(tied.entities["entity:gateway"] === undefined ? 0 : 3);
    // Ties are broken by entity id, deterministically.
    expect(geometry.columns.map((column) => column.entity)).toStrictEqual(["entity:client", "entity:gateway", "entity:store"]);
    // And the call between the two ex-aequo participants is a real segment.
    for (const row of geometry.rows) {
      if (row.self) continue;
      expect(Math.abs(row.toX - row.fromX)).toBeGreaterThanOrEqual(SEQUENCE_GEOMETRY.headerWidth);
    }
  });

  it("grows the header for a long name so every line stays inside its box", () => {
    // P1 regression: a 200-character name used to be painted in a fixed 48 px
    // header, spilling out of the viewBox and over the first message row.
    const longName = "Order fulfilment gateway with a throttling edge façade and a per-tenant circuit breaker";
    const document = sequenceOf(
      [
        { id: "client", name: "Client" },
        { id: "gateway", name: longName },
      ],
      [{ from: "client", to: "gateway", label: "POST /checkout", kind: "sync", step: 0 }],
    );
    const geometry = sequenceGeometry(document, sequenceMeasure());
    const gateway = geometry.columns.find((column) => column.entity === "entity:gateway")!;
    expect(gateway.lines.length).toBeGreaterThan(1);
    expect(gateway.header.height).toBeGreaterThan(SEQUENCE_GEOMETRY.headerHeight);
    // Every painted baseline sits inside the box: first line below the top
    // edge, last line above the bottom edge.
    const firstBaseline = gateway.header.height / 2 - ((gateway.lines.length - 1) * SEQUENCE_TEXT.lineHeight) / 2 + SEQUENCE_TEXT.headerFontSize / 3;
    const lastBaseline = firstBaseline + (gateway.lines.length - 1) * SEQUENCE_TEXT.lineHeight;
    expect(firstBaseline).toBeGreaterThanOrEqual(SEQUENCE_TEXT.headerFontSize);
    expect(lastBaseline).toBeLessThanOrEqual(gateway.header.height);
    // The lifeline starts under the tallest header and the messages follow it.
    expect(gateway.axisX).toBeGreaterThan(0);
    expect(geometry.rows[0]!.y).toBeGreaterThan(gateway.header.height);
    const svg = renderSequenceSvg(document, geometry);
    const boxHeight = Number(svg.match(/data-sequence-participant="entity:gateway"[^>]*width="[\d.]+" height="([\d.]+)"/)![1]);
    expect(boxHeight).toBe(gateway.header.height);
    for (const line of gateway.lines) expect(svg).toContain(`>${line}<`);
  });

  it("reserves dashes for returns: sync, async and return strokes stay three distinct choices", () => {
    // P1 regression against the contract (docs/diagram-library/SEQUENCE.md
    // § Painting rules): async used to be dotted. A call is solid; only a
    // return is dashed. The three cases are painted from one document.
    const document = sequenceOf(
      [
        { id: "client", name: "Client" },
        { id: "gateway", name: "Gateway" },
      ],
      [
        { id: "call", from: "client", to: "gateway", label: "call", kind: "sync", step: 0 },
        { id: "notify", from: "client", to: "gateway", label: "notify", kind: "async", step: 1 },
        { id: "reply", from: "gateway", to: "client", label: "reply", kind: "return", step: 2 },
      ],
    );
    const svg = renderSequenceSvg(document, sequenceGeometry(document, sequenceMeasure()));
    const partOf = (kind: string, part: "line" | "head"): string => {
      const group = svg.match(new RegExp(`<g data-sequence-message="[^"]*" data-sequence-kind="${kind}">(.*?)</g>`));
      expect(group).not.toBeNull();
      // The stroke and the head are the two connector parts of the message.
      const path = group![1]!.match(new RegExp(`<path data-connector-part="${part}"[^>]*? d="([^"]*)"([^>]*)\\/>`));
      expect(path).not.toBeNull();
      return `${path![1]}|${path![2]}`;
    };
    const headsOf = (kind: string): readonly string[] => [partOf(kind, "head")];
    const strokeOf = (kind: string): string => partOf(kind, "line");
    const sync = strokeOf("sync");
    const asyncStroke = strokeOf("async");
    const returned = strokeOf("return");
    // A call is a full stroke: no dash array at all.
    expect(sync).not.toContain("stroke-dasharray");
    expect(asyncStroke).not.toContain("stroke-dasharray");
    // A return is the only dashed family.
    expect(returned).toContain('stroke-dasharray="6 4"');
    // Two marker families, mirrored from the connector registry: a solid call
    // ends on a filled head, async and return on an open chevron (fill="none").
    for (const kind of ["sync", "async", "return"]) {
      const head = headsOf(kind)[0];
      expect(head).toBeDefined();
      if (kind === "sync") expect(head!).not.toContain('fill="none"');
      else expect(head!).toContain('fill="none"');
    }
  });

  it("bounds an alt frame over the messages that name it, and only those", () => {
    const geometry = sequenceGeometry(referenceSequence(), sequenceMeasure());
    expect(geometry.frames).toHaveLength(1);
    const frame = geometry.frames[0]!;
    const top = frame.rect.y;
    const bottom = frame.rect.y + frame.rect.height;
    const band = top + SEQUENCE_GEOMETRY.fragmentHeaderHeight;
    const labelTop = (row: SequenceGeometry["rows"][number]): number =>
      row.y - SEQUENCE_TEXT.labelGap - row.lines.length * SEQUENCE_TEXT.lineHeight;
    const owned = geometry.rows.filter((row) => row.step >= 1 && row.step <= 3);
    const before = geometry.rows.find((row) => row.step === 0)!;
    const after = geometry.rows.find((row) => row.step === 4)!;
    for (const row of owned) {
      // Label and stroke both sit under the header band and above the bottom edge.
      expect(labelTop(row)).toBeGreaterThanOrEqual(band);
      expect(row.y).toBeLessThan(bottom);
      // The frame spans the lifelines of its messages.
      expect(Math.min(row.fromX, row.toX)).toBeGreaterThan(frame.rect.x);
      expect(Math.max(row.fromX, row.toX)).toBeLessThan(frame.rect.x + frame.rect.width);
    }
    // P1-class regression: the frame used to run 36 px past its last message
    // and swallow the next return, which does not name it.
    expect(before.y).toBeLessThan(top);
    expect(labelTop(after)).toBeGreaterThan(bottom);
    expect(frame.rect.x).toBeGreaterThanOrEqual(0);
    expect(frame.rect.x + frame.rect.width).toBeLessThanOrEqual(geometry.width);
    const svg = renderSequenceSvg(referenceSequence(), geometry);
    expect(svg).toContain('data-sequence-fragment-kind="alt"');
    expect(svg).toContain(">ALT [stock available]</text>");
    // Paint order: activation bars under the strokes, the frame tag over everything.
    const at = (marker: string): number => svg.indexOf(marker);
    expect(at("data-sequence-fragment=")).toBeLessThan(at("data-sequence-activation="));
    expect(at("data-sequence-activation=")).toBeLessThan(at("data-sequence-message="));
    expect(at("data-sequence-fragment-tag=")).toBeGreaterThan(svg.lastIndexOf("data-sequence-message="));
  });

  it("reserves the header band of a frame opened by the first message or right after another frame", () => {
    const document = sequenceOf(
      [{ id: "client", name: "Client" }, { id: "gateway", name: "Gateway" }],
      [
        { id: "a", from: "client", to: "gateway", label: "open", kind: "sync", step: 0, fragment: "first" },
        { id: "b", from: "gateway", to: "gateway", label: "check", kind: "self", step: 1, fragment: "first" },
        { id: "c", from: "client", to: "gateway", label: "again", kind: "sync", step: 2, fragment: "second" },
        { id: "d", from: "gateway", to: "client", label: "done", kind: "return", step: 3 },
      ],
      [{ id: "first", kind: "opt", label: "cached" }, { id: "second", kind: "loop", label: "retry" }],
    );
    const geometry = sequenceGeometry(document, sequenceMeasure());
    const [first, second] = ["entity:first", "entity:second"].map((key) => geometry.frames.find((frame) => frame.key === key)!.rect);
    const headers = Math.max(...geometry.columns.map((column) => column.header.height));
    // The first frame starts under the participant headers, not on them.
    expect(first!.y).toBeGreaterThan(headers);
    const labelTop = (index: number): number => {
      const row = geometry.rows[index]!;
      return row.y - SEQUENCE_TEXT.labelGap - row.lines.length * SEQUENCE_TEXT.lineHeight;
    };
    expect(labelTop(0)).toBeGreaterThanOrEqual(first!.y + SEQUENCE_GEOMETRY.fragmentHeaderHeight);
    // The self loop that closes the first frame stays inside it.
    expect(geometry.rows[1]!.y + selfLoopDrop(geometry.rows[1]!)).toBeLessThan(first!.y + first!.height);
    // So does its label, which is written east of the loop; the viewBox follows.
    const measure = sequenceMeasure();
    const selfRight = geometry.rows[1]!.fromX + SEQUENCE_GEOMETRY.columnGap / 2
      + Math.max(...geometry.rows[1]!.lines.map((line) => sequenceTextWidth(line, SEQUENCE_TEXT.labelFontSize, measure)));
    expect(selfRight).toBeLessThan(first!.x + first!.width);
    expect(first!.x + first!.width).toBeLessThanOrEqual(geometry.width);
    // Back-to-back frames do not overlap, and the unframed return is below both.
    expect(second!.y).toBeGreaterThan(first!.y + first!.height);
    expect(labelTop(2)).toBeGreaterThanOrEqual(second!.y + SEQUENCE_GEOMETRY.fragmentHeaderHeight);
    expect(labelTop(3)).toBeGreaterThan(second!.y + second!.height);
  });

  it("ends a self call on a filled head pointing back at its own lifeline", () => {
    const document = sequenceOf(
      [{ id: "gateway", name: "Gateway" }],
      [{ id: "retry", from: "gateway", to: "gateway", label: "retry", kind: "self", step: 0 }],
    );
    const geometry = sequenceGeometry(document, sequenceMeasure());
    const row = geometry.rows[0]!;
    const y = row.y + selfLoopDrop(row);
    const base = row.fromX + SEQUENCE_GEOMETRY.markerLength;
    const svg = renderSequenceSvg(document, geometry);
    expect(svg).toContain(`<path data-connector-part="head" data-arrowhead-kind="filled-triangle" d="M${row.fromX} ${y}L${base} ${y - SEQUENCE_GEOMETRY.markerHalfWidth}L${base} ${y + SEQUENCE_GEOMETRY.markerHalfWidth}Z" fill=`);
  });

  it("produces byte-identical SVG across repeated renders (determinism)", () => {
    expect(renderSceneSvg({ document: checkoutSequence(), registry: m3ProfileRegistry, bindings: shippedExecutorBindings, presentation: emptyPresentation(), measureLines: measured(), collapsed: [], targetWidth: 1440 }).svg)
      .toBe(renderSceneSvg({ document: checkoutSequence(), registry: m3ProfileRegistry, bindings: shippedExecutorBindings, presentation: emptyPresentation(), measureLines: measured(), collapsed: [], targetWidth: 1440 }).svg);
  });

  it("fits the 16:9 wide column (no pan) and the 9:16 narrow column (scales, no huge gap)", () => {
    const document = checkoutSequence();
    const wide = layoutSequence(document, { ...layoutOptions(1440), measureLines: measured() });
    const narrow = layoutSequence(document, { ...layoutOptions(390), measureLines: measured() });
    expect(wide.status).toBe("laid-out");
    expect(narrow.status).toBe("laid-out");
    if (wide.status !== "laid-out" || narrow.status !== "laid-out") throw new Error("refused");
    // A sequence is a time axis, not a shelf-pack: width is content, never a target.
    expect(wide.fit.width).toBe(narrow.fit.width);
    expect(wide.fit.pans).toBe(false);
    expect(wide.fit.phone).toBe(false);
    expect(narrow.fit.phone).toBe(true);
    expect(narrow.fit.zoom).toBeLessThanOrEqual(1);
    expect(narrow.fit.zoom).toBeGreaterThanOrEqual(0.3);
  });

  it("renders an accessible chronological message table with escaped content", () => {
    const document = checkoutSequence();
    const html = renderSequenceTable(document, sequenceGeometry(document, sequenceMeasure()));
    expect(html).toContain('<details class="st-diagramSequenceTable">');
    expect(html).toContain('<th scope="col">Message</th>');
    expect(html).toContain("POST /checkout");
    expect(html).toContain("202 Accepted");
    const unsafe: SemanticDocument = {
      ...document,
      relations: {
        ...document.relations,
        "relation:client.gateway": {
          ...document.relations["relation:client.gateway"]!,
          attributes: { ...document.relations["relation:client.gateway"]!.attributes, label: text("A <b> & 'c'") },
        },
      },
    };
    // Geometry carries the label, so it must be derived from the mutated document.
    const escaped = renderSequenceTable(unsafe, sequenceGeometry(unsafe, sequenceMeasure()));
    expect(escaped).toContain("A &lt;b&gt; &amp; &#39;c&#39;");
    expect(escaped).not.toContain("<b>");
  });
});

describe("sequence@1 approved reference", () => {
  it("matches the approved geometry file, column by column and row by row", () => {
    const live = comparableGeometry(sequenceGeometry(referenceSequence(), sequenceMeasure()));
    approve("approved-geometry.json", `${JSON.stringify(live, null, 2)}\n`);
    const approved = approvedGeometry();
    expect(live.columns).toStrictEqual(approved.columns);
    expect(live.rows).toStrictEqual(approved.rows);
    expect(live.frames).toStrictEqual(approved.frames);
    expect(live.width).toBe(approved.width);
    expect(live.height).toBe(approved.height);
  });

  it("matches the approved reference SVG byte for byte", () => {
    const document = referenceSequence();
    const svg = renderSequenceSvg(document, sequenceGeometry(document, sequenceMeasure()));
    approve("approved-scene.svg", svg);
    approve("approved-scene.sha256", `${createHash("sha256").update(svg).digest("hex")}\n`);
    expect(svg).toBe(approvedSvg());
    expect(createHash("sha256").update(svg).digest("hex")).toBe(approvedDigest());
  });

  it("matches the approved light and dark drawings once the theme is applied", () => {
    // P2 regression: the only digest used to cover the unthemed bytes, which
    // are the same in both themes by construction. These are the bytes a
    // browser paints: every custom property replaced by the theme's value.
    const document = referenceSequence();
    const svg = renderSequenceSvg(document, sequenceGeometry(document, sequenceMeasure()));
    const light = resolveTheme(svg, { ...LIGHT, "--st-font-sans": "sans-serif" });
    const dark = resolveTheme(svg, { ...DARK, "--st-font-sans": "sans-serif" });
    approve("approved-scene.light.svg", light);
    approve("approved-scene.dark.svg", dark);
    expect(light).toBe(fixture("approved-scene.light.svg"));
    expect(dark).toBe(fixture("approved-scene.dark.svg"));
    // Nothing is left for the page to resolve, and the two themes disagree.
    expect(light).not.toContain("var(");
    expect(dark).not.toContain("var(");
    expect(light).not.toBe(dark);
    // Same geometry in both themes: only paint values move.
    const paintless = (value: string): string => value.replace(/(fill|stroke|color)([=:])"?(#[0-9a-f]{6}|oklch\([^)]*\))/g, "$1$2");
    expect(paintless(light)).toBe(paintless(dark));
    // Ink, header surface, header border, lifeline, frame and activation all
    // resolve to the theme's own colour, in both themes.
    for (const [theme, resolved] of [[LIGHT, light], [DARK, dark]] as const) {
      const ink = theme["--st-semantic-text-primary"]!;
      expect(resolved).toContain(`color:${ink};fill:currentColor`);
      expect(resolved).toContain(`<rect data-sequence-participant="entity:client" data-sequence-header="entity:client" width="168" height="48" rx="6" fill="${theme["--st-semantic-surface-subtle"]}" stroke="${theme["--st-semantic-border-strong"]}" stroke-width="2px"/>`);
      expect(resolved).toMatch(new RegExp(`data-sequence-lifeline="entity:client" d="[^"]*" fill="none" stroke="${escapeRegExp(theme["--st-semantic-border-subtle"]!)}"`));
      expect(resolved).toMatch(new RegExp(`data-sequence-fragment-kind="alt"><rect [^>]*stroke="${escapeRegExp(theme["--st-semantic-border-strong"]!)}"`));
      expect(resolved).toMatch(new RegExp(`data-sequence-activation="relation:call" [^>]*fill="${escapeRegExp(theme["--st-semantic-surface-subtle"]!)}" stroke="${escapeRegExp(ink)}"`));
    }
  });

  it("gives the host layer the drawing size, not a zero-sized inset box", () => {
    // P1 regression: the hosts mounted the SVG in an `inset: 0` layer whose
    // parent is absolute and unsized, so the drawing surface was 0 × 0.
    const document = referenceSequence();
    const geometry = sequenceGeometry(document, sequenceMeasure());
    expect(sequenceSceneStyle(geometry)).toBe(`width:${geometry.width}px;height:${geometry.height}px`);
    const svg = renderSequenceSvg(document, geometry);
    // The SVG carries its intrinsic size too: no `width="100%"` inside an
    // auto-sized ancestor.
    expect(svg).toContain(`width="${Math.ceil(geometry.width)}" height="${Math.ceil(geometry.height)}"`);
    expect(svg).toContain(`viewBox="0 0 ${geometry.width} ${geometry.height}"`);
    expect(svg).not.toContain('width="100%"');
  });

  it("frames the whole drawing in the host camera, not the header row", () => {
    // P1 regression, second half: the layer was sized but the camera still
    // fitted the view's occurrences (the participant headers), so the frame was
    // one header tall and clipped every lifeline and message.
    const document = referenceSequence();
    const geometry = sequenceGeometry(document, sequenceMeasure());
    for (const viewWidth of [1440, 390]) {
      const result = layoutSequence(document, { ...layoutOptions(viewWidth), measureLines: measured() });
      if (result.status !== "laid-out") throw new Error("refused");
      // What both hosts pass: no enlargement, frame as tall as the drawing.
      const viewport = { viewWidth, windowHeight: 900, maxDisplayScale: 1 };
      const scene = resolveSceneAtPaintZoom(result, { document, presentation: emptyPresentation(), measureLines: measured() }, viewport, false);
      expect(scene.bounds).toStrictEqual({ x: 0, y: 0, width: geometry.width, height: geometry.height });
      const lowest = Math.max(...geometry.rows.map((row) => row.y));
      expect(scene.bounds!.height).toBeGreaterThan(lowest);
      const fit = sceneFit({ bounds: scene.bounds!, ...viewport, viewHeight: scene.bounds!.height + 16 });
      expect(fit.pans).toBe(false);
      if (viewWidth >= geometry.width) expect(fit.zoom).toBe(1);
      else {
        expect(fit.zoom).toBeLessThan(1);
        expect(fit.zoom * geometry.width).toBeLessThanOrEqual(viewWidth);
      }
    }
  });

  it("paints through the semantic roles only, each with a different ink in light and dark", () => {
    const svg = renderSequenceSvg(referenceSequence(), sequenceGeometry(referenceSequence(), sequenceMeasure()));
    // Every custom property the bytes read, by its full name. No component
    // token group exists for this family, so the theme bundles and the Focus
    // kit carry nothing extra for it.
    const read = [...new Set([...svg.matchAll(/var\((--[A-Za-z0-9-]+)/g)].map((match) => match[1]!))].sort();
    expect(read).toStrictEqual([
      "--st-font-sans",
      "--st-semantic-border-strong",
      "--st-semantic-border-subtle",
      "--st-semantic-surface-subtle",
      "--st-semantic-text-primary",
    ]);
    for (const name of read.filter((entry) => entry.startsWith("--st-semantic-"))) {
      // Both sets declare the role and really disagree on it.
      expect(LIGHT[name]).toBeDefined();
      expect(DARK[name]).toBeDefined();
      expect(LIGHT[name]).not.toBe(DARK[name]);
      // A theme-less page still paints: a literal fallback follows the name.
      expect(svg).toMatch(new RegExp(`var\\(${name}, #[0-9a-f]{6}\\)`));
    }
    // Text and strokes are sized by the layout, never by a host stylesheet.
    expect(svg).toContain(`font-size="${SEQUENCE_TEXT.headerFontSize}px"`);
    expect(svg).toContain(`font-size="${SEQUENCE_TEXT.labelFontSize}px"`);
    expect(svg).toContain(`stroke-width="${SEQUENCE_GEOMETRY.strokeWidth}px"`);
    expect(svg).not.toMatch(/(font-size|stroke-width)="var\(/);
    expect(svg).not.toMatch(/oklch\(|color-mix\(/);
  });

  it("keeps the 9:16 narrow variant a real two-up of the 16:9 wide column", () => {
    const document = referenceSequence();
    const wide = render(document, 1440).svg;
    const narrow = render(document, 390).svg;
    // Both variants carry the whole time axis: no lifeline or message is
    // dropped when the column collapses from 16:9 to 9:16.
    const countOf = (svg: string, marker: string): number => svg.match(new RegExp(marker, "g"))?.length ?? 0;
    expect(countOf(narrow, "data-sequence-lifeline=")).toBe(countOf(wide, "data-sequence-lifeline="));
    expect(countOf(narrow, "data-sequence-message=")).toBe(countOf(wide, "data-sequence-message="));
    expect(countOf(narrow, "data-sequence-fragment=")).toBe(countOf(wide, "data-sequence-fragment="));
    // World geometry is width-independent: the viewBox is the drawing, and the
    // host scales it (fit.zoom) instead of re-packing at 390 px.
    expect(narrow).toBe(wide);
    const wideFit = layoutSequence(document, { ...layoutOptions(1440), measureLines: measured() });
    const narrowFit = layoutSequence(document, { ...layoutOptions(390), measureLines: measured() });
    if (wideFit.status !== "laid-out" || narrowFit.status !== "laid-out") throw new Error("refused");
    expect(narrowFit.fit.width).toBe(wideFit.fit.width);
    expect(narrowFit.fit.zoom).toBeLessThan(wideFit.fit.zoom);
  });
});

describe("sequence@1 text never leaves its box", () => {
  /** Painted extent of a text line above its baseline (cap height, rounded up). */
  const ascent = (fontSize: number): number => fontSize * 0.8;
  const labelTop = (row: SequenceGeometry["rows"][number]): number =>
    row.y - SEQUENCE_TEXT.labelGap - (row.lines.length - 1) * SEQUENCE_TEXT.lineHeight - ascent(SEQUENCE_TEXT.labelFontSize);
  const paintedBottom = (row: SequenceGeometry["rows"][number]): number => row.y + (row.self ? selfLoopDrop(row) : 0);

  it("holds a 200-character name with no space inside its header and the viewBox", () => {
    // P1 regression, at the profile's own limit: 200 characters and nothing to
    // break on used to paint more than ten lines in a fixed 48 px header.
    const name = "N".repeat(200);
    const document = sequenceOf(
      [{ id: "client", name: "Client" }, { id: "gateway", name }],
      [{ from: "client", to: "gateway", label: "POST /checkout", kind: "sync", step: 0 }],
    );
    const measure = sequenceMeasure();
    const geometry = sequenceGeometry(document, measure);
    const gateway = geometry.columns[1]!;
    const client = geometry.columns[0]!;
    expect(gateway.lines.join("")).toBe(name);
    expect(gateway.lines.length).toBeGreaterThan(10);
    // Every line fits the header's inner width at the painted weight.
    const inner = SEQUENCE_GEOMETRY.headerWidth - SEQUENCE_TEXT.headerPadding;
    for (const line of gateway.lines) {
      expect(sequenceTextWidth(line, SEQUENCE_TEXT.headerFontSize, measure) * SEQUENCE_TEXT.headerWeightScale).toBeLessThanOrEqual(inner);
    }
    const svg = renderSequenceSvg(document, geometry);
    const baselines = [...svg.matchAll(/<text data-sequence-participant-label="[^"]*" x="84" y="([\d.]+)" text-anchor="middle"[^>]*>N+<\/text>/g)].map((match) => Number(match[1]));
    expect(baselines).toHaveLength(gateway.lines.length);
    // First line starts below the header's top edge (and so inside the viewBox),
    // last line ends above its bottom edge.
    expect(Math.min(...baselines) - ascent(SEQUENCE_TEXT.headerFontSize)).toBeGreaterThanOrEqual(gateway.header.y);
    expect(Math.max(...baselines)).toBeLessThanOrEqual(gateway.header.y + gateway.header.height - SEQUENCE_TEXT.headerBottomPadding);
    // The short neighbour keeps its nominal header; messages start below the tallest one.
    expect(client.header.height).toBe(SEQUENCE_GEOMETRY.headerHeight);
    expect(labelTop(geometry.rows[0]!)).toBeGreaterThan(gateway.header.height);
    expect(svg).toContain(`d="M${gateway.axisX} ${gateway.header.height}V${geometry.bottomY}"`);
    expect(geometry.height).toBeGreaterThan(gateway.header.height + SEQUENCE_GEOMETRY.rowHeight);
  });

  it("stacks rows below a tall wrapped label instead of painting over it", () => {
    const long = "reserve the stock for every line of the basket and hold it until the settlement window closes or the customer cancels the order from the confirmation page";
    const document = sequenceOf(
      [{ id: "client", name: "Client" }, { id: "gateway", name: "Gateway" }],
      [
        { id: "a", from: "client", to: "gateway", label: "open", kind: "sync", step: 0 },
        { id: "b", from: "client", to: "gateway", label: long, kind: "sync", step: 1 },
        { id: "c", from: "gateway", to: "gateway", label: long, kind: "self", step: 2 },
        { id: "d", from: "gateway", to: "client", label: long, kind: "return", step: 3 },
        { id: "e", from: "gateway", to: "client", label: "done", kind: "return", step: 4 },
      ],
    );
    const measure = sequenceMeasure();
    const geometry = sequenceGeometry(document, measure);
    expect(geometry.rows[1]!.lines.length).toBeGreaterThan(3);
    for (const row of geometry.rows) {
      for (const line of row.lines) {
        expect(sequenceTextWidth(line, SEQUENCE_TEXT.labelFontSize, measure)).toBeLessThanOrEqual(SEQUENCE_GEOMETRY.labelWidth);
      }
    }
    // Each label starts below everything the previous row painted.
    expect(labelTop(geometry.rows[0]!)).toBeGreaterThan(geometry.columns[0]!.header.height);
    for (let index = 1; index < geometry.rows.length; index += 1) {
      expect(labelTop(geometry.rows[index]!)).toBeGreaterThan(paintedBottom(geometry.rows[index - 1]!));
    }
    // The last row and the lifelines end inside the viewBox.
    expect(paintedBottom(geometry.rows.at(-1)!)).toBeLessThan(geometry.bottomY);
    expect(geometry.bottomY).toBeLessThanOrEqual(geometry.height);
  });

  it("widens the drawing for a self call label on the last lifeline", () => {
    const document = sequenceOf(
      [{ id: "client", name: "Client" }, { id: "gateway", name: "Gateway" }],
      [{ id: "retry", from: "gateway", to: "gateway", label: "retry the settlement", kind: "self", step: 0 }],
    );
    const measure = sequenceMeasure();
    const geometry = sequenceGeometry(document, measure);
    const row = geometry.rows[0]!;
    const start = row.fromX + SEQUENCE_GEOMETRY.columnGap / 2;
    const right = start + Math.max(...row.lines.map((line) => sequenceTextWidth(line, SEQUENCE_TEXT.labelFontSize, measure)));
    const headers = Math.max(...geometry.columns.map((column) => column.header.x + column.header.width));
    // The label really reaches past the last header, and the viewBox holds it.
    expect(right).toBeGreaterThan(headers);
    expect(geometry.width).toBeGreaterThanOrEqual(right);
    const svg = renderSequenceSvg(document, geometry);
    expect(svg).toContain(`<text data-sequence-label="relation:retry" x="${start}" y="${row.y - SEQUENCE_TEXT.labelGap}" text-anchor="start"`);
    expect(svg).toContain(`viewBox="0 0 ${geometry.width} ${geometry.height}"`);
  });

  it("wraps at the painted font size, not at the measurer's own size", () => {
    // The injected measurer answers at the edge-label size (18 px); a name that
    // fits the 14 px header on two lines must not be split one word per line.
    const geometry = sequenceGeometry(referenceSequence(), sequenceMeasure());
    expect(geometry.columns[1]!.lines).toStrictEqual(["Order fulfilment", "gateway"]);
    expect(geometry.rows.every((row) => row.lines.length === 1)).toBe(true);
  });
});

describe("sequence@1 static target", () => {
  it("returns the scene model with the drawing as its bounds, like every other profile", () => {
    const document = referenceSequence();
    const geometry = sequenceGeometry(document, sequenceMeasure());
    const drawing = render(document, 1440);
    expect(drawing.scene.bounds).toStrictEqual({ x: 0, y: 0, width: geometry.width, height: geometry.height });
    expect(drawing.svg).toContain(`viewBox="0 0 ${geometry.width} ${geometry.height}"`);
  });
});

describe("sequence@1 corner layouts", () => {
  const long = "reserve the stock for every line of the basket and hold it until the settlement window closes or the customer cancels the order";

  it("wraps a self label before the next lifeline on a middle column", () => {
    const document = sequenceOf(
      [{ id: "client", name: "Client" }, { id: "gateway", name: "Gateway" }, { id: "store", name: "Store" }],
      [{ id: "retry", from: "gateway", to: "gateway", label: long, kind: "self", step: 0 }],
    );
    const measure = sequenceMeasure();
    const geometry = sequenceGeometry(document, measure);
    const row = geometry.rows[0]!;
    const right = row.fromX + SEQUENCE_GEOMETRY.columnGap / 2
      + Math.max(...row.lines.map((line) => sequenceTextWidth(line, SEQUENCE_TEXT.labelFontSize, measure)));
    expect(row.lines.length).toBeGreaterThan(1);
    expect(row.lines.join(" ")).toBe(long);
    expect(right).toBeLessThan(geometry.columns[2]!.axisX);
  });

  it("wraps a 200-character frame tag inside its frame and grows the header band for it", () => {
    const label = "L".repeat(200);
    const document = sequenceOf(
      [{ id: "client", name: "Client" }, { id: "gateway", name: "Gateway" }],
      [
        { id: "a", from: "client", to: "gateway", label: "open", kind: "sync", step: 0 },
        { id: "b", from: "client", to: "gateway", label: "call", kind: "sync", step: 1, fragment: "frag" },
      ],
      [{ id: "frag", kind: "alt", label }],
    );
    const measure = sequenceMeasure();
    const geometry = sequenceGeometry(document, measure);
    const frame = geometry.frames[0]!;
    expect(frame.lines.join("").replaceAll(" ", "")).toBe(`ALT[${label}]`);
    expect(frame.lines.length).toBeGreaterThan(3);
    for (const line of frame.lines) {
      const right = frame.rect.x + FRAME_TAG_INSET + sequenceTextWidth(line, SEQUENCE_TEXT.labelFontSize, measure) * SEQUENCE_TEXT.headerWeightScale;
      expect(right).toBeLessThanOrEqual(frame.rect.x + frame.rect.width - FRAME_TAG_INSET);
      expect(right).toBeLessThanOrEqual(geometry.width);
    }
    const svg = renderSequenceSvg(document, geometry);
    const baselines = [...svg.matchAll(/data-sequence-fragment-tag="entity:frag" x="[\d.]+" y="([\d.]+)"/g)].map((match) => Number(match[1]));
    expect(baselines).toHaveLength(frame.lines.length);
    // The whole tag sits in the header band: below the frame's top edge, above
    // the rule, and the rule above the label of the row that opens the frame.
    const rule = frame.rect.y + frame.headerHeight;
    expect(Math.min(...baselines) - SEQUENCE_TEXT.labelFontSize).toBeGreaterThanOrEqual(frame.rect.y);
    expect(Math.max(...baselines)).toBeLessThan(rule);
    expect(svg).toContain(`d="M${frame.rect.x} ${rule}h${frame.rect.width}"`);
    const owned = geometry.rows[1]!;
    expect(owned.y - SEQUENCE_TEXT.labelGap - owned.lines.length * SEQUENCE_TEXT.lineHeight).toBeGreaterThanOrEqual(rule);
    // And the band does not climb over the unframed row above it.
    expect(geometry.rows[0]!.y).toBeLessThan(frame.rect.y);
  });
});
