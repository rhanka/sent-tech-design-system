import { anchorId, text } from "./types.js";
import type { AdapterContext, FocusAdapter } from "./types.js";

/**
 * Tag — a risk or status label.
 *
 * `tone` and `size` are closed enums in the contract, so the adapter passes them
 * straight to the DS component: no className from the document, no style prop.
 *
 * ANCHOR
 * A Tag is often nested inside a Card body, where there is no `<article>` of its
 * own. `anchorId` writes the target id only for a nested instance, so every
 * instance is reachable by `navigateAnchor` and none carries the id twice.
 */
export const tagAdapter: FocusAdapter = {
  component: "Tag",
  interactive: false,
  render({ h, ds, id, anchored, values }: AdapterContext) {
    return h(
      ds.Tag,
      {
        tone: typeof values.tone === "string" ? values.tone : "neutral",
        size: typeof values.size === "string" ? values.size : "md",
        className: "focus-tag",
        "data-focus-anchor": id,
        id: anchorId(id, anchored),
      },
      text(values.label),
    );
  },
};
