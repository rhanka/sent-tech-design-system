import { createDocument, documentRef, entityRef, enumeration, m3ProfileRegistry, shippedExecutorBindings, text } from "@sentropic/diagram-core";
import { renderSceneSvg } from "@sentropic/diagram-canvas/diagram-render";
import { mount } from "svelte";
import { createApp, h } from "vue";
import SvelteFigure from "../../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import VueFigure from "../../../components-vue/src/DiagramSceneFigure.vue";

const params = new URLSearchParams(location.search);
const theme = Number(params.get("token"));
const host = params.get("host");
if (theme) document.documentElement.style.setProperty("--st-component-diagramScene-maxDisplayScale", String(theme));

export async function showSizes(sequence: Parameters<typeof renderSceneSvg>[0]["document"]) {
  // The other three workspaces are optional in the two-host CI job.
  const port = "./scene-ports.js";
  const compiled = host === "svelte" || host === "vue" ? undefined : await import(/* @vite-ignore */ port);
  const profiles = ["generic@2", "archimate@2", "process@1", "sequence@1"] as const;
  const types = ["node", "business-actor", "step", "participant"] as const;
  const id = entityRef("request");
  for (const [index, profile] of profiles.entries()) {
    if (compiled && index >= 2) break;
    const section = document.createElement("section");
    section.id = profile.split("@")[0]!;
    document.body.append(section);
    const type = types[index]!;
    const source = profile === "sequence@1" ? sequence : {
      ...createDocument({ documentId: documentRef("sizing"), profileRefs: [profile] }),
      entities: {
        [id]: {
          id, type, profile,
          attributes: {
            name: text("Portail"),
            ...(type === "step" && { kind: enumeration("task") }),
            ...(type === "business-actor" && { layer: enumeration("business") }),
          },
        },
      },
    };
    const props = {
      document: source, registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
      presentation: { contractPin: "diagram-presentation@2", entities: index < 2 ? {
        "occurrence:e.request": { form: "card", text: { title: "Portail", body: "Lecteurs" }, anatomy: "v2" },
      } : {}, legends: {}, categoryTokens: [] },
      targetWidth: 1440, title: profile, legend: "none",
      fitToWindow: params.has("presentation"),
    } as const;
    const target = document.createElement("div");
    section.append(target);
    if (compiled) await compiled.mountFigure(host, target, props);
    else if (host === "vue") createApp({ render: () => h(VueFigure as never, props as never) }).mount(target);
    else mount(SvelteFigure as never, { target, props: props as never });
    const output = document.createElement("div");
    output.className = "static";
    output.innerHTML = renderSceneSvg(props as never, { ...(theme && { maxDisplayScale: theme }) }).svg;
    section.append(output);
  }
}
