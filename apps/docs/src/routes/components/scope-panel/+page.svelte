<script lang="ts">
  import TabbedExample from "$lib/framework/TabbedExample.svelte";
  import { Badge, CodeSnippet, ScopePanel, type ScopeDecision } from "@sentropic/design-system-svelte";
  import { t } from "$lib/i18n";
  import { locale } from "$lib/locale.svelte";
  import type { NodeSpec } from "$lib/framework/examples";

  const fr = (frText: string, enText: string) => (locale.value === "fr" ? frText : enText);

  // Interactive contract demo: answering removes the settled decision (host
  // refresh, same scope and tab) and the panel moves focus to the next
  // pending decision — or to the Decisions heading when none remains.
  const decisionLabels = $derived({
    halted: fr("Tout bloqué", "All work halted"),
    blocking: fr("Partielle", "Partially blocked"),
    awaiting: fr("Attendue", "Decision awaited")
  });
  let demoDecisions = $state<ScopeDecision[]>([
    { id: "d1", title: "Valider l’index", severity: "blocking" },
    { id: "d2", title: "Choisir le libellé", severity: "awaiting" }
  ]);
  let lastReceipt = $state<string | null>(null);

  const focusSvelteCode = `<ScopePanel
  scope={{ kind: "workspace", id: "opendb", label: "opendb" }}
  activeTab="decisions"
  decisions={decisions}
  decisionLabels={decisionLabels}
  tracking={tracking}
  onTabChange={(tab) => (activeTab = tab)}
  onAnswer={(id) => {
    openAnswerForm(id);          // le formulaire vit chez l'hôte, pas ici
    decisions = decisions.filter((d) => d.id !== id);
  }}
  onOpenDossier={(id) => openDossier(id)}
/>`;

  const focusVueCode = `<ScopePanel
  :scope="{ kind: 'workspace', id: 'opendb', label: 'opendb' }"
  active-tab="decisions"
  :decisions="decisions"
  :decision-labels="decisionLabels"
  :tracking="tracking"
  @tab-change="activeTab = $event"
  @answer="answerDecision"
  @open-dossier="openDossier"
/>`;

  // Synthetic fixtures only (real role and portfolio names, no client content).
  // CONTROLLED demos: each instance pins activeTab; the drawer keeps the
  // Decisions list of the same scope after an answer by not changing it.
  const decisionsDemo: NodeSpec[] = $derived([
    {
      comp: "ScopePanel",
      props: {
        scope: { kind: "workspace", id: "opendb", label: "opendb" },
        activeTab: "decisions",
        decisionLabels,
        decisions: [
          { id: "d0", title: "Autoriser le lancement", severity: "halted" },
          { id: "d1", title: "Valider l’index", severity: "blocking" },
          { id: "d2", title: "Choisir le libellé", severity: "awaiting" }
        ],
        tracking: [{ id: "t1", title: "Construire l’index", state: "En cours" }]
      }
    }
  ]);

  const trackingDemo: NodeSpec[] = $derived([
    {
      comp: "ScopePanel",
      props: {
        scope: { kind: "agent", id: "relecture", label: "Relecture" },
        activeTab: "tracking",
        decisions: [{ id: "d1", title: "Valider l’index", severity: "blocking" }],
        tracking: [
          { id: "t1", title: "Construire l’index", state: "En cours" },
          { id: "t2", title: "Relire le schéma", state: "En attente" }
        ]
      }
    }
  ]);

  const emptyDemo: NodeSpec[] = $derived([
    {
      comp: "ScopePanel",
      props: {
        scope: { kind: "portfolio", id: "infra", label: "SENT-tech infra" },
        activeTab: "decisions",
        decisions: [],
        tracking: []
      }
    }
  ]);

  const unavailableDemo: NodeSpec[] = $derived([
    {
      comp: "ScopePanel",
      props: {
        scope: { kind: "workspace", id: "opendb", label: "opendb" },
        activeTab: "decisions",
        decisions: [],
        tracking: [],
        sourceState: "unavailable"
      }
    }
  ]);
</script>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">
      {fr("Composant · Navigation", "Component · Navigation")}
    </p>
    <div class="docs-hero-title">
      <h1>ScopePanel</h1>
      <Badge tone="success">{t(locale.value, "statusStable")}</Badge>
    </div>
    <p>
      {fr(
        "Panneau bas du volet Portefeuilles : onglets Décisions / Tracking (Tabs) filtrés par le périmètre sélectionné (portefeuille, workspace ou agent). État CONTRÔLÉ — scope et activeTab sont des props, les changements remontent par onTabChange — pour que chat-ui garde le tiroir sur la liste des Décisions du même périmètre après une réponse sur téléphone. Une décision se répond directement ou ouvre son dossier complet. Le vide (EmptyState) se distingue de la source indisponible (« Indisponible »).",
        "Bottom panel of the Portfolios pane: Décisions / Tracking tabs (Tabs) filtered by the selected scope (portfolio, workspace, or agent). CONTROLLED state — scope and activeTab are props, changes report via onTabChange — so chat-ui keeps the drawer on the same scope's Decisions list after a phone answer. A decision is answered directly or opens its full dossier. Empty (EmptyState) is distinct from an unavailable source (“Indisponible”)."
      )}
    </p>
  </section>

  <section class="docs-section">
    <h2>{fr("Quand l'utiliser", "When to use")}</h2>
    <ul class="docs-list docs-list--plain">
      <li>{fr("Afficher sous l'arbre les décisions et le suivi du périmètre sélectionné.", "Show the selected scope's decisions and tracking below the tree.")}</li>
      <li>{fr("Rester CONTRÔLÉ : le parent possède scope et activeTab et ne les change pas après une réponse.", "Stay CONTROLLED: the parent owns scope and activeTab and leaves them after an answer.")}</li>
      <li>{fr("Pour la ligne d'agent, utilisez AgentRow ; pour le rail complet, NavShell.", "For the agent line use AgentRow; for the full rail use NavShell.")}</li>
    </ul>
  </section>

  <section class="docs-section">
    <h2>{fr("Exemples", "Examples")}</h2>
    <p class="section-desc">
      {fr(
        "Chaque ligne de décision commence par un point rouge, orange ou jaune. Elle permet de répondre ou d’ouvrir le dossier.",
        "Each decision row starts with a red, orange, or yellow dot. It offers a direct answer and access to the dossier."
      )}
    </p>
    <TabbedExample nodes={decisionsDemo} title={fr("Décisions du périmètre", "Scope decisions")} />
    <p class="section-desc">
      {fr(
        "Onglet Tracking de l'agent Relecture : intitulés et états des items.",
        "Relecture agent Tracking tab: item titles and states."
      )}
    </p>
    <TabbedExample nodes={trackingDemo} title={fr("Suivi du périmètre", "Scope tracking")} />
  </section>

  <section class="docs-section">
    <h2>{fr("Vide et indisponible", "Empty and unavailable")}</h2>
    <p class="section-desc">
      {fr(
        "Une lecture réussie sans résultat affiche un état vide ; une source impossible affiche « Indisponible ».",
        "A successful read with no result shows an empty state; an impossible source shows “Indisponible”."
      )}
    </p>
    <TabbedExample nodes={emptyDemo} title={fr("Périmètre sans décision", "Scope without decisions")} />
    <TabbedExample nodes={unavailableDemo} title={fr("Source indisponible", "Unavailable source")} />
  </section>

  <section class="docs-section">
    <h2>{fr("Contrat d'intentions et focus après réponse", "Intent contract and post-answer focus")}</h2>
    <p class="section-desc">
      {fr(
        "Le panneau reçoit uniquement les lignes de l'onglet actif, déjà filtrées pour le périmètre ; il n'affiche jamais le formulaire de réponse — l'hôte l'ouvre à l'intention answer, garde le même périmètre et le même onglet, puis rafraîchit les lignes. Le focus reste dans la liste Décisions du même périmètre : prochaine décision en attente (bouton Répondre nommé), ou intitulé de liste « Décisions » quand la dernière décision est soldée. Répondez ci-dessous : la décision disparaît et le focus suit.",
        "The panel receives only the active tab's rows, pre-filtered for the scope; it never renders the answer form — the host opens it on the answer intent, keeps the same scope and tab, then refreshes the rows. Focus stays in the same scope's Decisions list: next pending decision (named Répondre button), or the “Décisions” list heading when the last decision settles. Answer below: the decision disappears and focus follows."
      )}
    </p>
    <div class="docs-demo">
      <ScopePanel
        scope={{ kind: "workspace", id: "opendb", label: "opendb" }}
        activeTab="decisions"
        decisions={demoDecisions}
        {decisionLabels}
        tracking={[]}
        onAnswer={(id) => {
          lastReceipt = id;
          demoDecisions = demoDecisions.filter((d) => d.id !== id);
        }}
        onOpenDossier={(id) => {
          lastReceipt = `dossier:${id}`;
        }}
      />
      <p class="section-desc" role="status">
        {lastReceipt === null
          ? fr("En attente d'une intention answer ou open-dossier.", "Waiting for an answer or open-dossier intent.")
          : lastReceipt.startsWith("dossier:")
            ? fr(`Intention open-dossier : ${lastReceipt.slice("dossier:".length)} (l'hôte ouvre le dossier, la liste est inchangée).`, `open-dossier intent: ${lastReceipt.slice("dossier:".length)} (the host opens the dossier, the list is unchanged).`)
            : fr(`Intention answer : ${lastReceipt} (formulaire chez l'hôte, focus sur la prochaine décision ou l'intitulé).`, `answer intent: ${lastReceipt} (form at the host, focus on the next decision or the heading).`)}
      </p>
    </div>
    <h3>Svelte</h3>
    <CodeSnippet code={focusSvelteCode} language="svelte" />
    <h3>Vue</h3>
    <CodeSnippet code={focusVueCode} language="vue" />
  </section>

  <section class="docs-section">
    <h2>{fr("Schémas des lignes", "Row data schemas")}</h2>
    <table class="docs-table">
      <thead>
        <tr>
          <th>Type</th>
          <th>{fr("Champ", "Field")}</th>
          <th>Type</th>
          <th>Description</th>
        </tr>
      </thead>
      <tbody>
        <tr><td><code>ScopeRef</code></td><td><code>kind</code></td><td><code>'portfolio' | 'workspace' | 'agent'</code></td><td>{fr("Niveau filtré par le panneau.", "Level filtered by the panel.")}</td></tr>
        <tr><td><code>ScopeRef</code></td><td><code>id</code></td><td><code>string</code></td><td>{fr("Référence opaque du périmètre (ULID d'origine, sensible à la casse).", "Opaque scope reference (origin ULID, case-sensitive).")}</td></tr>
        <tr><td><code>ScopeRef</code></td><td><code>label</code></td><td><code>string</code></td><td>{fr("Libellé d'affichage du périmètre.", "Scope display label.")}</td></tr>
        <tr><td><code>ScopeDecision</code></td><td><code>id</code></td><td><code>string</code></td><td>{fr("Identifiant exact de la décision (clé de réponse et de dossier).", "Exact decision id (answer and dossier key).")}</td></tr>
        <tr><td><code>ScopeDecision</code></td><td><code>title</code></td><td><code>string</code></td><td>{fr("Intitulé repris dans le nom accessible des boutons Répondre/Dossier.", "Title reused in the Répondre/Dossier buttons' accessible names.")}</td></tr>
        <tr><td><code>ScopeDecision</code></td><td><code>severity</code></td><td><code>'halted' | 'blocking' | 'awaiting'</code></td><td>{fr("Point de décision rouge pour halted, orange pour blocking et jaune pour awaiting.", "Decision dot in red for halted, orange for blocking, and yellow for awaiting.")}</td></tr>
        <tr><td><code>ScopeTrackingItem</code></td><td><code>id</code></td><td><code>string</code></td><td>{fr("Identifiant de l'item suivi.", "Tracked item id.")}</td></tr>
        <tr><td><code>ScopeTrackingItem</code></td><td><code>title</code></td><td><code>string</code></td><td>{fr("Intitulé de l'item.", "Item title.")}</td></tr>
        <tr><td><code>ScopeTrackingItem</code></td><td><code>state</code></td><td><code>string</code></td><td>{fr("État affiché à côté de l'intitulé.", "State shown next to the title.")}</td></tr>
      </tbody>
    </table>
  </section>

  <section class="docs-section">
    <h2>{fr("API du composant", "Component API")}</h2>
    <table class="docs-table">
      <thead>
        <tr>
          <th>Prop</th>
          <th>Type</th>
          <th>{fr("Défaut", "Default")}</th>
          <th>Description</th>
        </tr>
      </thead>
      <tbody>
        <tr><td><code>scope</code></td><td><code>ScopeRef</code></td><td>–</td><td>{fr("Périmètre actif (CONTRÔLÉ) avec ses listes déjà filtrées.", "Active scope (CONTROLLED) with its pre-filtered lists.")}</td></tr>
        <tr><td><code>activeTab</code></td><td><code>'decisions' | 'tracking'</code></td><td>–</td><td>{fr("Onglet actif (CONTRÔLÉ : le panneau ne bascule jamais seul).", "Active tab (CONTROLLED: the panel never switches alone).")}</td></tr>
        <tr><td><code>decisions</code></td><td><code>ScopeDecision[]</code></td><td><code>[]</code></td><td>{fr("Décisions de l'onglet actif pour ce périmètre.", "Active tab's decisions for this scope.")}</td></tr>
        <tr><td><code>decisionLabels</code></td><td><code>Partial&lt;Record&lt;ScopeDecisionSeverity, string&gt;&gt;</code></td><td>–</td><td>{fr("Noms accessibles et infobulles par niveau. Les valeurs omises utilisent les libellés français.", "Accessible names and tooltips by level. Omitted values use the French defaults.")}</td></tr>
        <tr><td><code>tracking</code></td><td><code>ScopeTrackingItem[]</code></td><td><code>[]</code></td><td>{fr("Items suivis de l'onglet actif pour ce périmètre.", "Active tab's tracking items for this scope.")}</td></tr>
        <tr><td><code>sourceState</code></td><td><code>'ready' | 'unavailable'</code></td><td><code>'ready'</code></td><td>{fr("Disponibilité de la source ; « Indisponible » si unavailable.", "Source availability; “Indisponible” when unavailable.")}</td></tr>
        <tr><td><code>onTabChange</code></td><td><code>(tab) =&gt; void</code></td><td>–</td><td>{fr("Notifié au choix de l'autre onglet. Vue : événement tab-change.", "Notified when the other tab is picked. Vue: tab-change event.")}</td></tr>
        <tr><td><code>onAnswer</code></td><td><code>(decisionId) =&gt; void</code></td><td>–</td><td>{fr("Intention answer (bouton Répondre nommé « Répondre à … »). Vue : événement answer.", "answer intent (Répondre button named “Répondre à …”). Vue: answer event.")}</td></tr>
        <tr><td><code>onOpenDossier</code></td><td><code>(decisionId) =&gt; void</code></td><td>–</td><td>{fr("Intention open-dossier (bouton Dossier nommé « Ouvrir le dossier … »). Vue : événement open-dossier.", "open-dossier intent (Dossier button named “Ouvrir le dossier …”). Vue: open-dossier event.")}</td></tr>
      </tbody>
    </table>
    <p class="section-desc">
      {fr(
        "Compose Tabs et EmptyState. Accessibilité : onglets natifs (tablist/tab/tabpanel), boutons Répondre/Dossier natifs nommés par décision (« Répondre à … », « Ouvrir le dossier … »), chaque signe porte un nom accessible et une infobulle. Après une réponse, le focus reste dans la liste Décisions du même périmètre (prochaine décision, sinon intitulé « Décisions ») ; l'hôte annonce « Réponse enregistrée » dans une zone live polie et garde le brouillon du compositeur.",
        "Composes Tabs and EmptyState. Accessibility: native tabs (tablist/tab/tabpanel), native Répondre/Dossier buttons named per decision (“Répondre à …”, “Ouvrir le dossier …”), each sign has an accessible name and a tooltip. After an answer, focus stays in the same scope's Decisions list (next decision, else the “Décisions” heading); the host announces “Answer recorded” in a polite live region and keeps the composer draft."
      )}
    </p>
  </section>
</div>
