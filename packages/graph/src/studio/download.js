import { action, block, row, text, translate } from "./widgets.js";

// The host owns scope and serialization. No filter, selection or queue page crosses this boundary.
export function createDownload(host, publish) {
  let include = false;
  let request, error;
  function update(next) {
    if (host === next) return;
    request?.abort();
    request = error = undefined;
    include = false;
    host = next;
  }
  async function run() {
    if (!host || request) return;
    request = new AbortController();
    const { signal } = request;
    error = undefined;
    publish();
    try {
      const result = await host.exportOntology(!!host.evolutionEligible && include, signal);
      if (signal.aborted) return;
      if ("refusal" in result) error = result.refusal;
      else host.save(result.bytes);
    } catch {
      if (signal.aborted) return;
      error = true;
    }
    request = undefined;
    publish();
  }
  function toggle(value) {
    if (request || !host?.evolutionEligible) return;
    include = value;
    publish();
  }
  return { update, controls(m) {
    if (!host) return null;
    const t = translate(m);
    return block("stack", row(
      host.evolutionEligible && { kind: "checkbox", label: t("Include evolution graph", "Inclure le graphe d’évolution"),
        checked: include, run: toggle, disabled: !!request },
      { ...action(t("Download ontology", "Télécharger l’ontologie"), run), disabled: !!request }),
      row(text(host.scope, "muted"), (host.omissions ?? []).map(s => text(s, "muted"))),
      request && text(t("Preparing download…", "Préparation du téléchargement…"), "status"),
      error && text(error === true ? t("Download failed", "Échec du téléchargement") : error, "status"));
  } };
}
