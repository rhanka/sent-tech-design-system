// Review queue and candidate comparison (lot 10).
// Left rail lists candidates by type; right panel compares the active pair.
// New write actions go through lot 09 `patchActions` only when the host
// supplied `patch.run`; the legacy pair-only `review.decide` buttons are
// preserved untouched on that old path.
import { nodeLabel, nodeType } from "../scene/index.js";
import { action, block, field, row, section, text, translate } from "./widgets.js";

const fallbackUis = new WeakMap();

function resolveUi(m, ui) {
  if (ui && ui.sections && typeof ui.refresh === "function") return ui;
  const key = m?.dataset ?? m;
  let stored = key && typeof key === "object" ? fallbackUis.get(key) : null;
  if (!stored) {
    stored = { sections: Object.create(null), refresh() {} };
    if (key && typeof key === "object") fallbackUis.set(key, stored);
  }
  return stored;
}

function disabledAction(label, run, disabled, title = label) {
  return { ...action(label, run, undefined, title), disabled: !!disabled };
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
    r.operation && text(t("Operation", "Opération") + " · " + r.operation, "muted"),
    text(t("Linkage score · ", "Score de rapprochement · ") + (Number.isFinite(r.score) ? r.score : unscored)),
    text(t("Probability · ", "Probabilité · ") + probability),
    (r.observations ?? []).map(o => text(o.id + " · " + (Number.isFinite(o.score) ? o.score : unscored), "muted")));
}

export function reportText(t, report) {
  const ids = list => list?.length ? " · " + list.join(", ") : "";
  const messages = [
    ...(Array.isArray(report.messages) ? report.messages : []),
    ...(typeof report.message === "string" && report.message
      ? [{ rowId: report.failed?.[0] ?? report.attempted?.[0], message: report.message }] : []),
  ];
  const changes = [
    ...(Array.isArray(report.changes) ? report.changes : []),
  ];
  const flatChanges = Array.isArray(report.changes) && report.changes.length
    && typeof report.changes[0] === "string" ? report.changes : null;
  return block("stack", text(t("Patch report", "Rapport de correctif"), "heading"),
    text(t("Attempted", "Tentatives") + " · " + report.attempted.length
      + " · " + t("Successful", "Réussies") + " · " + report.successful.length
      + " · " + t("Failed", "Échouées") + " · " + report.failed.length
      + " · " + t("Unattempted", "Non tentées") + " · " + report.unattempted.length, "status"),
    report.successful.length > 0 && text(t("Successful", "Réussies") + ids(report.successful), "muted"),
    report.failed.length > 0 && text(t("Failed", "Échouées") + ids(report.failed), "muted"),
    report.unattempted.length > 0 && text(t("Unattempted", "Non tentées") + ids(report.unattempted), "muted"),
    messages.map(({ rowId, message }) =>
      text((rowId ? rowId + " · " : "") + message, "status")),
    flatChanges && text(t("Changes", "Modifications") + " · " + flatChanges.join(", "), "muted"),
    !flatChanges && changes.map(({ rowId, changes: files }) =>
      text(t("Changes", "Modifications") + " · " + (rowId ? rowId + " · " : "")
        + (Array.isArray(files) ? files.join(", ") : String(files ?? "")), "muted")));
}

export function queuePanel(m, ui) {
  if (!m.comparison) return null;
  const sectionUi = resolveUi(m, ui);
  const { active, filtered, entities, alternatives, groups, label, picked } = m.comparison;
  const { state, dispatch } = m;
  const t = translate(m);
  const page = m.queue ?? m.dataset?.queue ?? null;
  const title = t("Candidates", "Candidats");
  const patch = m.patchActions;
  const busy = !!(patch?.pending || m.decision?.pending);
  const stale = !!(page?.stale || m.decision?.stale);
  if (m.queueStatus === "loading") return block("stack", text(title, "heading"),
    text(t("Loading candidates…", "Chargement des candidats…"), "status"));
  if (m.queueStatus === "error") return block("stack", text(title, "heading"),
    text(t("Failed to load candidates", "Échec du chargement des candidats"), "status"),
    text(t("Candidate queue unavailable", "Liste de candidats indisponible"), "muted"));
  if (!page) return block("stack", text(title, "heading"),
    text(t("Candidate queue unavailable", "Liste de candidats indisponible"), "status"));
  const loaded = page.items.length;
  const total = page.total ?? loaded;
  const visibleChecked = picked.length;
  return block("stack", text(title + " · " + total, "heading"),
    loaded < total && text(t("Partial list · ", "Liste partielle · ") + loaded +
      t(" of ", " sur ") + total, "status"),
    stale && text(t("Stale candidates", "Candidats périmés"), "status"),
    busy && text(t("Submitting review…", "Envoi en cours…"), "status"),
    field(t("Filter candidates", "Filtrer les candidats"), state.reviewQuery,
      value => dispatch({ type: "reviewQuery", value })),
    total === 0 && text(t("No candidates available", "Aucun candidat disponible"), "status"),
    loaded > 0 && !filtered.length && text(t("No matching candidates", "Aucun candidat correspondant"), "status"),
    entities.length && action(t("Select visible", "Sélectionner les lignes visibles") + " · " + picked.length,
      () => dispatch({ type: "selectAll" }), picked.length === entities.length),
    patch?.available && row(
      disabledAction(t("Accept selection", "Accepter la sélection") + " · " + visibleChecked,
        () => patch.run("apply", "accept", true), !patch.enabled || visibleChecked === 0),
      disabledAction(t("Reject selection", "Rejeter la sélection") + " · " + visibleChecked,
        () => patch.run("apply", "reject", true), !patch.enabled || visibleChecked === 0)),
    alternatives.map(([name, rows]) => section(sectionUi, "links:" + name,
      t("Ambiguous · ", "Ambigu · ") + name, () => rows.map(r =>
        action(r.leftId + " ↔ " + r.rightId, () => dispatch({ type: "active", value: r.rowId }),
          r.rowId === active?.rowId)), true)),
    groups.map(([name, rows]) => section(sectionUi, "review:" + name, name + " · " + rows.length, () =>
      rows.map(r => row(action(state.checked.includes(r.rowId) ? "✓" : "○",
        () => dispatch({ type: "check", value: r.rowId }), state.checked.includes(r.rowId),
        t("Preview ", "Aperçu ") + label(r.leftId)),
        action(label(r.leftId) + " ↔ " + label(r.rightId)
          + (Number.isFinite(r.score) ? " · " + r.score : ""),
          () => dispatch({ type: "active", value: r.rowId }),
          r.rowId === active?.rowId))), true)));
}

export function comparePanel(m, ui) {
  const sectionUi = resolveUi(m, ui);
  const t = translate(m);
  const r = m.comparison?.active;
  const patch = m.patchActions;
  const report = patch?.report ?? null;
  const page = m.queue ?? m.dataset?.queue ?? null;
  const stale = !!(page?.stale || m.decision?.stale);
  const busy = !!(patch?.pending || m.decision?.pending);
  if (m.queueStatus === "loading") return block("stack", text(t("Comparison", "Comparaison"), "heading"),
    text(t("Loading candidates…", "Chargement des candidats…"), "status"),
    report && reportText(t, report));
  if (m.queueStatus === "error") return block("stack", text(t("Comparison", "Comparaison"), "heading"),
    text(t("Failed to load candidates", "Échec du chargement des candidats"), "status"),
    text(t("Candidate queue unavailable", "Liste de candidats indisponible"), "muted"),
    report && reportText(t, report));
  if (!r) return report ? block("stack", reportText(t, report)) : null;
  const ambiguous = r.ambiguousGroup != null;
  const roles = [t("Candidate", "Candidat"), t("Canonical", "Canonique")];
  const sides = [r.leftId, r.rightId].map((id, i) => ({ id, role: roles[i], node: m.index?.get(id) }));
  const missing = ambiguous ? [] : sides.filter(s => !s.node);
  const refs = r.evidence_refs ?? [];
  const reasons = r.reasons ?? [];
  const actions = patch?.available
    ? (!ambiguous && row(
        disabledAction(t("Verify", "Vérifier"), () => patch.run("validate", "accept"), !patch.enabled || missing.length > 0),
        disabledAction(t("Simulate", "Simuler"), () => patch.run("dry-run", "accept"), !patch.enabled || missing.length > 0),
        disabledAction(t("Accept", "Accepter"), () => patch.run("apply", "accept"), !patch.enabled || missing.length > 0),
        disabledAction(t("Reject", "Rejeter"), () => patch.run("apply", "reject"), !patch.enabled || missing.length > 0)))
    : (m.decision?.submit && row(action(t("Accept", "Accepter"), () => m.decision.submit("accept")),
        action(t("Reject", "Rejeter"), () => m.decision.submit("reject"))));
  return block("stack", text(t("Comparison", "Comparaison"), "heading"),
    stale && text(t("Stale candidates", "Candidats périmés"), "status"),
    busy && text(t("Submitting review…", "Envoi en cours…"), "status"),
    m.decision?.error && text(m.decision.error === true ? t("Review failed", "Échec de la décision") : m.decision.error, "status"),
    missing.length > 0 && text(
      missing.map(s => s.role + " “" + s.id + "”").join(" " + t("and", "et") + " ")
      + (missing.length > 1
        ? t(" are not in the loaded graph — the pair can’t be shown in full. The reconciliation queue may be stale (regenerate candidates for the current graph).",
          " ne sont pas dans le graphe chargé — la paire ne peut pas être affichée en entier. La liste de rapprochement peut être périmée (régénérez les candidats pour le graphe actuel).")
        : t(" is not in the loaded graph — the pair can’t be shown in full. The reconciliation queue may be stale (regenerate candidates for the current graph).",
          " n’est pas dans le graphe chargé — la paire ne peut pas être affichée en entier. La liste de rapprochement peut être périmée (régénérez les candidats pour le graphe actuel).")),
      "status"),
    actions,
    report && reportText(t, report),
    evidence(t, r, m.locale),
    section(sectionUi, "review-reasons", t("Reasons", "Raisons") + " · " + reasons.length, () =>
      reasons.length
        ? reasons.map(reason => text(reason))
        : [text(t("No reasons supplied", "Aucune raison fournie"), "muted")], true),
    ambiguous ? text(r.leftId + " ↔ " + r.rightId) : sides.map(({ id, role, node }) =>
      node ? block("card", text(role, "muted"),
        action(nodeLabel(node), () => m.dispatch({ type: "open", value: id })),
        text(nodeType(node), "muted"), text(node.description, "markdown"))
        : text(t("Missing entity ", "Entité manquante ") + id)),
    r.shared_terms?.length && text(t("Shared terms", "Termes partagés") + " · " + r.shared_terms.join(", ")),
    section(sectionUi, "review-evidence", t("Evidence", "Sources") + " · " + refs.length, () =>
      refs.length
        ? refs.map(s => text(s, "muted"))
        : [text(t("No evidence refs.", "Aucune référence."), "muted")]));
}
