import { defineComponent, h } from "vue";
import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
import "@sentropic/diagram-canvas/editor/controls.css";
import Input from "../Input.vue";
import Select from "../Select.vue";
import Button from "../Button.vue";
import Icon from "../Icon.vue";
import IconButton from "../IconButton.vue";
import Tooltip from "../Tooltip.vue";

function action(b: ToolPanel["save"]) {
  const events = { disabled: b.disabled, onClick: b.run };
  return h("span", { key: b.expanded === undefined ? b.id : "disclosure", "data-action": b.id, "data-variant": b.variant }, [
    b.icon ? h(Tooltip, { content: b.label }, () => h(IconButton, {
      ...events, variant: b.variant === "danger" ? "danger" : "secondary",
      "aria-label": b.label, "aria-pressed": b.pressed, "aria-expanded": b.expanded,
    }, () => h(Icon, { name: b.icon })))
      : h(Button, { ...events, size: "sm", variant: b.variant }, () => b.label),
  ]);
}

export const Tools = defineComponent((props: { panel: ToolPanel }) => {
  return () => {
    const { panel } = props;
    return h("section", { class: "st-diagramView-panel", "aria-label": panel.label, onKeydown: panel.key }, [
      action(panel.save),
      h("div", { class: "st-diagramView-tools" }, [
        h("div", panel.modes.map(action)), h("div", panel.history.map(action)),
      ]),
      h("div", { class: "st-diagramView-inspector", "data-folded": !panel.disclosure.expanded }, [
        h("div", { class: "st-diagramView-status" }, [
          h("span", { role: "status" }, panel.status), !panel.confirm && action(panel.disclosure),
        ]),
        panel.refusal && h("div", { role: "alert" }, panel.refusal),
        h("div", { class: "st-diagramView-fields", "data-empty": panel.empty }, [
          ...panel.fields.map(f => {
            const attrs = { label: f.label, modelValue: f.value, "onUpdate:modelValue": f.set };
            return h("div", { key: f.id, "data-field": f.id }, [
              f.options ? h(Select, { ...attrs, options: f.options }) : h(Input, attrs),
              f.action && action(f.action),
            ]);
          }),
          panel.hint && h("div", { class: "st-diagramView-hint" }, panel.hint),
          panel.actions.length > 0 && h("div", { class: "st-diagramView-actions" }, panel.actions.map(action)),
        ]),
      ]),
    ]);
  };
}, { name: "DiagramViewTools", props: ["panel"] });
