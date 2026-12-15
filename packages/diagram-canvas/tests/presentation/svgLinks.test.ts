import {
  ARCHIMATE2_PROFILE_ID,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  GENERIC2_PROFILE_ID,
  SEQUENCE_PROFILE_ID,
  STATE_PROFILE_ID,
  UML2_PROFILE_ID,
  allProfilesRegistry,
  convertEngramErdScene,
  createDocument,
  documentRef,
  entityRef,
  enumeration,
  m3ProfileRegistry,
  occurrenceRef,
  quantity,
  relationRef,
  shippedExecutorBindings,
  text,
  type EntityRef,
  type OccurrenceRef,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { layoutScene, shippedSceneBindings, shippedSceneRegistry } from "../../src/presentation/diagramSceneModel.js";
import { renderArchimateSparxCard, archimateZoneTab } from "../../src/presentation/archimate-sparx.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import {
  DIAGRAM_LINK_FOCUS_CSS,
  archimateLinkDecoration,
  combUniqueBranchPoints,
  containsSvgAnchor,
  defaultEdgeExternalMarkPlacementFromPoints,
  renderLinkedArchimateSparxCard,
  renderLinkedSceneSvg,
  resolveDiagramSceneLinks,
  validateDiagramHref,
  wrapSvgEdgeWithLink,
  wrapSvgNodeWithLink,
  type DiagramEntityLink,
  type DiagramSceneLinks,
} from "../../src/presentation/linkedSceneSvg.js";
import { ANON_ERD_SCENE } from "../../test-support/anonErdFixture.js";
import { processStageFixture6 } from "../../test-support/processStageFixtures.js";

const preChangeGolden = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "__fixtures__", "svg-links-pre-change-golden.json"),
    "utf8",
  ),
) as {
  readonly capturedFromCommit: string;
  readonly archimateScene: string;
  readonly genericScene: string;
  readonly sequenceScene: string;
  readonly sparxCard: string;
};

const cardMeasure = sceneCardMeasure(defaultCardMeasure);
const lineMeasurer = cardLineMeasurer();

const entRef = (id: string) => entityRef(id.replace(/^entity:/, ""));
const relRef = (id: string) => relationRef(id.replace(/^relation:/, ""));
const occRef = (id: string) => occurrenceRef(id.replace(/^occurrence:/, ""));

/** Verify that no `<a>` tag is nested inside another `<a>` tag anywhere in the SVG string. */
function assertNoNestedAnchors(svg: string): void {
  let depth = 0;
  for (const match of svg.matchAll(/<\/?a(?:\s|>|\/)/gi)) {
    const token = match[0];
    if (token.startsWith("</")) {
      depth -= 1;
      expect(depth).toBeGreaterThanOrEqual(0);
    } else if (!token.endsWith("/")) {
      depth += 1;
      expect(depth, "nested <a> detected").toBeLessThanOrEqual(1);
    }
  }
  expect(depth).toBe(0);
}

/** Extract all `id="..."` attributes declared inside an SVG string. */
function declaredSvgIds(svg: string): string[] {
  return [...svg.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]!);
}

interface Box2D {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function boxesIntersect(a: Box2D, b: Box2D): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** Extract bounding boxes of every `.diagram-external-mark` inside edge anchors (or all anchors). */
function extractExternalMarkBoxes(svg: string, edgeOnly = false): Box2D[] {
  const scope = edgeOnly
    ? [...svg.matchAll(/<a [^>]*class="[^"]*diagram-edge-link[^"]*"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1]!).join("")
    : svg;
  const boxes: Box2D[] = [];
  for (const match of scope.matchAll(
    /<g class="diagram-external-mark"[^>]*transform="translate\((-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\)(?:\s+scale\((-?\d+(?:\.\d+)?)\))?"/g,
  )) {
    const x = Number(match[1]!);
    const y = Number(match[2]!);
    const scale = match[3] === undefined ? 1 : Number(match[3]);
    const size = 12 * scale;
    boxes.push({ x, y, width: size, height: size });
  }
  return boxes;
}

/** Extract conservative bounding boxes of every UML sequence message label, fragment tag, and participant header in an SVG string. */
function extractSequenceLabelBoxes(svg: string): readonly { readonly text: string; readonly box: Box2D }[] {
  const results: { readonly text: string; readonly box: Box2D }[] = [];
  for (const match of svg.matchAll(
    /<text\s+([^>]*data-sequence-(?:label|fragment-tag)="[^"]*"[^>]*)>([\s\S]*?)<\/text>/g,
  )) {
    const attrs = match[1]!;
    const labelText = match[2]!;
    const xMatch = /\bx="(-?\d+(?:\.\d+)?)"/.exec(attrs);
    const yMatch = /\by="(-?\d+(?:\.\d+)?)"/.exec(attrs);
    if (xMatch === null || yMatch === null) continue;
    const x = Number(xMatch[1]!);
    const baselineY = Number(yMatch[1]!);
    const fontMatch = /\bfont-size="(-?\d+(?:\.\d+)?)/.exec(attrs);
    const fontSize = fontMatch === null ? 12 : Number(fontMatch[1]!);
    const anchorMatch = /\btext-anchor="([^"]+)"/.exec(attrs);
    const anchor = anchorMatch?.[1] ?? "start";
    const width = Math.max(fontSize, labelText.length * fontSize * 0.68);
    const left = anchor === "middle" ? x - width / 2 : anchor === "end" ? x - width : x;
    results.push({
      text: labelText,
      box: { x: left, y: baselineY - fontSize, width, height: fontSize + 3 },
    });
  }
  for (const match of svg.matchAll(
    /<g transform="translate\((-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\)"><rect data-sequence-participant="([^"]+)"[^>]*width="(-?\d+(?:\.\d+)?)" height="(-?\d+(?:\.\d+)?)"/g,
  )) {
    results.push({
      text: `header:${match[3]!}`,
      box: {
        x: Number(match[1]!),
        y: Number(match[2]!),
        width: Number(match[4]!),
        height: Number(match[5]!),
      },
    });
  }
  return results;
}

/** Extract exact bounding boxes of every `[data-scene-label]` pill/box in a scene SVG string. */
function extractSceneLabelBoxes(svg: string): readonly { readonly occurrence: string; readonly box: Box2D }[] {
  const results: { readonly occurrence: string; readonly box: Box2D }[] = [];
  for (const match of svg.matchAll(
    /<g data-scene-label="([^"]+)"[^>]*transform="translate\((-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\)"[^>]*><rect width="(-?\d+(?:\.\d+)?)" height="(-?\d+(?:\.\d+)?)"/g,
  )) {
    results.push({
      occurrence: match[1]!,
      box: {
        x: Number(match[2]!),
        y: Number(match[3]!),
        width: Number(match[4]!),
        height: Number(match[5]!),
      },
    });
  }
  return results;
}

/** Build a small archimate@2 document with a grouping frame, cards, a shared composition fan, and a serving link. */
function archimateSceneDoc(): SemanticDocument {
  return {
    ...createDocument({ documentId: documentRef("archimate-links-sample"), profileRefs: [ARCHIMATE2_PROFILE_ID] }),
    entities: {
      [entRef("entity:domain")]: {
        id: entRef("entity:domain"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "grouping",
        attributes: { name: text("Domaine Applicatif"), aspect: enumeration("composite") },
      },
      [entRef("entity:crm")]: {
        id: entRef("entity:crm"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "application-component",
        attributes: { name: text("CRM Client"), layer: enumeration("application"), aspect: enumeration("active") },
      },
      [entRef("entity:billing")]: {
        id: entRef("entity:billing"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "application-component",
        attributes: { name: text("Facturation"), layer: enumeration("application"), aspect: enumeration("active") },
      },
      [entRef("entity:audit")]: {
        id: entRef("entity:audit"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "application-component",
        attributes: { name: text("Audit"), layer: enumeration("application"), aspect: enumeration("active") },
      },
      [entRef("entity:portal")]: {
        id: entRef("entity:portal"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "application-service",
        attributes: { name: text("Portail Web"), layer: enumeration("application"), aspect: enumeration("behaviour") },
      },
      [entRef("entity:policy")]: {
        id: entRef("entity:policy"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "business-process",
        attributes: { name: text("Souscription"), layer: enumeration("business"), aspect: enumeration("behaviour") },
      },
    },
    relations: {
      [relRef("relation:g-crm")]: {
        id: relRef("relation:g-crm"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "groupingContainment",
        endpoints: [
          { role: "parent", target: entRef("entity:domain") },
          { role: "child", target: entRef("entity:crm") },
        ],
        attributes: {},
      },
      [relRef("relation:g-billing")]: {
        id: relRef("relation:g-billing"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "groupingContainment",
        endpoints: [
          { role: "parent", target: entRef("entity:domain") },
          { role: "child", target: entRef("entity:billing") },
        ],
        attributes: {},
      },
      [relRef("relation:g-audit")]: {
        id: relRef("relation:g-audit"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "groupingContainment",
        endpoints: [
          { role: "parent", target: entRef("entity:domain") },
          { role: "child", target: entRef("entity:audit") },
        ],
        attributes: {},
      },
      [relRef("relation:comp-1")]: {
        id: relRef("relation:comp-1"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "composition",
        endpoints: [
          { role: "source", target: entRef("entity:crm") },
          { role: "target", target: entRef("entity:audit") },
        ],
        attributes: {},
      },
      [relRef("relation:comp-2")]: {
        id: relRef("relation:comp-2"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "composition",
        endpoints: [
          { role: "source", target: entRef("entity:crm") },
          { role: "target", target: entRef("entity:billing") },
        ],
        attributes: {},
      },
      [relRef("relation:real-1")]: {
        id: relRef("relation:real-1"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "realization",
        endpoints: [
          { role: "source", target: entRef("entity:crm") },
          { role: "target", target: entRef("entity:portal") },
        ],
        attributes: {},
      },
      [relRef("relation:serve-1")]: {
        id: relRef("relation:serve-1"),
        profile: ARCHIMATE2_PROFILE_ID,
        type: "serving",
        endpoints: [
          { role: "source", target: entRef("entity:portal") },
          { role: "target", target: entRef("entity:policy") },
        ],
        attributes: {},
      },
    },
  };
}

function archimateSceneInput(document = archimateSceneDoc()) {
  const entities: Record<string, { readonly form: "card" | "container"; readonly text: { readonly title: string } }> = {};
  for (const [id, entity] of Object.entries(document.entities)) {
    const occId = id.replace(/^entity:/, "occurrence:e.");
    const name = entity.attributes["name"];
    const title = name?.kind === "text" ? name.value : id;
    entities[occId] = {
      form: entity.type === "grouping" ? "container" : "card",
      text: { title },
    };
  }
  return {
    document,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities,
      legends: {},
      categoryTokens: [],
    },
    measureLines: lineMeasurer,
    collapsed: [] as OccurrenceRef[],
    targetWidth: 1280,
  };
}

function genericSceneDoc(): SemanticDocument {
  return {
    ...createDocument({ documentId: documentRef("generic-links-sample"), profileRefs: [GENERIC2_PROFILE_ID] }),
    entities: {
      [entRef("entity:policy")]: {
        id: entRef("entity:policy"),
        profile: GENERIC2_PROFILE_ID,
        type: "node",
        attributes: { name: text("Police") },
      },
      [entRef("entity:claim")]: {
        id: entRef("entity:claim"),
        profile: GENERIC2_PROFILE_ID,
        type: "node",
        attributes: { name: text("Sinistre") },
      },
      [entRef("entity:holder")]: {
        id: entRef("entity:holder"),
        profile: GENERIC2_PROFILE_ID,
        type: "node",
        attributes: { name: text("Titulaire") },
      },
    },
    relations: {
      [relRef("relation:has-claim")]: {
        id: relRef("relation:has-claim"),
        profile: GENERIC2_PROFILE_ID,
        type: "link",
        endpoints: [
          { role: "source", target: entRef("entity:policy") },
          { role: "target", target: entRef("entity:claim") },
        ],
        attributes: { label: text("couvre") },
      },
      [relRef("relation:owned-by")]: {
        id: relRef("relation:owned-by"),
        profile: GENERIC2_PROFILE_ID,
        type: "link",
        endpoints: [
          { role: "source", target: entRef("entity:policy") },
          { role: "target", target: entRef("entity:holder") },
        ],
        attributes: {},
      },
    },
  };
}

function stateMachineDoc(): SemanticDocument {
  return {
    ...createDocument({ documentId: documentRef("state-links-sample"), profileRefs: [STATE_PROFILE_ID] }),
    entities: {
      [entRef("entity:start")]: {
        id: entRef("entity:start"),
        profile: STATE_PROFILE_ID,
        type: "state",
        attributes: { name: text("Initial"), kind: enumeration("initial") },
      },
      [entRef("entity:draft")]: {
        id: entRef("entity:draft"),
        profile: STATE_PROFILE_ID,
        type: "state",
        attributes: { name: text("Brouillon"), kind: enumeration("normal") },
      },
      [entRef("entity:active")]: {
        id: entRef("entity:active"),
        profile: STATE_PROFILE_ID,
        type: "state",
        attributes: { name: text("Actif"), kind: enumeration("normal") },
      },
      [entRef("entity:closed")]: {
        id: entRef("entity:closed"),
        profile: STATE_PROFILE_ID,
        type: "state",
        attributes: { name: text("Clos"), kind: enumeration("final") },
      },
    },
    relations: {
      [relRef("relation:init")]: {
        id: relRef("relation:init"),
        profile: STATE_PROFILE_ID,
        type: "transition",
        endpoints: [
          { role: "source", target: entRef("entity:start") },
          { role: "target", target: entRef("entity:draft") },
        ],
        attributes: {},
      },
      [relRef("relation:publish")]: {
        id: relRef("relation:publish"),
        profile: STATE_PROFILE_ID,
        type: "transition",
        endpoints: [
          { role: "source", target: entRef("entity:draft") },
          { role: "target", target: entRef("entity:active") },
        ],
        attributes: { event: text("Publier") },
      },
      [relRef("relation:close")]: {
        id: relRef("relation:close"),
        profile: STATE_PROFILE_ID,
        type: "transition",
        endpoints: [
          { role: "source", target: entRef("entity:active") },
          { role: "target", target: entRef("entity:closed") },
        ],
        attributes: { event: text("Clore") },
      },
    },
  };
}

function sequenceDoc(): SemanticDocument {
  return {
    ...createDocument({ documentId: documentRef("sequence-links-sample"), profileRefs: [SEQUENCE_PROFILE_ID] }),
    entities: {
      [entRef("entity:client")]: {
        id: entRef("entity:client"),
        profile: SEQUENCE_PROFILE_ID,
        type: "participant",
        attributes: { name: text("Client"), order: quantity(0, "index") },
      },
      [entRef("entity:api")]: {
        id: entRef("entity:api"),
        profile: SEQUENCE_PROFILE_ID,
        type: "participant",
        attributes: { name: text("Passerelle API"), order: quantity(1, "index") },
      },
    },
    relations: {
      [relRef("relation:call-1")]: {
        id: relRef("relation:call-1"),
        profile: SEQUENCE_PROFILE_ID,
        type: "message",
        endpoints: [
          { role: "from", target: entRef("entity:client") },
          { role: "to", target: entRef("entity:api") },
        ],
        attributes: { label: text("Soumettre"), kind: enumeration("sync"), step: quantity(1, "index") },
      },
      [relRef("relation:ret-1")]: {
        id: relRef("relation:ret-1"),
        profile: SEQUENCE_PROFILE_ID,
        type: "message",
        endpoints: [
          { role: "from", target: entRef("entity:api") },
          { role: "to", target: entRef("entity:client") },
        ],
        attributes: { label: text("Accuse"), kind: enumeration("return"), step: quantity(2, "index") },
      },
    },
  };
}

describe("URL validation and XML escaping (Lot 5)", () => {
  it.each([
    "#entity-crm",
    "#cap_a1:2.3",
    "./entities/crm.html",
    "../index.html#section",
    "/docs/entity/crm",
    "crm.html?view=full&lang=fr#details",
    "https://example.com/docs/entity?id=42&tab=spec#top",
    "http://localhost:8080/fiche",
    "https://tenant.example.com/sites/ea/Doc.aspx?sourcedoc=%7B123%7D&action=default",
    "https://[::1]:8443/entity",
  ])("accepts valid href %s", (href) => {
    expect(validateDiagramHref(href)).toBe(href);
  });

  it.each([
    ["javascript:alert(1)", "javascript scheme"],
    ["JAVASCRIPT:void(0)", "uppercase javascript scheme"],
    ["java\tscript:alert(1)", "control-char obfuscated javascript scheme"],
    ["java\nscript:alert(1)", "newline obfuscated javascript scheme"],
    ["data:text/html,<script>alert(1)</script>", "data URI"],
    ["vbscript:msgbox(1)", "vbscript scheme"],
    ["file:///etc/passwd", "file scheme"],
    ["blob:https://example.com/1234", "blob scheme"],
    ["ftp://example.com/file", "ftp scheme"],
    ["mailto:user@example.com", "mailto scheme"],
    ["//evil.example/path", "protocol-relative URL"],
    ["https://user:pass@example.com/doc", "embedded credentials"],
    ["https://", "missing host"],
    ["https://bad host/doc", "whitespace in host"],
    ["..\\secret.html", "backslash in path"],
    ["", "empty href"],
    ["#", "bare hash"],
    ["  #crm", "leading whitespace"],
  ])("refuses unsupported or unsafe href %s (%s)", (href) => {
    expect(() => validateDiagramHref(href)).toThrow();
  });

  it("refuses unsafe URLs and blank titles before serialization even for unmatched entity IDs", () => {
    const input = archimateSceneInput();
    expect(() =>
      renderLinkedSceneSvg(input as never, {
        links: { "entity:unmatched": { href: "javascript:alert(1)", title: "Bad" } },
      }),
    ).toThrow(/Unsupported diagram link URL scheme/);
    expect(() =>
      renderLinkedSceneSvg(input as never, {
        links: { "entity:crm": { href: "#crm", title: "   " } },
      }),
    ).toThrow(/title must be a non-blank string/);
  });

  it("classifies flat maps containing entities named openExternalInNewTab, nodes, or edges without dropping them", () => {
    const onlyOpenFlagKey = resolveDiagramSceneLinks({
      openExternalInNewTab: { href: "#entity-flag", title: "Entity named openExternalInNewTab" },
    } as never);
    expect(onlyOpenFlagKey).toBeDefined();
    expect(onlyOpenFlagKey!.nodes.get("openExternalInNewTab")).toEqual({
      href: "#entity-flag",
      title: "Entity named openExternalInNewTab",
    });
    expect(onlyOpenFlagKey!.policy).toEqual({});

    const nodesKey = resolveDiagramSceneLinks({
      nodes: { href: "#entity-nodes", title: "Entity named nodes" },
    } as never);
    expect(nodesKey?.nodes.get("nodes")).toEqual({ href: "#entity-nodes", title: "Entity named nodes" });

    const edgesKey = resolveDiagramSceneLinks({
      edges: { href: "#entity-edges", title: "Entity named edges" },
    } as never);
    expect(edgesKey?.nodes.get("edges")).toEqual({ href: "#entity-edges", title: "Entity named edges" });

    const emptyStructuredWithPolicy = resolveDiagramSceneLinks({ openExternalInNewTab: true });
    expect(emptyStructuredWithPolicy).toBeUndefined();

    const structuredWithPolicy = resolveDiagramSceneLinks({
      openExternalInNewTab: true,
      nodes: { "entity:crm": { href: "https://example.com/crm", title: "CRM", external: true } },
    });
    expect(structuredWithPolicy?.policy).toEqual({ openExternalInNewTab: true });
    expect(structuredWithPolicy?.nodes.size).toBe(1);
  });

  it("escapes XML special characters and preserves UTF-8 accents in href, aria-label and <title>", () => {
    const doc = archimateSceneDoc();
    const link: DiagramEntityLink = {
      href: "https://docs.example.com/r%C3%A9f?ent=CRM&vue=d%C3%A9tail&tag='alpha'",
      title: `Ouvrir « CRM & Facturation » <v2> "d'équipe"`,
      external: true,
    };
    const svg = renderLinkedArchimateSparxCard({
      document: doc,
      entity: "entity:crm",
      text: { title: "CRM Client" },
      width: 260,
      height: 146.25,
      measure: cardMeasure,
      link,
    });
    expect(svg).toContain('href="https://docs.example.com/r%C3%A9f?ent=CRM&amp;vue=d%C3%A9tail&amp;tag=&#39;alpha&#39;"');
    const escapedTitle = "Ouvrir « CRM &amp; Facturation » &lt;v2&gt; &quot;d&#39;équipe&quot;";
    expect(svg).toContain(`aria-label="${escapedTitle}"`);
    expect(svg).toContain(`<title>${escapedTitle}</title>`);
    expect(svg).not.toContain("<v2>");
  });
});

describe("renderLinkedArchimateSparxCard native SVG links", () => {
  const doc = archimateSceneDoc();

  it("keeps unlinked output byte-identical to pre-change golden (e6682af2a)", () => {
    const base = renderArchimateSparxCard({
      document: doc,
      entity: "entity:crm",
      text: { title: "CRM Client" },
      width: 260,
      height: 146.25,
      measure: cardMeasure,
    });
    const linkedWithoutLink = renderLinkedArchimateSparxCard({
      document: doc,
      entity: "entity:crm",
      text: { title: "CRM Client" },
      width: 260,
      height: 146.25,
      measure: cardMeasure,
    });
    expect(base).toBe(preChangeGolden.sparxCard);
    expect(linkedWithoutLink).toBe(preChangeGolden.sparxCard);
    expect(base).not.toContain("<a ");
    expect(base).not.toContain("<style>");
    expect(base).not.toContain("diagram-focus-ring");
    expect(base).not.toContain("diagram-external-mark");
  });

  it("wraps standalone card in one native <a> with its own focus CSS, <title>, aria-label, tabindex=0, and external mark only when external", () => {
    const base = renderArchimateSparxCard({
      document: doc,
      entity: "entity:crm",
      text: { title: "CRM Client" },
      width: 260,
      height: 146.25,
      measure: cardMeasure,
    });
    const internal = renderLinkedArchimateSparxCard({
      document: doc,
      entity: "entity:crm",
      text: { title: "CRM Client" },
      width: 260,
      height: 146.25,
      measure: cardMeasure,
      link: { href: "#crm-client", title: "Aller à CRM Client", external: false },
    });
    const external = renderLinkedArchimateSparxCard({
      document: doc,
      entity: "entity:crm",
      text: { title: "CRM Client" },
      width: 260,
      height: 146.25,
      measure: cardMeasure,
      link: { href: "https://example.com/crm", title: "Fiche externe CRM", external: true },
      linkPolicy: { openExternalInNewTab: true },
    });

    assertNoNestedAnchors(internal);
    assertNoNestedAnchors(external);
    expect(internal).not.toContain("<button");
    expect(external).not.toContain("<button");

    // Standalone linked cards carry their own focus CSS without host injection.
    expect(internal).toContain(`<style>${DIAGRAM_LINK_FOCUS_CSS}</style>`);
    expect(external).toContain(`<style>${DIAGRAM_LINK_FOCUS_CSS}</style>`);

    // Card inner SVG is preserved byte-for-byte inside the anchor.
    expect(internal).toContain(base);
    expect(external).toContain(base);

    expect(internal.match(/<a /g)).toHaveLength(1);
    expect(internal).toContain('href="#crm-client"');
    expect(internal).toContain('tabindex="0"');
    expect(internal).toContain('class="diagram-entity-link"');
    expect(internal).toContain('class="diagram-focus-ring"');
    expect(internal).not.toContain("diagram-external-mark");
    expect(internal).not.toContain('target="_blank"');

    expect(external.match(/<a /g)).toHaveLength(1);
    expect(external.match(/class="diagram-external-mark"/g)).toHaveLength(1);
    expect(external).toContain('target="_blank" rel="noopener noreferrer"');
    expect(external).toContain('pointer-events="none" aria-hidden="true"');

    // Idempotent repeated render.
    const externalAgain = renderLinkedArchimateSparxCard({
      document: doc,
      entity: "entity:crm",
      text: { title: "CRM Client" },
      width: 260,
      height: 146.25,
      measure: cardMeasure,
      link: { href: "https://example.com/crm", title: "Fiche externe CRM", external: true },
      linkPolicy: { openExternalInNewTab: true },
    });
    expect(externalAgain).toBe(external);
  });

  it("places the external arrow inside free corners without overlapping icon or zone tab across silhouettes", () => {
    const silhouetteTypes = [
      { id: "e-comp", type: "application-component", layer: "application" }, // rect-square
      { id: "e-serv", type: "application-service", layer: "application" }, // rect-rounded (pill)
      { id: "e-proc", type: "business-process", layer: "business" }, // rect-rounded
      { id: "e-goal", type: "goal", layer: "motivation" }, // rect-chamfered
      { id: "e-obj", type: "business-object", layer: "business" }, // rect-top-band
      { id: "e-ctr", type: "contract", layer: "business" }, // rect-double-band
      { id: "e-prod", type: "product", layer: "business" }, // rect-split-band
      { id: "e-rep", type: "representation", layer: "business" }, // rect-wave
      { id: "e-art", type: "artifact", layer: "technology" }, // rect-dogear
      { id: "e-node", type: "node", layer: "technology" }, // box-3d
      { id: "e-grp", type: "grouping", layer: "grouping" }, // zone
      { id: "e-jnc", type: "junction", layer: "junction" }, // junction
    ] as const;

    const entities: Record<string, unknown> = {};
    for (const item of silhouetteTypes) {
      entities[item.id] = {
        id: item.id,
        profile: ARCHIMATE2_PROFILE_ID,
        type: item.type,
        attributes:
          item.type === "junction"
            ? { operator: enumeration("and") }
            : { name: text(`Element ${item.type}`), layer: enumeration(item.layer) },
      };
    }
    const testDoc = {
      documentId: "document:silhouettes",
      schemaVersion: { major: 1, minor: 1 },
      revision: 1,
      profileRefs: [ARCHIMATE2_PROFILE_ID],
      typeDefinitions: {},
      entities,
      ports: {},
      relations: {},
      resources: {},
      extensions: [],
    } as unknown as SemanticDocument;

    for (const item of silhouetteTypes) {
      const width = item.type === "grouping" ? 420 : item.type === "junction" ? 20 : 260;
      const height = item.type === "grouping" ? 240 : item.type === "junction" ? 20 : 146.25;
      const input = {
        document: testDoc,
        entity: item.id,
        text: { title: `Element ${item.type}` },
        width,
        height,
        zone: item.type === "grouping",
        measure: cardMeasure,
        link: { href: `https://example.com/${item.id}`, title: `Externe ${item.type}`, external: true },
      };
      const dec = archimateLinkDecoration(input);
      expect(dec, item.type).toBeDefined();
      const mark = dec!.externalMark;
      expect(mark.x, `${item.type} x >= 0`).toBeGreaterThanOrEqual(0);
      expect(mark.y, `${item.type} y >= 0`).toBeGreaterThanOrEqual(0);
      expect(mark.x + mark.size, `${item.type} right <= width`).toBeLessThanOrEqual(width + 0.01);
      expect(mark.y + mark.size, `${item.type} bottom <= height`).toBeLessThanOrEqual(height + 0.01);

      const svg = renderLinkedArchimateSparxCard(input);
      assertNoNestedAnchors(svg);
      expect(svg.match(/class="diagram-external-mark"/g)).toHaveLength(1);
      expect(svg).toContain(`<style>${DIAGRAM_LINK_FOCUS_CSS}</style>`);

      const iconX = /data-archimate-icon-x="([\d.]+)"/.exec(svg);
      const iconY = /data-archimate-icon-y="([\d.]+)"/.exec(svg);
      if (iconX && iconY) {
        const ix = Number(iconX[1]);
        const iy = Number(iconY[1]);
        const overlapX = Math.max(0, Math.min(mark.x + mark.size, ix + 24) - Math.max(mark.x, ix));
        const overlapY = Math.max(0, Math.min(mark.y + mark.size, iy + 24) - Math.max(mark.y, iy));
        expect(overlapX * overlapY, `${item.type} external mark overlaps icon`).toBe(0);
      }
      if (item.type === "grouping") {
        const tab = archimateZoneTab(input)!;
        const overlapX = Math.max(0, Math.min(mark.x + mark.size, tab.width) - Math.max(mark.x, 0));
        const overlapY = Math.max(0, Math.min(mark.y + mark.size, tab.height) - Math.max(mark.y, 0));
        expect(overlapX * overlapY, "grouping external mark overlaps tab").toBe(0);
      }
    }
  });
});

describe("renderLinkedSceneSvg archimate@2 native SVG links (Lot 5 acceptance)", () => {
  it("keeps unlinked output byte-identical to pre-change golden (e6682af2a) when links are omitted, empty, or match no element", () => {
    const input = archimateSceneInput();
    const base = renderSceneSvg(input as never, { title: "Architecture" });
    const linkedNoLinks = renderLinkedSceneSvg(input as never, { title: "Architecture" });
    const emptyRecord = renderLinkedSceneSvg(input as never, { title: "Architecture", links: {} });
    const emptyStructured = renderLinkedSceneSvg(input as never, {
      title: "Architecture",
      links: { nodes: {}, edges: {} },
    });
    const unmatched = renderLinkedSceneSvg(input as never, {
      title: "Architecture",
      links: { "entity:unknown": { href: "#unknown", title: "Inconnu" } },
    });

    expect(base.svg).toBe(preChangeGolden.archimateScene);
    expect(linkedNoLinks.svg).toBe(preChangeGolden.archimateScene);
    expect(emptyRecord.svg).toBe(preChangeGolden.archimateScene);
    expect(emptyStructured.svg).toBe(preChangeGolden.archimateScene);
    expect(unmatched.svg).toBe(preChangeGolden.archimateScene);
    expect(base.svg).toContain('role="img"');
    expect(base.svg).not.toContain("<a ");
  });

  it("wraps linked entities & independent edges (including external edge markers), keeps shared heads decorative, preserves geometry, and is idempotent with explicit idPrefix", () => {
    const input = archimateSceneInput();
    const unlinked = renderSceneSvg(input as never, { title: "Architecture" });
    const links: DiagramSceneLinks = {
      nodes: {
        "entity:domain": { href: "#domaine-applicatif", title: "Domaine Applicatif", external: false },
        "entity:crm": { href: "#crm-client", title: "CRM Client", external: false },
        "entity:portal": {
          href: "https://portal.example.com/specs?id=1&v=2",
          title: "Portail Web (externe)",
          external: true,
        },
      },
      edges: {
        "relation:serve-1": { href: "https://example.com/rel/serve-1", title: "Relation Expose (externe)", external: true },
        "relation:comp-1": { href: "#rel-comp-1", title: "Composition Portail", external: false },
        "relation:comp-2": { href: "#rel-comp-2", title: "Composition Facturation", external: false },
      },
    };

    const linked = renderLinkedSceneSvg(input as never, { title: "Architecture", links, idPrefix: "arch-stable" });
    const linkedAgain = renderLinkedSceneSvg(input as never, { title: "Architecture", links, idPrefix: "arch-stable" });

    // Deterministic idempotence when given an explicit idPrefix.
    expect(linkedAgain.svg).toBe(linked.svg);

    // No nested anchors (even though both grouping `entity:domain` and child `entity:crm` are linked!) and no buttons.
    assertNoNestedAnchors(linked.svg);
    expect(linked.svg).not.toContain("<button");

    // Root switches from role="img" to role="group" with focus CSS.
    expect(linked.svg).toContain('role="group"');
    expect(linked.svg).not.toContain('role="img"');
    expect(linked.svg).toContain(DIAGRAM_LINK_FOCUS_CSS);

    // Also assert Sparx cards & zone are painted inside the anchors (not fallback labels).
    expect(linked.svg).toContain('class="st-diagramArchimateCard"');
    expect(linked.svg).toContain("st-diagramArchimateZone");

    // Exact anchor count: 3 linked entities + 3 linked relations.
    expect(linked.svg.match(/<a /g)).toHaveLength(6);
    expect(linked.svg.match(/data-link-entity="/g)).toHaveLength(3);
    expect(linked.svg.match(/data-link-relation="/g)).toHaveLength(3);

    // External arrow count === external linked groups across BOTH nodes AND edges (`entity:portal` + `relation:serve-1`).
    expect(linked.svg.match(/data-link-external="true"/g)).toHaveLength(2);
    expect(linked.svg.match(/class="diagram-external-mark"/g)).toHaveLength(2);
    const serveEdgeAnchor = /<a [^>]*data-link-relation="relation:serve-1"[^>]*>([\s\S]*?)<\/a>/.exec(linked.svg);
    expect(serveEdgeAnchor?.[1]).toContain('class="diagram-external-mark"');
    const compEdgeAnchor = /<a [^>]*data-link-relation="relation:comp-1"[^>]*>([\s\S]*?)<\/a>/.exec(linked.svg);
    expect(compEdgeAnchor?.[1]).not.toContain('class="diagram-external-mark"');

    // Unlinked entities remain untouched without anchors.
    expect(linked.svg).not.toContain('data-link-entity="entity:billing"');
    expect(linked.svg).not.toContain('data-link-entity="entity:policy"');
    expect(linked.svg).toContain("Facturation");
    expect(linked.svg).toContain("Souscription");

    // Shared ArchiMate heads stay decorative outside any anchor.
    const headSegments = [...linked.svg.matchAll(/<g data-archimate-head="[^"]+"[\s\S]*?<\/g>/g)];
    expect(headSegments.length).toBeGreaterThan(0);
    for (const match of headSegments) {
      const before = linked.svg.slice(0, match.index);
      const opens = (before.match(/<a /g) ?? []).length;
      const closes = (before.match(/<\/a>/g) ?? []).length;
      expect(opens, "ArchiMate head must not sit inside an <a>").toBe(closes);
    }

    // Geometry is identical before and after adding links.
    const attr = (svg: string, name: string) => new RegExp(`${name}="([^"]+)"`).exec(svg)?.[1];
    expect(attr(linked.svg, "viewBox")).toBe(attr(unlinked.svg, "viewBox"));
    expect(attr(linked.svg, "width")).toBe(attr(unlinked.svg, "width"));
    expect(attr(linked.svg, "height")).toBe(attr(unlinked.svg, "height"));
    expect(attr(linked.svg, "data-display-scale")).toBe(attr(unlinked.svg, "data-display-scale"));
    expect(linked.scene.bounds).toEqual(unlinked.scene.bounds);
    expect(linked.scene.nodes.map((node) => ({ o: node.occurrence, r: node.rect }))).toEqual(
      unlinked.scene.nodes.map((node) => ({ o: node.occurrence, r: node.rect })),
    );
    expect(linked.scene.edges.map((edge) => ({ o: edge.occurrence, p: edge.points }))).toEqual(
      unlinked.scene.edges.map((edge) => ({ o: edge.occurrence, p: edge.points })),
    );
  });

  it("applies the same semantic link to every occurrence of a repeated entity", () => {
    const doc: SemanticDocument = {
      ...createDocument({ documentId: documentRef("repeated-entity"), profileRefs: [ARCHIMATE2_PROFILE_ID] }),
      entities: {
        [entRef("entity:crm")]: {
          id: entRef("entity:crm"),
          profile: ARCHIMATE2_PROFILE_ID,
          type: "application-component",
          attributes: { name: text("CRM"), layer: enumeration("application"), aspect: enumeration("active") },
        },
      },
    };

    const view: ViewDocument = {
      viewId: "multi-occ",
      semanticDocumentId: doc.documentId,
      entityOccurrences: {
        [occRef("occurrence:e.crm.1")]: {
          id: occRef("occurrence:e.crm.1"),
          entity: entRef("entity:crm"),
          geometry: { x: 0, y: 0, width: 260, height: 146.25 },
        },
        [occRef("occurrence:e.crm.2")]: {
          id: occRef("occurrence:e.crm.2"),
          entity: entRef("entity:crm"),
          geometry: { x: 340, y: 0, width: 260, height: 146.25 },
        },
      },
      portOccurrences: {},
      relationOccurrences: {},
      groups: {},
      filters: [],
      presentation: {},
      summaryLabels: {},
    } as unknown as ViewDocument;

    const { svg } = renderLinkedSceneSvg(
      { ...archimateSceneInput(doc), view } as never,
      {
        links: new Map([
          ["entity:crm", { href: "https://example.com/crm", title: "CRM externe", external: true }],
        ]),
      },
    );

    assertNoNestedAnchors(svg);
    expect(svg.match(/<a /g)).toHaveLength(2);
    expect(svg.match(/data-link-entity="entity:crm"/g)).toHaveLength(2);
    expect(svg.match(/class="diagram-external-mark"/g)).toHaveLength(2);
  });
});

describe("Anchor guards, external edge marks, and comb branch extraction", () => {
  it("emits the decorative external arrow on external edge links (path, polyline, and branch-only) and omits it for internal edges", () => {
    const externalPath = wrapSvgEdgeWithLink('<path d="M0 0L120 0"/>', {
      link: { href: "https://example.com/rel", title: "External edge", external: true },
      hitPathD: "M0 0L120 0",
      relationId: "relation:ext-1",
    });
    expect(externalPath).toContain('data-link-external="true"');
    expect(externalPath.match(/class="diagram-external-mark"/g)).toHaveLength(1);
    expect(externalPath).toContain('pointer-events="none" aria-hidden="true"');

    const externalPolyline = wrapSvgEdgeWithLink('<polyline points="10,20 110,20"/>', {
      link: { href: "https://example.com/rel2", title: "External polyline", external: true },
      hitPoints: "10,20 110,20",
    });
    expect(externalPolyline.match(/class="diagram-external-mark"/g)).toHaveLength(1);

    const externalBranchOnly = wrapSvgEdgeWithLink("", {
      link: { href: "https://example.com/branch", title: "External comb branch", external: true },
      hitPathD: "M0 50L100 50L100 100",
    });
    expect(externalBranchOnly.match(/class="diagram-external-mark"/g)).toHaveLength(1);

    const internalEdge = wrapSvgEdgeWithLink('<path d="M0 0L120 0"/>', {
      link: { href: "#local-rel", title: "Internal edge", external: false },
      hitPathD: "M0 0L120 0",
    });
    expect(internalEdge).not.toContain("diagram-external-mark");

    // Horizontal shafts default to below-shaft placement so labels above the shaft stay clear,
    // and obstacle avoidance moves the mark clear of an on-route label box covering the midpoint.
    const belowDefault = defaultEdgeExternalMarkPlacementFromPoints([
      { x: 0, y: 100 },
      { x: 200, y: 100 },
    ]);
    expect(belowDefault.y).toBeGreaterThan(100);
    const pillAtMidpoint: Box2D = { x: 70, y: 86, width: 60, height: 28 };
    const avoided = defaultEdgeExternalMarkPlacementFromPoints(
      [
        { x: 0, y: 100 },
        { x: 200, y: 100 },
      ],
      { side: "below", obstacles: [pillAtMidpoint] },
    );
    expect(
      boxesIntersect({ x: avoided.x, y: avoided.y, width: avoided.size, height: avoided.size }, pillAtMidpoint),
    ).toBe(false);
  });

  it("never nests anchors when wrapSvgNodeWithLink or wrapSvgEdgeWithLink receives already-linked markup", () => {
    const first = wrapSvgNodeWithLink('<g data-scene-occurrence="o1"><rect width="100" height="60"/></g>', {
      link: { href: "#first", title: "First" },
      rect: { x: 0, y: 0, width: 100, height: 60 },
    });
    expect(containsSvgAnchor(first)).toBe(true);
    const second = wrapSvgNodeWithLink(first, {
      link: { href: "#second", title: "Second" },
      rect: { x: 0, y: 0, width: 100, height: 60 },
    });
    expect(second).toBe(first);
    assertNoNestedAnchors(second);

    const edgeFirst = wrapSvgEdgeWithLink('<path d="M0 0L100 0"/>', {
      link: { href: "#edge-1", title: "Edge 1" },
      hitPathD: "M0 0L100 0",
    });
    const edgeSecond = wrapSvgEdgeWithLink(edgeFirst, {
      link: { href: "#edge-2", title: "Edge 2" },
      hitPathD: "M0 0L100 0",
    });
    expect(edgeSecond).toBe(edgeFirst);
    assertNoNestedAnchors(edgeSecond);
  });

  it("extracts only the unshared branch points for multi-destination combs (fan-out and fan-in)", () => {
    // Fan-out sharing hub trunk (0,0) -> (0,50) before splitting to (100,50)->(100,100) and (-100,50)->(-100,100).
    const fanOutA = [{ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 100, y: 50 }, { x: 100, y: 100 }];
    const fanOutB = [{ x: 0, y: 0 }, { x: 0, y: 50 }, { x: -100, y: 50 }, { x: -100, y: 100 }];
    expect(combUniqueBranchPoints(fanOutA, [fanOutB])).toEqual([
      { x: 0, y: 50 },
      { x: 100, y: 50 },
      { x: 100, y: 100 },
    ]);
    expect(combUniqueBranchPoints(fanOutB, [fanOutA])).toEqual([
      { x: 0, y: 50 },
      { x: -100, y: 50 },
      { x: -100, y: 100 },
    ]);

    // Fan-in merging onto shared hub trunk (0,50) -> (0,100).
    const fanInA = [{ x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }, { x: 0, y: 100 }];
    const fanInB = [{ x: -100, y: 0 }, { x: -100, y: 50 }, { x: 0, y: 50 }, { x: 0, y: 100 }];
    expect(combUniqueBranchPoints(fanInA, [fanInB])).toEqual([
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ]);
  });
});

describe("Generic, UML (sequence & state), ERD, Process coverage and multi-SVG ID isolation", () => {
  it("supports native SVG links on generic@2 scenes with byte-identical unlinked output against pre-change golden", () => {
    const input = {
      document: genericSceneDoc(),
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      measureLines: lineMeasurer,
      collapsed: [] as OccurrenceRef[],
      targetWidth: 1280,
    };
    const base = renderSceneSvg(input as never, { title: "Generic" });
    const empty = renderLinkedSceneSvg(input as never, { title: "Generic", links: {} });
    expect(base.svg).toBe(preChangeGolden.genericScene);
    expect(empty.svg).toBe(preChangeGolden.genericScene);

    const linked = renderLinkedSceneSvg(input as never, {
      title: "Generic",
      links: {
        nodes: {
          "entity:policy": { href: "#gen-police", title: "Police", external: false },
          "entity:claim": { href: "https://example.com/claim", title: "Sinistre", external: true },
        },
        edges: {
          "relation:has-claim": { href: "https://example.com/rel/couvre", title: "Relation couvre (externe)", external: true },
        },
      },
    });

    assertNoNestedAnchors(linked.svg);
    expect(linked.svg).not.toContain("<button");
    expect(linked.svg).toContain('role="group"');
    expect(linked.svg.match(/<a /g)).toHaveLength(3);
    // Both external node and external edge receive the external-arrow marker,
    // and the external edge mark does not intersect any rendered edge label pill.
    expect(linked.svg.match(/data-link-external="true"/g)).toHaveLength(2);
    expect(linked.svg.match(/class="diagram-external-mark"/g)).toHaveLength(2);
    const genericEdgeMarks = extractExternalMarkBoxes(linked.svg, true);
    const genericSceneLabels = extractSceneLabelBoxes(linked.svg);
    expect(genericEdgeMarks).toHaveLength(1);
    expect(genericSceneLabels.length).toBeGreaterThan(0);
    for (const mark of genericEdgeMarks) {
      for (const label of genericSceneLabels) {
        expect(
          boxesIntersect(mark, label.box),
          `generic external edge mark (${mark.x},${mark.y}) overlaps label ${label.occurrence}`,
        ).toBe(false);
      }
    }
    expect(linked.scene.bounds).toEqual(base.scene.bounds);
  });

  it("supports native SVG links on UML sequence@1 and state@1 diagrams with byte-identical unlinked output against pre-change golden", () => {
    const seqInput = {
      document: sequenceDoc(),
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      measureLines: lineMeasurer,
      collapsed: [] as OccurrenceRef[],
      targetWidth: 1280,
    };
    const seqBase = renderSceneSvg(seqInput as never, { title: "Sequence" });
    const seqEmpty = renderLinkedSceneSvg(seqInput as never, { title: "Sequence", links: {} });
    expect(seqBase.svg).toBe(preChangeGolden.sequenceScene);
    expect(seqEmpty.svg).toBe(preChangeGolden.sequenceScene);
    expect(seqBase.svg).not.toContain("<a ");

    const seqLinked = renderLinkedSceneSvg(seqInput as never, {
      title: "Sequence",
      links: {
        nodes: {
          "entity:client": { href: "#seq-client", title: "Participant Client", external: false },
          "entity:api": { href: "https://example.com/api", title: "Passerelle API", external: true },
        },
        edges: {
          "relation:call-1": { href: "https://example.com/msg/soumettre", title: "Message Soumettre (externe)", external: true },
          "relation:ret-1": { href: "https://example.com/msg/accuse", title: "Message Accuse (externe)", external: true },
        },
      },
    });
    assertNoNestedAnchors(seqLinked.svg);
    expect(seqLinked.svg).toContain('role="group"');
    expect(seqLinked.svg.match(/<a /g)).toHaveLength(4);
    expect(seqLinked.svg.match(/data-link-external="true"/g)).toHaveLength(3);
    expect(seqLinked.svg.match(/class="diagram-external-mark"/g)).toHaveLength(3);

    // Geometric non-intersection: every external edge mark must sit clear of every UML message label
    // (and below the horizontal shaft, never over the label painted above it).
    const seqEdgeMarks = extractExternalMarkBoxes(seqLinked.svg, true);
    const seqLabels = extractSequenceLabelBoxes(seqLinked.svg);
    expect(seqEdgeMarks).toHaveLength(2);
    expect(seqLabels).toHaveLength(4); // 2 message labels + 2 participant headers
    for (const mark of seqEdgeMarks) {
      for (const label of seqLabels) {
        expect(
          boxesIntersect(mark, label.box),
          `sequence external mark (${mark.x},${mark.y},${mark.width}x${mark.height}) overlaps label "${label.text}" (${label.box.x},${label.box.y},${label.box.width}x${label.box.height})`,
        ).toBe(false);
      }
    }
    // Specifically verify "Soumettre" sits above the shaft (y=84) while its external mark sits below (y > 84).
    const soumettreLabel = seqLabels.find((l) => l.text === "Soumettre")!;
    expect(soumettreLabel).toBeDefined();
    expect(soumettreLabel.box.y + soumettreLabel.box.height).toBeLessThan(84);
    expect(seqEdgeMarks[0]!.y).toBeGreaterThan(84);

    // Also test a self-message + multi-line label + alt frame with external links: zero overlap with any label or tag.
    const richSeqDoc: SemanticDocument = {
      ...sequenceDoc(),
      entities: {
        ...sequenceDoc().entities,
        [entRef("entity:frag-1")]: {
          id: entRef("entity:frag-1"),
          profile: SEQUENCE_PROFILE_ID,
          type: "fragment",
          attributes: { kind: enumeration("alt"), label: text("Validation synchrone") },
        },
      },
      relations: {
        ...sequenceDoc().relations,
        [relRef("relation:self-1")]: {
          id: relRef("relation:self-1"),
          profile: SEQUENCE_PROFILE_ID,
          type: "message",
          endpoints: [
            { role: "from", target: entRef("entity:api") },
            { role: "to", target: entRef("entity:api") },
          ],
          attributes: {
            label: text("Verifier la signature cryptographique du dossier"),
            kind: enumeration("self"),
            step: quantity(3, "index"),
            fragment: { kind: "reference", value: entRef("entity:frag-1") },
          },
        },
      },
    };
    const richSeqLinked = renderLinkedSceneSvg(
      { ...seqInput, document: richSeqDoc } as never,
      {
        title: "Sequence Rich",
        links: {
          edges: {
            "relation:call-1": { href: "https://example.com/call-1", title: "Soumettre", external: true },
            "relation:ret-1": { href: "https://example.com/ret-1", title: "Accuse", external: true },
            "relation:self-1": { href: "https://example.com/self-1", title: "Auto-verification", external: true },
          },
        },
      },
    );
    const richMarks = extractExternalMarkBoxes(richSeqLinked.svg, true);
    const richLabels = extractSequenceLabelBoxes(richSeqLinked.svg);
    expect(richMarks).toHaveLength(3);
    expect(richLabels.length).toBeGreaterThanOrEqual(4);
    for (const mark of richMarks) {
      for (const label of richLabels) {
        expect(
          boxesIntersect(mark, label.box),
          `rich sequence external mark (${mark.x},${mark.y}) overlaps label "${label.text}"`,
        ).toBe(false);
      }
    }

    const stateInput = {
      document: stateMachineDoc(),
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      measureLines: lineMeasurer,
      collapsed: [] as OccurrenceRef[],
      targetWidth: 1280,
    };
    const stateBase = renderSceneSvg(stateInput as never, { title: "State" });
    const stateLinked = renderLinkedSceneSvg(stateInput as never, {
      title: "State",
      links: {
        nodes: {
          "entity:draft": { href: "#state-draft", title: "Etat Brouillon", external: false },
          "entity:active": { href: "https://example.com/state/active", title: "Etat Actif", external: true },
        },
        edges: {
          "relation:publish": { href: "https://example.com/state/publish", title: "Transition Publier (externe)", external: true },
        },
      },
    });
    assertNoNestedAnchors(stateLinked.svg);
    expect(stateLinked.svg.match(/<a /g)).toHaveLength(3);
    expect(stateLinked.svg.match(/class="diagram-external-mark"/g)).toHaveLength(2);
    const stateEdgeMarks = extractExternalMarkBoxes(stateLinked.svg, true);
    const stateLabels = extractSceneLabelBoxes(stateLinked.svg);
    expect(stateEdgeMarks).toHaveLength(1);
    expect(stateLabels.length).toBeGreaterThan(0);
    for (const mark of stateEdgeMarks) {
      for (const label of stateLabels) {
        expect(
          boxesIntersect(mark, label.box),
          `state external edge mark (${mark.x},${mark.y}) overlaps label ${label.occurrence}`,
        ).toBe(false);
      }
    }
    expect(stateLinked.scene.bounds).toEqual(stateBase.scene.bounds);
  });

  it("supports native SVG links on process@1 and erd@1 scenes served by renderLinkedSceneSvg", () => {
    const processDoc = processStageFixture6();
    const stepIds = Object.keys(processDoc.entities).filter((id) => processDoc.entities[id as EntityRef]?.type === "step");
    expect(stepIds.length).toBeGreaterThanOrEqual(2);
    const processInput = {
      document: processDoc,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      measureLines: lineMeasurer,
      collapsed: [] as OccurrenceRef[],
      targetWidth: 1280,
    };
    const processBase = renderSceneSvg(processInput as never, { title: "Process" });
    const processLinked = renderLinkedSceneSvg(processInput as never, {
      title: "Process",
      links: {
        [stepIds[0]!]: { href: "#step-1", title: "Etape 1", external: false },
        [stepIds[1]!]: { href: "https://example.com/step-2", title: "Etape 2 externe", external: true },
      },
    });
    assertNoNestedAnchors(processLinked.svg);
    expect(processLinked.svg.match(/<a /g)).toHaveLength(2);
    expect(processLinked.svg.match(/class="diagram-external-mark"/g)).toHaveLength(1);
    expect(processLinked.scene.bounds).toEqual(processBase.scene.bounds);

    const erdData = convertEngramErdScene(ANON_ERD_SCENE);
    const erdEntityIds = Object.keys(erdData.document.entities);
    const erdRelationIds = Object.keys(erdData.document.relations);
    expect(erdEntityIds.length).toBeGreaterThanOrEqual(2);
    expect(erdRelationIds.length).toBeGreaterThanOrEqual(1);
    const erdInput = {
      document: erdData.document,
      view: erdData.view,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: erdData.presentation,
      measureLines: lineMeasurer,
      collapsed: [] as OccurrenceRef[],
      targetWidth: 1280,
    };
    const erdBase = renderSceneSvg(erdInput as never, { title: "ERD" });
    const erdLinked = renderLinkedSceneSvg(erdInput as never, {
      title: "ERD",
      links: {
        nodes: {
          [erdEntityIds[0]!]: { href: "#erd-e0", title: "Entite 1", external: false },
          [erdEntityIds[1]!]: { href: "https://example.com/erd/e1", title: "Entite 2 externe", external: true },
        },
        edges: {
          [erdRelationIds[0]!]: { href: "https://example.com/erd/rel-0", title: "Relation 1 (externe)", external: true },
        },
      },
    });
    assertNoNestedAnchors(erdLinked.svg);
    expect(erdLinked.svg.match(/<a /g)).toHaveLength(3);
    expect(erdLinked.svg.match(/class="diagram-external-mark"/g)).toHaveLength(2);
    const erdEdgeMarks = extractExternalMarkBoxes(erdLinked.svg, true);
    const erdLabels = extractSceneLabelBoxes(erdLinked.svg);
    expect(erdEdgeMarks).toHaveLength(1);
    for (const mark of erdEdgeMarks) {
      for (const label of erdLabels) {
        expect(
          boxesIntersect(mark, label.box),
          `ERD external edge mark (${mark.x},${mark.y}) overlaps label ${label.occurrence}`,
        ).toBe(false);
      }
    }
    expect(erdLinked.scene.bounds).toEqual(erdBase.scene.bounds);
  });

  it("avoids globally colliding SVG <defs> IDs when the exact same linked document is rendered twice inline", () => {
    const input = archimateSceneInput();
    const links = { "entity:crm": { href: "#crm", title: "CRM" } };
    const first = renderLinkedSceneSvg(input as never, { title: "Arch", links });
    const second = renderLinkedSceneSvg(input as never, { title: "Arch", links });

    const firstIds = declaredSvgIds(first.svg);
    const secondIds = declaredSvgIds(second.svg);
    expect(firstIds.length).toBeGreaterThan(0);
    expect(secondIds.length).toBeGreaterThan(0);
    expect(new Set(firstIds).size).toBe(firstIds.length);
    expect(new Set(secondIds).size).toBe(secondIds.length);
    const firstSet = new Set(firstIds);
    const collisions = secondIds.filter((id) => firstSet.has(id));
    expect(collisions).toEqual([]);

    // Every internal url(#...) reference resolves to an ID declared within its own SVG instance.
    for (const [label, svg, ids] of [
      ["first", first.svg, firstSet],
      ["second", second.svg, new Set(secondIds)],
    ] as const) {
      for (const match of svg.matchAll(/url\(#([^)]+)\)/g)) {
        expect(ids.has(match[1]!), `${label} references undeclared #${match[1]}`).toBe(true);
      }
    }
  });

  it("links only independently selectable branches on a multi-destination comb (with external arrow on external branch), never assigning one URL to the shared trunk", () => {
    const doc: SemanticDocument = {
      ...createDocument({ documentId: documentRef("comb-links-sample"), profileRefs: [GENERIC2_PROFILE_ID] }),
      entities: {
        [entRef("entity:hub")]: { id: entRef("entity:hub"), profile: GENERIC2_PROFILE_ID, type: "node", attributes: { name: text("Hub") } },
        [entRef("entity:a")]: { id: entRef("entity:a"), profile: GENERIC2_PROFILE_ID, type: "node", attributes: { name: text("Cible A") } },
        [entRef("entity:b")]: { id: entRef("entity:b"), profile: GENERIC2_PROFILE_ID, type: "node", attributes: { name: text("Cible B") } },
        [entRef("entity:c")]: { id: entRef("entity:c"), profile: GENERIC2_PROFILE_ID, type: "node", attributes: { name: text("Cible C") } },
      },
      relations: {
        [relRef("relation:r1")]: {
          id: relRef("relation:r1"),
          profile: GENERIC2_PROFILE_ID,
          type: "link",
          endpoints: [{ role: "source", target: entRef("entity:hub") }, { role: "target", target: entRef("entity:a") }],
          attributes: {},
        },
        [relRef("relation:r2")]: {
          id: relRef("relation:r2"),
          profile: GENERIC2_PROFILE_ID,
          type: "link",
          endpoints: [{ role: "source", target: entRef("entity:hub") }, { role: "target", target: entRef("entity:b") }],
          attributes: {},
        },
        [relRef("relation:r3")]: {
          id: relRef("relation:r3"),
          profile: GENERIC2_PROFILE_ID,
          type: "link",
          endpoints: [{ role: "source", target: entRef("entity:hub") }, { role: "target", target: entRef("entity:c") }],
          attributes: {},
        },
      },
    };
    const input = {
      document: doc,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: {
        contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
        entities: {
          "occurrence:e.hub": { form: "card", text: { title: "Hub" } },
          "occurrence:e.a": { form: "card", text: { title: "Cible A" } },
          "occurrence:e.b": { form: "card", text: { title: "Cible B" } },
          "occurrence:e.c": { form: "card", text: { title: "Cible C" } },
        },
        legends: {},
        categoryTokens: [],
      },
      hints: {
        composition: {
          mode: "stage-columns",
          grids: {
            root: {
              stage_columns: ["c1", "c2", "c3"],
              transverse_bands: [
                { id: "b1", items: ["entity:hub"] },
                { id: "b2", items: ["entity:a", "entity:b", "entity:c"] },
              ],
              cells: {
                "entity:hub": { column: "c2" },
                "entity:a": { column: "c1" },
                "entity:b": { column: "c2" },
                "entity:c": { column: "c3" },
              },
            },
          },
          fanOut: "comb",
        },
      },
      measureLines: lineMeasurer,
      collapsed: [] as OccurrenceRef[],
      targetWidth: 1280,
    };
    const { svg, scene } = renderLinkedSceneSvg(input as never, {
      title: "Comb",
      links: {
        edges: {
          "relation:r1": { href: "#rel-1", title: "Vers A", external: false },
          "relation:r2": { href: "https://example.com/rel-2", title: "Vers B (externe)", external: true },
          "relation:r3": { href: "#rel-3", title: "Vers C", external: false },
        },
      },
    });
    assertNoNestedAnchors(svg);
    const combEdges = scene.edges.filter((edge) => edge.combCarrier !== undefined);
    expect(combEdges.length).toBe(3);
    // All 3 independent branches get their own anchor, while the shared visual trunk stays outside any anchor.
    expect(svg.match(/data-link-relation="/g)).toHaveLength(3);
    expect(svg.match(/class="diagram-external-mark"/g)).toHaveLength(1);
    const anchors = [...svg.matchAll(/<a [^>]*data-link-relation="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
    expect(anchors).toHaveLength(3);
    for (const [, relId, body] of anchors) {
      // Branch-only hit anchors do not wrap the full shared-trunk <path data-scene-edge=...>.
      expect(body).toContain('class="diagram-edge-hit"');
      expect(body).not.toContain("data-scene-edge=");
      if (relId === "relation:r2") expect(body).toContain('class="diagram-external-mark"');
      else expect(body).not.toContain('class="diagram-external-mark"');
    }
  });

  it("documents why uml@2 and bpmn@1 are not served by renderSceneSvg (layoutMeasured refuses both profiles)", () => {
    const umlDoc: SemanticDocument = {
      ...createDocument({ documentId: documentRef("uml2-probe"), profileRefs: [UML2_PROFILE_ID] }),
      entities: {
        [entRef("entity:cls")]: { id: entRef("entity:cls"), profile: UML2_PROFILE_ID, type: "class", attributes: { name: text("Order") } },
      },
    };
    const umlResult = layoutScene({
      document: umlDoc,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      measureLines: lineMeasurer,
      collapsed: [],
    });
    expect(umlResult.status).toBe("refused");
    if (umlResult.status === "refused") {
      expect(umlResult.refusals.some((r) => r.code === "entity-profile-unsupported")).toBe(true);
    }

    const bpmnDoc: SemanticDocument = {
      ...createDocument({ documentId: documentRef("bpmn1-probe"), profileRefs: ["bpmn@1"] }),
      entities: {
        [entRef("entity:t1")]: { id: entRef("entity:t1"), profile: "bpmn@1", type: "task", attributes: { name: text("Review") } },
      },
    };
    const bpmnResult = layoutScene({
      document: bpmnDoc,
      registry: allProfilesRegistry,
      bindings: shippedExecutorBindings,
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      measureLines: lineMeasurer,
      collapsed: [],
    });
    expect(bpmnResult.status).toBe("refused");
    if (bpmnResult.status === "refused") {
      expect(bpmnResult.refusals.some((r) => r.code === "entity-profile-unsupported")).toBe(true);
    }
  });
});
