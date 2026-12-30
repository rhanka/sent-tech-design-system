import assert from "node:assert/strict";
import { test } from "vitest";
import { flatten, find, garden, hub, settled, setup, widgets } from "./widget-fixture.js";

test("contested fields show both values, and the unknown field retains its question", async () => {
  const { navigator } = setup();
  await hub(navigator);
  const fields = find(find(widgets(navigator), "layout").detail, "fields").entries;
  const contested = fields.find(field => field.content.some(entry => entry.kind === "state" && entry.mark.state === "contested"));
  assert.ok(contested);
  assert.ok(find(contested.content, "text", entry => entry.text === "4 bar"));
  assert.ok(find(contested.content, "text", entry => entry.text === "5 bar"));
  assert.ok(find(flatten(find(widgets(navigator), "layout").detail), "text", item => item.text.includes("When is the next inspection?")));
  const ref = find(contested.content, "fold", item => item.action.type === "passage" && item.action.ref.id === garden.passages.located[1].id);
  navigator.dispatch(ref.action);
  await settled();
  const quote = find(widgets(navigator), "quote");
  assert.match(quote.excerpt, /trial pressure/u);
  assert.match(quote.place, /G6/u);
  assert.equal(quote.precision, "Precision: Cell");
  assert.equal(quote.source?.disabled, true);
  navigator.destroy();
});

test("missing locations and withheld excerpts have distinct words", async () => {
  const { navigator } = setup();
  await hub(navigator);
  for (const id of [garden.passages.missingPlace.id, garden.passages.withheld.id]) {
    const fold = find(widgets(navigator), "fold", item => item.action.type === "passage" && item.action.ref.id === id);
    navigator.dispatch(fold.action);
    await settled();
    const quote = find(widgets(navigator), "quote");
    if (id === garden.passages.missingPlace.id) assert.equal(quote.place, "Location not supplied");
    else {
      assert.equal(quote.excerpt, "Excerpt withheld");
      assert.equal(quote.source, undefined);
    }
    navigator.dispatch(fold.action);
  }
  navigator.destroy();
});

test("deduced links offer a reason and copy their sentence, state and place", async () => {
  const { navigator } = setup({ locale: "fr" });
  await hub(navigator);
  const group = find(widgets(navigator), "group", item => item.count === "1 100 liens");
  navigator.dispatch(group.action);
  const current = find(widgets(navigator), "group", item => item.label === group.label);
  const line = find(current.children, "line", line => line.children.some(item => item.kind === "state" && item.mark.state === "deduced"));
  const why = find(line.children, "fold", item => item.label === "Pourquoi ?");
  navigator.dispatch(why.action);
  assert.ok(find(widgets(navigator), "text", item => item.text.includes("ambiguous grounding")));
  navigator.dispatch(find(line.children, "button", item => item.action.type === "copy").action);
  await settled();
  const copied = navigator.snapshot().clipboard?.text ?? "";
  assert.match(copied, /Déduit/u);
  assert.ok(copied.includes(current.label));
  assert.match(copied, /paragraph 3/u);
  navigator.destroy();
});

test("a hosted excerpt is available before an explicit request for its source", async () => {
  let calls = 0;
  const { navigator, source } = setup({}, "service");
  navigator.update({
    dataSource: { ...source, passage(id, signal) { calls++; return source.passage(id, signal); } },
    can: () => "allowed", renderSource: () => null,
  });
  await hub(navigator);
  navigator.dispatch(find(widgets(navigator), "group", item => item.count === "1,100 links").action);
  navigator.dispatch({ type: "state-filter", state: "unknown" });
  await settled();
  navigator.dispatch(find(widgets(navigator), "fold", item =>
    item.action.type === "passage" && item.action.ref.id === garden.passages.hosted.id).action);
  await settled();
  assert.equal(calls, 1);
  const quote = find(widgets(navigator), "quote");
  assert.match(quote.excerpt, /Check the dial/u);
  assert.ok(quote.source);
  assert.equal(widgets(navigator).some(widget => widget.kind === "slot"), false);
  navigator.dispatch(quote.source.action);
  await settled();
  assert.equal(calls, 2);
  assert.equal(find(widgets(navigator), "slot").name, "source");
  navigator.update({ can: () => "hidden" });
  assert.equal(widgets(navigator).some(widget => widget.kind === "slot"), false);
  navigator.destroy();
});
