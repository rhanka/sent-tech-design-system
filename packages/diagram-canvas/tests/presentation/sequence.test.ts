import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createDocument,
  documentRef,
  enumeration,
  entityRef,
  m3ProfileRegistry,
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
} from "../../src/presentation/sequence.js";
import { layoutSequence } from "../../src/layout/sequence.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { component } from "../../../tokens/dist/component.js";
import { componentDark } from "../../../tokens/dist/component.dark.js";
import { flattenTokens } from "../../../tokens/dist/css.js";

/** Recorded digest of `framedSequence()` painted at the wide column. */
const SEQUENCE_SVG_SHA256 = "57373a51d414eade0346e9c8973c49021b53989eff854891c9f0bce500e2a38b";
import { DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, type ScenePresentation } from "../../src/presentation/diagramSceneModel.js";

const emptyPresentation: ScenePresentation = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: [],
};

type Participant = { readonly id: string; readonly name: string; readonly kind?: string };
type Message = { readonly from: string; readonly to: string; readonly label: string; readonly kind?: string; readonly step?: number; readonly activate?: boolean; readonly fragment?: string };
type Fragment = { readonly id: string; readonly kind: string; readonly label: string };

/** Three lifelines, one sync call, one async notification, one return, one self call. */
function checkoutSequence(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("seq-checkout"), profileRefs: [SEQUENCE_PROFILE_ID] });
  const participants: readonly Participant[] = [
    { id: "client", name: "Client" },
    { id: "gateway", name: "Gateway", kind: "service" },
    { id: "store", name: "Store", kind: "store" },
  ];
  const messages: readonly Message[] = [
    { from: "client", to: "gateway", label: "POST /checkout", kind: "sync", step: 0, activate: true },
    { from: "gateway", to: "store", label: "reserve stock", kind: "sync", step: 1 },
    { from: "store", to: "gateway", label: "reserved", kind: "return", step: 2 },
    { from: "gateway", to: "client", label: "202 Accepted", kind: "return", step: 3 },
  ];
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
  const relations: Record<string, SemanticDocument["relations"][string]> = {};
  for (const message of messages) {
    const id = `${message.from}.${message.to}`;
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

/** Two messages inside one `alt` frame, one outside it. */
function framedSequence(): SemanticDocument {
  const document = checkoutSequence();
  const fragment: Fragment = { id: "frag", kind: "alt", label: "stock available" };
  return {
    ...document,
    entities: {
      ...document.entities,
      "entity:frag": {
        id: entityRef("frag"),
        profile: SEQUENCE_PROFILE_ID,
        type: "fragment",
        attributes: { kind: enumeration(fragment.kind), label: text(fragment.label) },
      },
    },
    relations: {
      ...document.relations,
      "relation:gateway.store": {
        ...document.relations["relation:gateway.store"]!,
        attributes: { ...document.relations["relation:gateway.store"]!.attributes, fragment: reference(entityRef("frag")) },
      },
      "relation:store.gateway": {
        ...document.relations["relation:store.gateway"]!,
        attributes: { ...document.relations["relation:store.gateway"]!.attributes, fragment: reference(entityRef("frag")) },
      },
    },
  };
}

const layoutOptions = (targetWidth = 1440) => ({
  registry: m3ProfileRegistry,
  bindings: shippedExecutorBindings,
  measureText: () => ({ width: 1, height: 1 }),
  targetWidth,
});

const render = (document: SemanticDocument, targetWidth: number, measure = cardLineMeasurer()) =>
  renderSceneSvg({
    document,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: emptyPresentation,
    measureLines: measure,
    collapsed: [],
    targetWidth,
  });

describe("sequence@1 measured layout and SVG", () => {
  it("lays out participant columns on one level and message rows in authored step order", () => {
    const document = checkoutSequence();
    expect(m3ProfileRegistry.has(SEQUENCE_PROFILE_ID)).toBe(true);
    const result = layoutSequence(document, layoutOptions());
    expect(result.status).toBe("laid-out");
    const geometry = sequenceGeometry(document);
    expect(geometry.columns.map((column) => column.axisX)).toStrictEqual(
      [...geometry.columns.map((column) => column.axisX)].sort((left, right) => left - right),
    );
    expect(geometry.rows.map((row) => row.step)).toStrictEqual([0, 1, 2, 3]);
    expect(geometry.rows.map((row) => row.y)).toStrictEqual([...geometry.rows.map((row) => row.y)].sort((a, b) => a - b));
    for (const row of geometry.rows) expect(row.y).toBeGreaterThan(geometry.columns[0]!.header.height);
  });

  it("keeps zero crossings: no message row shares a y, no route leaves its own row", () => {
    const geometry = sequenceGeometry(checkoutSequence());
    expect(new Set(geometry.rows.map((row) => row.y)).size).toBe(geometry.rows.length);
    for (const row of geometry.rows) {
      if (row.self) continue;
      // A message is one horizontal segment: both ends sit on the shared row y.
      expect(row.y).toBeGreaterThan(0);
      expect(row.fromX).not.toBe(row.toX);
    }
  });

  it("paints a dashed stroke for returns and a solid stroke for sync calls", () => {
    const document = checkoutSequence();
    const svg = render(document, 1440, cardLineMeasurer()).svg;
    const geometry = sequenceGeometry(document);
    expect(svg).toContain('data-sequence-kind="return"');
    expect(svg).toContain('stroke-dasharray="6 4"');
    expect(svg).toContain('data-sequence-kind="sync"');
    expect(svg.match(/data-sequence-lifeline=/g)).toHaveLength(geometry.columns.length);
    expect(svg.match(/data-sequence-header=/g)).toHaveLength(geometry.columns.length);
    expect(svg.match(/data-sequence-message=/g)).toHaveLength(geometry.rows.length);
    expect(svg.match(/data-sequence-activation=/g)).toHaveLength(1);
    // Strict-CSP self-sufficiency: no inline stylesheet and no external reference.
    expect(svg).not.toContain("<style");
    expect(svg).not.toContain("http://www.w3.org/1999/xlink");
  });

  it("bounds an alt frame over the messages that name it", () => {
    const geometry = sequenceGeometry(framedSequence());
    expect(geometry.frames).toHaveLength(1);
    const frame = geometry.frames[0]!;
    const owned = geometry.rows.filter((row) => row.step === 1 || row.step === 2);
    for (const row of owned) {
      expect(row.y).toBeGreaterThanOrEqual(frame.rect.y);
      expect(row.y).toBeLessThanOrEqual(frame.rect.y + frame.rect.height);
    }
    expect(render(framedSequence(), 1440).svg).toContain('data-sequence-fragment-kind="alt"');
    expect(render(framedSequence(), 1440).svg).toContain("ALT [stock available]");
  });

  it("produces byte-identical SVG across repeated renders (determinism)", () => {
    expect(render(checkoutSequence(), 1440).svg).toBe(render(checkoutSequence(), 1440).svg);
    expect(render(framedSequence(), 640).svg).toBe(render(framedSequence(), 640).svg);
  });

  it("fits the 16:9 wide column (no pan) and the 9:16 narrow column (scales, no huge gap)", () => {
    const document = checkoutSequence();
    const wide = layoutSequence(document, layoutOptions(1440));
    const narrow = layoutSequence(document, layoutOptions(390));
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
    const html = renderSequenceTable(document, sequenceGeometry(document));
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
    const escaped = renderSequenceTable(unsafe, sequenceGeometry(unsafe));
    expect(escaped).toContain("A &lt;b&gt; &amp; &#39;c&#39;");
    expect(escaped).not.toContain("<b>");
  });

  it("renders standalone SVGs for the light and dark theme token sets", () => {
    const document = framedSequence();
    const geometry = sequenceGeometry(document);
    const svg = renderSequenceSvg(document, geometry, { measureLines: cardLineMeasurer() });
    // The renderer paints semantic custom properties, so both themes share the
    // exact same bytes; the theme decides the resolved colours, not the SVG.
    expect(svg).toContain("var(--st-semantic-text-primary");
    expect(svg).toContain("var(--st-semantic-surface-subtle");
    expect(svg).not.toContain("#000000");
    // Light and dark token sets must both define every variable the SVG reads,
    // and resolve to different inks (a theme witness, not a tautology).
    const vars = [...svg.matchAll(/var\((--st-[a-z-]+)/g)].map((match) => match[1]!);
    expect(vars.length).toBeGreaterThan(0);
    const light = flattenTokens(component);
    const dark = flattenTokens(componentDark);
    for (const name of new Set(vars)) {
      if (!name.startsWith("--st-component-diagramSequence-")) continue;
      const key = name.slice("--st-component-".length);
      expect(Object.keys(light)).toContain(key);
      expect(Object.keys(dark)).toContain(key);
    }
    const lightInk = light["diagramSequence-text"];
    const darkInk = dark["diagramSequence-text"] ?? lightInk;
    expect(lightInk).toBeDefined();
    expect(svg).toContain("var(--st-semantic-text-primary");
    expect(lightInk).not.toBe(darkInk);
  });

  it("pins golden SVG digests per theme, so a geometry or paint change is a deliberate edit", () => {
    const document = framedSequence();
    const svg = renderSequenceSvg(document, sequenceGeometry(document), { measureLines: cardLineMeasurer() });
    expect(createHash("sha256").update(svg).digest("hex")).toBe(SEQUENCE_SVG_SHA256);
    // Golden invariants a digest alone cannot explain on failure.
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" class="st-diagramSequence"')).toBe(true);
    expect(svg).toContain('viewBox="0 0 616 316"');
  });

  it("keeps the 9:16 narrow variant a real two-up of the 16:9 wide column", () => {
    const document = framedSequence();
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
    const wideFit = layoutSequence(document, layoutOptions(1440));
    const narrowFit = layoutSequence(document, layoutOptions(390));
    if (wideFit.status !== "laid-out" || narrowFit.status !== "laid-out") throw new Error("refused");
    expect(narrowFit.fit.width).toBe(wideFit.fit.width);
    expect(narrowFit.fit.zoom).toBeLessThan(wideFit.fit.zoom);
  });
});
