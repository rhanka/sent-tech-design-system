import assert from "node:assert/strict";
import { test } from "vitest";
import { createLocalSource, type NavigatorIntent, type StudioConfig } from "../../../src/studio/navigator/index.js";
import { find, garden, hub, partner, plot, settled, setup, widgets } from "./widget-fixture.js";

for (const kind of ["local", "service"] as const) {
  test(`${kind}: entry, responsive record and table screens use the same typed controls`, async () => {
    let editorOffers = 0;
    const intents: NavigatorIntent[] = [];
    const config: StudioConfig = {
      ...plot.config, views: [{ id: "future-view", label: "Drawing", edit: true }],
      toReview: [...plot.config.toReview!, { label: "Combined review", filters: [{ by: "review", in: [true] }], states: ["written"] }],
    };
    const { navigator } = setup({
      config, can: () => "allowed", editor: { async offer() { editorOffers++; return null; } },
      onIntent: event => intents.push(event),
    }, kind);
    assert.equal(find(widgets(navigator), "status").text, "Loading");
    navigator.start();
    await settled();
    const entry = widgets(navigator);
    assert.equal(find(entry, "heading", item => item.level === 1).text, "Ontology");
    assert.ok(find(entry, "heading", item => item.text === "To review"));
    const type = find(entry, "button", item => item.action.type === "table" && item.action.objectType === "valve");
    assert.equal(type.sign, config.types.valve!.sign);
    assert.equal(type.count, "140");
    const combined = find(entry, "button", item => item.label.startsWith("Combined review"));
    assert.match(combined.label, /9/u);
    navigator.dispatch(combined.action);
    await settled();
    assert.equal(find(widgets(navigator), "table").rows.length, 9);
    navigator.dispatch({ type: "back" });
    const review = find(widgets(navigator), "button", item => item.action.type === "review" && item.label.includes("9"));
    navigator.dispatch(review.action);
    await settled();
    assert.equal(find(widgets(navigator), "table").rows.length, 9);

    navigator.dispatch(type.action);
    await settled();
    assert.equal(find(widgets(navigator), "table").rows.length, 50);
    navigator.dispatch({ type: "page", direction: "next" });
    await settled();
    assert.equal(find(widgets(navigator), "table").rows.length, 50);
    navigator.dispatch({ type: "page", direction: "previous" });
    await settled();
    const sort = find(widgets(navigator), "table").columns[0]?.sort;
    assert.ok(sort);
    navigator.dispatch(sort.action);
    await settled();
    assert.equal(find(widgets(navigator), "table").columns[0]?.order, "ascending");
    navigator.dispatch(sort.action);
    await settled();
    assert.equal(find(widgets(navigator), "table").columns[0]?.order, "descending");
    const nameFilter = find(widgets(navigator), "search", item => item.action.type === "table-text");
    navigator.dispatch({ ...nameFilter.action, type: "table-text", text: "V-12" });
    await settled();
    assert.equal(find(widgets(navigator), "table").rows.length, 1);
    const object = find(widgets(navigator), "button", item => item.action.type === "object");
    navigator.dispatch(object.action);
    await settled();
    const frame = navigator.snapshot();
    const layout = find(frame.widgets, "layout");
    assert.ok(find(layout.rail, "heading", item => item.text === "Types"));
    assert.ok(find(layout.centre, "heading", item => item.text === "Neighbours"));
    assert.ok(find(layout.detail, "heading", item => item.text === "Record"));
    assert.deepEqual(layout.tabs.tabs.map(tab => tab.button.label), ["Record", "Neighbours"]);
    assert.equal(frame.focus?.target, "title");
    assert.equal(find(frame.widgets, "heading").text, "Vanne V-12");
    navigator.dispatch(layout.tabs.tabs[0]!.button.action);
    assert.equal(find(navigator.snapshot().widgets, "layout").tabs.selected, "record");
    assert.deepEqual(navigator.snapshot().focus, frame.focus);
    assert.equal(intents.at(-2)?.type, "open-object");
    assert.equal(intents.at(-1)?.type, "change-view");
    assert.equal(editorOffers, 0);
    assert.doesNotMatch(JSON.stringify(frame.widgets), /Drawing|future-view|edit-start/u);
    navigator.destroy();
  });

  test(`${kind}: live search displays exact totals, empty states and plain text names`, async () => {
    const { navigator } = setup({}, kind);
    navigator.start();
    await settled();
    navigator.dispatch({ type: "search", text: "V-12" });
    await settled();
    assert.equal(find(widgets(navigator), "table").rows.length, 1);
    assert.equal(find(widgets(navigator), "button", item => item.action.type === "object").label, "Vanne V-12");
    assert.equal(navigator.snapshot().focus, undefined);
    navigator.dispatch({ type: "search", text: "<img" });
    await settled();
    assert.equal(find(widgets(navigator), "button", item => item.action.type === "object").label,
      '<img src="x" onerror="garden()">');
    navigator.dispatch({ type: "search", text: "no matching fixture" });
    await settled();
    assert.equal(find(widgets(navigator), "table").rows.length, 0);
    assert.equal(find(widgets(navigator), "text", item => item.text === "0 objects").text, "0 objects");
    assert.ok(find(widgets(navigator), "text", item => item.text === "No results"));
    navigator.destroy();
  });
}

test("the partner view presents only the cut types, fields and totals", async () => {
  const { navigator } = setup({ config: partner.config, dataSource: createLocalSource(partner.data) });
  await hub(navigator);
  const current = widgets(navigator);
  assert.ok(find(current, "text", item => item.text === "4,257 links"));
  assert.equal(current.filter(item => item.kind === "group").length, 14);
  assert.doesNotMatch(JSON.stringify(current), /Privet|970731|Priority|mean\(input|reading of rules/u);
  assert.equal(current.some(item => item.kind === "button" && item.action.type === "table" && item.action.objectType === "rule"), false);
  navigator.destroy();
});

test("local and service build identical record widgets from the same answers", async () => {
  const local = setup().navigator;
  const service = setup({}, "service").navigator;
  async function open(navigator: typeof local, label: string) {
    navigator.start();
    await settled();
    const start = performance.now();
    await new Promise<void>(resolve => {
      const unsubscribe = navigator.subscribe(frame => {
        if (!frame.widgets.some(widget => widget.kind === "layout")) return;
        unsubscribe();
        process.stdout.write(`V-12 widgets (${label}): ${(performance.now() - start).toFixed(1)} ms\n`);
        resolve();
      });
      navigator.dispatch({ type: "object", id: garden.hub });
    });
  }
  await open(local, "local");
  await open(service, "fixture service");
  assert.deepEqual(service.snapshot().widgets, local.snapshot().widgets);
  local.destroy();
  service.destroy();
});
