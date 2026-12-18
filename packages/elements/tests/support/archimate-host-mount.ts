import { mount as mountSvelte, tick as svelteTick, unmount as unmountSvelte } from "svelte";
import { createApp, h, nextTick as vueNextTick, reactive } from "vue";
import SvelteDiagramSceneFigure from "../../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import VueDiagramSceneFigure from "../../../components-vue/src/DiagramSceneFigure.vue";

export type ArchimateLiveHost = "svelte" | "vue" | "vue-numbered";

export const ARCHIMATE_LIVE_HOSTS: readonly ArchimateLiveHost[] = ["svelte", "vue", "vue-numbered"];

export interface MountedHost {
  readonly host: ArchimateLiveHost;
  readonly target: HTMLDivElement;
  flush(): Promise<void>;
  unmount(): void;
}

/**
 * Mounts a real DiagramSceneFigure host (Svelte, Vue standard, or Vue numbered via explicit `flows`)
 * into a fresh container attached to `document.body` so layout, focus, and events work faithfully.
 */
export async function mountArchimateHost(
  host: ArchimateLiveHost,
  props: Record<string, unknown>,
): Promise<MountedHost> {
  const target = document.body.appendChild(document.createElement("div"));

  if (host === "svelte") {
    const instance = mountSvelte(SvelteDiagramSceneFigure, {
      target,
      props: props as never,
      intro: false,
    });
    const flush = async () => {
      await svelteTick();
      await svelteTick();
    };
    await flush();
    return {
      host,
      target,
      flush,
      unmount: () => {
        void unmountSvelte(instance);
        target.remove();
      },
    };
  }

  const state = reactive<Record<string, unknown>>(
    host === "vue-numbered"
      ? { ...props, flows: props["flows"] ?? {} }
      : { ...props },
  );
  const app = createApp({
    render: () => h(VueDiagramSceneFigure as never, state),
  });
  app.mount(target);
  const flush = async () => {
    await vueNextTick();
    await vueNextTick();
  };
  await flush();
  return {
    host,
    target,
    flush,
    unmount: () => {
      app.unmount();
      target.remove();
    },
  };
}

/**
 * Canonicalizes a parsed SVG DOM element so framework-generated scoping noise
 * (`data-v-*`, `svelte-*` classes, comments) is removed while every drawing
 * attribute, path coordinate, transform, text node, colour, font size, dash
 * pattern, and child order is preserved verbatim.
 */
export function canonicalizeSvgElement(element: Element): string {
  const attrs = [...element.attributes]
    .filter((attr) => !attr.name.startsWith("data-v-"))
    .map((attr) => {
      if (attr.name === "class") {
        const cleaned = attr.value
          .split(/\s+/)
          .filter((token) => token.length > 0 && !token.startsWith("svelte-"))
          .join(" ");
        return [attr.name, cleaned] as const;
      }
      return [attr.name, attr.value] as const;
    })
    .filter(([name, value]) => !(name === "class" && value === ""))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const attrStr = attrs.map(([name, value]) => ` ${name}="${escapeAttr(value)}"`).join("");
  const children: string[] = [];
  for (const child of element.childNodes) {
    if (child.nodeType === 1) {
      children.push(canonicalizeSvgElement(child as Element));
    } else if (child.nodeType === 3) {
      const text = child.textContent ?? "";
      if (text.length > 0) children.push(escapeText(text));
    }
    // Comments (nodeType === 8) are framework anchor noise and ignored.
  }
  const tag = element.localName;
  return children.length === 0 ? `<${tag}${attrStr}/>` : `<${tag}${attrStr}>${children.join("")}</${tag}>`;
}

function escapeAttr(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function escapeText(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export interface SerializedArchimateNotation {
  /** Map of occurrence id -> canonicalized `<g class="st-diagramArchimateCard...">` fragment. */
  readonly nodes: Readonly<Record<string, string>>;
  /** Map of edge occurrence id -> canonicalized shaft `<path>` element. */
  readonly shafts: Readonly<Record<string, string>>;
  /** Ordered list of canonicalized `[data-archimate-head]` elements in the head layer. */
  readonly heads: readonly string[];
  /** Map of zone occurrence id -> painted tab `widthxheight`. */
  readonly tabs: Readonly<Record<string, string>>;
  /** Map of occurrence id -> placed world coordinates `{ x, y, width, height }`. */
  readonly placements: Readonly<Record<string, { readonly x: number; readonly y: number; readonly width: number; readonly height: number }>>;
}

/** Extracts canonicalized ArchiMate notation fragments and placements from either static SVG or a live host DOM. */
export function extractSerializedArchimateNotation(root: ParentNode, kind: "static" | "live"): SerializedArchimateNotation {
  const nodes: Record<string, string> = {};
  const tabs: Record<string, string> = {};
  const placements: Record<string, { x: number; y: number; width: number; height: number }> = {};

  for (const card of root.querySelectorAll(".st-diagramArchimateCard[data-archimate-type]")) {
    const owner = card.closest("[data-scene-occurrence]");
    const occurrence = owner?.getAttribute("data-scene-occurrence");
    if (!occurrence) continue;
    if (occurrence in nodes) {
      throw new Error(`Duplicate ArchiMate node fragment for ${occurrence}`);
    }
    // The live control is a native sibling. The SVG export embeds its glyph.
    const notation = card.cloneNode(true) as Element;
    notation.querySelector("[data-toggle]")?.remove();
    nodes[occurrence] = canonicalizeSvgElement(notation);
    const tab = card.getAttribute("data-archimate-tab");
    if (tab !== null) tabs[occurrence] = tab;

    if (kind === "static" && owner) {
      const match = /^translate\(([-\d.]+)\s+([-\d.]+)\)$/.exec(owner.getAttribute("transform") ?? "");
      const rect = card.querySelector(":scope > rect, :scope > path");
      const svg = card.closest("svg");
      const size = card.getAttribute("data-archimate-card")?.split("x");
      const width = Number(rect?.getAttribute("width") ?? size?.[0] ?? 0);
      const height = Number(rect?.getAttribute("height") ?? size?.[1] ?? 0);
      if (match) {
        placements[occurrence] = {
          x: Number(match[1]),
          y: Number(match[2]),
          width: width > 0 ? width : Number(svg?.getAttribute("width") ?? 0),
          height: height > 0 ? height : Number(svg?.getAttribute("height") ?? 0),
        };
      }
    } else if (kind === "live" && owner instanceof HTMLElement) {
      placements[occurrence] = {
        x: parseFloat(owner.style.left),
        y: parseFloat(owner.style.top),
        width: parseFloat(owner.style.width),
        height: parseFloat(owner.style.height),
      };
    }
  }

  const shafts: Record<string, string> = {};
  for (const shaft of root.querySelectorAll("[data-scene-edge][data-archimate-relation]")) {
    const occurrence = shaft.getAttribute("data-scene-edge");
    if (!occurrence) continue;
    if (occurrence in shafts) {
      throw new Error(`Duplicate ArchiMate shaft fragment for ${occurrence}`);
    }
    shafts[occurrence] = canonicalizeSvgElement(shaft);
  }

  const heads = [...root.querySelectorAll("[data-archimate-head]")].map((el) => canonicalizeSvgElement(el));

  return { nodes, shafts, heads, tabs, placements };
}
