import { anchorId, headingLevel, text } from "./types.js";
import type { AdapterContext, FocusAdapter } from "./types.js";

/**
 * Card — a decision summary container.
 *
 * The DS Card is a `<section>` shell: title and body are composition, which is
 * why the Focus contract turns them into a `title` value and a bounded `body`
 * slot instead of renderable children.
 *
 * `className`, not `class`: the DS component spreads its remaining props on the
 * root and then writes its own `className`, so a `class` prop would be silently
 * dropped.
 */
export const cardAdapter: FocusAdapter = {
  component: "Card",
  interactive: false,
  render({ h, ds, id, depth, anchored, values, children }: AdapterContext) {
    const level = headingLevel(depth);
    const subtitle = text(values.subtitle);
    return h(ds.Card, { className: "focus-card", "data-focus-anchor": id, id: anchorId(id, anchored) }, [
      h("header", { class: "focus-card__header", key: "header" }, [
        h(level, { class: "focus-card__title", key: "title" }, text(values.title)),
        subtitle === "" ? null : h("p", { class: "focus-card__subtitle", key: "subtitle" }, subtitle),
      ]),
      h("div", { class: "focus-card__body", key: "body" }, children("body")),
    ]);
  },
};
