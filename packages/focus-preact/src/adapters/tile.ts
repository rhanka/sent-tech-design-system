import { text } from "./types.js";
import type { AdapterContext, FocusAdapter } from "./types.js";

/**
 * Tile — a key indicator.
 *
 * `variant` is limited to `static` and `selectable`: the DS `clickable` variant
 * needs an `href` or a click callback, and a document may supply neither. A
 * navigation goes through a `navigateAnchor` action instead.
 */
export const tileAdapter: FocusAdapter = {
  component: "Tile",
  interactive: false,
  render({ h, ds, values }: AdapterContext) {
    return h(ds.Tile, {
      variant: values.variant === "selectable" ? "selectable" : "static",
      selected: values.selected === true,
      title: text(values.title),
      description: text(values.description),
    });
  },
};
