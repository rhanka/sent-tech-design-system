import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
// The design system reaches the semantic model through its build output: the
// layering guard keeps the package specifier out of design system sources.
import {
  createDocument,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  m3ProfileRegistry,
  shippedExecutorBindings,
  text,
} from "../../../diagram-core/dist/index.js";
import DiagramSceneFigure, {
  type DiagramEditorLoaded,
  type DiagramEditorProfile,
  type DiagramSceneEditingCapability,
  type DiagramSceneFigureProps,
} from "./DiagramSceneFigure.svelte";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("MutationObserver", class { observe() {} disconnect() {} takeRecords() { return []; } });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1280 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

type Loader = DiagramSceneEditingCapability["load"];

/** A loader spy that never resolves: the activation stays pending. */
function pendingLoader(): ReturnType<typeof vi.fn<Loader>> {
  return vi.fn<Loader>(() => new Promise<DiagramEditorLoaded>(() => {}));
}

/** A loader spy that must never be called. */
function unusedLoader(): ReturnType<typeof vi.fn<Loader>> {
  return vi.fn<Loader>();
}

/** A single-profile scene: one card, the smallest source. */
function genericScene(profileRefs: readonly string[] = ["generic@2"]) {
  const document = {
    ...createDocument({
      documentId: documentRef("figure-editing"),
      profileRefs: [...profileRefs] as never,
    }),
    entities: {
      [entityRef("solo")]: {
        id: entityRef("solo"),
        profile: profileRefs[0] ?? "generic@2",
        type: "node",
        attributes: { name: text("Solo") },
      },
    },
  };
  return {
    document,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities: { "occurrence:e.solo": { form: "card", text: { title: "Solo", body: "One card" } } },
      legends: {},
      categoryTokens: [],
    },
  } as unknown as DiagramSceneFigureProps;
}

/** A capability whose profile is deliberately outside the supported set. */
function capabilityFor(profile: string, load: Loader): DiagramSceneEditingCapability {
  return { enabled: true, profile: profile as DiagramEditorProfile, binding: {}, load };
}

const editButton = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>(".st-diagramSceneFigure-edit");

describe("DiagramSceneFigure editing capability (V01)", () => {
  it("exposes no Edit control on a default figure and never calls a loader", async () => {
    const load = unusedLoader();
    const view = render(DiagramSceneFigure, { ...genericScene(), editing: undefined });
    await tick();
    expect(editButton(view.container)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("exposes no Edit control when the capability is disabled", async () => {
    const load = unusedLoader();
    const view = render(DiagramSceneFigure, {
      ...genericScene(),
      editing: { enabled: false, profile: "generic@2", binding: {}, load },
    });
    await tick();
    expect(editButton(view.container)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("exposes no Edit control when the binding profile does not match the displayed source", async () => {
    const load = unusedLoader();
    const view = render(DiagramSceneFigure, {
      ...genericScene(),
      editing: { enabled: true, profile: "archimate@2", binding: {}, load },
    });
    await tick();
    expect(editButton(view.container)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("exposes no Edit control for an unsupported single-profile source", async () => {
    const load = unusedLoader();
    const view = render(DiagramSceneFigure, {
      ...genericScene(["state@1"]),
      editing: capabilityFor("state@1", load),
    });
    await tick();
    expect(editButton(view.container)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("exposes no Edit control for a multi-profile source", async () => {
    const load = unusedLoader();
    const view = render(DiagramSceneFigure, {
      ...genericScene(["generic@2", "archimate@2"]),
      editing: { enabled: true, profile: "generic@2", binding: {}, load },
    });
    await tick();
    expect(editButton(view.container)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("exposes Edit after hydration for an enabled capability on a matching supported source", async () => {
    const load = pendingLoader();
    const view = render(DiagramSceneFigure, {
      ...genericScene(),
      editing: { enabled: true, profile: "generic@2", binding: { project: "p1" }, load },
    });
    await tick();
    const button = editButton(view.container);
    expect(button).not.toBeNull();
    // The reading path never loads editor code: hydration alone calls nothing.
    expect(load).not.toHaveBeenCalled();
  });

  it("calls the host loader once per activation with the matching profile", async () => {
    const load = pendingLoader();
    const view = render(DiagramSceneFigure, {
      ...genericScene(),
      editing: { enabled: true, profile: "generic@2", binding: {}, load },
    });
    await tick();
    const button = editButton(view.container)!;
    await fireEvent.click(button);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith("generic@2");
    // A second click while the first load is still pending is not a new activation.
    await fireEvent.click(button);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keeps editor code out of the reading path: no static editor import in the figure source", () => {
    const thisDir = import.meta.url.startsWith("file://")
      ? dirname(fileURLToPath(import.meta.url).replace(/^\/@fs(?=\/)/, ""))
      : dirname(new URL(import.meta.url).pathname.replace(/^\/@fs(?=\/)/, ""));
    const source = readFileSync(resolve(thisDir, "DiagramSceneFigure.svelte"), "utf8");
    const imports = [...source.matchAll(/^\s*import\s[^;]*?from\s+"([^"]+)"/gm)].map((match) => match[1]);
    for (const specifier of imports) {
      expect(specifier).not.toMatch(/diagram-editor/);
      expect(specifier).not.toMatch(/@sentropic\/diagram-canvas\/editor/);
    }
    // The loader is reached only through the host-supplied capability value.
    expect(source).not.toMatch(/import\s*\(\s*["'][^"']*diagram-editor/);
  });
});
