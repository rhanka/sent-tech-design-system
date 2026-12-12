/**
 * hf-narrow Fix-2 (P2-1): mounts the composed website scene on both figure
 * hosts (Svelte and Vue) so `narrow-header.browser.test.mjs` can assert the
 * rendered header geometry: below 600 px the title sits on its own
 * full-width row above the controls, with or without
 * `data-layout-target="narrow"`.
 * hf-narrow Fix-3 (P2-C): with the production theme (cards and zones paint
 * their real borders, fonts and paddings), so the test can also assert the
 * painted card inside its painted zone and zone titles broken at words only.
 */
import { compileTheme, sentTechTheme } from "@sentropic/design-system-themes";
import {
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  occurrenceRef,
  shippedExecutorBindings,
  type DsLayoutHintsV2,
} from "@sentropic/diagram-core";
import { mount } from "svelte";
import { createApp, h } from "vue";
import SvelteFigure from "../../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import VueFigure from "../../../components-vue/src/DiagramSceneFigure.vue";
import raw from "../layout/fixtures/hf-narrow-sentropic-tools.json";

const sceneDocument = raw as never;
const presExt = JSON.parse(
  (raw.extensions as { namespace: string; source: string }[]).find((e) => e.namespace === "sentropic:diagram-presentation")!.source,
) as { entities: Record<string, { anatomy?: string; icon?: string; text?: { kicker?: string; body?: string; footer?: string } }> };
const hintsV2 = JSON.parse(
  (raw.extensions as { namespace: string; source: string }[]).find((e) => e.namespace === "sentropic:ds-layout-hints")!.source,
) as DsLayoutHintsV2;
const entities: Record<string, unknown> = {};
for (const entity of Object.values(raw.entities) as { id: string; type: string; attributes: Record<string, { value?: string }> }[]) {
  const local = entity.id.replace(/^entity:/, "");
  const occ = occurrenceRef(`e.${local}` as never);
  const title = entity.attributes["name"]?.value ?? local;
  entities[occ] =
    entity.type === "container"
      ? { form: "container", anatomy: "v1", text: { title } }
      : {
          form: "card",
          anatomy: presExt.entities[entity.id]?.anatomy ?? "v1",
          icon: presExt.entities[entity.id]?.icon ?? "none",
          text: {
            title,
            kicker: presExt.entities[entity.id]?.text?.kicker ?? "",
            body: presExt.entities[entity.id]?.text?.body ?? "",
            footer: presExt.entities[entity.id]?.text?.footer ?? "",
          },
        };
}
const props = {
  document: sceneDocument,
  registry: m3ProfileRegistry,
  bindings: shippedExecutorBindings,
  presentation: { contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN }, entities, legends: {}, categoryTokens: [] },
  hints: lowerLayoutHintsV2(hintsV2),
  strictIcons: false,
  title: "Vue d'ensemble de la gouvernance de l'IA, des outils et du design system",
} as never;

const theme = document.createElement("style");
theme.textContent = compileTheme(sentTechTheme);
document.head.append(theme);
document.body.dataset["stTheme"] = "sent-tech";
const titles = Object.fromEntries(
  Object.entries(entities).map(([occ, entry]) => [occ, (entry as { text: { title: string } }).text.title]),
);

const host = new URLSearchParams(location.search).get("host") === "vue" ? "vue" : "svelte";
const scene = document.querySelector("#scene")!;
if (host === "vue") {
  createApp({ render: () => h(VueFigure as never, props) }).mount(scene);
} else {
  mount(SvelteFigure as never, { target: scene, props });
}
// The scene paints every card and zone as a flat, absolutely positioned node,
// so the DOM cannot say which zone holds which card. The witness asserts
// containment against the semantic parent, read from the document's own
// `contains` relations (hf-narrow r3, P2-1).
const parents = Object.fromEntries(
  (Object.values(raw.relations) as unknown as { type: string; endpoints: { role: string; target: string }[] }[])
    .filter((relation) => relation.type === "contains")
    .map((relation) => {
      const parent = relation.endpoints.find((endpoint) => endpoint.role === "parent")!;
      const child = relation.endpoints.find((endpoint) => endpoint.role === "child")!;
      const occ = (target: string) => occurrenceRef(`e.${target.replace(/^entity:/, "")}` as never);
      return [occ(child.target), occ(parent.target)];
    }),
);

// The fixture's own inventory (hf-narrow r4, P2-3): the witness compares the
// occurrences it can see with these ids BEFORE any geometry check, so a card
// or a zone the figure never painted fails the run instead of vanishing from
// the geometric assertions.
const expected = {
  zones: (Object.values(raw.entities) as unknown as { id: string; type: string }[])
    .filter((entity) => entity.type === "container")
    .map((entity) => occurrenceRef(`e.${entity.id.replace(/^entity:/, "")}` as never))
    .sort(),
  cards: (Object.values(raw.entities) as unknown as { id: string; type: string }[])
    .filter((entity) => entity.type !== "container")
    .map((entity) => occurrenceRef(`e.${entity.id.replace(/^entity:/, "")}` as never))
    .sort(),
};
Object.assign(window, { narrowHeader: { host, titles, parents, expected } });
