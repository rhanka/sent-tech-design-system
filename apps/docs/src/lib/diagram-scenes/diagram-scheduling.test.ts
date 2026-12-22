// The scheduling page shows an ArchiMate grouping that holds a card. The page
// must mount the engine scene, whose container folds, never a hand-made frame.
import { JSDOM } from "jsdom";
import { render } from "svelte/server";
import { expect, it } from "vitest";
import Page from "../../routes/components/diagram-scheduling/+page.svelte";

it("draws the grouping as a foldable container of the live figure", () => {
  const { document } = new JSDOM(render(Page).body).window;
  expect(document.querySelectorAll(".st-diagramSceneFigure")).toHaveLength(1);
  expect(document.querySelector("[data-scene-refused]")).toBeNull();
  const zones = [...document.querySelectorAll('[data-scene-kind="zone"]')];
  expect(zones.map((zone) => zone.getAttribute("data-scene-occurrence"))).toEqual(["occurrence:e.scope"]);
  expect(zones[0]!.querySelector("button[aria-expanded]")?.getAttribute("aria-label")).toBe("Replier Example scope");
  expect(document.querySelectorAll('[data-scene-kind="card"]')).toHaveLength(3);
  expect(document.querySelector('[data-scene-kind="card"] button[aria-expanded]')).toBeNull();
});
