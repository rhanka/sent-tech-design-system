import {
  createDocument, createView, documentRef, entityRef, occurrenceRef, relationRef, viewRef,
  type Entity, type EntityOccurrence, type Relation, type RelationOccurrence,
} from "@sentropic/diagram-core";
import { sourceForView, type DiagramViewProps } from "@sentropic/diagram-canvas/views/host";
import type { Project, EditorStorage } from "@sentropic/diagram-canvas/editor/core";
import type { ViewBinding } from "@sentropic/diagram-canvas/editor/controller";

// Two ordinary retained projects. The reader needs no palette, pack or journal code.
export function libraryProject(archimate: boolean, fr: boolean, tall = false): Project {
  const documentId = documentRef("library"), viewId = viewRef("publishing");
  const profile = archimate ? "archimate@2" : "generic@2";
  const entities: Record<string, Entity> = {}, entityOccurrences: Record<string, EntityOccurrence> = {};
  const relations: Record<string, Relation> = {}, relationOccurrences: Record<string, RelationOccurrence> = {};
  function card(key: string, name: string, type: string, x: number, y: number, width: number, height: number, group?: string) {
    const id = entityRef(key), occurrence = occurrenceRef(key);
    entities[id] = { id, profile, type, attributes: {
      name: { kind: "text", value: name },
      ...(archimate && type !== "grouping" && { layer: { kind: "enum", value: "business" } }),
    } };
    entityOccurrences[occurrence] = { id: occurrence, entity: id, geometry: { x, y, width, height }, ...(group && { group }) };
  }
  function connect(from: string, to: string, type: string, label?: string) {
    const key = from + "-" + to, id = relationRef(key), occurrence = occurrenceRef(key);
    const contains = type === "groupingContainment" || type === "contains";
    const [a, b] = contains ? ["parent", "child"] : ["source", "target"];
    relations[id] = { id, profile, type, attributes: {
      ...(!archimate && label && { label: { kind: "text", value: label } }),
      ...(type === "access" && { accessMode: { kind: "enum", value: "write" } }),
    }, endpoints: [
      { role: a, target: entityRef(from) }, { role: b, target: entityRef(to) },
    ] };
    if (!contains) relationOccurrences[occurrence] = { id: occurrence, relation: id, ...(archimate && label && { label }), endpoints: [
      { role: a, occurrence: occurrenceRef(from) }, { role: b, occurrence: occurrenceRef(to) },
    ] };
  }
  const width = archimate ? 276 : 352;
  const shelvesDemo = !archimate && tall;
  const publisherX = shelvesDemo ? 496 : 56 + width + 180;
  const archiveX = shelvesDemo ? 960 : publisherX + width + 180;
  card("desk", fr ? "Publications" : "Publishing", archimate ? "grouping" : "container", 24, 24, publisherX + width + 8, 300);
  card("library", fr ? "Bibliothèque" : "Library", archimate ? "business-actor" : "node", 56, 132, width, 154, "desk");
  card("publisher", fr ? "Éditeur" : "Publisher", archimate ? "business-role" : "node", publisherX, 132, width, 154, "desk");
  card("archive", "Archives", archimate ? "business-object" : "node", archiveX, 132, width, 154);
  const containment = archimate ? "groupingContainment" : "contains";
  connect("desk", "library", containment);
  connect("desk", "publisher", containment);
  connect("library", "publisher", archimate ? "assignment" : "link", shelvesDemo ? undefined : fr ? "sélection" : "selection");
  connect("publisher", "archive", archimate ? "access" : "link", shelvesDemo ? undefined : fr ? "livres" : "books");
  if (shelvesDemo) {
    const shelves = fr ? ["Romans", "Essais", "Poésie", "Théâtre", "Revues", "Voyages", "Sciences", "Histoire"]
      : ["Novels", "Essays", "Poetry", "Drama", "Journals", "Travel", "Science", "History"];
    shelves.forEach((label, i) => {
      card("shelf-" + i, label, "node", 944, 460 + i * 224, width, 154);
      connect(i ? "shelf-" + (i - 1) : "archive", "shelf-" + i, "link");
    });
  }
  return {
    schema: "ds:diagram-editor-project/1", profile, projectId: "library-" + profile,
    document: { ...createDocument({ documentId, profileRefs: [profile] }), entities, relations },
    views: { [viewId]: { ...createView({ viewId, semanticDocumentId: documentId }), entityOccurrences, relationOccurrences,
      groups: { desk: { id: "desk", occurrence: occurrenceRef("desk") } } } },
    folds: {}, placements: {}, presentations: {},
  };
}

export function editableView(project: Project, locale: string, storage: EditorStorage, activeViewId = viewRef("publishing")): DiagramViewProps {
  const atlas = project.profile === "generic@2";
  const binding: ViewBinding = {
    project, activeViewId, actor: "editor", projectId: project.projectId, documentId: project.document.documentId,
    profile: project.profile, packVersion: atlas ? "r7-pack/1" : "archimate-pack/1", coverage: "complete", storage,
    allowedActions: ["select", "move", "add", "connect", "edit-label", "retype", "remove", "fold", "undo", "redo", "set-layout", "set-notation"],
  };
  return {
    scene: sourceForView(project, activeViewId), prefix: "library-", title: atlas ? "Atlas" : "ArchiMate", locale,
    editing: { enabled: true, binding,
      load: async profile => (await import("@sentropic/diagram-canvas/editor/controller")).bundle(profile) },
  };
}

/** Page-local atomic storage for the gallery. Keep the last save across tab changes. */
export function libraryDemo(archimate: boolean, fr: boolean) {
  let bytes: string | null = null;
  let project = libraryProject(archimate, fr);
  const storage: EditorStorage = {
    async load() { return bytes; },
    async compareAndSwap(expected, next) {
      if (bytes !== expected) return false;
      bytes = next;
      return true;
    },
  };
  return (): DiagramViewProps => ({
    ...editableView(project, fr ? "fr" : "en", storage),
    onSnapshot(snapshot) { if (!snapshot.dirty) project = snapshot.project; },
  });
}
