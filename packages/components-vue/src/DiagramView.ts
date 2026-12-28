import { defineComponent, h, onMounted, onUpdated, onBeforeUnmount, ref, type VNode } from "vue";
import { DiagramViewHost, type DiagramViewProps, type Shape } from "@sentropic/diagram-canvas/views/host";
import Button from "./Button.vue";
import Icon from "./Icon.vue";
import IconButton from "./IconButton.vue";
import Tooltip from "./Tooltip.vue";
export type { DiagramViewProps };

function node(shape: Shape): VNode {
  return h(shape.tag, { ...shape.attrs }, shape.content ?? shape.children?.map(node));
}

export const DiagramView = defineComponent((props: DiagramViewProps) => {
  const stage = ref<HTMLDivElement>();
  const revision = ref(0);
  const host = new DiagramViewHost(() => revision.value++);
  let Tools: typeof import("./diagram-view/Tools.js").Tools;
  const edit = () => host.edit(stage.value!, async () => { Tools = (await import("./diagram-view/Tools.js")).Tools; });
  let frame: ReturnType<typeof host.render>;
  let observer: ResizeObserver;
  const commit = () => host.commit(frame, stage.value!, id =>
    stage.value!.querySelector<SVGElement>(`[data-card="${CSS.escape(id)}"] [data-toggle]`)?.focus());
  onMounted(() => {
    commit();
    observer = new ResizeObserver(() => host.resize(stage.value!));
    observer.observe(stage.value!);
  });
  onUpdated(commit);
  onBeforeUnmount(() => { observer.disconnect(); host.dispose(); });
  return () => {
    void revision.value;
    frame = host.render(props);
    return h("figure", { class: "st-diagramView", "aria-label": frame.title }, [
      h("div", { class: "st-diagramView-controls" }, [
        frame.chooser && h("select", { "aria-label": frame.chooser.label, value: frame.chooser.index,
          onChange: (e: Event) => host.chooseDiagram((e.currentTarget as HTMLSelectElement).selectedIndex) },
          frame.chooser.names.map((name, i) => h("option", { value: i }, name))),
        ...(frame.edit ? [
          h("strong", { class: "st-diagramView-title" }, frame.title),
          h("div", { class: "st-diagramView-camera" }, frame.edit.camera.map(c =>
            h(Tooltip, { key: c.action, content: c.label, placement: "bottom" }, () =>
              h(IconButton, { variant: "secondary", "aria-label": c.label, onClick: () => host.command(stage.value!, c.action) },
                () => h(Icon, { name: c.icon }))))),
          h("span", { class: "st-diagramView-edit" }, [h(Button, { onClick: edit }, () => frame.edit?.label)]),
          frame.panel && Tools && h(Tools, { panel: frame.panel }),
        ] : frame.controls.map(c =>
          h(Button, { key: c.action, variant: "secondary", size: "sm", "aria-label": c.label,
            onClick: () => host.command(stage.value!, c.action) }, () => c.text))),
      ]),
      frame.notes && h("details", [h("summary", frame.notes.summary), h("p", frame.notes.text)]),
      frame.error && h("p", { role: "alert" }, frame.error),
      h("div", {
        class: "st-diagramView-stage", ref: stage, role: "region", tabindex: 0, "aria-label": frame.title,
        "data-editing": frame.panel ? "" : undefined, onScroll: () => host.scroll(),
        onClick: (e: MouseEvent) => host.activate(stage.value!, e.target as Element, e),
        onKeydown: (e: KeyboardEvent) => host.activate(stage.value!, e.target as Element, e, e.key),
        onWheel: (e: WheelEvent) => host.wheel(stage.value!, e),
        onPointerdown: (e: PointerEvent) => host.down(stage.value!, e),
        onPointermove: (e: PointerEvent) => host.move(stage.value!, e),
        onPointerup: (e: PointerEvent) => host.up(e), onPointercancel: (e: PointerEvent) => host.cancel(e.pointerId),
        onLostpointercapture: (e: PointerEvent) => host.lost(stage.value!, e.pointerId),
      }, [
        frame.plan && node(frame.plan.root),
        ...frame.panel?.handles.map(p => h("button", { type: "button", key: p.id, class: "st-diagramView-handle",
          "aria-label": p.name, title: p.name, "data-handle": p.id, "data-kind": p.kind,
          style: { left: p.left + "px", top: p.top + "px" } }, p.kind === "handle" ? [h(Icon, { name: "move" })] : [])) ?? [],
      ]),
      frame.notice && h("p", { role: "status" }, frame.notice),
    ]);
  };
}, {
  name: "DiagramView",
  props: ["scene", "prefix", "title", "layout", "notation", "label", "locale", "labels", "bpmn",
    "selected", "collapsed", "onSelect", "onCollapsedChange", "onNavigate", "editing", "onSnapshot", "onDone", "onEditorError"],
});
