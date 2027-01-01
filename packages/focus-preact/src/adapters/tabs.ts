import { anchorId, list, text } from "./types.js";
import type { AdapterContext, FocusAdapter } from "./types.js";

/**
 * Tabs — nested evidence.
 *
 * WHY NOT THE DS `Tabs` COMPONENT HERE
 * The DS component renders only the active panel, so a dossier opened without
 * JavaScript would hide every other piece of evidence. Design §4.3 requires all
 * panels to stay readable, and the ARIA tab pattern requires one panel per tab
 * with `aria-controls` pointing at it, which a single-panel render cannot
 * express. This adapter therefore reproduces the DS Tabs DOM contract
 * (`st-tabs`, `st-tabs__list`, `st-tabs__tab`, `st-tabs__panel`, the same ARIA
 * attributes and keyboard behaviour) while rendering every panel. The visual
 * parity of those class names is a review item for the DS package; nothing in
 * `packages/components-preact` is modified by this lot.
 *
 * PROGRESSIVE ENHANCEMENT
 * The static render emits no `hidden` attribute: all panels are visible. Once
 * the island hydrates, the runtime mirrors the announced ARIA state as `hidden`
 * (Preact hydration binds listeners but does not apply attributes) and later
 * changes go through the normal diff. Both renders use the same VNode shape, so
 * hydration adopts the existing markup instead of replacing it.
 */
export const tabsAdapter: FocusAdapter = {
  component: "Tabs",
  interactive: true,
  render({ h, ds, id, anchored, values, state, interactive, onEvent, children, accessibleName }: AdapterContext) {
    void ds;
    const labels = list(values.labels).map((label) => text(label));
    const panels = children("panels") ?? [];
    const requested = typeof state.active === "number" ? state.active : 0;
    const active = Math.max(0, Math.min(labels.length - 1, Math.trunc(requested)));
    const label = accessibleName ?? "Onglets";

    const tabId = (index: number) => `${id}-tab-${index}`;
    const panelId = (index: number) => `${id}-panel-${index}`;

    const tabs = labels.map((item, index) =>
      h(
        "button",
        {
          key: `tab-${index}`,
          type: "button",
          role: "tab",
          id: tabId(index),
          class: index === active ? "st-tabs__tab st-tabs__tab--active focus-tabs__tab" : "st-tabs__tab focus-tabs__tab",
          "aria-selected": index === active ? "true" : "false",
          "aria-controls": panelId(index),
          tabindex: index === active ? 0 : -1,
          onClick: interactive ? () => onEvent("tab-change", index) : undefined,
          onKeyDown: interactive
            ? (event: KeyboardEvent) => {
                const next =
                  event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : event.key === "Home" ? 0 : event.key === "End" ? labels.length - 1 : -1;
                if (next < 0 || next >= labels.length) return;
                event.preventDefault();
                onEvent("tab-change", next);
                const target = document.getElementById(tabId(next));
                target?.focus();
              }
            : undefined,
        },
        item,
      ),
    );

    const panelNodes = labels.map((item, index) =>
      h(
        "section",
        {
          key: `panel-${index}`,
          role: "tabpanel",
          id: panelId(index),
          class: "st-tabs__panel focus-tabs__panel",
          "aria-labelledby": tabId(index),
          hidden: interactive && index !== active ? true : undefined,
        },
        [
          h("h3", { class: "focus-tabs__panelTitle", key: "title" }, item),
          h("div", { class: "focus-tabs__panelBody", key: "body" }, panels[index] as never),
        ],
      ),
    );

    return h("section", { class: "st-tabs focus-tabs", "data-focus-anchor": id, id: anchorId(id, anchored) }, [
      h("div", { class: "st-tabs__list focus-tabs__list", role: "tablist", "aria-label": label, key: "list" }, tabs),
      h("div", { class: "focus-tabs__panels", key: "panels" }, panelNodes),
    ]);
  },
};
