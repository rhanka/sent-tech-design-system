import { fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { expect, it } from "vitest";
import { cooperation } from "@sentropic/diagram-canvas/editor";
import DiagramEditor from "./DiagramEditor.svelte";
import Reader from "./Reader.svelte";

const node = (root: Element, id: string) => root.querySelector<HTMLElement>(`[data-scene-occurrence="occurrence:${id}"]`);

it("reads a project on the live figure, at its authored geometry", async () => {
  const project = cooperation();
  const { container } = render(Reader, { props: { project } });
  await tick();
  expect(container.querySelectorAll(".live .st-diagramSceneFigure")).toHaveLength(1);
  expect(container.querySelector("[data-scene-refused]")).toBeNull();
  for (const { id, geometry } of Object.values(project.view.entityOccurrences)) {
    const { left, top, width, height } = node(container, id.slice("occurrence:".length))!.style;
    expect([left, top, width, height].map(parseFloat)).toEqual([geometry.x, geometry.y, geometry.width, geometry.height]);
  }
  expect(container.querySelectorAll("[data-archimate-live-edge]")).toHaveLength(4);
  // The static drawing remains for the printed page alone.
  expect(container.querySelectorAll("figure > svg.printed")).toHaveLength(1);
});

it("folds the desk that holds cards, never a card", async () => {
  const project = cooperation();
  const before = JSON.stringify(project);
  const { container } = render(Reader, { props: { project } });
  await tick();
  expect(container.querySelectorAll("button[aria-expanded]")).toHaveLength(1);
  await fireEvent.click(node(container, "dispatch-desk")!.querySelector("button[aria-expanded]")!);
  await tick();
  expect(node(container, "library")).toBeNull();
  expect(node(container, "dispatch")).toBeNull();
  expect(node(container, "courier")).not.toBeNull();
  expect(JSON.stringify(project)).toBe(before);
});

it("shows the live reader in a host without storage and leaves the screen to the editor otherwise", async () => {
  const reader = render(DiagramEditor);
  await tick();
  expect(reader.container.querySelectorAll(".st-diagramSceneFigure")).toHaveLength(1);
  reader.unmount();
  const editor = render(DiagramEditor, { props: { storage: { read: async () => undefined, write: async () => true } as never } });
  await tick();
  expect(editor.container.querySelector(".st-diagramSceneFigure")).toBeNull();
});
