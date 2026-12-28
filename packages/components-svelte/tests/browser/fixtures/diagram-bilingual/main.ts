import interUrl from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import {
  ARCHIMATE_CATALOGUE, createDocument, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef, entityRef, enumeration, occurrenceRef, relationRef, text,
  type Entity, type Relation,
} from "@sentropic/diagram-core";
import { shippedSceneBindings, shippedSceneRegistry } from "@sentropic/diagram-canvas/diagramSceneModel";
import "@sentropic/design-system-themes/css/sent-tech.css";
import { mount } from "svelte";
import DiagramSceneFigure from "../../../../src/lib/DiagramSceneFigure.svelte";

const params = new URLSearchParams(location.search);
const locale = params.get("lang") === "en" ? "en" : "fr";
const french = locale === "fr";
document.documentElement.lang = locale;

function entity(profile: Entity["profile"], id: string, type: string, name: string): Entity {
  const archimate = profile === "archimate@2" ? ARCHIMATE_CATALOGUE.find((row) => row.id === type) : undefined;
  return {
    id: entityRef(id), profile, type,
    attributes: {
      name: text(name),
      ...(archimate && archimate.layer !== "none" ? { layer: enumeration(archimate.layer) } : {}),
      ...(archimate ? { aspect: enumeration(archimate.aspect) } : {}),
    },
  };
}

function relation(profile: Relation["profile"], id: string, type: string, from: string, to: string, label?: string): Relation {
  const containment = type === "contains" || type === "groupingContainment";
  return {
    id: relationRef(id), profile, type,
    endpoints: [
      { role: containment ? "parent" : "source", target: entityRef(from) },
      { role: containment ? "child" : "target", target: entityRef(to) },
    ],
    attributes: label === undefined ? {} : { label: text(label) },
  };
}

const emptyPresentation = { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] };

function cards(entities: readonly Entity[]) {
  return Object.fromEntries(entities.map((entry) => {
    const name = entry.attributes.name;
    return [
      occurrenceRef(`e.${entry.id.slice("entity:".length)}`),
      { form: "card", anatomy: "v2", text: { title: name?.kind === "text" ? name.value : "" } } as const,
    ];
  }));
}

function atlas() {
  const profile = "generic@2";
  const title = "Coordination interservices des demandes urgentes";
  const entities = [
    entity(profile, "orion", "container", "Orion"),
    entity(profile, "opale", "node", "Opale"),
    entity(profile, "agate", "node", "Agate"),
    entity(profile, "saphir", "node", "Saphir"),
    entity(profile, "quartz", "node", "Quartz"),
    entity(profile, "coordination", "node", title),
  ];
  const relations = [
    ...["opale", "agate", "saphir"].map((id) => relation(profile, `contains-${id}`, "contains", "orion", id)),
    relation(profile, "audit", "link", "opale", "quartz", french ? "vérification" : "audit"),
    relation(profile, "proposal", "link", "agate", "coordination", french ? "proposé" : "proposed"),
  ];
  return {
    document: {
      ...createDocument({ documentId: documentRef("bilingual-atlas"), profileRefs: [profile] }),
      entities: Object.fromEntries(entities.map((entry) => [entry.id, entry])),
      relations: Object.fromEntries(relations.map((entry) => [entry.id, entry])),
    },
    presentation: {
      ...emptyPresentation,
      entities: {
        ...cards(entities),
        "occurrence:e.orion": { form: "container", anatomy: "v2", text: { title: "Orion" } },
        "occurrence:e.coordination": { form: "card", anatomy: "v2", status: "proposed", text: { title } },
      },
      relations: {
        "relation:audit": { strokeStyle: "dotted", arrowhead: "arrow" },
        "relation:proposal": { strokeStyle: "dashed", arrowhead: "arrow" },
      },
    } as const,
    collapsed: [occurrenceRef("e.orion")],
    hints: { rootOrder: ["quartz", "coordination", "orion"].map(entityRef) },
    title: "Orion · Atlas",
    legend: "bottom" as const,
  };
}

function archimate() {
  const profile = "archimate@2";
  const entities = [
    entity(profile, "orion", "grouping", "Orion"),
    entity(profile, "opale", "business-actor", "Équipe Opale"),
    entity(profile, "quartz", "application-component", "Portail Quartz"),
    entity(profile, "saphir", "data-object", "Dossier Saphir"),
  ];
  const relations = [
    ...["opale", "quartz", "saphir"].map((id) => relation(profile, `contains-${id}`, "groupingContainment", "orion", id)),
    relation(profile, "association", "association", "opale", "quartz"),
    relation(profile, "access", "access", "quartz", "saphir"),
  ];
  return {
    document: {
      ...createDocument({ documentId: documentRef("bilingual-archimate"), profileRefs: [profile] }),
      entities: Object.fromEntries(entities.map((entry) => [entry.id, entry])),
      relations: Object.fromEntries(relations.map((entry) => [entry.id, entry])),
    },
    presentation: {
      ...emptyPresentation,
      entities: {
        ...cards(entities),
        "occurrence:e.orion": { form: "container", anatomy: "v2", text: { title: "Orion" } },
      },
    } as const,
    title: "Orion · ArchiMate",
  };
}

const target = document.querySelector("main")!;
const archimateScene = params.get("scene") === "archimate";

// The theme names Inter but leaves loading it to the host. Fit the first
// frame with the same Latin face as the R7 checks, or force a system fallback
// even on machines with Inter installed.
if (params.get("font") === "fallback") {
  document.documentElement.style.setProperty("--st-font-sans", '"DejaVu Sans", "Liberation Sans", Arial, sans-serif');
} else {
  const inter = new FontFace("Inter", `url("${interUrl}")`, { weight: "100 900" });
  document.fonts.add(await inter.load());
  await document.fonts.ready;
}

mount(DiagramSceneFigure, {
  target,
  props: {
    ...(archimateScene ? archimate() : atlas()),
    bindings: shippedSceneBindings,
    registry: shippedSceneRegistry,
    labels: { portrait: true },
  },
});
