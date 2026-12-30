import assert from "node:assert/strict";
import { test } from "vitest";
import { find, hub, plot, settled, setup, widgets } from "./widget-fixture.js";

test("each state has three independent marks and the settings and labels supply words", async () => {
  const { navigator } = setup({ locale: "fr", labels: { deduced: "Inféré" }, config: {
    ...plot.config, words: { written: { fr: "Consigné", en: "Recorded" } },
  } });
  await hub(navigator);
  const states = find(widgets(navigator), "group", item => item.count === "1 100 liens").states.map(item => item.mark);
  assert.equal(new Set(states.map(item => item.sign)).size, 5);
  assert.equal(new Set(states.map(item => item.line)).size, 5);
  assert.equal(new Set(states.map(item => item.label)).size, 5);
  assert.equal(states.find(item => item.state === "deduced")?.label, "Inféré");
  assert.equal(states.find(item => item.state === "written")?.label, "Consigné");
  navigator.destroy();
});

test("raw state words stay in Technique and inherited fields look uncited", async () => {
  const { navigator } = setup();
  await hub(navigator);
  const detail = find(widgets(navigator), "layout").detail;
  const fields = find(detail, "fields");
  const inherited = fields.entries.find(field => field.inherited);
  assert.ok(inherited);
  assert.ok(inherited.content.length);
  assert.ok(inherited.content.every(widget => widget.kind === "text"));
  assert.ok(find(detail, "text", widget => widget.text === "These passages cite the object."));
  const future = plot.data.objects.find(object => object.head.state === "future-state");
  assert.ok(future);
  navigator.dispatch({ type: "object", id: future.head.id });
  await settled();
  assert.equal(widgets(navigator).some(widget => widget.kind === "text" && widget.text.includes("future-state")), false);
  navigator.dispatch(find(find(widgets(navigator), "layout").detail, "fold", item => item.label === "Technical").action);
  assert.ok(find(widgets(navigator), "text", item => item.text === "Raw state: future-state"));
  navigator.destroy();
});
