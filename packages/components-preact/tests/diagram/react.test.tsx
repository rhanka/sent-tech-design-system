/** The emitted React figure: server markup, hydration, folds and ref handle. */
import { cleanup, fireEvent, render } from "@testing-library/react";
import { createRef } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { DiagramSceneFigure, type DiagramSceneFigureHandle } from "../../.react-emit/src/index.js";
import { scenes } from "./scenes.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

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
