import { LAYOUT_MODES } from "../scene/index.js";
import { action, block, row, slider, text, translate } from "./widgets.js";

export function settings(m, ui) {
  const t = translate(m);
  const c = ui.canvas;
  function set(key, value) {
    c[key] = value;
    c.updateDisplayStyle();
    ui.refresh();
  }
  function choose(key, labels) {
    return row(Object.entries(labels).map(([id, name]) =>
      action(name, () => set(key, id), c?.[key] === id)));
  }
  // Force spacing: `input` only stores the value (the label follows live);
  // the expensive solve runs once on the native `change` at drag end,
  // warm-started from the current positions. Reset is the cold solve.
  // Both are inert off-Force, where they would drive no re-solve.
  const forceDisabled = c?.layoutMode !== "force";
  function forceSlider(label, key, value, min, max, step) {
    return slider(t(label.en, label.fr), value, min, max, step,
      next => { c[key] = next; ui.refresh(); },
      next => { c[key] = next; c.resolveForceLayout({ warmStart: true }); ui.refresh(); },
      forceDisabled);
  }
  const reset = action(t("Reset layout", "Réinitialiser"), () => { c.resetForceLayout(); ui.refresh(); });
  reset.disabled = forceDisabled;
  return block("controls", row(
    action(t("Fit", "Cadrer"), () => c?.animateFitAndRender()),
    action(t("Graph settings", "Réglages"), () => { ui.settings = !ui.settings; ui.refresh(); }, !!ui.settings)),
    ui.settings && c && block("popover",
      text(t("Layout", "Disposition"), "heading"),
      row(LAYOUT_MODES.map(({ id, label }) => action(t(label,
        ({ force: "Force", radial: "Radial", layers: "Couches", grid: "Grille", metro: "Métro" })[id]),
      () => { c.selectLayoutMode(id); ui.refresh(); }, c.layoutMode === id))),
      forceSlider({ en: "Spread", fr: "Écart" }, "forceSpread", c.forceSpread, 0.2, 3, 0.1),
      forceSlider({ en: "Links", fr: "Liens" }, "forceLinks", c.forceLinks, 0.2, 2, 0.1),
      reset,
      text(t("Color", "Couleur"), "heading"),
      choose("colorMode", { folder: t("Community", "Communauté"), layer: t("Ontology", "Ontologie"),
        churn: t("Degree", "Degré") }),
      c.colorMode === "churn" && text(t("Low → High", "Faible → Élevé"), "scale"),
      action(t("Curved links", "Liens courbes"), () => set("curvedLinks", !c.curvedLinks), c.curvedLinks),
      choose("edgeAlphaMode", { dense: t("Dense"), inverse: t("Inverse"), mid: t("Mid", "Milieu"), flat: t("Flat", "Uni") }),
      slider(t("Opacity", "Opacité"), c.edgeOpacity, 0.02, 1, 0.02, value => set("edgeOpacityOverride", value))));
}
