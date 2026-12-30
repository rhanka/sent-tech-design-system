import assert from "node:assert/strict";
import { createGarden } from "../../../fixtures/studio-garden/garden.js";
import { cutGarden } from "../../../fixtures/studio-garden/cut.js";
import { createGardenSession, gardenFetch } from "../../../fixtures/studio-garden/server.js";
import {
  createLocalSource, createServiceSource, createStudioNavigator,
  type NavigatorWidget, type StudioNavigator, type StudioNavigatorProps,
} from "../../../src/studio/navigator/index.js";

export const garden = createGarden();
export const plot = cutGarden(garden, "garden");
export const partner = cutGarden(garden, "partner");

export function setup(overrides: Partial<StudioNavigatorProps> = {}, kind: "local" | "service" = "local") {
  const source = kind === "local" ? createLocalSource(plot.data)
    : createServiceSource({ base: "/garden", fetch: gardenFetch(createGardenSession(garden, "garden")) });
  const navigator = createStudioNavigator({ config: plot.config, dataSource: source, locale: "en", ...overrides });
  return { navigator, source };
}

export async function settled() {
  await new Promise<void>(resolve => setImmediate(resolve));
}

export function flatten(widgets: NavigatorWidget[]): NavigatorWidget[] {
  return widgets.flatMap(widget => {
    switch (widget.kind) {
      case "layout": return [widget, ...flatten([
        ...widget.path, ...widget.rail, ...widget.centre, widget.tabs, ...widget.detail,
      ])];
      case "actions":
      case "catalogue":
      case "fold":
      case "group":
      case "line": return [widget, ...flatten(widget.children)];
      case "table": return [widget, ...flatten(widget.rows.flatMap(row => row.cells.flat()))];
      case "fields": return [widget, ...flatten(widget.entries.flatMap(entry => entry.content))];
      case "path": return [widget, ...widget.steps];
      case "quote": return widget.source ? [widget, widget.source] : [widget];
      case "status": return widget.button ? [widget, widget.button] : [widget];
      default: return [widget];
    }
  });
}

export function widgets(navigator: StudioNavigator): NavigatorWidget[] {
  return flatten(navigator.snapshot().widgets);
}

export function find<K extends NavigatorWidget["kind"]>(
  entries: NavigatorWidget[], kind: K, predicate: (widget: Extract<NavigatorWidget, { kind: K }>) => boolean = () => true,
): Extract<NavigatorWidget, { kind: K }> {
  const match = entries.find((widget): widget is Extract<NavigatorWidget, { kind: K }> =>
    widget.kind === kind && predicate(widget as Extract<NavigatorWidget, { kind: K }>));
  assert.ok(match, `expected a ${kind} widget`);
  return match;
}

export async function hub(navigator: StudioNavigator) {
  navigator.start();
  navigator.dispatch({ type: "object", id: garden.hub });
  await settled();
}
