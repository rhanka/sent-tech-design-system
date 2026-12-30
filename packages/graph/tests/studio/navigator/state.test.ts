import assert from "node:assert/strict";
import { test } from "vitest";
import { find, garden, hub, plot, settled, setup, widgets } from "./widget-fixture.js";

test("three steps back restore tab, group filter, position and title focus", async () => {
  const { navigator } = setup();
  await hub(navigator);
  const first = find(widgets(navigator), "group", group => group.count === "1,100 links");
  navigator.dispatch(first.action);
  const search = find(find(widgets(navigator), "group", group => group.label === first.label).children, "search");
  assert.equal(search.action.type, "group-text");
  if (search.action.type !== "group-text") assert.fail();
  navigator.dispatch({ ...search.action, text: "01" });
  navigator.dispatch({ type: "state-filter", state: "written" });
  navigator.dispatch({ type: "tab", tab: "record" });
  navigator.dispatch({ type: "scroll", position: 267 });
  await settled();
  const original = navigator.snapshot().state.place;
  assert.equal(original.screen, "object");

  for (const entry of plot.data.objects.filter(item => item.head.id !== garden.hub).slice(0, 3)) {
    navigator.dispatch({ type: "object", id: entry.head.id });
    await settled();
  }
  for (let index = 0; index < 3; index++) {
    navigator.dispatch({ type: "back" });
    await settled();
  }
  const restored = navigator.snapshot();
  assert.deepEqual(restored.state.place, original);
  const revived = setup({ state: JSON.parse(JSON.stringify(restored.state)) }).navigator;
  revived.start();
  await settled();
  assert.equal(find(revived.snapshot().widgets, "layout").tabs.selected, "record");
  assert.equal(revived.snapshot().state.place.scroll, 267);
  revived.destroy();
  assert.equal(restored.focus?.scroll, 267);
  assert.equal(find(restored.widgets, "layout").tabs.selected, "record");
  const group = find(widgets(navigator), "group", item => item.label === first.label);
  assert.equal(group.expanded, true);
  assert.equal(find(group.children, "search").value, "01");
  assert.equal(find(widgets(navigator), "button", item =>
    item.action.type === "state-filter" && item.action.state === "written").pressed, true);
  navigator.destroy();
});

test("returning to a group restores previous pages as well as scroll", async () => {
  const { navigator } = setup();
  await hub(navigator);
  const first = find(widgets(navigator), "group", group => group.count === "1,100 links");
  navigator.dispatch(first.action);
  const pressure = () => find(widgets(navigator), "group", group => group.label === first.label);
  navigator.dispatch(find(pressure().children, "button", action => action.action.type === "group-more").action);
  await settled();
  const lines = pressure().children.filter(item => item.kind === "line");
  assert.equal(lines.length, 60);
  navigator.dispatch({ type: "scroll", position: 1650 });
  navigator.dispatch(find(widgets(navigator), "button", item => item.action.type === "object" && item.label !== "Vanne V-12").action);
  await settled();
  navigator.dispatch({ type: "back" });
  await settled();
  assert.equal(pressure().children.filter(item => item.kind === "line").length, 60);
  assert.equal(navigator.snapshot().focus?.scroll, 1650);
  navigator.destroy();
});

test("back restores the previous table page and scroll", async () => {
  const { navigator } = setup();
  navigator.start();
  await settled();
  navigator.dispatch({ type: "table", objectType: "valve" });
  await settled();
  navigator.dispatch({ type: "page", direction: "next" });
  await settled();
  const page = find(widgets(navigator), "table");
  const object = find(widgets(navigator), "button", entry => entry.action.type === "object");
  navigator.dispatch({ type: "scroll", position: 426 });
  navigator.dispatch(object.action);
  await settled();
  navigator.dispatch({ type: "back" });
  await settled();
  assert.deepEqual(find(widgets(navigator), "table"), page);
  assert.equal(navigator.snapshot().focus?.scroll, 426);
  navigator.destroy();
});
