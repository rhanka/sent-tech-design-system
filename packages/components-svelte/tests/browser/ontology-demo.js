import { createRawSnippet, mount } from "svelte";
import { EntityCard, HoverCard } from "@sentropic/design-system-svelte";
import { measureEntityCard, renderEntityCardSvg } from "@sentropic/diagram-canvas";
import { sentTechTheme } from "@sentropic/design-system-themes";
import { compileThemeModes } from "../../../../apps/docs/src/lib/compile-modes";
import Demo from "../../../../apps/docs/src/routes/components/ontology-explorer/+page.svelte";
import "../../../../apps/docs/src/app.css";

// Keep the docs grid, coarse-pointer rules and default tokens around the real route.
const style = document.createElement("style");
style.textContent = compileThemeModes(sentTechTheme);
document.head.append(style);
mount(Demo, { target: document.querySelector(".docs-main") });

const target = document.querySelector("#probe");
const model = measureEntityCard({
  title: "Historique de commande",
  kindLabel: "Modèle de données",
  rows: [{
    kind: "subtype", id: "retail", label: "Retail",
    rows: [{ id: "id", name: "order_id", badges: ["PK"], type: "uuid" }]
  }]
});
target.innerHTML = `<svg width="${model.width}" height="${model.height}">${renderEntityCardSvg(model, { variant: "erd-barker" })}</svg>`;
mount(EntityCard, { target, props: { model, variant: "erd-barker" } });
mount(HoverCard, {
  target,
  props: {
    placement: "start",
    payload: { described: true, title: "Order history", properties: [], truncated: false },
    children: createRawSnippet(() => ({ render: () => '<button style="margin-left:50%">Start</button>' }))
  }
});
