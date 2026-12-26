import { compileTheme, sentTechTheme } from "@sentropic/design-system-themes";
import { mount } from "svelte";
import { createApp, h } from "vue";
import AgentRow, { type AgentRowProps } from "../../../../src/lib/AgentRow.svelte";
import ScopePanel, { type ScopePanelProps } from "../../../../src/lib/ScopePanel.svelte";
import VueAgentRow from "../../../../../components-vue/src/AgentRow.vue";
import VueScopePanel from "../../../../../components-vue/src/ScopePanel.vue";
import "../../../../../components-vue/src/styles.css";

const rows: AgentRowProps[] = [
  { name: "Autorisation de lancement", role: "conductor", decision: "halted", status: "success" },
  { name: "Indexation", role: "builder", decision: "blocking", status: "info" },
  { name: "Schéma", role: "archi", decision: "awaiting", status: "warning" },
  { name: "API", role: "builder", status: "success", selected: true },
  { name: "Migration", role: "archi", status: "neutral" },
  { name: "Intégration", role: "builder", status: "info" },
  { name: "Relecture", role: "reviewer", status: "warning" },
  { name: "Déploiement", role: "builder", status: "error" }
];

const scope: ScopePanelProps = {
  scope: { kind: "workspace", id: "opendb", label: "OpenDB" },
  activeTab: "decisions",
  decisions: [
    { id: "launch", title: "Autoriser le lancement", severity: "halted" },
    { id: "index", title: "Valider l’index", severity: "blocking" },
    { id: "schema", title: "Choisir le libellé", severity: "awaiting" }
  ]
};

const style = document.createElement("style");
document.head.append(style);

for (const mode of ["light", "dark"] as const) {
  const tokens = mode === "dark" ? sentTechTheme.tokensDark! : sentTechTheme.tokens;
  const selector = `.fixture--${mode}`;
  style.textContent += compileTheme({ ...sentTechTheme, tokens, mode }, { selector });
  style.textContent += `${selector} { color-scheme: ${mode}; }`;

  for (const framework of ["svelte", "vue"]) {
    const section = document.createElement("section");
    section.className = `fixture fixture--${mode}`;
    section.dataset.framework = framework;
    section.dataset.colorMode = mode;
    const title = document.createElement("h1");
    title.textContent = mode === "light" ? "Thème clair" : "Thème sombre";
    section.append(title);
    const host = document.createElement("div");
    section.append(host);
    document.querySelector("main")!.append(section);

    if (framework === "svelte") {
      for (const row of rows) mount(AgentRow, { target: host, props: row });
      mount(ScopePanel, { target: host, props: scope });
    } else {
      createApp({
        render: () => [
          ...rows.map((row) => h(VueAgentRow, row)),
          h(VueScopePanel, scope)
        ]
      }).mount(host);
    }
  }
}
