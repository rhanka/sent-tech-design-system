import { anchorId, text } from "./types.js";
import type { AdapterContext, FocusAdapter } from "./types.js";

/**
 * Tile — a key indicator, optionally illustrated (spec §7.3).
 *
 * `variant` is limited to `static` and `selectable`: the DS `clickable` variant
 * needs an `href` or a click callback, and a document may supply neither. A
 * navigation goes through a `navigateAnchor` action instead.
 *
 * IMAGE
 * `values.image` is a closed `{assetId}` object admitted by the gate against the
 * trusted inventory. The adapter never turns that id into a path or a URL: it
 * asks the trusted bridge for the verified `data:` URL of THIS instance's
 * declared asset, and renders nothing when the bridge has none (the static
 * preview, or a build without an inventory). An absent image stays absent — no
 * placeholder is invented.
 *
 * The wrapper carries the anchor target: the DS `selectable` variant renders a
 * `<label>` and does not forward extra attributes, so a nested Tile needs a host
 * element of its own to be reachable by `navigateAnchor`.
 */
export const tileAdapter: FocusAdapter = {
  component: "Tile",
  interactive: false,
  render({ h, ds, id, anchored, values, assetUrl }: AdapterContext) {
    const image = values.image;
    const record = image !== null && typeof image === "object" && !Array.isArray(image) ? (image as { [key: string]: unknown }) : null;
    const assetId = record !== null && typeof record.assetId === "string" ? record.assetId : null;
    const src = assetId === null ? null : (assetUrl?.(assetId) ?? null);
    const picture = src === null ? null : h("img", { class: "focus-tile__image", src, alt: "", key: "image" });
    const tile = h(ds.Tile, {
      key: "tile",
      variant: values.variant === "selectable" ? "selectable" : "static",
      selected: values.selected === true,
      title: text(values.title),
      description: text(values.description),
    });
    return h("div", { class: "focus-tile", "data-focus-anchor": id, id: anchorId(id, anchored) }, [picture, tile]);
  },
};
