import {
  createDocument,
  documentRef,
  entityRef,
  enumeration,
  PROCESS_PROFILE_ID,
  relationRef,
  text,
  type SemanticDocument,
} from "@sentropic/diagram-core";

/** A non-Focus branching `process@1` flow: 9 steps, a back edge, a self-loop, labelled transitions. */
export function branchingProcessDoc(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("scope-branching"), profileRefs: [PROCESS_PROFILE_ID] });
  const steps: readonly (readonly [string, string, string])[] = [
    ["depot", "Depot de la demande", "start"],
    ["enregistrer", "Enregistrer la demande", "task"],
    ["session", "Session active ?", "decision"],
    ["titulaire", "Titulaire disponible ?", "decision"],
    ["attente", "Attente de reprise", "task"],
    ["remise", "Remise au titulaire", "task"],
    ["delai", "Delai depasse ?", "decision"],
    ["arret", "Arret du service", "task"],
    ["alerte", "Alerte de l'exploitant", "end"],
  ];
  const entities: Record<string, SemanticDocument["entities"][string]> = {};
  for (const [id, name, kind] of steps) {
    entities[`entity:${id}`] = {
      id: entityRef(id),
      profile: PROCESS_PROFILE_ID,
      type: "step",
      attributes: { name: text(name), kind: enumeration(kind) },
    };
  }
  const edges: readonly (readonly [string, string, string])[] = [
    ["depot", "enregistrer", "Envoi"],
    ["enregistrer", "session", "Debut des 24 h"],
    ["session", "remise", "Active et autorisee"],
    ["session", "titulaire", "Fin confirmee"],
    ["session", "attente", "Doute ou coupure"],
    ["titulaire", "remise", "Disponible"],
    ["titulaire", "attente", "Absent ou role vacant"],
    ["attente", "delai", "A chaque reprise"],
    ["delai", "session", "Oui, nouvel essai"],
    ["delai", "arret", "Non, delai depasse"],
    ["arret", "alerte", "Retour toujours conserve"],
    ["attente", "attente", "Nouvelle tentative"],
  ];
  const relations: Record<string, SemanticDocument["relations"][string]> = {};
  edges.forEach(([from, to, label], index) => {
    const id = `${from}.${to}.${index}`;
    relations[`relation:${id}`] = {
      id: relationRef(id),
      profile: PROCESS_PROFILE_ID,
      type: "transition",
      endpoints: [
        { role: "source", target: entityRef(from) },
        { role: "target", target: entityRef(to) },
      ],
      attributes: { label: text(label) },
    };
  });
  return { ...base, entities, relations };
}

/** Everything geometric a consumer can observe from a process layout, rounded for pinning. */
export function layoutSignature(result: {
  readonly status: string;
  readonly view?: {
    readonly entityOccurrences: Readonly<Record<string, { readonly geometry: { x: number; y: number; width: number; height: number } }>>;
    readonly relationOccurrences: Readonly<Record<string, { readonly waypoints?: readonly { x: number; y: number }[] }>>;
  };
  readonly fit?: { readonly width: number; readonly height: number; readonly zoom: number; readonly direction: string };
  readonly labelBoxes?: unknown;
  readonly warnings?: readonly { readonly code: string }[];
}): unknown {
  const r = (value: number): number => Math.round(value * 100) / 100;
  const view = result.view!;
  return {
    status: result.status,
    fit: { width: r(result.fit!.width), height: r(result.fit!.height), zoom: r(result.fit!.zoom), direction: result.fit!.direction },
    hasLabelBoxes: result.labelBoxes !== undefined,
    warnings: (result.warnings ?? []).map((w) => w.code).sort(),
    entities: Object.keys(view.entityOccurrences).sort().map((id) => {
      const g = view.entityOccurrences[id]!.geometry;
      return [id, r(g.x), r(g.y), r(g.width), r(g.height)];
    }),
    relations: Object.keys(view.relationOccurrences).sort().map((id) => [id, (view.relationOccurrences[id]!.waypoints ?? []).map((p) => [r(p.x), r(p.y)])]),
  };
}
