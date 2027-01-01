// SelectionPanel, EntityPanel, AnswerPanel and the review queue.
import { indexNodes, nodeLabel, nodeType, relationRowsFor } from "../scene/index.js";
import { entityProperties } from "./entityProperties.js";
import { action, block, field, row, section, text, translate } from "./widgets.js";

export function citations(m, entity) {
  const owner = entity.id;
  return block("stack", (entity.references ?? []).map(ref =>
    block("card", text(ref.file, "muted"), text(ref.section, "muted"), text(ref.quote),
      m.canOpen && action(translate(m)("View passage", "Voir le passage"), () =>
        m.dispatch({ type: "source", value: { owner, id: ref.id, scope: "entity" } })))));
}

export function inspector(m, ui) {
  const t = translate(m);
  const { focusId, selection } = m.state;
  const { dispatch, index, graph } = m;
  const selected = m.graphView.selectedIds;
  const entity = index.get(focusId);
  // Properties come only from the raw graph record: via m.index when it is
  // the graph index, otherwise indexed from dataset.graph. Scene-only and
  // synthetic records (absent from the raw graph) yield no rows, and a
  // merged detail object is never read for properties.
  const rawGraph = m.dataset?.graph;
  const rawIndex = rawGraph ? (graph === rawGraph ? index : indexNodes(rawGraph)) : null;
  const rawNode = rawIndex?.get(focusId) ?? null;
  const propertyRows = rawNode ? entityProperties(rawNode, nodeType(entity)) : [];
  const relations = entity ? relationRowsFor(focusId, graph) : [];
  const chip = (type, value, title) => action(title + " ×", () => dispatch({ type, value }));
  return block("stack", row(text(t("Selection", "Sélection"), "heading"), text(selected.length, "count"),
    selected.length > 0 && action(t("Clear", "Effacer"), () => dispatch({ type: "clear" }))),
    row(selection.types.map(id => chip("type", id, id)), selection.communities.map(id => chip("community", id, id))),
    selection.entities.map(id => row(action(nodeLabel(index.get(id)), () => dispatch({ type: "open", value: id }),
      id === focusId), action("×", () => dispatch({ type: "entity", value: id }), undefined,
      t("Remove ", "Retirer ") + nodeLabel(index.get(id))))),
    !entity && text(t("Select an entity to inspect it.", "Sélectionnez une entité pour afficher ses détails."), "muted"),
    entity && block("stack", text(nodeLabel(entity), "heading"),
      text([nodeType(entity), entity.community_name, entity.status].filter(Boolean).join(" · "), "muted"),
      entity.source_file && text(entity.source_file, "muted"),
      entity.description && text(entity.description, "markdown"),
      propertyRows.length > 0 && section(ui, "properties:" + focusId,
        t("Properties", "Propriétés"), () => [{
          kind: "properties",
          title: t("Properties", "Propriétés"),
          label: t("Properties", "Propriétés"),
          rows: propertyRows,
          entityId: focusId,
          entityTitle: nodeLabel(entity),
          children: propertyRows.map(r => text(r.label + ": " + r.value)),
        }], true),
      section(ui, "references", t("Citations") + " · " + (entity.references?.length ?? 0),
        () => [{ kind: "citations", owner: entity.id, children: [citations(m, entity)] }], true),
      section(ui, "relations", t("Relations") + " · " + relations.length, () =>
        relations.map(r => row(text(r.relation, "muted"), action(r.otherLabel, () =>
          dispatch({ type: "open", value: r.otherId })))), true)));
}

export function searchPanel(m) {
  const { dataset, state, answer, dispatch } = m;
  const t = translate(m);
  const run = () => dispatch({ type: "search" });
  return block("stack", text(t("Search", "Recherche"), "heading"),
    !dataset.search ? block("card", text(t("No search index available.", "Index indisponible."), "status"),
      text(t("Use Filter entities to find a name in the graph.", "Filtrez les entités pour trouver un nom dans le graphe."))) :
      block("stack", field(t("Ask a question", "Poser une question"), state.question,
        value => dispatch({ type: "question", value }), run), action(t("Search", "Rechercher"), run)),
    answer?.pending && text(t("Searching…", "Recherche…"), "status"),
    answer?.error && text(t("Search failed.", "Échec de la recherche."), "status"),
    answer?.refusal && text(answer.refusal, "status"),
    answer?.prose && text(answer.prose, "markdown"),
    answer?.details && text(answer.details, "muted"),
    answer?.results?.length === 0 && !answer.refusal && text(t("No results", "Aucun résultat"), "status"),
    (answer?.results ?? []).map((r, i) => block("card",
      text((i + 1) + ". " + r.label, "heading"), r.excerpt && text(r.excerpt, "markdown"),
      Number.isFinite(r.score) && text(t("Score ") + r.score.toFixed(3), "muted"),
      action(t("Open in graph", "Voir le graphe"), () => dispatch({ type: "open", value: r.id })))));
}

export function queue(m, ui) {
  if (!m.comparison) return null;
  const { active, filtered, entities, alternatives, groups, label, picked } = m.comparison;
  const { state, dispatch } = m;
  const t = translate(m);
  const page = m.dataset.queue;
  const title = t("Candidates", "Candidats");
  if (!page) return block("stack", text(title, "heading"),
    text(t("Candidate queue unavailable", "Liste de candidats indisponible"), "status"));
  const loaded = page.items.length;
  return block("stack", text(title + " · " + page.total, "heading"),
    loaded < page.total && text(t("Partial list · ", "Liste partielle · ") + loaded +
      t(" of ", " sur ") + page.total, "status"),
    field(t("Filter candidates", "Filtrer les candidats"), state.reviewQuery,
      value => dispatch({ type: "reviewQuery", value })),
    page.total === 0 && text(t("No candidates available", "Aucun candidat disponible"), "status"),
    loaded > 0 && !filtered.length && text(t("No matching candidates", "Aucun candidat correspondant"), "status"),
    entities.length && action(t("Select visible", "Sélectionner les lignes visibles") + " · " + picked.length,
      () => dispatch({ type: "selectAll" }), picked.length === entities.length),
    alternatives.map(([name, rows]) => section(ui, "links:" + name,
      t("Ambiguous · ", "Ambigu · ") + name, () => rows.map(r =>
        action(r.leftId + " ↔ " + r.rightId, () => dispatch({ type: "active", value: r.rowId }),
          r.rowId === active?.rowId)), true)),
    groups.map(([name, rows]) => section(ui, "review:" + name, name + " · " + rows.length, () =>
      rows.map(r => row(action(state.checked.includes(r.rowId) ? "✓" : "○",
        () => dispatch({ type: "check", value: r.rowId }), state.checked.includes(r.rowId),
        t("Preview ", "Aperçu ") + label(r.leftId)),
        action(label(r.leftId) + " ↔ " + label(r.rightId), () => dispatch({ type: "active", value: r.rowId }),
          r.rowId === active?.rowId))), true)));
}

function gradeLabel(t, grade) {
  switch (grade) {
    case "verified": return "✓ " + t("Verified", "Vérifié");
    case "supported": return "≈ " + t("Supported", "Étayé");
    case "tentative": return "? " + t("Tentative", "Provisoire");
    case null: case undefined: return t("Grade · Not supplied", "Niveau · Non fourni");
    default: return "— " + t("Unknown", "Inconnu");
  }
}

function evidence(t, r, locale) {
  const unscored = t("Unscored", "Sans score");
  const p = r.probability;
  const probability = Number.isFinite(p) && p >= 0 && p <= 1
    ? p.toLocaleString(locale ?? "en", { style: "percent", maximumFractionDigits: 10 })
    : t("Not available", "Non disponible");
  return block("card", text(gradeLabel(t, r.grade)),
    r.tier && text(r.tier, "muted"),
    text(t("Linkage score · ", "Score de rapprochement · ") + (Number.isFinite(r.score) ? r.score : unscored)),
    text(t("Probability · ", "Probabilité · ") + probability),
    (r.reasons ?? []).map(reason => text(reason)),
    (r.observations ?? []).map(o => text(o.id + " · " + (Number.isFinite(o.score) ? o.score : unscored), "muted")));
}

export function linkCitations(m) {
  const t = translate(m);
  const r = m.comparison.active;
  if (!r) return block("stack", text(t("Select an alternative to inspect its citations.",
    "Sélectionnez une possibilité pour consulter ses citations."), "status"));
  return block("stack", text(r.leftId + " ↔ " + r.rightId, "heading"),
    r.evidence_refs?.length ? { kind: "table", label: t("Citations"),
      headers: [t("Left link", "Lien gauche"), t("Right link", "Lien droit"), t("Citation")],
      rows: r.evidence_refs.map(ref => [r.leftId, r.rightId, ref]) }
      : text(t("No citations supplied", "Aucune citation fournie"), "status"));
}

export function compare(m) {
  const r = m.comparison?.active;
  if (!r) return null;
  const t = translate(m);
  return block("stack", text(t("Comparison", "Comparaison"), "heading"),
    m.decision.stale && text(t("Stale candidates", "Candidats périmés"), "status"),
    m.decision.pending && text(t("Submitting review…", "Envoi en cours…"), "status"),
    m.decision.error && text(m.decision.error === true ? t("Review failed", "Échec de la décision") : m.decision.error, "status"),
    m.decision.submit && row(action(t("Accept", "Accepter"), () => m.decision.submit("accept")),
      action(t("Reject", "Rejeter"), () => m.decision.submit("reject"))),
    evidence(t, r, m.locale),
    r.ambiguousGroup != null ? text(r.leftId + " ↔ " + r.rightId) : [r.leftId, r.rightId].map(id => {
      const n = m.index.get(id);
      return n ? block("card", action(nodeLabel(n), () => m.dispatch({ type: "open", value: id })),
        text(nodeType(n), "muted"), text(n.description, "markdown"))
        : text(t("Missing entity ", "Entité manquante ") + id);
    }), r.shared_terms?.length && text(r.shared_terms.join(", ")),
    r.ambiguousGroup == null && r.evidence_refs?.length > 0 &&
      block("stack", text(t("Evidence", "Sources"), "heading"), r.evidence_refs.map(s => text(s, "muted"))));
}

export function gaps(m, ui) {
  const t = translate(m);
  const { coverage, reason, items, total = items.length } = m.dataset.comparisonSummary;
  const complete = coverage === "complete";
  const title = t("Gaps", "Écarts");
  const query = ui.gapQuery.trim().toLowerCase();
  const grade = item => gradeLabel(t, complete ? item.grade : "unknown");
  const change = item => complete ? item.change : t("Unknown", "Inconnu");
  const visible = items.filter(item => [item.comparisonId, item.type, item.findingId, change(item), grade(item)]
    .some(value => value?.toLowerCase().includes(query)));
  function inspect(item) {
    ui.finding = item;
    ui.refresh();
    m.onInspectFinding?.(item.findingId);
  }
  function table(revisions) {
    const rows = visible.filter(item => ("before" in item) === revisions);
    if (!rows.length) return null;
    const columns = revisions ? [t("Before", "Avant"), t("After", "Après")] : [t("Left", "Gauche"), t("Right", "Droite")];
    return { kind: "table",
      label: revisions ? t("Revision changes", "Modifications de révision") : t("Peer differences", "Écarts entre pairs"),
      headers: [t("Finding", "Constat"), t("Change", "Modification"), ...columns, t("Grade", "Niveau")],
      rows: rows.map(item => [
        action(item.findingId, () => inspect(item), ui.finding === item, t("Inspect ", "Examiner ") + item.findingId),
        change(item), ...(revisions ? [item.before, item.after] : [item.left, item.right]), grade(item),
      ]) };
  }
  return block("stack",
    text(complete && Number.isFinite(total) ? title + " · " + total : title, "heading"),
    !complete && text([gradeLabel(t, "unknown"), reason].filter(Boolean).join(" · "), "status"),
    items.length > 0 && field(t("Filter by comparison, type, change or grade", "Filtrer par comparaison, type, modification ou niveau"),
      ui.gapQuery, value => { ui.gapQuery = value; ui.refresh(); }),
    query && !visible.length && text(t("No matching loaded findings", "Aucun constat chargé correspondant"), "status"),
    table(true), table(false));
}

export function findingDetails(m, ui) {
  const t = translate(m);
  const item = ui.finding;
  if (!item) return null;
  const { coverage, reason } = m.dataset.comparisonSummary;
  return block("stack", text(item.findingId, "heading"),
    text(gradeLabel(t, coverage === "complete" ? item.grade : "unknown")),
    coverage !== "complete" && reason && text(reason),
    item.reason && text(item.reason), (item.evidence_refs ?? []).map(ref => text(ref, "muted")));
}
