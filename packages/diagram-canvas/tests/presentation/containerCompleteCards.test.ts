/**
 * Owner 02/12 — complete wrapper boxes, canvas half (DS-DEFECTS D1/D2).
 *
 * A wrapper (container/zone) box is complete like a component card, in BOTH
 * states: a kicker, the FULL title and a description. Nothing is shortened
 * with `…`: the title wraps (two lines on the folded card up to the
 * complete-box ceiling), the description wraps across the real frame width,
 * and the measured header height feeds the layout so the frame reserves
 * every line it paints. The folded card keeps its « + » toggle.
 *
 * This suite pins:
 *  - D1: the container description is read from `text.body` / `text.detail`
 *    (and from the generic@2 `description` attribute when the presentation
 *    leaves it unset), painted unfolded and folded;
 *  - D2: no ellipsis on titles up to 80 characters nor on long
 *    descriptions, description measured at the frame width, header band
 *    reserving every line it paints (H2.6 (d): a header wider than the
 *    content wraps, it no longer widens the container);
 *  - the measured header height (`measureSceneBox`) matching the painted band;
 *  - the static renderers (`renderZoneSvg`, `renderSceneSvg`);
 *  - component cards untouched (frozen box and allocations);
 *  - the depth alternation over three nesting levels.
 */
import { describe, expect, it } from "vitest";
import {
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  entityRef,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  occurrenceRef,
  relationRef,
  shippedExecutorBindings,
} from "@sentropic/diagram-core";
import {
  CARD_GEOMETRY,
  COMPLETE_CARD_GEOMETRY,
  cardLineMeasurer,
  defaultCardMeasure,
  layoutCard,
  layoutZone,
  lineBoxHeight,
  projectZoneProps,
  zoneDepthSurface,
  ZONE_GEOMETRY,
  type DiagramZoneProps,
} from "../../src/presentation/diagramCardModel.js";
import { measureSceneBox } from "../../src/layout/sceneMeasure.js";
import { renderZoneSvg } from "../../src/presentation/renderZoneSvg.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import {
  layoutScene,
  resolveScene,
  type SceneDocument,
  type ScenePresentation,
} from "../../src/presentation/diagramSceneModel.js";

/** The owner's ceiling for a title that must never be shortened. */
const OWNER_TITLE_CEILING = 80;

/** Exactly 80 characters: the longest title the owner requires unshortened. */
const ZONE_80 = "Service de la donnée et des référentiels métiers du groupe unifié consolidés est";

/** A description far longer than one line, to prove it is never cut. */
const LONG_DESCRIPTION =
  "Façades HTTP, SSE et MCP exposées aux clients, avec la fédération des cluster mesh, la traçabilité de chaque paquet publié et les hôtes sans paquet.";

const textOf = (lines: readonly { readonly text: string }[] | undefined): string =>
  (lines ?? []).map((line) => line.text).join(" ");

const baseZone = (overrides: Partial<DiagramZoneProps> = {}): DiagramZoneProps => ({
  entityId: "occurrence:e.repo",
  kicker: "repository",
  title: ZONE_80,
  description: "Dépôts, services et paquets publiés.",
  collapsed: false,
  width: 980,
  height: 460,
  ...overrides,
});

describe("container complete cards — D1 description slot", () => {
  it("reads the container description from text.body, then text.detail", () => {
    const projected = projectZoneProps(
      { form: "container", text: { title: ZONE_80, kicker: "repository", body: "Une ligne.", detail: "Un détail." } },
      { entityId: "occurrence:e.repo", collapsed: false },
    );
    expect(projected.kind).toBe("zone");
    if (projected.kind !== "zone") return;
    expect(projected.props.description).toBe("Une ligne.\nUn détail.");
    expect(projected.props.kicker).toBe("repository");
  });

  it("projects no description when body and detail are empty", () => {
    const projected = projectZoneProps(
      { form: "container", text: { title: "Titre", body: "  " } },
      { entityId: "occurrence:e.repo", collapsed: false },
    );
    if (projected.kind !== "zone") throw new Error("zone expected");
    expect(projected.props.description).toBeUndefined();
  });

  it("carries the description slot on the unfolded frame", () => {
    const layout = layoutZone(baseZone(), defaultCardMeasure);
    expect(layout.collapsed).toBe(false);
    expect(textOf(layout.header?.description)).toBe("Dépôts, services et paquets publiés.");
  });

  it("carries kicker, full title and description on the folded card, with its toggle", () => {
    const layout = layoutZone(baseZone({ collapsed: true, toggleLabel: "Déplier" }), defaultCardMeasure);
    expect(layout.collapsed).toBe(true);
    expect(layout.card?.kicker.map((line) => line.text)).toEqual(["repository"]);
    expect(textOf(layout.card?.title)).toBe(ZONE_80);
    expect(textOf(layout.card?.body)).toBe("Dépôts, services et paquets publiés.");
    expect(layout.card?.toggleBox).toBeDefined();
  });

  it("keeps the subtitle and adds the description under it, in both states", () => {
    const props = baseZone({ subtitle: "Sous-titre.", toggleLabel: "Basculer" });
    const unfolded = layoutZone(props, defaultCardMeasure);
    expect(textOf(unfolded.header?.subtitle)).toBe("Sous-titre.");
    expect(textOf(unfolded.header?.description)).toBe("Dépôts, services et paquets publiés.");
    expect(unfolded.header!.description[0]!.baseline).toBeGreaterThan(unfolded.header!.subtitle.at(-1)!.baseline);
    const folded = layoutZone({ ...props, collapsed: true }, defaultCardMeasure);
    expect(folded.card?.body.map((line) => line.text)).toEqual(["Sous-titre.", "Dépôts, services et paquets publiés."]);
  });
});

describe("container complete cards — D2 nothing is shortened", () => {
  it("exposes a title that is exactly the owner ceiling long", () => {
    expect(ZONE_80).toHaveLength(OWNER_TITLE_CEILING);
  });

  it.each([false, true])("never shortens a title up to 80 characters (collapsed: %s)", (collapsed) => {
    for (const title of [
      "Service des référentiels métier du groupe",
      "Plateforme de données et services partagés du groupe",
      ZONE_80,
    ]) {
      for (const width of [460, 640, 980]) {
        const layout = layoutZone(baseZone({ title, collapsed, width, toggleLabel: "Basculer" }), defaultCardMeasure);
        const lines = collapsed ? layout.card?.title : layout.header?.title;
        expect(lines?.length ?? 0).toBeGreaterThan(0);
        for (const line of lines ?? []) expect(line.text).not.toContain("…");
        expect(textOf(lines)).toBe(title);
        expect(layout.diagnostics.filter((diagnostic) => diagnostic.reason === "truncated")).toEqual([]);
      }
    }
  });

  it("wraps the 80-character title on two lines on the folded card, within the ceiling", () => {
    const layout = layoutZone(baseZone({ collapsed: true, toggleLabel: "Déplier" }), defaultCardMeasure);
    expect(layout.card?.title.length).toBe(COMPLETE_CARD_GEOMETRY.titleLines);
    expect(layout.box.width).toBeGreaterThan(CARD_GEOMETRY.width);
    expect(layout.box.width).toBeLessThanOrEqual(COMPLETE_CARD_GEOMETRY.maxWidth);
  });

  it("keeps a short folded container on the frozen card box", () => {
    const layout = layoutZone(
      baseZone({ title: "API serveur", kicker: "block", description: "Façades HTTP.", collapsed: true, toggleLabel: "Déplier" }),
      defaultCardMeasure,
    );
    expect(layout.box.width).toBe(CARD_GEOMETRY.width);
    expect(layout.box.height).toBe(CARD_GEOMETRY.height);
  });

  it("keeps a folded two-line subtitle inside the full card outline", () => {
    const subtitle = "API, workflows, catalogues, stockage et sécurité";
    const layout = layoutZone({
      entityId: "occurrence:socle", kicker: "SENTROPIC", title: "Sentropic · Socle",
      width: 460, height: 200, subtitle, collapsed: true, toggleLabel: "Déplier",
    }, defaultCardMeasure);
    expect(textOf(layout.card?.body)).toBe(subtitle);
    expect(layout.card!.bodyBottom).toBeLessThan(200 - CARD_GEOMETRY.borderWidth);
    expect([layout.box.width, layout.box.height]).toEqual([460, 200]);
  });

  it("never shortens a long description: unfolded it wraps across the real frame width", () => {
    for (const width of [460, 900, 1177]) {
      const layout = layoutZone(baseZone({ description: LONG_DESCRIPTION, width }), defaultCardMeasure);
      const header = layout.header!;
      expect(textOf(header.description)).toBe(LONG_DESCRIPTION);
      for (const line of header.description) expect(line.text).not.toContain("…");
      // Measured across the frame (width − 26), not the frozen 460 − 26 cap.
      expect(header.descriptionWidth).toBe(width - ZONE_GEOMETRY.ruleInsetStart - ZONE_GEOMETRY.ruleInsetEnd);
      // The header rule sits under the last description line.
      expect(header.ruleY).toBeGreaterThan(header.description.at(-1)!.baseline);
    }
    const narrow = layoutZone(baseZone({ description: LONG_DESCRIPTION, width: 460 }), defaultCardMeasure);
    const wide = layoutZone(baseZone({ description: LONG_DESCRIPTION, width: 1177 }), defaultCardMeasure);
    expect(wide.header!.description.length).toBeLessThan(narrow.header!.description.length);
  });

  it("never shortens a long description on the folded card: the box grows instead", () => {
    const layout = layoutZone(
      baseZone({ description: LONG_DESCRIPTION, collapsed: true, toggleLabel: "Déplier" }),
      defaultCardMeasure,
    );
    expect(textOf(layout.card?.body)).toBe(LONG_DESCRIPTION);
    for (const line of layout.card?.body ?? []) expect(line.text).not.toContain("…");
    const lastBodyBottom = layout.card!.bodyBottom;
    expect(lastBodyBottom).toBeLessThanOrEqual(layout.box.height);
    expect(layout.box.height).toBeGreaterThan(CARD_GEOMETRY.height);
  });

  it("does not take a title line away when a description is present", () => {
    const title = "h2a · Organisation IA responsable";
    const props = baseZone({ title, width: 640, toggleLabel: "Basculer" });
    const { description: _description, ...withoutDescription } = props;
    const without = layoutZone(withoutDescription, defaultCardMeasure);
    const withDescription = layoutZone({ ...props, description: LONG_DESCRIPTION }, defaultCardMeasure);
    expect(textOf(withDescription.header?.title)).toBe(title);
    expect(withDescription.header?.title.map((line) => line.text)).toEqual(without.header?.title.map((line) => line.text));
  });

  it("reserves the whole header band, description included, in the frame height", () => {
    const frame = { autoSize: true, height: 120 };
    const { description: _description, ...withoutDescription } = baseZone(frame);
    const without = layoutZone(withoutDescription, defaultCardMeasure);
    const withDescription = layoutZone(baseZone({ description: LONG_DESCRIPTION, width: 460, ...frame }), defaultCardMeasure);
    const lineBox = lineBoxHeight(withDescription.header!.description[0]!.size);
    expect(withDescription.box.height - without.box.height).toBeGreaterThanOrEqual(
      withDescription.header!.description.length * lineBox,
    );
  });

  it("leaves component cards on their frozen box and allocations", () => {
    const card = layoutCard(
      { entityId: "occurrence:e.leaf", kicker: "library", title: ZONE_80, body: [LONG_DESCRIPTION] },
      defaultCardMeasure,
    );
    expect(card.box).toEqual({ width: CARD_GEOMETRY.width, height: CARD_GEOMETRY.height });
    expect(card.title.length).toBeLessThanOrEqual(CARD_GEOMETRY.allocatedLines.title);
  });
});

describe("container complete cards — measured header", () => {
  it("uses the available frame width for legacy subtitle descriptions", () => {
    const description = "Services communs, contrôle des publications et fédération des accès aux référentiels.";
    const { description: _description, ...props } = baseZone({ width: 1400, subtitle: description });
    const layout = layoutZone(props, defaultCardMeasure);
    expect(layout.header?.subtitle.map((line) => line.text)).toEqual([description]);
  });

  it("widens the folded card so an ordinary description stays on one line", () => {
    const description = "Façades HTTP, SSE et MCP, fédération des services et publication des paquets.";
    const layout = layoutZone(baseZone({ collapsed: true, description }), defaultCardMeasure);
    expect(layout.card?.body.map((line) => line.text)).toEqual([description]);
  });

  it("uses two folded title lines for a wide 80-character identifier", () => {
    const title = "W".repeat(80);
    const layout = layoutZone(baseZone({ title, collapsed: true, toggleLabel: "Déplier" }), defaultCardMeasure);
    expect(layout.card?.title).toHaveLength(2);
    expect(layout.card?.title.map((line) => line.text).join("")).toBe(title);
  });

  it("measures the header band at kicker + wrapped title + description + rule gap", () => {
    const presentation = {
      form: "container" as const,
      text: { title: ZONE_80, kicker: "repository", body: LONG_DESCRIPTION },
    };
    const measured = measureSceneBox(presentation, occurrenceRef("e.repo"), 980, false, cardLineMeasurer(defaultCardMeasure));
    const layout = layoutZone(
      { entityId: "occurrence:e.repo", kicker: "repository", title: ZONE_80, description: LONG_DESCRIPTION, collapsed: false, width: 980, toggleLabel: "toggle" },
      defaultCardMeasure,
    );
    expect(measured.header.title.lines).toEqual(layout.header!.title.map((line) => line.text));
    expect(measured.header.kicker?.lines).toEqual(layout.header!.kicker.map((line) => line.text));
    expect(measured.header.description?.lines).toEqual(layout.header!.description.map((line) => line.text));
    // The measured band is exactly the painted band: header top → rule.
    const headerTop = ZONE_GEOMETRY.headerInset;
    expect(measured.header.height).toBeCloseTo(layout.header!.ruleY - headerTop, 6);
  });

  it("grows the measured header by one description line box and its gap", () => {
    const measure = cardLineMeasurer(defaultCardMeasure);
    const plain = measureSceneBox({ form: "container", text: { title: "Titre" } }, occurrenceRef("e.a"), 460, false, measure);
    const withDescription = measureSceneBox(
      { form: "container", text: { title: "Titre", body: "Une description." } },
      occurrenceRef("e.a"),
      460,
      false,
      measure,
    );
    expect(withDescription.header.height - plain.header.height).toBeCloseTo(
      lineBoxHeight(CARD_GEOMETRY.body.size) + ZONE_GEOMETRY.subtitleGap,
      6,
    );
  });

  it("sizes the folded container from the complete card box", () => {
    const measured = measureSceneBox(
      { form: "container", text: { title: ZONE_80, kicker: "repository", body: "Dépôts et paquets." } },
      occurrenceRef("e.repo"),
      undefined,
      true,
      cardLineMeasurer(defaultCardMeasure),
    );
    expect(measured.width).toBeGreaterThan(CARD_GEOMETRY.width);
    expect(measured.width).toBeLessThanOrEqual(COMPLETE_CARD_GEOMETRY.maxWidth);
  });
});

describe("container complete cards — svg", () => {
  const props = baseZone({ toggleLabel: "Déplier" });
  const read = (svg: string, className: string) =>
    [...svg.matchAll(new RegExp(`class="${className}"[^>]*>([^<]*)<`, "g"))].map((match) => match[1]!);

  it("paints kicker, full title and description in the unfolded frame", () => {
    const rendered = renderZoneSvg({ ...props, description: LONG_DESCRIPTION }, { measure: defaultCardMeasure });
    if (rendered.kind !== "rendered") throw new Error("Expected a rendered zone");
    const svg = rendered.svg;
    expect(svg).toContain('class="st-diagramZone-kicker"');
    expect(read(svg, "st-diagramZone-title").join(" ")).toBe(ZONE_80);
    expect(read(svg, "st-diagramZone-description").join(" ")).toBe(LONG_DESCRIPTION);
    expect(svg).not.toContain("…");
  });

  it("paints kicker, full title and description on the folded card, keeping the plus", () => {
    const rendered = renderZoneSvg({ ...props, collapsed: true }, { measure: defaultCardMeasure });
    if (rendered.kind !== "rendered") throw new Error("Expected a rendered zone");
    expect(rendered.svg).toContain('class="st-diagramCard-kicker"');
    expect(read(rendered.svg, "st-diagramCard-title").join(" ")).toBe(ZONE_80);
    expect(rendered.svg).toContain("Dépôts, services et paquets publiés.");
    expect(rendered.svg).toContain("st-diagramCard-toggle");
    expect(rendered.svg).not.toContain("…");
  });
});

/** One three-level scene: repository > block > library, read at a glance. */
function threeLevelScene(options: { readonly domainOnly?: boolean } = {}): {
  document: SceneDocument;
  presentation: ScenePresentation;
} {
  const container = (id: string, name: string, kicker: string, description: string) => ({
    id: entityRef(id),
    profile: "generic@2" as const,
    type: "container",
    attributes: {
      name: { kind: "text" as const, value: name },
      kicker: { kind: "text" as const, value: kicker },
      description: { kind: "text" as const, value: description },
    },
  });
  const node = (id: string, name: string) => ({
    id: entityRef(id),
    profile: "generic@2" as const,
    type: "node",
    attributes: { name: { kind: "text" as const, value: name } },
  });
  const contains = (parent: string, child: string) => ({
    id: relationRef(parent + "-" + child),
    profile: "generic@2" as const,
    type: "contains",
    endpoints: [
      { role: "parent", target: entityRef(parent) },
      { role: "child", target: entityRef(child) },
    ],
    attributes: {},
  });
  const document = {
    documentId: "document:three-levels",
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 1,
    profileRefs: ["generic@2"],
    typeDefinitions: {},
    entities: {
      "entity:repo": container("repo", "Sentropic", "repository", "Le dépôt qui porte les services."),
      "entity:block": container("block", "API serveur", "block", "Façades HTTP, SSE et MCP exposées."),
      "entity:library": container("library", "Paquets", "library", "Les paquets publiés du dépôt."),
      "entity:leaf": node("leaf", "Diagram core"),
    },
    relations: {
      "relation:repo-block": contains("repo", "block"),
      "relation:block-library": contains("block", "library"),
      "relation:library-leaf": contains("library", "leaf"),
    },
    ports: {},
    resources: {},
    extensions: [],
  } as unknown as SceneDocument;
  const zoneText = (title: string, kicker: string, body: string) =>
    options.domainOnly === true ? {} : { title, kicker, body };
  const presentation = {
    contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
    entities: {
      "occurrence:e.repo": { form: "container", text: zoneText("Sentropic", "repository", "Le dépôt qui porte les services.") },
      "occurrence:e.block": { form: "container", text: zoneText("API serveur", "block", "Façades HTTP, SSE et MCP exposées.") },
      "occurrence:e.library": { form: "container", text: zoneText("Paquets", "library", "Les paquets publiés du dépôt.") },
      "occurrence:e.leaf": { form: "card", text: { title: "Diagram core", body: "Sémantique typée" } },
    },
    legends: {},
    categoryTokens: [],
  } as unknown as ScenePresentation;
  return { document, presentation };
}

describe("container complete cards — scene", () => {
  const sceneInput = (options: { readonly domainOnly?: boolean } = {}) => {
    const { document, presentation } = threeLevelScene(options);
    return {
      document,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation,
      measureLines: cardLineMeasurer(defaultCardMeasure),
      collapsed: [] as never[],
    };
  };

  it("completes a title-only folded wrapper without changing the source or the open header", () => {
    const input = sceneInput();
    const id = occurrenceRef("e.repo");
    const repo = input.document.entities["entity:repo"]!;
    const sparse = {
      ...input,
      document: { ...input.document, entities: { ...input.document.entities,
        [repo.id]: { ...repo, attributes: { name: repo.attributes.name! } } } },
      presentation: { ...input.presentation, entities: { ...input.presentation.entities,
        [id]: { form: "container" as const, text: { title: "Request path" } } } },
    };
    for (const targetWidth of [390, 1440]) {
      const { scene, svg } = renderSceneSvg({ ...sparse, targetWidth, collapsed: [id] });
      expect(scene.nodes[0]!.rect).toMatchObject({ width: 460, height: 200 });
      for (const slot of ["kicker", "title", "body", "rule", "footer", "toggle"]) {
        expect(svg).toContain('class="st-diagramCard-' + slot + '"');
      }
      expect(svg).toContain(">API serveur<");
      expect(svg).toContain('data-collapsed="true"');
    }
    const localized = renderSceneSvg({ ...sparse, collapsed: [id], memberCount: { one: "{n} élément", other: "{n} éléments" } });
    expect(localized.svg).toContain(">1 élément<");
    expect(sparse.presentation.entities[id]!.text).toEqual({ title: "Request path" });
  });

  it("retains authored copy and footer in the atomic footprint when the heading wraps", () => {
    const props = baseZone({
      kicker: "SENTROPIC", title: "Sentropic · Socle", description: "API, workflows, catalogues, stockage et sécurité",
      footer: "Plateforme", collapsed: true, toggleLabel: "Déplier",
    });
    const card = layoutZone(props, defaultCardMeasure).card!;
    expect(card.box).toEqual({ width: 460, height: 200 });
    expect(textOf(card.kicker)).toBe(props.kicker);
    expect(textOf(card.title)).toBe(props.title);
    expect(textOf(card.body)).toBe(props.description);
    expect(textOf(card.footerLines)).toBe(props.footer);
    expect(card.bodyBottom).toBeLessThan(card.ruleY!);
    expect(card.footerLines[0]!.baseline).toBeGreaterThan(card.ruleY!);
  });

  it.each([true, false])("uses a ghost icon with DS focus and hover tokens (collapsed %s)", (collapsed) => {
    const result = renderZoneSvg(baseZone({ collapsed, toggleLabel: "Toggle" }));
    if (result.kind !== "rendered") throw new Error("Expected a zone");
    const { svg } = result;
    expect(svg).toContain("var(--st-component-iconButton-text, var(--st-semantic-text-primary))");
    expect(svg).toContain("var(--st-component-iconButton-focusRing, var(--st-semantic-border-interactive))");
    expect(svg).toContain("var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle))");
    expect(svg).toContain(":focus-visible");
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).toContain("44px");
  });

  it.each([false, true])("paints every unfolded container header in the static scene svg (domain only: %s)", (domainOnly) => {
    const { svg } = renderSceneSvg(sceneInput({ domainOnly }), { title: "Trois niveaux" });
    for (const title of ["Sentropic", "API serveur", "Paquets"]) expect(svg).toContain(`>${title}<`);
    for (const kicker of ["repository", "block", "library"]) expect(svg).toContain(`>${kicker}<`);
    for (const description of [
      "Le dépôt qui porte les services.",
      "Façades HTTP, SSE et MCP exposées.",
      "Les paquets publiés du dépôt.",
    ]) {
      expect(svg).toContain(description);
    }
    expect(svg).toContain("st-diagramZone-description");
    expect(svg).not.toContain("…");
  });

  it.each([false, true])("keeps the complete header on a folded container (domain only: %s)", (domainOnly) => {
    const input = sceneInput({ domainOnly });
    const { svg } = renderSceneSvg({ ...input, collapsed: [occurrenceRef("e.block")] }, { title: "Trois niveaux" });
    expect(svg).toContain('data-collapsed="true"');
    expect(svg).toContain('class="st-diagramCard-toggle"');
    expect(svg).toContain(">API serveur<");
    expect(svg).toContain(">block<");
    expect(svg).toContain("Façades HTTP, SSE et MCP exposées.");
    expect(svg).not.toContain("…");
  });

  it("renders an existing container subtype with its own header attributes", () => {
    const input = sceneInput({ domainOnly: true });
    const repo = input.document.entities["entity:repo"]!;
    const description = `${"Maintained services and packages. ".repeat(10)}Registry.`;
    const document: SceneDocument = {
      ...input.document,
      typeDefinitions: {
        repository: {
          id: "repository",
          profile: "generic@2",
          baseType: "container",
          attributes: [
            { name: "kicker", kind: "text", maxLength: 120 },
            { name: "description", kind: "text", maxLength: 500 },
          ],
        },
      },
      entities: {
        ...input.document.entities,
        [repo.id]: {
          ...repo,
          type: "repository",
          attributes: { ...repo.attributes, description: { kind: "text", value: description } },
        },
      },
    };

    for (const folded of [false, true]) {
      const collapsed = folded ? [occurrenceRef("e.repo")] : [];
      const { svg } = renderSceneSvg({ ...input, document, collapsed }, { title: "Existing repository" });
      expect(svg).toContain(folded ? 'class="st-diagramCard-kicker"' : 'class="st-diagramZone-kicker"');
      expect(svg).toContain(">Sentropic<");
      expect(svg).toContain(">repository<");
      expect(svg).toContain("Registry.");
    }
  });

  const narrowGridInput = (text: { readonly title: string; readonly subtitle?: string }) => {
    const input = sceneInput();
    const repo = entityRef("repo");
    const library = entityRef("library");
    const leaf = entityRef("leaf");
    const occurrence = occurrenceRef("e.repo");
    return {
      ...input,
      document: {
        ...input.document,
        relations: { "relation:repo-block": input.document.relations["relation:repo-block"]! },
      },
      presentation: {
        ...input.presentation,
        entities: { ...input.presentation.entities, [occurrence]: { form: "container" as const, text } },
      },
      targetWidth: 340,
      hints: lowerLayoutHintsV2({
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: {
          root: {
            stage_columns: ["left", "right"],
            transverse_bands: [{ id: "top", items: [repo, library] }, { id: "bottom", items: [leaf] }],
            cells: { [repo]: { column: "left" }, [library]: { column: "right" }, [leaf]: { column: "left" } },
          },
        },
      }),
    };
  };

  it("wraps a folded title inside the box reserved by a narrow grid", () => {
    const occurrence = occurrenceRef("e.repo");
    const title = "W".repeat(80);
    const { scene, svg } = renderSceneSvg({
      ...narrowGridInput({ title }),
      collapsed: [occurrence],
    }, { title: "Narrow grid" });
    const node = scene.nodes.find((candidate) => candidate.occurrence === occurrence);
    if (node === undefined) throw new Error("Expected a folded grid container");
    expect(node.rect.width).toBe(330);
    expect(svg).toContain(`class="st-diagramZoneSvg" width="${node.rect.width}" height="${node.rect.height}" viewBox="0 0 ${node.rect.width} ${node.rect.height}" role="img" aria-label="${title}"`);
    const titleLines = [...svg.matchAll(/class="st-diagramCard-title"[^>]*>(W+)</g)].map((line) => line[1]);
    expect(titleLines.length).toBeGreaterThan(2);
    expect(titleLines.join("")).toBe(title);
    const toggle = svg.match(/class="st-diagramCard-toggle"[^>]*transform="translate\(([\d.]+) [\d.]+\)"[^>]*>.*?<rect width="([\d.]+)"/);
    expect(toggle).not.toBeNull();
    expect(Number(toggle?.[1]) + Number(toggle?.[2])).toBeLessThan(node.rect.width);
  });

  it("places the child below the rendered separator of an unfolded header in a 340 px grid", () => {
    const subtitle = "Description du groupe.";
    const { scene, svg } = renderSceneSvg(narrowGridInput({ title: "W".repeat(80), subtitle }), { title: "Narrow grid" });
    const container = scene.nodes.find((node) => node.occurrence === occurrenceRef("e.repo"));
    const child = scene.nodes.find((node) => node.occurrence === occurrenceRef("e.block"));
    const frame = svg.match(/<g data-scene-occurrence="occurrence:e\.repo"[^>]*>(<svg\b[\s\S]*?<\/svg>)/)?.[1];
    const rule = frame?.match(/<line class="st-diagramZone-rule"[^>]* y1="([\d.]+)"[^>]* stroke-width="([\d.]+)"/);
    if (container === undefined || child === undefined || rule == null) {
      throw new Error("Expected the container, its child and its header separator");
    }
    expect(container.rect.width).toBe(330);
    expect(frame).toContain(`>${subtitle}<`);
    const separatorBottom = container.rect.y + Number(rule[1]) + Number(rule[2]) / 2;
    expect(child.rect.y).toBeGreaterThanOrEqual(separatorBottom);
  });

  it("wraps a description wider than the container content instead of widening it", () => {
    const input = sceneInput();
    const description = "Façades HTTP, SSE et MCP, fédération des cluster mesh";
    const presentation = {
      ...input.presentation,
      entities: {
        ...input.presentation.entities,
        "occurrence:e.library": { form: "container", text: { title: "Paquets", kicker: "library", body: description } },
      },
    } as unknown as ScenePresentation;
    const layout = layoutScene({ ...input, presentation });
    expect(layout.status).toBe("laid-out");
    if (layout.status !== "laid-out") return;
    const scene = resolveScene(layout, { ...input, presentation });
    const library = scene.nodes.find((node) => node.occurrence === "occurrence:e.library")!;
    const oneLine = cardLineMeasurer(defaultCardMeasure)({ text: description, role: "subtitle", availableWidth: 100000, allocatedLines: 1 }).width;
    // H2.6 (d): a header wider than its content wraps instead of widening the
    // container, so the description folds at the content width (460 + 2 × 16).
    expect(oneLine).toBeGreaterThan(library.rect.width - ZONE_GEOMETRY.ruleInsetStart - ZONE_GEOMETRY.ruleInsetEnd);
    expect(library.rect.width).toBe(492);
    const header = layout.measurements?.headers.find((entry) => entry.occurrence === occurrenceRef("e.library"));
    expect(header?.description?.lines.length).toBeGreaterThan(1);
    expect(header?.description?.lines.join(" ")).toBe(description);
  });

  it("stamps alternating depth surfaces over three nesting levels", () => {
    const input = sceneInput();
    const layout = layoutScene(input);
    expect(layout.status).toBe("laid-out");
    if (layout.status !== "laid-out") return;
    const scene = resolveScene(layout, input);
    const depths = new Map<string, string | undefined>();
    for (const node of scene.nodes) {
      if (node.kind !== "zone") continue;
      depths.set(node.occurrence, zoneDepthSurface(node.presentation?.depth));
    }
    expect(depths.get("occurrence:e.repo")).toBe("surface1");
    expect(depths.get("occurrence:e.block")).toBe("surface2");
    expect(depths.get("occurrence:e.library")).toBe("surface1");
  });
});
