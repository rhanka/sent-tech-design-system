import { describe, expect, it } from "vitest";
import {
  FOCUS_NARROW_TARGET_WIDTH,
  prepareDossierDiagram,
} from "../src/focus-diagrams/diagram-layout.js";
import {
  DossierDiagramError,
  LAYOUT_HINTS_EXTENSION_NAMESPACE,
  PRESENTATION_EXTENSION_NAMESPACE,
  readDossierScene,
} from "../src/focus-diagrams/diagram-source.js";
import { defaultCardMeasure, layoutCard } from "@sentropic/diagram-canvas/diagramCardModel";

function fnv1a64(content: string): string {
  const bytes = new TextEncoder().encode(content);
  let hash = 0xcbf2_9ce4_8422_2325n;
  const prime = 0x0000_0100_0000_01b3n;
  const mask = 0xffff_ffff_ffff_ffffn;
  for (const byte of bytes) hash = ((hash ^ BigInt(byte)) * prime) & mask;
  return `fnv1a64:${hash.toString(16).padStart(16, "0")}`;
}

function makeDocExt(namespace: string, payload: unknown) {
  const source = JSON.stringify(payload);
  return {
    namespace,
    schemaVersion: "2",
    scope: { kind: "document" },
    validation: "validated",
    contentHash: fnv1a64(source),
    source,
  };
}

const ZONE_TITLES = [
  "Analyse",
  "Partage et vue 360",
  "Incrément 2 · non daté",
  "MVP1 · T4 2027",
] as const;

const CARD_TITLES = [
  "Images de secours et planches",
  "Dépôt de démonstration",
  "Fichier 3D et manifeste",
  "Ontologie objet fabriqué",
] as const;

function buildGenericZonedScene(opts: {
  readonly anatomy?: "v1" | "v2";
  readonly cardTitles?: readonly string[];
  readonly cardFooter?: string;
  readonly zoneSubtitle?: string;
}) {
  const entities: Record<string, unknown> = {};
  const relations: Record<string, unknown> = {};
  const pres: Record<string, unknown> = {};
  const cardTitles = opts.cardTitles ?? CARD_TITLES;

  ZONE_TITLES.forEach((zoneTitle, i) => {
    const zId = `entity:z${i}`;
    entities[zId] = {
      id: zId,
      profile: "generic@2",
      type: "container",
      attributes: { name: { kind: "text", value: zoneTitle } },
    };
    pres[zId] = {
      form: "container",
      text: {
        kicker: "ÉTAPE",
        subtitle: opts.zoneSubtitle ?? "Sous-titre explicatif de la zone d'architecture",
      },
    };

    const cId = `entity:c${i}`;
    entities[cId] = {
      id: cId,
      profile: "generic@2",
      type: "node",
      attributes: { name: { kind: "text", value: cardTitles[i]! } },
    };
    pres[cId] = {
      form: "card",
      text: {
        kicker: "COMPOSANT",
        body: "Rôle court",
        ...(opts.cardFooter === undefined ? {} : { footer: opts.cardFooter }),
      },
    };

    relations[`relation:r${i}`] = {
      id: `relation:r${i}`,
      profile: "generic@2",
      type: "contains",
      endpoints: [
        { role: "parent", target: zId },
        { role: "child", target: cId },
      ],
      attributes: {},
    };
  });

  return {
    documentId: "document:focus-overflow-fp-generic",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["generic@2"],
    typeDefinitions: {},
    ports: {},
    resources: {},
    extensions: [
      makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, {
        ...(opts.anatomy === undefined ? {} : { anatomy: opts.anatomy }),
        entities: pres,
      }),
    ],
    entities,
    relations,
  };
}

function buildGenericFlatScene(opts: {
  readonly anatomy: "v1" | "v2";
  readonly cardTitles?: readonly string[];
  readonly footer?: string;
}) {
  const entities: Record<string, unknown> = {};
  const pres: Record<string, unknown> = {};
  const titles = opts.cardTitles ?? CARD_TITLES;
  titles.forEach((title, i) => {
    const id = `entity:c${i}`;
    entities[id] = {
      id,
      profile: "generic@2",
      type: "node",
      attributes: { name: { kind: "text", value: title } },
    };
    pres[id] = {
      form: "card",
      text: {
        kicker: "COMPOSANT",
        body: "Rôle court",
        ...(opts.footer === undefined ? {} : { footer: opts.footer }),
      },
    };
  });
  return {
    documentId: "document:focus-overflow-fp-flat",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["generic@2"],
    typeDefinitions: {},
    ports: {},
    resources: {},
    extensions: [
      makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, { anatomy: opts.anatomy, entities: pres }),
    ],
    entities,
    relations: {},
  };
}

function buildArchimateScene(cardTitles: readonly string[] = CARD_TITLES) {
  const entities: Record<string, unknown> = {};
  const relations: Record<string, unknown> = {};
  const pres: Record<string, unknown> = {};
  const specs: readonly (readonly [string, string | undefined])[] = [
    ["plateau", "implementation"],
    ["grouping", undefined],
    ["grouping", undefined],
    ["grouping", undefined],
  ];

  ZONE_TITLES.forEach((zoneTitle, i) => {
    const [type, layer] = specs[i]!;
    const zId = `entity:z${i}`;
    entities[zId] = {
      id: zId,
      profile: "archimate@2",
      type,
      attributes: {
        name: { kind: "text", value: zoneTitle },
        aspect: { kind: "enum", value: "composite" },
        ...(layer === undefined ? {} : { layer: { kind: "enum", value: layer } }),
      },
    };
    pres[zId] = {
      text: { kicker: type, title: zoneTitle },
      ...(i === 0 ? { foldSide: "left" } : {}),
    };

    const cId = `entity:c${i}`;
    entities[cId] = {
      id: cId,
      profile: "archimate@2",
      type: "artifact",
      attributes: {
        name: { kind: "text", value: cardTitles[i]! },
        layer: { kind: "enum", value: "technology" },
        aspect: { kind: "enum", value: "passive" },
      },
    };
    pres[cId] = { text: { kicker: "Artéfact", title: cardTitles[i]! } };

    relations[`relation:r${i}`] = {
      id: `relation:r${i}`,
      profile: "archimate@2",
      type: "composition",
      endpoints: [
        { role: "source", target: zId },
        { role: "target", target: cId },
      ],
      attributes: {},
    };
  });

  return {
    documentId: "document:focus-overflow-fp-archimate",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["archimate@2"],
    typeDefinitions: {},
    ports: {},
    resources: {},
    extensions: [
      makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, { anatomy: "v2", align: "center", entities: pres }),
      makeDocExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, {
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: {
          root: {
            stage_columns: ["c0", "c1", "c2", "c3"],
            transverse_bands: [{ id: "b0", items: ["entity:z0", "entity:z1", "entity:z2", "entity:z3"] }],
            cells: {
              "entity:z0": { column: "c0" },
              "entity:z1": { column: "c1" },
              "entity:z2": { column: "c2" },
              "entity:z3": { column: "c3" },
            },
          },
        },
      }),
    ],
    entities,
    relations,
  };
}

function isTruncated(diagnostic: unknown): boolean {
  const entry = diagnostic as { reason?: string; details?: { reason?: string } };
  return entry.reason === "truncated" || entry.details?.reason === "truncated";
}

function isFallbackV1(diagnostic: unknown): boolean {
  const entry = diagnostic as { reason?: string; details?: { reason?: string } };
  return entry.reason === "fallback-v1" || entry.details?.reason === "fallback-v1";
}

function isTitlePriority(diagnostic: unknown): boolean {
  const entry = diagnostic as { reason?: string; details?: { reason?: string } };
  return entry.reason === "title-priority" || entry.details?.reason === "title-priority";
}

/** The data-archimate-tab attribute of one painted zone fragment. */
function attrOfTab(zoneSvg: string): string | undefined {
  return /data-archimate-tab="([^"]*)"/.exec(zoneSvg)?.[1];
}

describe("Focus card/zone overflow false positives on short French titles", () => {
  it("accepts generic@2 zoned architecture with short French zone and card titles when v2 falls back cleanly to v1", () => {
    const scene = readDossierScene("fr-zoned-v2", buildGenericZonedScene({}));
    const wide = prepareDossierDiagram("fr-zoned-v2", "Architecture synthétique", scene);
    const narrow = prepareDossierDiagram("fr-zoned-v2", "Architecture synthétique", scene, {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });

    for (const variant of [wide, narrow]) {
      expect(variant.expanded.svg).not.toContain("data-card-overflow");
      expect(variant.expanded.svg).not.toContain("data-zone-overflow");
      expect(variant.folded.svg).not.toContain("data-card-overflow");
      expect(variant.folded.svg).not.toContain("data-zone-overflow");
    }

    const allWideDiagnostics = [...wide.expanded.diagnostics, ...wide.folded.diagnostics];
    expect(allWideDiagnostics.some(isFallbackV1)).toBe(true);
    expect(allWideDiagnostics.some(isTruncated)).toBe(false);
  });

  it("accepts generic@2 flat v2 cards with the reported French titles without false refusal", () => {
    const scene = readDossierScene("fr-flat-v2", buildGenericFlatScene({ anatomy: "v2" }));
    const wide = prepareDossierDiagram("fr-flat-v2", "Cartes synthétiques", scene);
    const narrow = prepareDossierDiagram("fr-flat-v2", "Cartes synthétiques", scene, {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });

    expect(wide.expanded.svg).not.toContain("data-card-overflow");
    expect(narrow.expanded.svg).not.toContain("data-card-overflow");
    expect(wide.expanded.diagnostics.some(isFallbackV1)).toBe(true);
    expect(wide.expanded.diagnostics.some(isTruncated)).toBe(false);
  });

  it("accepts archimate@2 zoned architecture with the reported French zone and card titles", () => {
    const scene = readDossierScene("fr-archimate", buildArchimateScene());
    const wide = prepareDossierDiagram("fr-archimate", "ArchiMate synthétique", scene);
    const narrow = prepareDossierDiagram("fr-archimate", "ArchiMate synthétique", scene, {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });

    expect(wide.expanded.diagnostics).toEqual([]);
    expect(wide.folded.diagnostics).toEqual([]);
    expect(wide.expanded.svg).not.toContain("data-card-overflow");
    expect(wide.expanded.svg).not.toContain("data-zone-overflow");
    expect(narrow.expanded.svg).not.toContain("data-card-overflow");
    expect(narrow.expanded.svg).not.toContain("data-zone-overflow");
  });

  it("still refuses a generic@2 v2 card whose title truly overflows even after v1 fallback", () => {
    const tooLong = "Architecture distribuée de supervision industrielle multi-sites pour la consolidation temps réel des journaux et des métriques critiques de production";
    const scene = readDossierScene(
      "fr-too-long-v2",
      buildGenericFlatScene({ anatomy: "v2", cardTitles: [tooLong] }),
    );
    expect(() => prepareDossierDiagram("fr-too-long-v2", "Trop long", scene)).toThrow(DossierDiagramError);
    try {
      prepareDossierDiagram("fr-too-long-v2", "Trop long", scene);
    } catch (error) {
      expect(error).toBeInstanceOf(DossierDiagramError);
      const refused = error as DossierDiagramError;
      expect(refused.code).toBe("diagram-layout-refused");
      expect(refused.message).toMatch(/card-overflow/);
      expect(refused.diagnostics?.some((d) => (d as { code?: string }).code === "card-overflow" && isTruncated(d))).toBe(true);
    }
  });

  it("accepts the reported French titles on a generic@2 v1 card with kicker + body + footer: the title takes 2 lines and the body yields (title priority)", () => {
    const titles = ["Vingt-neuf maquettes", "Quatre vues absentes", "Dépôt de démonstration"] as const;
    for (const title of titles) {
      const scene = readDossierScene(
        `fr-v1-footer-${title}`,
        buildGenericFlatScene({ anatomy: "v1", cardTitles: [title], footer: "source" }),
      );
      const wide = prepareDossierDiagram(`fr-v1-footer-${title}`, "Pied présent", scene);
      const narrow = prepareDossierDiagram(`fr-v1-footer-${title}`, "Pied présent", scene, {
        targetWidth: FOCUS_NARROW_TARGET_WIDTH,
      });

      // Wide: the frozen 460 × 200 box keeps the title on 2 complete lines;
      // the body yields its line (reason "title-priority", full text kept in
      // title/aria) and nothing is painted as an overflow.
      expect(wide.expanded.svg).not.toContain("data-card-overflow");
      expect(wide.expanded.svg).not.toContain("data-zone-overflow");
      const wideDiagnostics = [...wide.expanded.diagnostics, ...wide.folded.diagnostics];
      expect(wideDiagnostics.some(isTruncated)).toBe(false);
      expect(wideDiagnostics.some(isTitlePriority)).toBe(true);
      expect(wide.expanded.svg).toContain("Rôle court");

      const components = (wide.expanded as unknown as { components?: ReadonlyMap<string, { box: { width: number; height: number }; title?: readonly { text: string }[] }> }).components;
      const card = components?.values().next().value;
      expect(card?.box).toEqual({ width: 460, height: 200 });
      expect(card?.title?.map((line) => line.text).join(" ")).toBe(title);
      expect(card?.title?.length).toBe(2);

      // Narrow: the complete-text phone variant keeps every slot whole; it
      // never truncates and paints no overflow marker either.
      expect(narrow.expanded.svg).not.toContain("data-card-overflow");
      const narrowDiagnostics = [...narrow.expanded.diagnostics, ...narrow.folded.diagnostics];
      expect(narrowDiagnostics.some(isTruncated)).toBe(false);
      expect(narrow.expanded.svg).toContain("Rôle court");
    }
  });

  it("still refuses a generic@2 v1 card with kicker + body + footer whose title cannot fit even with the body and kicker reduced to zero lines", () => {
    const tooLong = "Architecture distribuée de supervision industrielle multi-sites pour la consolidation temps réel des journaux et des métriques critiques de production";
    const scene = readDossierScene(
      "fr-v1-footer-too-long",
      buildGenericFlatScene({ anatomy: "v1", cardTitles: [tooLong], footer: "source" }),
    );
    expect(() => prepareDossierDiagram("fr-v1-footer-too-long", "Pied présent, titre trop long", scene)).toThrow(DossierDiagramError);
    try {
      prepareDossierDiagram("fr-v1-footer-too-long", "Pied présent, titre trop long", scene);
    } catch (error) {
      expect(error).toBeInstanceOf(DossierDiagramError);
      const refused = error as DossierDiagramError;
      expect(refused.code).toBe("diagram-layout-refused");
      expect(refused.message).toMatch(/card-overflow/);
      // The refusal comes from the title itself, not from a yielded slot.
      expect(refused.diagnostics?.some((d) => (d as { code?: string; slot?: string }).code === "card-overflow"
        && (d as { slot?: string }).slot === "title" && isTruncated(d))).toBe(true);
    }
  });

  it("still refuses an archimate@2 card whose title truly overflows", () => {
    const tooLong = "Enregistrement des sinistres de la région nord pour l'ensemble des agences et des partenaires courtiers du réseau européen";
    const scene = readDossierScene(
      "fr-archimate-too-long",
      buildArchimateScene([tooLong, CARD_TITLES[1], CARD_TITLES[2], CARD_TITLES[3]]),
    );
    expect(() => prepareDossierDiagram("fr-archimate-too-long", "ArchiMate trop long", scene)).toThrow(/card-overflow/);
  });

  it("keeps the frozen behaviour for direct layoutCard calls without the opt-in pin (owner decision « Garder l'avant »)", () => {
    // The title-priority cascade is opt-in: a host that does not set
    // `titlePriority` gets the base 7cd6fd5c4 behaviour byte-for-byte — the
    // title truncates first, no slot ever reports "title-priority".
    const props = {
      entityId: "entity:direct",
      kicker: "COMPOSANT",
      title: "Dépôt de démonstration",
      body: ["Rôle court"],
      footer: "source",
    } as const;
    const withoutPin = layoutCard({ ...props }, defaultCardMeasure);
    const withPinOff = layoutCard({ ...props, titlePriority: false }, defaultCardMeasure);
    const withPinOn = layoutCard({ ...props, titlePriority: true }, defaultCardMeasure);

    // Default off and explicit false are byte-identical to each other.
    expect(withPinOff).toEqual(withoutPin);
    // Neither emits a title-priority diagnostic…
    for (const layout of [withoutPin, withPinOff]) {
      expect(layout.diagnostics.some((d) => d.reason === "title-priority")).toBe(false);
    }
    // …and the title truncates exactly like on base (reason "truncated").
    expect(withoutPin.diagnostics.some((d) => d.code === "card-overflow" && d.slot === "title" && d.reason === "truncated")).toBe(true);
    // The opt-in pin is what rescues the title: 2 complete lines, body yielded.
    expect(withPinOn.diagnostics.some((d) => d.reason === "title-priority")).toBe(true);
    expect(withPinOn.diagnostics.some((d) => d.slot === "title" && d.reason === "truncated")).toBe(false);
    expect(withPinOn.title.map((line) => line.text).join(" ")).toBe("Dépôt de démonstration");
  });

  it("fits a two-line archimate@2 grouping zone title inside its header tab at 412 and 1440 (Part C)", () => {
    // A grouping zone whose title wraps to two lines paints its tab at the 26 bold font line
    // height (28): baselines 41/69 in a 76 tab. The tab intentionally exceeds the 72 zone
    // padding, so the scene engine grows the header floor past the tab and the contained
    // child shifts down by the same amount the tab grew. One-line zones keep their 54 tab.
    const entities: Record<string, unknown> = {
      "entity:z1": { id: "entity:z1", profile: "archimate@2", type: "grouping",
        attributes: { name: { kind: "text", value: "Domaine" }, aspect: { kind: "enum", value: "composite" } } },
      "entity:z2": { id: "entity:z2", profile: "archimate@2", type: "grouping",
        attributes: { name: { kind: "text", value: "Modèle et concepts" }, aspect: { kind: "enum", value: "composite" } } },
      "entity:c1": { id: "entity:c1", profile: "archimate@2", type: "application-component",
        attributes: { name: { kind: "text", value: "Composant A" }, layer: { kind: "enum", value: "application" }, aspect: { kind: "enum", value: "active" } } },
      "entity:c2": { id: "entity:c2", profile: "archimate@2", type: "application-component",
        attributes: { name: { kind: "text", value: "Composant B" }, layer: { kind: "enum", value: "application" }, aspect: { kind: "enum", value: "active" } } },
    };
    const relations: Record<string, unknown> = {
      "relation:k1": { id: "relation:k1", profile: "archimate@2", type: "groupingContainment",
        endpoints: [{ role: "parent", target: "entity:z1" }, { role: "child", target: "entity:c1" }], attributes: {} },
      "relation:k2": { id: "relation:k2", profile: "archimate@2", type: "groupingContainment",
        endpoints: [{ role: "parent", target: "entity:z2" }, { role: "child", target: "entity:c2" }], attributes: {} },
    };
    const pres: Record<string, unknown> = {
      "entity:z1": { form: "container", anatomy: "v2", text: { kicker: "GROUPING", title: "Domaine" } },
      "entity:z2": { form: "container", anatomy: "v2", text: { kicker: "GROUPING", title: "Modèle et concepts" } },
      "entity:c1": { form: "card", anatomy: "v2", text: { kicker: "APPLICATION COMPONENT", title: "Composant A" } },
      "entity:c2": { form: "card", anatomy: "v2", text: { kicker: "APPLICATION COMPONENT", title: "Composant B" } },
    };
    const scene = readDossierScene("fr-archimate-tab", {
      documentId: "document:fr-archimate-tab",
      schemaVersion: { major: 1, minor: 1 }, revision: 0,
      profileRefs: ["archimate@2"], typeDefinitions: {}, ports: {}, resources: {},
      extensions: [makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, { anatomy: "v2", entities: pres })],
      entities, relations,
    });

    for (const targetWidth of [undefined, FOCUS_NARROW_TARGET_WIDTH] as const) {
      const variant = prepareDossierDiagram("fr-archimate-tab", "Onglet de zone", scene,
        targetWidth === undefined ? {} : { targetWidth });
      const svg = variant.expanded.svg;
      const tag = targetWidth === undefined ? "1440" : "412";

      // Occurrence origins: the child of the two-line zone sits below its tab.
      const originOf = (id: string) => {
        const m = new RegExp(`data-scene-occurrence="occurrence:e\\.${id}" transform="translate\\(([-\\d.]+) ([-\\d.]+)\\)"`).exec(svg);
        return m === null ? undefined : { x: Number(m[1]), y: Number(m[2]) };
      };
      const z1 = originOf("z1"), z2 = originOf("z2"), c1 = originOf("c1"), c2 = originOf("c2");
      expect(z1, tag).toBeDefined();
      expect(z2, tag).toBeDefined();
      expect(c1, tag).toBeDefined();
      expect(c2, tag).toBeDefined();

      // Per-zone tab attribute and title baselines, in document order.
      const zones = [...svg.matchAll(/<g class="st-diagramArchimateCard st-diagramArchimateZone"[\s\S]*?(?=<g data-scene-occurrence|$)/g)].map((m) => m[0]);
      const zoneOf = (title: string) => zones.find((z) => z.includes(`>${title}<`))!;
      const oneLine = zoneOf("Domaine");
      const twoLine = zoneOf("concepts");

      // One-line zone: unchanged 54 tab, single baseline 45.
      expect(attrOfTab(oneLine), tag).toMatch(/x54$/);
      const oneLineYs = [...oneLine.matchAll(/data-archimate-role="title"[^>]*y="([\d.]+)"/g)].map((m) => Number(m[1]));
      expect(oneLineYs, tag).toEqual([45]);

      // Two-line zone: 76 tab, baselines 41/69 (pitch 28 = the font line height).
      const tab = attrOfTab(twoLine)!;
      const [tabWidth, tabHeight] = tab.split("x").map(Number);
      expect(tabHeight, tag).toBe(76);
      const twoLineYs = [...twoLine.matchAll(/data-archimate-role="title"[^>]*y="([\d.]+)"/g)].map((m) => Number(m[1]));
      expect(twoLineYs, tag).toEqual([41, 69]);
      // The bbox bottom of line 2 lies above the tab's bottom border: the tab reserves
      // 76 − 69 = 7 px below the last baseline, more than the Chromium-measured Inter
      // em-box descent at 26 px bold (6.0–6.25 px).
      expect(tabHeight - twoLineYs.at(-1)!, tag).toBeGreaterThanOrEqual(7);

      // The contained child clears the tab: its offset inside the zone is at least the
      // tab height (the header floor grew past the tab by the tab's bottom gap).
      expect(c2!.y - z2!.y, tag).toBeGreaterThanOrEqual(tabHeight);
      expect(c2!.x - z2!.x, tag).toBe(24);
      // The one-line zone's child keeps the historical 72 offset (floor unchanged).
      expect(c1!.y - z1!.y, tag).toBe(72);
      // Zone widths and cards are unchanged by the tab growth.
      expect(tabWidth, tag).toBeLessThanOrEqual(Number(/<rect width="([\d.]+)" height="[\d.]+" fill="var\(--st-component-diagramArchimate-groupingFill/.exec(twoLine)?.[1] ?? 0));
    }
  });
});
