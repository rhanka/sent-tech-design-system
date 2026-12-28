/** The emitted React figure: server markup, hydration, folds and ref handle. */
import { cleanup, fireEvent, render } from "@testing-library/react";
import { createRef } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { legendWordLocales, legendWordsCases } from "../../../diagram-canvas/test-support/legendWordsFixture.js";
import { DiagramSceneFigure, type DiagramSceneFigureHandle } from "../../.react-emit/src/index.js";
import { scenes } from "./scenes.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

for (const locale of legendWordLocales) {
  it.each(legendWordsCases(locale))(`${locale} React: $name`, ({ props, rows, authored }) => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(<DiagramSceneFigure {...props} />);
    const legend = container.querySelector(authored ? "[data-authored-legend]" : "[data-scene-legend]");
    expect(Array.from(legend?.querySelectorAll(".st-diagramSceneFigure-legendLabel") ?? [], row => row.textContent)).toEqual(rows);
    expect(Boolean(legend)).toBe(rows.length > 0);
    if (authored) {
      expect(container.querySelector(".st-diagramSceneFigure-legendKeyText")?.textContent).toBe("Core Services");
      expect(container.querySelector("[data-scene-legend]")).toBeNull();
    }
  });
}

it.each(["lab", "archimate organization"])("%s: renders on the server, hydrates without a mismatch, folds", (name) => {
  const { defaultFolds, ...scene } = scenes[name];
  const handle = createRef<DiagramSceneFigureHandle>();
  const figure = <DiagramSceneFigure ref={handle} {...scene} defaultFolds={defaultFolds} cameraTransitionMs={0} title="Scene" />;
  const container = document.createElement("div");
  document.body.append(container);
  container.innerHTML = renderToString(figure);
  const boxes = () => container.querySelectorAll("[data-scene-occurrence]").length;
  const folded = boxes();
  expect(folded).toBeGreaterThan(0);

  const errors = vi.spyOn(console, "error");
  render(figure, { container, hydrate: true });
  expect(errors).not.toHaveBeenCalled();
  expect(boxes()).toBe(folded);
  fireEvent.click(container.querySelector("button[aria-expanded=false]")!);
  expect(boxes()).toBeGreaterThan(folded);
  expect(handle.current!.getCamera().zoom).toBe(Number(container.querySelector("figure")!.dataset["zoom"]));
  expect(errors).not.toHaveBeenCalled();
});
