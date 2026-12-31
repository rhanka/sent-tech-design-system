import { expect, it, vi } from "vitest";
import { DiagramViewHost, sourceForView, type DiagramViewProps } from "../../src/views/host.js";
import { bundle } from "../../src/editor/controller.js";
import { archimateDrawing, atlasDrawing } from "./action-fixture.js";
import { setup } from "./session-fixture.js";

function reader() {
  const host = new DiagramViewHost(vi.fn());
  const rect = { left: 0, top: 0, width: 800, height: 480 };
  const stage = {
    clientWidth: 800, clientHeight: 480, scrollLeft: 0, scrollTop: 0,
    style: { setProperty: vi.fn() }, ownerDocument: { defaultView: null }, parentElement: null,
    hasPointerCapture: () => false, setPointerCapture: vi.fn(), releasePointerCapture: vi.fn(),
    getBoundingClientRect: () => rect, querySelector: () => ({ getBoundingClientRect: () => rect }),
  };
  const render = (props: DiagramViewProps) => {
    const frame = host.render(props);
    expect(frame.error).toBeUndefined();
    host.commit(frame, stage, vi.fn());
    return frame;
  };
  return { host, stage, render, edit: () => host.edit(stage, async () => {}) };
}

it("keeps a reader-only summary through activation, expand and discard", async () => {
  const seed = setup(archimateDrawing());
  const editor = await seed.open();
  editor.perform({ kind: "add", type: "business-role", name: "Publisher", at: { x: 0, y: 0 } });
  const { scene, binding, storage } = setup(editor.snapshot().project);
  const props = { prefix: "flat-", title: "Library", scene, editing: { enabled: true, binding, load: async () => bundle(binding.profile) } };
  const { host, stage, render, edit } = reader();
  const initial = render(props);
  host.command(stage, "fold");
  const summary = render(props);
  expect(summary.plan).not.toEqual(initial.plan);
  expect(summary.controls.at(-1)?.label).toBe("Expand all");
  expect(storage.reads).toBe(0);
  await edit();
  expect(render(props).plan).toEqual(summary.plan);
  host.command(stage, "fold");
  expect(render(props).plan).toEqual(initial.plan);
  await edit();
  render(props).panel!.actions.find(b => b.id === "discard")!.run();
  expect(render(props).plan).toEqual(summary.plan);
  expect(storage.writes).toBe(0);
});

it("echoes accepted drafts without a camera reset, and releases the draft on discard", async () => {
  const { project, viewId, copy } = atlasDrawing();
  const { scene, binding, storage } = setup(project);
  const { host, stage, render, edit } = reader();
  const exits = vi.fn();
  const capability = { enabled: true, binding, load: async () => bundle(binding.profile) };
  let props: DiagramViewProps = { prefix: "echo-", scene, editing: capability, onDone: exits,
    onSnapshot(snapshot) {
      props = { ...props, scene: sourceForView(snapshot.project, viewId),
        editing: { ...capability, binding: { ...binding, project: snapshot.project } } };
    } };
  const initial = render(props);
  stage.scrollLeft = 42;
  await edit();
  const panel = render(props).panel!;
  panel.fields.find(f => f.id === "selection")!.set(copy);
  render(props).panel!.actions.find(b => b.id === "ArrowRight")!.run();
  expect(render(props).plan!.facts).not.toEqual(initial.plan!.facts);
  expect(stage.scrollLeft).toBe(42);
  expect(exits).not.toHaveBeenCalled();
  await edit();
  render(props).panel!.actions.find(b => b.id === "discard")!.run();
  expect(render(props).plan).toEqual(initial.plan);
  expect(storage.writes).toBe(0);
  expect(exits).toHaveBeenCalledExactlyOnceWith("user");
});

it("does not attach a slow loader to a different view of the same project", async () => {
  const { project, second } = atlasDrawing();
  const { scene, binding, storage } = setup(project);
  const { render, edit } = reader();
  let resume!: () => void;
  const ready = new Promise<void>(resolve => { resume = resolve; });
  const editing = { enabled: true, binding, load: async () => { await ready; return bundle(binding.profile); } };
  render({ prefix: "a-", scene, editing });
  const pending = edit();
  const next = { prefix: "b-", scene: sourceForView(project, second),
    editing: { ...editing, binding: { ...binding, activeViewId: second } } };
  render(next);
  resume();
  await pending;
  expect(render(next).edit?.label).toBe("Edit");
  expect(storage.reads).toBe(0);
});

it("keeps the draft, selection, unsubmitted field and history through a live language change", async () => {
  const { project, copy } = atlasDrawing();
  const { scene, binding, storage } = setup(project);
  const { render, edit } = reader();
  const exits = vi.fn();
  const props = { prefix: "language-", scene, locale: "en", onDone: exits,
    editing: { enabled: true, binding, load: async () => bundle(binding.profile) } };
  render(props);
  await edit();
  render(props).panel!.fields.find(f => f.id === "selection")!.set(copy);
  render(props).panel!.actions.find(b => b.id === "ArrowRight")!.run();
  render(props).panel!.fields.find(f => f.id === "name")!.set("Work in progress");
  const fr = { ...props, locale: "FR-ca" };
  render(fr);
  const panel = render(fr).panel!;
  expect(panel.status).toBe("Non enregistré");
  expect(panel.fields.find(f => f.id === "name")).toMatchObject({ label: "Nom", value: "Work in progress" });
  expect(panel.fields.find(f => f.id === "selection")!.value).toBe(copy);
  expect(panel.fields.find(f => f.id === "type")!.options![0]!.label).toBe("Carte");
  expect(panel.history[0]).toMatchObject({ label: "Annuler", disabled: false });
  expect(storage.reads).toBe(1);
  expect(storage.writes).toBe(0);
  expect(exits).not.toHaveBeenCalled();
  panel.modes.find(b => b.id === "add")!.run();
  render(fr).panel!.fields.find(f => f.id === "search")!.set("carte");
  render(props);
  const add = render(props).panel!;
  expect(add.fields.find(f => f.id === "type")!.options).toContainEqual({ value: "node", label: "Card" });
  expect(add.fields.find(f => f.id === "search")!.value).toBe("carte");
});

it("uses French for an uppercase French locale when the lazy import fails", async () => {
  const { scene, binding } = setup(atlasDrawing().project);
  const { render, edit } = reader();
  const onEditorError = vi.fn();
  const props = { prefix: "failure-", scene, locale: "FR", onEditorError,
    editing: { enabled: true, binding, load: async () => { throw Error("offline"); } } };
  render(props);
  await edit();
  expect(render(props).notice).toMatch(/^Impossible/);
  expect(onEditorError).toHaveBeenCalledWith(render(props).notice);
});

it("prompts on a typed name before Rename and preserves it through Keep editing and Save", async () => {
  const { project, copy } = atlasDrawing();
  const { scene, binding, storage } = setup(project);
  const { render, edit } = reader();
  const exits = vi.fn();
  const props = { prefix: "typed-", scene, selected: copy, onDone: exits,
    editing: { enabled: true, binding, load: async () => bundle(binding.profile) } };
  render(props);
  await edit();
  const panel = () => render(props).panel!;
  const field = () => panel().fields.find(f => f.id === "name")!;
  field().set("Library 2");
  await edit();
  expect(panel().confirm).toBe(true);
  panel().actions.find(b => b.id === "cancel")!.run();
  expect(field().value).toBe("Library 2");
  expect(storage.writes).toBe(0);
  await edit();
  panel().save.run();
  await vi.waitFor(() => expect(exits).toHaveBeenCalledExactlyOnceWith("user"));
  expect(storage.writes).toBe(1);
  expect(render(props).plan!.root.children!.find(s => s.attrs["data-card"] === copy)!.attrs["aria-label"]).toBe("Library 2");
  await edit();
  field().set("Library 3");
  await edit();
  panel().actions.find(b => b.id === "discard")!.run();
  expect(render(props).plan!.root.children!.find(s => s.attrs["data-card"] === copy)!.attrs["aria-label"]).toBe("Library 2");
  expect(storage.writes).toBe(1);
});

it.each([["layout", "workflow"], ["notation", "simple"]])(
  "commits a pending inspector name before changing %s, with separate undo steps", async (choice, value) => {
    const { project, copy } = atlasDrawing();
    const { scene, binding } = setup(project);
    const { render, edit } = reader();
    const props = { prefix: "pending-choice-", scene, selected: copy,
      editing: { enabled: true, binding, load: async () => bundle(binding.profile) } };
    const panel = () => render(props).panel!;
    const field = (id: string) => panel().fields.find(f => f.id === id)!;
    const label = () => render(props).plan!.root.children!.find(s => s.attrs["data-card"] === copy)!.attrs["aria-label"];
    render(props);
    await edit();
    const original = { choice: field(choice).value, name: field("name").value };
    field("name").set("Updated card");
    field(choice).set(value);
    expect(field(choice).value).toBe(value);
    expect(label()).toBe("Updated card");
    panel().history[0]!.run();
    expect(field(choice).value).toBe(original.choice);
    expect(label()).toBe("Updated card");
    panel().history[0]!.run();
    expect(label()).toBe(original.name);
  },
);

it.each([["layout", "workflow"], ["notation", "simple"]])(
  "commits a pending inspector type before changing %s, with separate undo steps", async (choice, value) => {
    const { project, siblingOcc, outside } = atlasDrawing();
    const { scene, binding } = setup(project);
    const onSnapshot = vi.fn<NonNullable<DiagramViewProps["onSnapshot"]>>();
    const { render, edit } = reader();
    const props = { prefix: "pending-type-", scene, selected: siblingOcc, onSnapshot,
      editing: { enabled: true, binding, load: async () => bundle(binding.profile) } };
    const panel = () => render(props).panel!;
    const field = (id: string) => panel().fields.find(f => f.id === id)!;
    const type = () => onSnapshot.mock.lastCall?.[0].project.document.entities[outside]?.type;
    render(props);
    await edit();
    const original = field(choice).value;
    field("type").set("container");
    field(choice).set(value);
    expect(field(choice).value).toBe(value);
    expect(type()).toBe("container");
    expect(field("type").value).toBe("");
    panel().history[0]!.run();
    expect(field(choice).value).toBe(original);
    expect(type()).toBe("container");
    panel().history[0]!.run();
    expect(type()).toBe("node");
  },
);

it("keeps a pending creation through a failed close, language change and retry", async () => {
  const { scene, binding, storage } = setup(atlasDrawing().project);
  const { host, stage, render, edit } = reader();
  const exits = vi.fn();
  const props = { prefix: "retry-", scene, locale: "en", onDone: exits,
    editing: { enabled: true, binding, load: async () => bundle(binding.profile) } };
  const before = render(props).plan!.facts.boxes.length;
  await edit();
  const panel = () => render(props).panel!;
  panel().modes.find(b => b.id === "add")!.run();
  panel().fields.find(f => f.id === "name")!.set("Periodicals");
  await edit();
  expect(panel().status).toBe("Save changes before closing?");
  host.command(stage, "fold");
  expect(panel().confirm).toBe(true);
  storage.failNextSave = true;
  panel().save.run();
  await vi.waitFor(() => expect(panel().refusal).toContain("draft"));
  expect(panel().confirm).toBe(true);
  expect(exits).not.toHaveBeenCalled();
  expect(render(props).plan!.facts.boxes).toHaveLength(before + 1);
  props.locale = "FR-CA";
  render(props);
  expect(panel().refusal).toContain("brouillon");
  panel().save.run();
  await vi.waitFor(() => expect(exits).toHaveBeenCalledExactlyOnceWith("user"));
  expect(storage.writes).toBe(2);
  expect(render(props).plan!.facts.boxes).toHaveLength(before + 1);
});

it("disables native touch panning while editing at fit scale and restores it outside editing", async () => {
  const { scene, binding } = setup(atlasDrawing().project);
  const props = { prefix: "fit-touch-", scene,
    editing: { enabled: true, binding, load: async () => bundle(binding.profile) } };
  const { host, stage, render, edit } = reader();
  stage.clientHeight = 200;
  const prop = (name: string) => [...stage.style.setProperty.mock.calls].reverse().find(([key]) => key === name)?.[1];
  render(props);
  host.command(stage, "fit");
  expect(prop("--st-view-touch")).toBe("");
  const fitZoom = Number(prop("--st-diagram-zoom"));
  await edit();
  render(props);
  expect(prop("--st-view-touch")).toBe("none");
  const target = { closest: () => null };
  const touch = (pointerId: number, clientX: number, clientY: number) =>
    ({ pointerId, pointerType: "touch", clientX, clientY, button: 0, buttons: 1, target });
  stage.scrollTop = 50;
  host.down(stage, touch(1, 200, 100));
  host.down(stage, touch(2, 200, 200));
  host.move(stage, touch(1, 200, 80));
  expect(Number(prop("--st-diagram-zoom"))).toBeCloseTo(fitZoom * 1.2);
  expect(stage.scrollTop).toBeCloseTo(90);
  host.up(touch(2, 200, 200));
  host.up(touch(1, 200, 80));
  host.command(stage, "fit");
  expect(prop("--st-view-touch")).toBe("none");
  await edit();
  render(props);
  expect(prop("--st-view-touch")).toBe("");
});
