import {
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entityRef,
  lowerLayoutHintsV2,
  occurrenceRef,
  type DsLayoutHintsV2,
  type EntityRef,
  type LayoutCell,
  type LayoutComposition,
  type LayoutGrid,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import type { ScenePresentation } from "../src/presentation/diagramSceneModel.js";

function cellMap(
  entries: ReadonlyArray<readonly [EntityRef, LayoutCell]>,
): Readonly<Partial<Record<EntityRef, LayoutCell>>> {
  return Object.fromEntries(entries) as Readonly<Partial<Record<EntityRef, LayoutCell>>>;
}

function gridMap(
  root: LayoutGrid,
  entries: ReadonlyArray<readonly [EntityRef, LayoutGrid]>,
): LayoutComposition["grids"] {
  return {
    root,
    ...(Object.fromEntries(entries) as Readonly<Partial<Record<EntityRef, LayoutGrid>>>),
  };
}

/**
 * Generic `generic@2` + `r7` architecture fixture inspired by multi-zone
 * service topology diagrams (4 zones, 11 cards, 5 legend categories, 12 links)
 * using strictly generic domain-neutral labels.
 */
export function r7CategoryToneFixture(options?: {
  readonly folded?: boolean;
  readonly palette?: Readonly<Record<string, string>>;
}) {
  const folded = options?.folded ?? false;
  const document = {
    documentId: folded
      ? "document:first-paint-r7-category-tone-folded"
      : "document:first-paint-r7-category-tone",
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 1,
    profileRefs: ["generic@2"],
    typeDefinitions: {},
    entities: {
      "entity:zone-routage": {
        id: "entity:zone-routage",
        profile: "generic@2",
        type: "container",
        attributes: {
          name: { kind: "text", value: "Routage · Accès" },
          category: { kind: "text", value: "routage-flux" },
        },
      },
      "entity:zone-pilotage": {
        id: "entity:zone-pilotage",
        profile: "generic@2",
        type: "container",
        attributes: {
          name: { kind: "text", value: "Pilotage · Traitement" },
          category: { kind: "text", value: "outil-metier" },
        },
      },
      "entity:zone-stockage": {
        id: "entity:zone-stockage",
        profile: "generic@2",
        type: "container",
        attributes: {
          name: { kind: "text", value: "Stockage · Traces" },
          category: { kind: "text", value: "stockage-trace" },
        },
      },
      "entity:zone-garde": {
        id: "entity:zone-garde",
        profile: "generic@2",
        type: "container",
        attributes: {
          name: { kind: "text", value: "Garde · Référence" },
          category: { kind: "text", value: "garde-controle" },
        },
      },
      "entity:collecte": {
        id: "entity:collecte",
        profile: "generic@2",
        type: "node",
        attributes: {
          name: { kind: "text", value: "Collecte des sources" },
          category: { kind: "text", value: "outil-metier" },
        },
      },
      "entity:lecture": {
        id: "entity:lecture",
        profile: "generic@2",
        type: "node",
        attributes: {
          name: { kind: "text", value: "Lecture normalisée" },
          category: { kind: "text", value: "outil-metier" },
        },
      },
      "entity:controle": {
        id: "entity:controle",
        profile: "generic@2",
        type: "node",
        attributes: {
          name: { kind: "text", value: "Contrôle croisé" },
          category: { kind: "text", value: "outil-metier" },
        },
      },
      "entity:consolidation": {
        id: "entity:consolidation",
        profile: "generic@2",
        type: "node",
        attributes: {
          name: { kind: "text", value: "Consolidation" },
          category: { kind: "text", value: "outil-metier" },
        },
      },
      "entity:passerelle": {
        id: "entity:passerelle",
        profile: "generic@2",
        type: "node",
        attributes: {
          name: { kind: "text", value: "Passerelle partagée" },
          category: { kind: "text", value: "routage-flux" },
        },
      },
      "entity:recus": {
        id: "entity:recus",
        profile: "generic@2",
        type: "node",
        attributes: {
          name: { kind: "text", value: "Reçus d'appel" },
          category: { kind: "text", value: "tracabilite" },
        },
      },
      "entity:journal": {
        id: "entity:journal",
        profile: "generic@2",
        type: "node",
        attributes: {
          name: { kind: "text", value: "Journal d'exécution" },
          category: { kind: "text", value: "stockage-trace" },
        },
      },
      "entity:instantanes": {
        id: "entity:instantanes",
        profile: "generic@2",
        type: "node",
        attributes: {
          name: { kind: "text", value: "Instantanés figés" },
          category: { kind: "text", value: "stockage-trace" },
        },
      },
      "entity:champs": {
        id: "entity:champs",
        profile: "generic@2",
        type: "node",
        attributes: {
          name: { kind: "text", value: "Champs validés" },
          category: { kind: "text", value: "stockage-trace" },
        },
      },
      "entity:score": {
        id: "entity:score",
        profile: "generic@2",
        type: "node",
        attributes: {
          name: { kind: "text", value: "Score agrégé" },
          category: { kind: "text", value: "garde-controle" },
        },
      },
      "entity:cle": {
        id: "entity:cle",
        profile: "generic@2",
        type: "node",
        attributes: {
          name: { kind: "text", value: "Référence scellée" },
          category: { kind: "text", value: "garde-controle" },
        },
      },
      "entity:legende": {
        id: "entity:legende",
        profile: "generic@2",
        type: "legend",
        attributes: { name: { kind: "text", value: "Légende" } },
      },
      "entity:key-outil": {
        id: "entity:key-outil",
        profile: "generic@2",
        type: "legend-key",
        attributes: {
          name: { kind: "text", value: "Outil métier" },
          category: { kind: "text", value: "outil-metier" },
        },
      },
      "entity:key-routage": {
        id: "entity:key-routage",
        profile: "generic@2",
        type: "legend-key",
        attributes: {
          name: { kind: "text", value: "Routage" },
          category: { kind: "text", value: "routage-flux" },
        },
      },
      "entity:key-tracabilite": {
        id: "entity:key-tracabilite",
        profile: "generic@2",
        type: "legend-key",
        attributes: {
          name: { kind: "text", value: "Traçabilité" },
          category: { kind: "text", value: "tracabilite" },
        },
      },
      "entity:key-stockage": {
        id: "entity:key-stockage",
        profile: "generic@2",
        type: "legend-key",
        attributes: {
          name: { kind: "text", value: "Stockage" },
          category: { kind: "text", value: "stockage-trace" },
        },
      },
      "entity:key-garde": {
        id: "entity:key-garde",
        profile: "generic@2",
        type: "legend-key",
        attributes: {
          name: { kind: "text", value: "Garde et contrôle" },
          category: { kind: "text", value: "garde-controle" },
        },
      },
    },
    relations: {
      "relation:c-collecte": { id: "relation:c-collecte", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-pilotage" }, { role: "child", target: "entity:collecte" }], attributes: {} },
      "relation:c-lecture": { id: "relation:c-lecture", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-pilotage" }, { role: "child", target: "entity:lecture" }], attributes: {} },
      "relation:c-controle": { id: "relation:c-controle", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-pilotage" }, { role: "child", target: "entity:controle" }], attributes: {} },
      "relation:c-consolidation": { id: "relation:c-consolidation", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-pilotage" }, { role: "child", target: "entity:consolidation" }], attributes: {} },
      "relation:c-passerelle": { id: "relation:c-passerelle", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-routage" }, { role: "child", target: "entity:passerelle" }], attributes: {} },
      "relation:c-recus": { id: "relation:c-recus", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-routage" }, { role: "child", target: "entity:recus" }], attributes: {} },
      "relation:c-journal": { id: "relation:c-journal", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-stockage" }, { role: "child", target: "entity:journal" }], attributes: {} },
      "relation:c-instantanes": { id: "relation:c-instantanes", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-stockage" }, { role: "child", target: "entity:instantanes" }], attributes: {} },
      "relation:c-champs": { id: "relation:c-champs", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-stockage" }, { role: "child", target: "entity:champs" }], attributes: {} },
      "relation:c-score": { id: "relation:c-score", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-garde" }, { role: "child", target: "entity:score" }], attributes: {} },
      "relation:c-cle": { id: "relation:c-cle", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-garde" }, { role: "child", target: "entity:cle" }], attributes: {} },
      "relation:c-key-outil": { id: "relation:c-key-outil", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:legende" }, { role: "child", target: "entity:key-outil" }], attributes: {} },
      "relation:c-key-routage": { id: "relation:c-key-routage", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:legende" }, { role: "child", target: "entity:key-routage" }], attributes: {} },
      "relation:c-key-tracabilite": { id: "relation:c-key-tracabilite", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:legende" }, { role: "child", target: "entity:key-tracabilite" }], attributes: {} },
      "relation:c-key-stockage": { id: "relation:c-key-stockage", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:legende" }, { role: "child", target: "entity:key-stockage" }], attributes: {} },
      "relation:c-key-garde": { id: "relation:c-key-garde", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:legende" }, { role: "child", target: "entity:key-garde" }], attributes: {} },
      "relation:collecte-instantanes": { id: "relation:collecte-instantanes", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:collecte" }, { role: "target", target: "entity:instantanes" }], attributes: { label: { kind: "text", value: "écrit" } } },
      "relation:collecte-journal": { id: "relation:collecte-journal", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:collecte" }, { role: "target", target: "entity:journal" }], attributes: { label: { kind: "text", value: "journalise" } } },
      "relation:lecture-instantanes": { id: "relation:lecture-instantanes", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:lecture" }, { role: "target", target: "entity:instantanes" }], attributes: { label: { kind: "text", value: "lit" } } },
      "relation:lecture-passerelle": { id: "relation:lecture-passerelle", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:lecture" }, { role: "target", target: "entity:passerelle" }], attributes: { label: { kind: "text", value: "appelle" } } },
      "relation:passerelle-recus": { id: "relation:passerelle-recus", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:passerelle" }, { role: "target", target: "entity:recus" }], attributes: { label: { kind: "text", value: "renvoie" } } },
      "relation:lecture-champs": { id: "relation:lecture-champs", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:lecture" }, { role: "target", target: "entity:champs" }], attributes: { label: { kind: "text", value: "écrit" } } },
      "relation:controle-instantanes": { id: "relation:controle-instantanes", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:controle" }, { role: "target", target: "entity:instantanes" }], attributes: { label: { kind: "text", value: "vérifie" } } },
      "relation:controle-champs": { id: "relation:controle-champs", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:controle" }, { role: "target", target: "entity:champs" }], attributes: { label: { kind: "text", value: "complète" } } },
      "relation:consolidation-score": { id: "relation:consolidation-score", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:consolidation" }, { role: "target", target: "entity:score" }], attributes: { label: { kind: "text", value: "alimente" } } },
      "relation:consolidation-cle": { id: "relation:consolidation-cle", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:consolidation" }, { role: "target", target: "entity:cle" }], attributes: { label: { kind: "text", value: "scelle" } } },
      "relation:score-cle": { id: "relation:score-cle", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:score" }, { role: "target", target: "entity:cle" }], attributes: { label: { kind: "text", value: "déchiffre" } } },
      "relation:score-champs": { id: "relation:score-champs", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:score" }, { role: "target", target: "entity:champs" }], attributes: { label: { kind: "text", value: "compare" } } },
    },
    ports: {},
    resources: {},
    extensions: [],
  };

  const presentation: ScenePresentation = {
    contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
    categoryTokens: [
      { category: "outil-metier", legendRef: entityRef("legende"), token: "accent.primary" },
      { category: "routage-flux", legendRef: entityRef("legende"), token: "semantic.data.category2" },
      { category: "tracabilite", legendRef: entityRef("legende"), token: "st-feedback-warning" },
      { category: "stockage-trace", legendRef: entityRef("legende"), token: "st-feedback-positive" },
      { category: "garde-controle", legendRef: entityRef("legende"), token: "st-feedback-negative" },
    ],
    entities: {
      "occurrence:e.collecte": { anatomy: "v2", categoryRef: entityRef("key-outil"), form: "card", icon: "url", text: { body: "Flux entrant", kicker: "MÉTIER", title: "Collecte des sources" } },
      "occurrence:e.lecture": { anatomy: "v2", categoryRef: entityRef("key-outil"), form: "card", icon: "llm", text: { body: "Consigne figée", kicker: "MÉTIER", title: "Lecture normalisée" } },
      "occurrence:e.controle": { anatomy: "v2", categoryRef: entityRef("key-outil"), form: "card", icon: "check", text: { body: "Vérifiée sur pièces", kicker: "MÉTIER", title: "Contrôle croisé" } },
      "occurrence:e.consolidation": { anatomy: "v2", categoryRef: entityRef("key-outil"), form: "card", icon: "join", text: { body: "Synthèse à 3 voies", kicker: "MÉTIER", title: "Consolidation" } },
      "occurrence:e.passerelle": { anatomy: "v2", categoryRef: entityRef("key-routage"), form: "card", icon: "network", text: { body: "Fournisseurs A · B · C", kicker: "ROUTAGE", title: "Passerelle partagée" } },
      "occurrence:e.recus": { anatomy: "v2", categoryRef: entityRef("key-tracabilite"), form: "card", icon: "document", text: { body: "Horodatage, volume", kicker: "TRAÇABILITÉ", title: "Reçus d'appel" } },
      "occurrence:e.journal": { anatomy: "v2", categoryRef: entityRef("key-stockage"), form: "card", icon: "document", text: { body: "Statut par source", kicker: "JOURNAL", title: "Journal d'exécution" } },
      "occurrence:e.instantanes": { anatomy: "v2", categoryRef: entityRef("key-stockage"), form: "card", icon: "db", text: { body: "Nommés par empreinte", kicker: "CONTENU ADRESSÉ", title: "Instantanés figés" } },
      "occurrence:e.champs": { anatomy: "v2", categoryRef: entityRef("key-stockage"), form: "card", icon: "db", text: { body: "Valeur, citation, page", kicker: "RÉSULTATS", title: "Champs validés" } },
      "occurrence:e.score": { anatomy: "v2", categoryRef: entityRef("key-garde"), form: "card", icon: "check", text: { body: "Agrégats seulement", kicker: "SCORE", title: "Score agrégé" } },
      "occurrence:e.cle": { anatomy: "v2", categoryRef: entityRef("key-garde"), form: "card", icon: "shield", text: { body: "Clé hors dépôt", kicker: "CHIFFREMENT", title: "Référence scellée" } },
      "occurrence:e.legende": { anatomy: "v2", form: "legend", text: { title: "Légende" } },
      "occurrence:e.key-outil": { form: "legend-key", text: { title: "Outil métier" } },
      "occurrence:e.key-routage": { form: "legend-key", text: { title: "Routage" } },
      "occurrence:e.key-tracabilite": { form: "legend-key", text: { title: "Traçabilité" } },
      "occurrence:e.key-stockage": { form: "legend-key", text: { title: "Stockage" } },
      "occurrence:e.key-garde": { form: "legend-key", text: { title: "Garde et contrôle" } },
      "occurrence:e.zone-garde": { anatomy: "v2", categoryRef: entityRef("key-garde"), form: "container", text: { kicker: "GARDE", title: "Référence" } },
      "occurrence:e.zone-pilotage": { anatomy: "v2", categoryRef: entityRef("key-outil"), form: "container", text: { kicker: "PILOTAGE", title: "Traitement" } },
      "occurrence:e.zone-routage": { anatomy: "v2", categoryRef: entityRef("key-routage"), form: "container", text: { kicker: "ROUTAGE", title: "Accès" } },
      "occurrence:e.zone-stockage": { anatomy: "v2", categoryRef: entityRef("key-stockage"), form: "container", text: { kicker: "STOCKAGE", title: "Traces" } },
    },
    legends: {
      "occurrence:e.legende": {
        order: [
          entityRef("key-outil"),
          entityRef("key-routage"),
          entityRef("key-tracabilite"),
          entityRef("key-stockage"),
          entityRef("key-garde"),
        ],
      },
    },
    relations: {
      "relation:collecte-instantanes": { emphasis: "emphasis" },
      "relation:consolidation-cle": { emphasis: "emphasis" },
      "relation:consolidation-score": { emphasis: "emphasis" },
      "relation:lecture-champs": { emphasis: "emphasis" },
      "relation:lecture-passerelle": { emphasis: "emphasis" },
      "relation:score-cle": { emphasis: "emphasis" },
      "relation:passerelle-recus": { strokeStyle: "dashed" },
    },
  };

  const hintsV2: DsLayoutHintsV2 = {
    vocabulary: "ds-layout-hints@2",
    mode: "stage-columns",
    aspect: "free",
    fanIn: "separate",
    fanOut: "separate",
    grids: gridMap(
      {
        stage_columns: ["c0", "c1", "c2"],
        transverse_bands: [
          { id: "b0", items: [entityRef("zone-routage"), entityRef("zone-pilotage"), entityRef("zone-stockage")] },
          { id: "b1", items: [entityRef("legende"), entityRef("zone-garde")] },
        ],
        cells: cellMap([
          [entityRef("zone-routage"), { column: "c0", align: "start" }],
          [entityRef("zone-pilotage"), { column: "c1", align: "start" }],
          [entityRef("zone-stockage"), { column: "c2", align: "start" }],
          [entityRef("legende"), { column: "c0", align: "end" }],
          [entityRef("zone-garde"), { column: "c2", align: "start" }],
        ]),
      },
      [
        [entityRef("zone-garde"), {
          stage_columns: ["g0"],
          transverse_bands: [
            { id: "g0b", items: [entityRef("cle")] },
            { id: "g1b", items: [entityRef("score")] },
          ],
          cells: cellMap([
            [entityRef("cle"), { column: "g0" }],
            [entityRef("score"), { column: "g0" }],
          ]),
        }],
        [entityRef("zone-pilotage"), {
          stage_columns: ["p0"],
          transverse_bands: [
            { id: "p0b", items: [entityRef("collecte")] },
            { id: "p1b", items: [entityRef("lecture")] },
            { id: "p2b", items: [entityRef("controle")] },
            { id: "p3b", items: [entityRef("consolidation")] },
          ],
          cells: cellMap([
            [entityRef("collecte"), { column: "p0" }],
            [entityRef("lecture"), { column: "p0" }],
            [entityRef("controle"), { column: "p0" }],
            [entityRef("consolidation"), { column: "p0" }],
          ]),
        }],
        [entityRef("zone-routage"), {
          stage_columns: ["r0"],
          transverse_bands: [
            { id: "r0b", items: [entityRef("recus")] },
            { id: "r1b", items: [entityRef("passerelle")] },
          ],
          cells: cellMap([
            [entityRef("recus"), { column: "r0" }],
            [entityRef("passerelle"), { column: "r0" }],
          ]),
        }],
        [entityRef("zone-stockage"), {
          stage_columns: ["s0"],
          transverse_bands: [
            { id: "s0b", items: [entityRef("journal")] },
            { id: "s1b", items: [entityRef("instantanes")] },
            { id: "s2b", items: [entityRef("champs")] },
          ],
          cells: cellMap([
            [entityRef("journal"), { column: "s0" }],
            [entityRef("instantanes"), { column: "s0" }],
            [entityRef("champs"), { column: "s0" }],
          ]),
        }],
      ],
    ),
  };

  const semanticDoc = document as unknown as SemanticDocument;
  return {
    document: semanticDoc,
    presentation,
    hintsV2,
    hints: lowerLayoutHintsV2(hintsV2),
    defaultFolds: folded ? [occurrenceRef("e.zone-pilotage")] : [],
    ...(options?.palette === undefined ? {} : { palette: options.palette }),
  };
}
