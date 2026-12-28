import {
  createDocument, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, documentRef, entityRef,
  m3ProfileRegistry, shippedExecutorBindings, text, type SemanticDocument,
} from "@sentropic/diagram-core";
import type { ScenePresentation } from "@sentropic/diagram-canvas/diagramSceneModel";

// Keep the surrounding copy. With a kicker, body and footer these titles
// could previously be forced into a single line at 20 px.
const cards = {
  fr: [
    ["cli", "robot", "CLI", "Agents en ligne de commande", "Agents sur le poste local", "poste local"],
    ["tools", "window", "outils locaux", "Outils locaux", "Fichiers et outils du poste", "poste local"],
    ["rights", "check", "cluster-mesh", "cluster-mesh : droits et audit", "Droits délégués et audit", "serveur Sentropic"],
    ["llmmesh", "llm", "llm-mesh · MCP", "LLM mesh et connecteurs MCP", "Fournisseurs et 15 connecteurs", "serveur Sentropic"],
    ["remote", "cloud", "Sentropic distant", "Serveur Sentropic distant", "Serveur de l'organisation partenaire", "fédération prévue"],
  ],
  en: [
    ["cli", "robot", "CLI", "Command-line agents", "Agents on the local workstation", "local workstation"],
    ["tools", "window", "local tools", "Local tools", "Files and tools on the workstation", "local workstation"],
    ["rights", "check", "cluster-mesh", "cluster-mesh: rights and audit", "Delegated rights and audit", "Sentropic server"],
    ["llmmesh", "llm", "llm-mesh · MCP", "LLM mesh and MCP connectors", "Providers and 15 connectors", "Sentropic server"],
    ["remote", "cloud", "Remote Sentropic", "Remote Sentropic server", "Partner organisation server", "planned federation"],
  ],
} as const;

export function atlasTitles(locale: keyof typeof cards) {
  const profile = "generic@2";
  const document: SemanticDocument = {
    ...createDocument({ documentId: documentRef("cluster-mesh"), profileRefs: [profile] }),
    entities: Object.fromEntries(cards[locale].map(([id, , , title]) => [entityRef(id), {
      id: entityRef(id), profile, type: "node", attributes: { name: text(title) },
    }])),
  };
  const presentation: ScenePresentation = {
    contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, legends: {}, categoryTokens: [],
    entities: Object.fromEntries(cards[locale].map(([id, icon, kicker, title, body, footer]) => [
      `occurrence:e.${id}`, { form: "card", anatomy: "v1", icon, text: { kicker, title, body, footer } },
    ])),
  };
  const hints = {
    rootOrder: cards[locale].map(([id]) => entityRef(id)),
    grouping: [{ id: "local", direction: "rows" as const, items: [entityRef("cli"), entityRef("tools")] }],
  };
  return { document, presentation, locale, hints, registry: m3ProfileRegistry, bindings: shippedExecutorBindings, collapsed: [] };
}
