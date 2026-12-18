import { action, block, row, text, translate } from "./widgets.js";

// The host owns scope and serialization. No filter, selection or queue page crosses this boundary.
export function createDownload(host, publish) {
  let include = false;
  let request, error, saved;
  function update(next) {
    if (host?.scope !== next?.scope || !!host?.evolutionEligible !== !!next?.evolutionEligible) {
      request?.abort();
      request = error = saved = undefined;
      include = false;
    }
    host = next;
  }
  async function run() {
    if (!host || request) return;
    const capability = host;
    request = new AbortController();
    const { signal } = request;
    error = saved = undefined;
    publish();
    try {
      const result = await capability.exportOntology(!!capability.evolutionEligible && include, signal);
      if (signal.aborted) return;
      if ("refusal" in result) error = result.refusal;
      else if (result.bytes instanceof Uint8Array) {
        capability.save(result.bytes);
        if (signal.aborted) return;
        saved = true;
      } else error = true;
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
      text([host.scope, ...(host.omissions ?? [])].join(" · "), "muted"),
      request && text(t("Preparing download…", "Préparation du téléchargement…"), "status"),
      saved && text(t("Download started", "Téléchargement lancé"), "status"),
      error && text(error === true ? t("Download failed", "Échec du téléchargement") : error, "status"));
  } };
}
