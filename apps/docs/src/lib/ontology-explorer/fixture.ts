/**
 * Demo fixture of the Ontology Explorer page (design §1.A, §1.C, §1.E).
 *
 * Forty entities, three lineage lanes, six bands, four ERD frames — the shape a
 * real ontology has after aggregation, at a size where the tree, the search cap
 * and the card overflow row all have something to do. Everything is synthetic
 * and derived from index arithmetic, so the page renders identically on every
 * load and can be screenshotted at 390×844 and 1440×900.
 */
import type {
  EntityCardModel,
  ExplorerSourceDocument,
  ExplorerSourceEntity,
  ExplorerSourceGroup,
  HoverResult
} from "@sentropic/diagram-canvas";
import { ENTITY_CARD_GEOMETRY, measureEntityCard, trimHoverPayload } from "@sentropic/diagram-canvas";

export const ENTITY_COUNT = 40;

const LANES: readonly {
  readonly id: string;
  readonly label: string;
  readonly bands: readonly { readonly id: string; readonly label: string; readonly from: number; readonly to: number }[];
}[] = [
  {
    id: "lane-ingestion",
    label: "Ingestion",
    bands: [
      { id: "band-sources", label: "Sources", from: 1, to: 8 },
      { id: "band-raw", label: "Couche brute", from: 9, to: 14 }
    ]
  },
  {
    id: "lane-transformation",
    label: "Transformation",
    bands: [
      { id: "band-staging", label: "Préparation", from: 15, to: 24 },
      { id: "band-rules", label: "Règles métier", from: 25, to: 31 }
    ]
  },
  {
    id: "lane-diffusion",
    label: "Diffusion",
    bands: [{ id: "band-products", label: "Produits exposés", from: 32, to: 40 }]
  }
];

const FRAMES: readonly { readonly id: string; readonly label: string; readonly from: number; readonly to: number }[] = [
  { id: "frame-ordering", label: "Commande", from: 1, to: 12 },
  { id: "frame-billing", label: "Facturation", from: 13, to: 22 },
  { id: "frame-catalogue", label: "Catalogue", from: 23, to: 33 },
  { id: "frame-reference", label: "Référentiel", from: 34, to: 40 }
];

export const entityId = (index: number): string => `entity-${String(index).padStart(2, "0")}`;

/** A domain-shaped phrase, never an identifier: the explorer only shows labels. */
export const entityLabel = (index: number): string =>
  `${["Client", "Commande", "Facture", "Produit", "Adresse", "Expédition", "Contrat", "Région"][index % 8]} ${
    ["profil", "historique", "instantané", "grand livre", "référentiel", "agrégat"][Math.floor(index / 8) % 6]
  } ${String(index).padStart(2, "0")}`;

const entity = (index: number): ExplorerSourceEntity => ({
  id: entityId(index),
  label: entityLabel(index),
  kindLabel: index % 3 === 0 ? "Concept" : index % 3 === 1 ? "Modèle de données" : "Flux",
  detail: `Description synthétique de ${entityLabel(index)} : entité de démonstration, aucun contenu client.`,
  searchTerms: [`zone ${Math.ceil(index / 8)}`],
  properties: [
    { label: "Domaine", value: index % 2 === 0 ? "Opérations" : "Finance" },
    { label: "Propriétaire", value: "Bureau de gouvernance des données" },
    { label: "Intendant", value: `Intendant de la zone ${Math.ceil(index / 8)}` }
  ],
  provenance: [
    { label: "Registre source", href: `https://registry.test/objects/${index}` },
    { label: "Entrée d'index", href: "#index-entry", anchor: { label: "§4.2", href: "#section-4-2" } },
    // One entity carries two REFUSED schemes, so the demo always shows the
    // scheme filter working: the labels stay, the hrefs never reach the DOM.
    ...(index === 3
      ? [{ label: "Export cassé", href: "javascript:alert(1)" }, { label: "Donnée collée", href: "data:text/html,<b>x</b>" }]
      : [])
  ],
  slideRefs: [{ label: "Revue trimestrielle, diapositive 12", href: "#slide-12" }],
  workbookRefs: index % 5 === 0 ? [{ label: "Classeur de coûts, feuille 3" }] : [],
  neighbours:
    index === ENTITY_COUNT
      ? [
          { entityId: entityId(1), label: "libellé périmé", direction: "in" },
          { entityId: "entity-missing", label: "Voisin supprimé", direction: "out" }
        ]
      : [{ entityId: entityId((index % ENTITY_COUNT) + 1), label: "libellé périmé", direction: "out" }]
});

const group = (
  spec: { readonly id: string; readonly label: string; readonly from: number; readonly to: number },
  kind: "band" | "frame"
): ExplorerSourceGroup => ({
  id: spec.id,
  label: spec.label,
  kind,
  entities: Array.from({ length: spec.to - spec.from + 1 }, (_, offset) => entityId(spec.from + offset))
});

/** The demo source document, rebuilt per call so a page cannot mutate it. */
export function explorerDocument(): ExplorerSourceDocument {
  const entities: Record<string, ExplorerSourceEntity> = {};
  for (let index = 1; index <= ENTITY_COUNT; index += 1) entities[entityId(index)] = entity(index);
  return {
    entities,
    lineage: LANES.map((lane) => ({
      id: lane.id,
      label: lane.label,
      kind: "lane" as const,
      children: lane.bands.map((band) => group(band, "band"))
    })),
    erd: FRAMES.map((frame) => group(frame, "frame"))
  };
}

/**
 * One card model per variant, measured by the same framework-free function the
 * figures use — the page never hand-writes a row.
 */
export function demoCards(width: number = ENTITY_CARD_GEOMETRY.width): readonly { readonly variant: "lineage" | "erd-crowsfoot" | "erd-barker"; readonly model: EntityCardModel }[] {
  const rows = [
    { id: "id", name: "id", type: "uuid", badges: ["PK" as const] },
    { id: "customer_id", name: "customer_id", type: "uuid", badges: ["FK" as const, "NN" as const] },
    {
      id: "address",
      label: "Adresse",
      rows: [
        { id: "street", name: "street", type: "text" },
        { id: "city", name: "city", type: "text" }
      ]
    },
    {
      kind: "subtype" as const,
      id: "person",
      label: "Personne",
      rows: [{ id: "birth_date", name: "birth_date", type: "date" }]
    },
    { id: "note", name: "note", type: "text" }
  ];
  const input = { title: "Historique de commande", kindLabel: "Modèle de données", rows, width };
  return [
    { variant: "lineage", model: measureEntityCard(input) },
    { variant: "erd-crowsfoot", model: measureEntityCard(input) },
    { variant: "erd-barker", model: measureEntityCard(input) }
  ];
}

/** A card with 44 fields, to show that the painter has no row cap of its own. */
export function overflowCard(width: number = ENTITY_CARD_GEOMETRY.width): EntityCardModel {
  return measureEntityCard({
    width,
    title: "Entité large",
    kindLabel: "Modèle de données",
    rows: Array.from({ length: 44 }, (_, index) => ({
      id: `field-${index}`,
      name: `attribute_${String(index + 1).padStart(2, "0")}`,
      type: "text"
    })),
    maxVisibleRows: 12
  });
}

/** DS-1…DS-3 payloads: one complete, one trimmed, one not described. */
export function demoHover(): {
  readonly full: HoverResult;
  readonly trimmed: HoverResult;
  readonly silent: HoverResult;
} {
  return {
    full: {
      described: true,
      title: "Historique de commande",
      excerpt: "Variante dépréciée, voir la variante successeure. Conservée pour la revue trimestrielle.",
      properties: [
        { label: "Domaine", value: "Finance" },
        { label: "Propriétaire", value: "Bureau de gouvernance des données" }
      ],
      provenance: "Registre X · §4.2",
      truncated: false
    },
    // Really trimmed: the input overruns the 2048-byte cap, so the payload the
    // card paints is the trimmer's own output and its mark is honest.
    trimmed: trimHoverPayload({
      title: "Historique de commande",
      excerpt: Array.from({ length: 60 }, () => "Un excerpt volontairement long").join(", "),
      properties: [{ label: "Domaine", value: "Finance" }],
      provenance: "Registre X · §4.2"
    }),
    silent: { described: false }
  };
}
