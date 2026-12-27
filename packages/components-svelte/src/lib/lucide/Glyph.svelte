<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { SVGAttributes } from "svelte/elements";

  /** One glyph drawing: the `[tag, attributes]` pairs inlined by the codegen. */
  export type GlyphNode = Array<[string, Record<string, string | number>]>;

  export type GlyphProps = Omit<SVGAttributes<SVGSVGElement>, "children"> & {
    /** Canonical lucide name, used for the `lucide-<name>` class only. */
    name?: string;
    color?: string | null;
    size?: number | string;
    strokeWidth?: number | string;
    /**
     * Lucide's companion prop: scale the stroke so it stays constant in
     * device pixels instead of following `size`.
     */
    absoluteStrokeWidth?: boolean;
    node?: GlyphNode;
    children?: Snippet;
  };

  /**
   * What a generated glyph component accepts: `name` and `node` are its own
   * (the drawing it wraps), everything else is passed through to `Glyph`.
   */
  export type GlyphComponentProps = Omit<GlyphProps, "name" | "node">;
</script>

<script lang="ts">
  // Base renderer for the DS's inlined glyphs: the same 24×24 grid, the same
  // default attributes and the same `lucide-icon lucide lucide-<name>` class
  // contract as the lucide component it replaces, so the DOM a consumer (or a
  // theme stylesheet) sees does not change.
  //
  // Authored in TypeScript like the rest of this package, so `svelte-package`
  // strips the annotations and the shipped dist stays plain JavaScript — no
  // consumer is asked to preprocess what lives under `node_modules`.
  //
  // One component per glyph is generated next to it by
  // `scripts/generate-lucide-icons.mjs`; they all render through this one.
  const defaultAttributes = {
    xmlns: "http://www.w3.org/2000/svg",
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 2,
    "stroke-linecap": "round",
    "stroke-linejoin": "round"
  } as const;

  let {
    name,
    color = "currentColor",
    size = 24,
    strokeWidth = 2,
    absoluteStrokeWidth = false,
    node = [],
    children,
    ...props
  }: GlyphProps = $props();
</script>

<svg
  {...defaultAttributes}
  {...props}
  width={size}
  height={size}
  stroke={color ?? "currentColor"}
  stroke-width={absoluteStrokeWidth ? (Number(strokeWidth) * 24) / Number(size) : strokeWidth}
  class={["lucide-icon lucide", name && `lucide-${name}`, props.class].filter(Boolean).join(" ")}
>
  {#each node as [tag, attributes]}
    <svelte:element this={tag} {...attributes} />
  {/each}
  {@render children?.()}
</svg>
