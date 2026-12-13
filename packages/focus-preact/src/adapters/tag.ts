import { text } from "./types.js";
import type { AdapterContext, FocusAdapter } from "./types.js";

/**
 * Tag — a risk or status label.
 *
 * `tone` and `size` are closed enums in the contract, so the adapter passes them
 * straight to the DS component: no className from the document, no style prop.
 */
export const tagAdapter: FocusAdapter = {
  component: "Tag",
  interactive: false,
  render({ h, ds, values }: AdapterContext) {
    return h(
      ds.Tag,
      {
        tone: typeof values.tone === "string" ? values.tone : "neutral",
        size: typeof values.size === "string" ? values.size : "md",
        className: "focus-tag",
      },
      text(values.label),
    );
  },
};
