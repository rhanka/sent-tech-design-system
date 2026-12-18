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
  return block("controls", row(
    action(t("Fit", "Cadrer"), () => c?.animateFitAndRender()),
    action(t("Graph settings", "Réglages"), () => { ui.settings = !ui.settings; ui.refresh(); }, !!ui.settings)),
    ui.settings && c && block("popover",
      text(t("Layout", "Disposition"), "heading"),
      row(LAYOUT_MODES.map(({ id, label }) => action(t(label,
        ({ force: "Force", radial: "Radial", layers: "Couches", grid: "Grille", metro: "Métro" })[id]),
      () => { c.selectLayoutMode(id); ui.refresh(); }, c.layoutMode === id))),
      slider(t("Spread", "Écart"), c.forceSpread, 0.1, 4, 0.1, value => {
        c.forceSpread = value; c.resolveForceLayout(); ui.refresh();
      }),
      slider(t("Links", "Liens"), c.forceLinks, 0.1, 3, 0.1, value => {
        c.forceLinks = value; c.resolveForceLayout(); ui.refresh();
      }),
      action(t("Reset layout", "Réinitialiser"), () => { c.resetForceLayout(); ui.refresh(); }),
      text(t("Color", "Couleur"), "heading"),
      choose("colorMode", { folder: t("Community", "Communauté"), layer: t("Ontology", "Ontologie"),
        churn: t("Degree", "Degré") }),
      c.colorMode === "churn" && text(t("Low → High", "Faible → Élevé"), "scale"),
      action(t("Curved links", "Liens courbes"), () => set("curvedLinks", !c.curvedLinks), c.curvedLinks),
      choose("edgeAlphaMode", { dense: t("Dense"), inverse: t("Inverse"), mid: t("Mid", "Milieu"), flat: t("Flat", "Uni") }),
      slider(t("Opacity", "Opacité"), c.edgeOpacity, 0, 1, 0.05, value => set("edgeOpacityOverride", value))));
}
