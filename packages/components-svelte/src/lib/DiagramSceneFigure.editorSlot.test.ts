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
  type DiagramEditorAttachment,
  type DiagramEditorLoaded,
  type DiagramEditorSlotContext,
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

/** A single-profile generic@2 scene: one card, the smallest supported source. */
function genericScene() {
  const document = {
    ...createDocument({ documentId: documentRef("figure-editor-slot"), profileRefs: ["generic@2"] }),
    entities: {
      [entityRef("solo")]: {
        id: entityRef("solo"),
        profile: "generic@2",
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

type Attach = DiagramEditorLoaded["attach"];

interface FakeEditor {
  attach: ReturnType<typeof vi.fn<Attach>>;
  attachment: DiagramEditorAttachment & { dispose: ReturnType<typeof vi.fn<() => void>> };
}

function fakeEditor(): FakeEditor {
  const dispose = vi.fn<() => void>();
  const attachment: FakeEditor["attachment"] = { dispose };
  const attach = vi.fn<Attach>((_slot: HTMLElement, _context: DiagramEditorSlotContext) => attachment);
  return { attach, attachment };
}

/** A loader resolving to the fake editor. */
function resolvingLoader(editor: FakeEditor): DiagramSceneEditingCapability["load"] {
  return vi.fn(async () => ({ attach: editor.attach }));
}

/** A loader whose promise the test resolves or rejects by hand. */
function deferredLoader() {
  let resolve!: (value: DiagramEditorLoaded) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<DiagramEditorLoaded>((res, rej) => { resolve = res; reject = rej; });
  const load = vi.fn(() => promise);
  return { load, resolve, reject };
}

const editButton = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>(".st-diagramSceneFigure-edit");
const doneButton = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>(".st-diagramSceneFigure-done");
const editorSlot = (container: HTMLElement) =>
  container.querySelector<HTMLElement>(".st-diagramSceneFigure-editorSlot");

async function flush(): Promise<void> {
  await tick();
  await Promise.resolve();
  await tick();
}

describe("DiagramSceneFigure editor slot lifecycle (V02)", () => {
  it("attaches the loaded editor to a slot inside the figure, passing the binding and the reader context", async () => {
    const editor = fakeEditor();
    const binding = { project: "p1", view: "v1" };
    const view = render(DiagramSceneFigure, {
      ...genericScene(),
      editing: { enabled: true, profile: "generic@2", binding, load: resolvingLoader(editor) },
    });
    await flush();
    await fireEvent.click(editButton(view.container)!);
    await flush();
    expect(editor.attach).toHaveBeenCalledTimes(1);
    const [slot, context] = editor.attach.mock.calls[0]!;
    expect(slot).toBe(editorSlot(view.container));
    expect(view.container.contains(slot)).toBe(true);
    expect(context.binding).toBe(binding);
    expect(context.profile).toBe("generic@2");
    expect(typeof context.getCamera).toBe("function");
    expect(context.getCamera().zoom).toBeGreaterThan(0);
    expect(context.viewport).toBe(view.container.querySelector(".st-diagramSceneFigure-viewport"));
    // The reader stays mounted: one camera, one drawing, no nested figure.
    expect(view.container.querySelectorAll("figure")).toHaveLength(1);
    expect(view.container.querySelector(".st-diagramSceneFigure-viewport")).not.toBeNull();
    expect(editor.attachment.dispose).not.toHaveBeenCalled();
  });

  it("done disposes the attachment, removes the slot and returns focus to the Edit control", async () => {
    const editor = fakeEditor();
    const view = render(DiagramSceneFigure, {
      ...genericScene(),
      editing: { enabled: true, profile: "generic@2", binding: {}, load: resolvingLoader(editor) },
    });
    await flush();
    const edit = editButton(view.container)!;
    await fireEvent.click(edit);
    await flush();
    const done = doneButton(view.container);
    expect(done).not.toBeNull();
    done!.focus();
    await fireEvent.click(done!);
    await flush();
    expect(editor.attachment.dispose).toHaveBeenCalledTimes(1);
    expect(editorSlot(view.container)).toBeNull();
    expect(doneButton(view.container)).toBeNull();
    expect(editButton(view.container)).not.toBeNull();
    expect(view.container.ownerDocument.activeElement).toBe(editButton(view.container));
    // The reader is intact and usable after Done.
    expect(view.container.querySelector(".st-diagramSceneFigure-viewport")).not.toBeNull();
  });

  it("a slow import that resolves after revocation never attaches", async () => {
    const editor = fakeEditor();
    const deferred = deferredLoader();
    const props = {
      ...genericScene(),
      editing: { enabled: true, profile: "generic@2" as const, binding: {}, load: deferred.load },
    };
    const view = render(DiagramSceneFigure, props);
    await flush();
    await fireEvent.click(editButton(view.container)!);
    await flush();
    expect(deferred.load).toHaveBeenCalledTimes(1);
    // The host revokes the capability while the import is still in flight.
    await view.rerender({ ...props, editing: { enabled: false, profile: "generic@2" as const, binding: {}, load: deferred.load } });
    await flush();
    deferred.resolve({ attach: editor.attach });
    await flush();
    expect(editor.attach).not.toHaveBeenCalled();
    expect(editor.attachment.dispose).not.toHaveBeenCalled();
    expect(editorSlot(view.container)).toBeNull();
    expect(editButton(view.container)).toBeNull();
    // The reader never stopped working.
    expect(view.container.querySelector(".st-diagramSceneFigure-viewport")).not.toBeNull();
  });

  it("revocation while active disposes the attachment and removes the slot", async () => {
    const editor = fakeEditor();
    const props = {
      ...genericScene(),
      editing: { enabled: true, profile: "generic@2" as const, binding: {}, load: resolvingLoader(editor) },
    };
    const view = render(DiagramSceneFigure, props);
    await flush();
    await fireEvent.click(editButton(view.container)!);
    await flush();
    expect(editorSlot(view.container)).not.toBeNull();
    await view.rerender({ ...props, editing: undefined });
    await flush();
    expect(editor.attachment.dispose).toHaveBeenCalledTimes(1);
    expect(editorSlot(view.container)).toBeNull();
    expect(view.container.querySelector(".st-diagramSceneFigure-viewport")).not.toBeNull();
  });

  it("a failed import leaves the reader working, explains locally and allows a retry", async () => {
    const deferred = deferredLoader();
    const view = render(DiagramSceneFigure, {
      ...genericScene(),
      editing: { enabled: true, profile: "generic@2", binding: {}, load: deferred.load },
    });
    await flush();
    await fireEvent.click(editButton(view.container)!);
    await flush();
    deferred.reject(new Error("network down"));
    await flush();
    // A local explanation, not a broken reader.
    const alert = view.container.querySelector("[role='alert'].st-diagramSceneFigure-editorError");
    expect(alert).not.toBeNull();
    expect(alert!.textContent).toContain("network down");
    expect(view.container.querySelector(".st-diagramSceneFigure-viewport")).not.toBeNull();
    expect(view.container.querySelector("[data-scene-refused]")).toBeNull();
    // The Edit control comes back: the activation ended with the failure.
    expect(editButton(view.container)).not.toBeNull();
    expect(doneButton(view.container)).toBeNull();
    // A retry calls the loader again.
    await fireEvent.click(editButton(view.container)!);
    await flush();
    expect(deferred.load).toHaveBeenCalledTimes(2);
  });

  it("unmounting the figure while active disposes the attachment", async () => {
    const editor = fakeEditor();
    const view = render(DiagramSceneFigure, {
      ...genericScene(),
      editing: { enabled: true, profile: "generic@2", binding: {}, load: resolvingLoader(editor) },
    });
    await flush();
    await fireEvent.click(editButton(view.container)!);
    await flush();
    expect(editorSlot(view.container)).not.toBeNull();
    view.unmount();
    expect(editor.attachment.dispose).toHaveBeenCalledTimes(1);
  });

  it("unmounting while an import is in flight never attaches afterwards", async () => {
    const editor = fakeEditor();
    const deferred = deferredLoader();
    const view = render(DiagramSceneFigure, {
      ...genericScene(),
      editing: { enabled: true, profile: "generic@2", binding: {}, load: deferred.load },
    });
    await flush();
    await fireEvent.click(editButton(view.container)!);
    await flush();
    view.unmount();
    deferred.resolve({ attach: editor.attach });
    await flush();
    expect(editor.attach).not.toHaveBeenCalled();
  });

  it("replacing the capability on the same profile invalidates a pending load (never attaches stale)", async () => {
    const staleEditor = fakeEditor();
    const freshEditor = fakeEditor();
    const stale = deferredLoader();
    const fresh = deferredLoader();
    const props = {
      ...genericScene(),
      editing: { enabled: true, profile: "generic@2" as const, binding: { project: "old" }, load: stale.load },
    };
    const view = render(DiagramSceneFigure, props);
    await flush();
    await fireEvent.click(editButton(view.container)!);
    await flush();
    expect(stale.load).toHaveBeenCalledTimes(1);
    // The host replaces the capability while staying enabled on the same
    // profile: new binding, new loader. The in-flight stale load must never
    // attach (V02: after replacement, never attaches).
    await view.rerender({
      ...props,
      editing: { enabled: true, profile: "generic@2" as const, binding: { project: "new" }, load: fresh.load },
    });
    await flush();
    stale.resolve({ attach: staleEditor.attach });
    await flush();
    expect(staleEditor.attach).not.toHaveBeenCalled();
    // The phase returned to idle: the Edit control is clickable again and a
    // fresh activation uses the NEW capability.
    expect(editButton(view.container)).not.toBeNull();
    expect(doneButton(view.container)).toBeNull();
    await fireEvent.click(editButton(view.container)!);
    await flush();
    expect(fresh.load).toHaveBeenCalledTimes(1);
    fresh.resolve({ attach: freshEditor.attach });
    await flush();
    expect(freshEditor.attach).toHaveBeenCalledTimes(1);
    const [, context] = freshEditor.attach.mock.calls[0]!;
    expect(context.binding).toEqual({ project: "new" });
  });

  it("replacing the capability while active disposes the stale attachment", async () => {
    const staleEditor = fakeEditor();
    const freshEditor = fakeEditor();
    const props = {
      ...genericScene(),
      editing: {
        enabled: true,
        profile: "generic@2" as const,
        binding: { project: "old" },
        load: resolvingLoader(staleEditor),
      },
    };
    const view = render(DiagramSceneFigure, props);
    await flush();
    await fireEvent.click(editButton(view.container)!);
    await flush();
    expect(editorSlot(view.container)).not.toBeNull();
    expect(staleEditor.attachment.dispose).not.toHaveBeenCalled();
    // Same profile, still enabled, but a new binding and loader: the live
    // attachment against the stale binding must be disposed.
    await view.rerender({
      ...props,
      editing: {
        enabled: true,
        profile: "generic@2" as const,
        binding: { project: "new" },
        load: resolvingLoader(freshEditor),
      },
    });
    await flush();
    expect(staleEditor.attachment.dispose).toHaveBeenCalledTimes(1);
    expect(editorSlot(view.container)).toBeNull();
    expect(doneButton(view.container)).toBeNull();
    expect(editButton(view.container)).not.toBeNull();
  });

  it("a synchronous throw from attach resets the phase and shows a local error", async () => {
    const throwing = {
      attach: vi.fn<Attach>(() => {
        throw new Error("attach exploded");
      }),
    };
    const view = render(DiagramSceneFigure, {
      ...genericScene(),
      editing: { enabled: true, profile: "generic@2", binding: {}, load: resolvingLoader(throwing as unknown as FakeEditor) },
    });
    await flush();
    await fireEvent.click(editButton(view.container)!);
    await flush();
    // No unhandled rejection, no permanently stuck "loading" phase: the
    // activation exits to idle with a local explanation and the Edit control
    // comes back (a retry is possible).
    const alert = view.container.querySelector("[role='alert'].st-diagramSceneFigure-editorError");
    expect(alert).not.toBeNull();
    expect(alert!.textContent).toContain("attach exploded");
    expect(editButton(view.container)).not.toBeNull();
    expect(doneButton(view.container)).toBeNull();
    expect(editorSlot(view.container)).toBeNull();
    // The reader never stopped working.
    expect(view.container.querySelector(".st-diagramSceneFigure-viewport")).not.toBeNull();
  });
});
