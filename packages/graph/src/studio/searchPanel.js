// Search-to-evidence panel (lot 08).
// Mirrors Engram's retrieval formatting (L/retrieval.js) and AnswerPanel
// structure (C/AnswerPanel.svelte) using declarative, text-only widgets.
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

/**
 * Format a relevance score for compact display, matching Engram retrieval.js.
 * @param {unknown} score
 * @returns {string}
 */
export function formatScore(score) {
  if (typeof score !== "number" || !Number.isFinite(score)) return "—";
  if (score === 0) return "0";
  if (score >= 100) return score.toFixed(0);
  if (score >= 10) return score.toFixed(1);
  return score.toFixed(2);
}

function metaOf(r) {
  const part = (v) => (v !== null && v !== undefined && String(v).trim() !== "" ? String(v) : null);
  return [part(r?.type), part(r?.community)].filter(Boolean).join(" · ");
}

// Raw quote takes precedence over Markdown description and is always plain escaped text.
function bodyOf(r) {
  if (typeof r?.quote === "string" && r.quote.trim().length > 0) return text(r.quote);
  if (typeof r?.excerpt === "string" && r.excerpt.trim().length > 0) return text(r.excerpt, "markdown");
  return null;
}

function disabledAction(label, run, disabled, title = label) {
  return { ...action(label, run, undefined, title), disabled };
}

export function searchPanel(m, ui) {
  const { dataset, state, answer, dispatch } = m;
  const t = translate(m);
  const locale = m.locale === "fr" ? "fr" : "en";
  const hasSearch = typeof dataset?.search === "function";
  const indexSize = m.indexSize;
  const isLoading = indexSize === "loading";
  const isAbsent = !isLoading && (
    !hasSearch || indexSize === null || (typeof indexSize === "number" && indexSize <= 0)
  );
  const trimmed = String(state?.question ?? "").trim();
  const canSubmit = !isLoading && !isAbsent && trimmed.length > 0;
  const run = () => {
    const q = String(state?.question ?? "").trim();
    if (!q || isLoading || isAbsent) return;
    if (q !== state.question) dispatch({ type: "question", value: q });
    dispatch({ type: "search" });
  };

  const results = Array.isArray(answer?.results) ? answer.results : [];
  const isOffline = Boolean(answer?.offline);
  const showResults = !isLoading && !isAbsent && answer && !answer.pending && !answer.error;
  const openEntity = (id) => dispatch({ type: "open", value: id });
  const sectionUi = resolveUi(m, ui);

  const searchBar = isAbsent
    ? block("card",
        text(t("No search index available.", "Index indisponible."), "status"),
        text(t("Use Filter entities to find a name in the graph.", "Filtrez les entités pour trouver un nom dans le graphe.")))
    : block("stack",
        field(t("Ask a question", "Poser une question"), state.question,
          (value) => dispatch({ type: "question", value }), run),
        disabledAction(t("Search", "Rechercher"), run, !canSubmit));

  const idleState = !isLoading && !isAbsent && !answer
    ? (typeof indexSize === "number" && Number.isFinite(indexSize)
      ? block("card",
          text(t("Ask a question", "Poser une question"), "heading"),
          text(
            indexSize === 1
              ? t("Search ranks 1 indexed entity.", "La recherche classe 1 entité indexée.")
              : t(
                  `Search ranks ${indexSize.toLocaleString(locale)} indexed entities.`,
                  `La recherche classe ${indexSize.toLocaleString(locale)} entités indexées.`,
                ),
            "muted",
          ))
      : text(t("Ask a question to search the graph.", "Posez une question pour rechercher dans le graphe."), "muted"))
    : null;

  const offlineSeeds = isOffline && Array.isArray(answer?.seeds) ? answer.seeds.slice(0, 8) : [];
  const offlineDetails = showResults && isOffline && (results.length > 0 || offlineSeeds.length > 0)
    ? section(sectionUi, "search-details", t("Retrieval details", "Détails de la recherche"), () => [
        offlineSeeds.length > 0 && block("stack",
          text(t("Lexical seeds (BM25 → RRF)", "Graines lexicales (BM25 → RRF)"), "muted"),
          ...offlineSeeds.map((s) => row(
            action(s.label || s.id, () => openEntity(s.id), undefined, s.id),
            s.bm25 != null && Number.isFinite(s.bm25) && text("bm25 " + formatScore(s.bm25), "muted"),
          ))),
        answer.details && text(answer.details, "muted"),
        text(t(
          "Ranking = personalized PageRank seeded by the fused lexical hits, scored by specificity (lift over background centrality), with structural types demoted. Offline, deterministic, no LLM.",
          "Classement = PageRank personnalisé amorcé par les correspondances lexicales fusionnées, évalué par spécificité (gain sur la centralité de fond), avec rétrogradation des types structurels. Hors ligne, déterministe, sans LLM.",
        ), "muted"),
      ], false)
    : null;

  const best = showResults && isOffline && !answer.refusal && results.length > 0 ? results[0] : null;
  const hero = best
    ? block("card",
        row(
          text(t("Most relevant", "Plus pertinent"), "muted"),
          Number.isFinite(best.score) && text(t("Score ") + formatScore(best.score), "muted")),
        action(best.label || best.id, () => openEntity(best.id), undefined, best.id),
        metaOf(best) && text(metaOf(best), "muted"),
        bodyOf(best),
        action(t("Open in graph", "Voir le graphe"), () => openEntity(best.id)))
    : null;

  // The hero (best) result is shown once, above the ranked list: the list
  // carries only the remaining results, numbered after it.
  const rankedResults = best ? results.slice(1) : results;
  const ranked = showResults && !answer.refusal && results.length > 0
    ? (isOffline
      ? (rankedResults.length ? [
          text(t("Relevant entities", "Entités pertinentes") + " · " + rankedResults.length, "heading"),
          ...rankedResults.map((r, i) => block("card",
            row(
              text(String(i + (best ? 2 : 1)), "muted"),
              action(r.label || r.id, () => openEntity(r.id), undefined, r.id),
              Number.isFinite(r.score) && text(formatScore(r.score), "muted")),
            metaOf(r) && text(metaOf(r), "muted"),
            bodyOf(r),
            action(t("Open in graph", "Voir le graphe"), () => openEntity(r.id)))),
        ] : [])
      : results.map((r, i) => block("card",
          text((i + 1) + ". " + (r.label || r.id), "heading"),
          bodyOf(r),
          Number.isFinite(r.score) && text(t("Score ") + r.score.toFixed(3), "muted"),
          action(t("Open in graph", "Voir le graphe"), () => openEntity(r.id)))))
    : [];

  return block("stack",
    text(t("Search", "Recherche"), "heading"),
    searchBar,
    isLoading && text(t("Loading search index…", "Chargement de l’index de recherche…"), "status"),
    idleState,
    !isLoading && !isAbsent && answer?.pending && text(t("Searching…", "Recherche…"), "status"),
    !isLoading && !isAbsent && answer?.error && text(t("Search failed.", "Échec de la recherche."), "status"),
    showResults && isOffline && text(t("Local search · BM25 and personalized PageRank", "Recherche locale · BM25 et PageRank personnalisé"), "muted"),
    showResults && answer.refusal && block("card",
      text(t("No lexical match", "Aucune correspondance lexicale"), "heading"),
      text(answer.refusal, "status")),
    showResults && !isOffline && answer.prose && text(answer.prose, "markdown"),
    showResults && !isOffline && answer.details && text(answer.details, "muted"),
    showResults && !answer.refusal && results.length === 0 && text(t("No results", "Aucun résultat"), "status"),
    hero,
    ...ranked,
    offlineDetails);
}
