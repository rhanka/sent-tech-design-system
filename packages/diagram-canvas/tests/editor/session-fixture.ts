import { occurrenceRef, viewRef } from "@sentropic/diagram-core";
import { bundle, type ViewAttachInput, type ViewBinding } from "../../src/editor/controller.js";
import type { Project } from "../../src/editor/core/index.js";
import { sourceForView } from "../../src/views/host.js";
import { createMemoryEditorStorage, createNestedFixture } from "./doubles.js";

export function twoViews() {
  const fixture = createNestedFixture();
  const { project, binding, grandchildOcc } = fixture;
  const view = project.views[binding.activeViewId]!;
  const copy = occurrenceRef("second-card");
  const first = view.entityOccurrences[grandchildOcc]!;
  const second = viewRef("second");
  const views = { ...project.views,
    [view.viewId]: { ...view, entityOccurrences: { ...view.entityOccurrences,
      [copy]: { ...first, id: copy, geometry: { ...first.geometry, x: 310 } } } },
    [second]: { ...view, viewId: second },
  };
  return { ...fixture, project: { ...project, views }, viewId: view.viewId, second, copy };
}

export function setup(project: Project, storage = createMemoryEditorStorage(), overrides: Partial<ViewBinding> = {}) {
  const { pack, attach } = bundle(project.profile);
  const binding: ViewBinding = { ...createNestedFixture().binding, storage, project, profile: project.profile,
    actor: "editor", activeViewId: Object.values(project.views)[0]!.viewId, projectId: project.projectId,
    documentId: project.document.documentId, packVersion: pack.version, ...overrides };
  const scene = sourceForView(project, binding.activeViewId);
  const input: ViewAttachInput = {
    binding, pack, scene, isCurrent: () => true, slot: null, onDone() {}, onError() {}, onSnapshot() {},
    viewport: { transform: { x: 0, y: 0, zoom: 1 }, scrollLeft: 0, scrollTop: 0, width: 1440, height: 900, devicePixelRatio: 1 },
    now: () => 1234,
  };
  return { binding, scene, storage, input, open: (options: Partial<ViewAttachInput> = {}) => attach({ ...input, ...options }) };
}
