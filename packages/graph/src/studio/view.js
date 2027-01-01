import { createStudio } from "./controller.js";
import { inspector, queue, compare, gaps, findingDetails, linkCitations, searchPanel } from "./panels.js";
import { rail, timeScrub } from "./rail.js";
import { settings } from "./settings.js";
import { action, block, row, text, translate } from "./widgets.js";

function comparisonRail(m, ui, showGaps, switchPanel) {
  const t = translate(m);
  const { coverage } = m.dataset.comparisonSummary;
  const status = coverage === "complete" ? t("Complete", "Complète")
    : coverage === "partial" ? t("Partial", "Partielle") : t("Unknown", "Inconnue");
  return block("stack", m.dataset.queue && row(
    action(t("Matches", "Correspondances"), () => switchPanel(false), !showGaps),
    action(t("Gaps", "Écarts"), () => switchPanel(true), showGaps)),
    showGaps ? block("stack", text(t("Inventory coverage", "Couverture de l’inventaire"), "heading"),
      text(status)) : queue(m, ui));
}

function project(m, ui, part) {
  const original = m.dispatch;
  m = { ...m, dispatch(intent) {
    if (intent.type === "source" || intent.type === "open") ui.drawer = null;
    if (intent.type === "entity" && ui.drawer === "left") ui.drawer = "right";
    original(intent);
  } };
  const { state, dispatch, graphView, comparison } = m;
  const t = translate(m);
  const review = !!comparison;
  const search = state.activeView === "answer";
  const views = { workspace: t("Graph", "Graphe"), reconciliation: t("Reconciliation", "Rapprochement"),
    answer: t("Search", "Recherche") };
  const select = value => { ui.drawer = null; ui.settings = false; dispatch({ type: "view", value }); };
  const drawer = side => { ui.drawer = side; ui.refresh(); };
  const hasGaps = review && !!m.dataset.comparisonSummary;
  const showGaps = hasGaps && (!m.dataset.queue || ui.gaps);
  const switchPanel = value => { ui.gaps = value; drawer(null); };
  const left = hasGaps ? comparisonRail(m, ui, showGaps, switchPanel)
    : review ? queue(m, ui) : rail(m, ui);
  const right = showGaps ? findingDetails(m, ui) : review ? compare(m, ui) : inspector(m, ui);
  const links = comparison?.active?.ambiguousGroup != null || (!comparison?.active && comparison?.alternatives.length);
  const main = showGaps ? gaps(m, ui) : search ? searchPanel(m, ui) : links ? linkCitations(m)
    : block("viewer", { kind: "canvas", model: comparison ?? graphView }, settings(m, ui));
  const leftLabel = hasGaps ? t("Comparison", "Comparaison") : review ? t("Candidates", "Candidats") : t("Explore", "Explorer");
  const rightLabel = showGaps ? t("Evidence", "Sources")
    : review ? t("Compare", "Comparer") : t("Selection", "Sélection") + " · " + graphView.selectedIds.length;
  const header = block("header", row(Object.entries(views).map(([id, label]) =>
    action(label, () => select(id), state.activeView === id))),
    m.downloadControls(m),
    block("mobile", action(leftLabel, () => drawer("left")), right && action(rightLabel, () => drawer("right"))));
  const parts = { GraphViewer: main, StudioRail: left, TimeScrub: timeScrub(m),
    StudioSearch: searchPanel(m, ui), ReconciliationView: review && block("comparison", left, main, right),
    SelectionPanel: right, StudioInspector: right };
  return { left, main, right, header, part: parts[part], leftLabel, rightLabel, model: m, drawer: ui.drawer,
    close: () => drawer(null), graphLabel: views.workspace, title: t("Ontology Studio", "Studio d’ontologie") };
}

/** @param {import('./types').StudioProps} props */
export function createStudioView(props, part = "OntologyStudio") {
  const controller = createStudio(part === "ReconciliationView"
    ? { ...props, state: { ...props.state, activeView: "reconciliation" } } : props);
  const listeners = new Set();
  let snapshot;
  const ui = {
    sections: Object.create(null), gaps: false, gapQuery: "", finding: null, palette: [], cameras: {}, drawer: null, canvas: null,
    // Scroll-once key for the current citation passage, scoped to this
    // one studio view so instances/unmounts never leak it (M1).
    scrolledCiteKey: null,
    refresh() {
      snapshot = project(controller.model, ui, part);
      for (const fn of listeners) fn(snapshot);
    },
  };
  controller.subscribe(ui.refresh);
  ui.refresh();
  return {
    controller, ui, get snapshot() { return snapshot; },
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    destroy() { listeners.clear(); controller.destroy(); },
  };
}
