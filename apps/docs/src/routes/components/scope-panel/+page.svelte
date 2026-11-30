<script lang="ts">
  import TabbedExample from "$lib/framework/TabbedExample.svelte";
  import { Badge } from "@sentropic/design-system-svelte";
  import { t } from "$lib/i18n";
  import { locale } from "$lib/locale.svelte";
  import type { NodeSpec } from "$lib/framework/examples";

  const fr = (frText: string, enText: string) => (locale.value === "fr" ? frText : enText);

  // Synthetic fixtures only (real role and portfolio names, no client content).
  // CONTROLLED demos: each instance pins activeTab; the drawer keeps the
  // Decisions list of the same scope after an answer by not changing it.
  const decisionsDemo: NodeSpec[] = $derived([
    {
      comp: "ScopePanel",
      props: {
        scope: { kind: "workspace", id: "opendb", label: "opendb" },
        activeTab: "decisions",
        decisions: [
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
        "Onglet Décisions du workspace opendb : badges Bloquante / Attendue, réponse directe ou dossier.",
        "opendb workspace Decisions tab: Bloquante / Attendue badges, direct answer or dossier."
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
        <tr><td><code>scope</code></td><td><code>{"{ kind, id, label }"}</code></td><td>–</td><td>{fr("Périmètre actif (kind : portfolio | workspace | agent) avec ses listes déjà filtrées.", "Active scope (kind: portfolio | workspace | agent) with its pre-filtered lists.")}</td></tr>
        <tr><td><code>activeTab</code></td><td><code>'decisions' | 'tracking'</code></td><td>–</td><td>{fr("Onglet actif (CONTRÔLÉ : le panneau ne bascule jamais seul).", "Active tab (CONTROLLED: the panel never switches alone).")}</td></tr>
        <tr><td><code>decisions</code></td><td><code>ScopeDecision[]</code></td><td><code>[]</code></td><td>{fr("Décisions du périmètre ({ id, title, severity }).", "Scope decisions ({ id, title, severity }).")}</td></tr>
        <tr><td><code>tracking</code></td><td><code>ScopeTrackingItem[]</code></td><td><code>[]</code></td><td>{fr("Items suivis du périmètre ({ id, title, state }).", "Scope tracking items ({ id, title, state }).")}</td></tr>
        <tr><td><code>sourceState</code></td><td><code>'ready' | 'unavailable'</code></td><td><code>'ready'</code></td><td>{fr("Disponibilité de la source ; « Indisponible » si unavailable.", "Source availability; “Indisponible” when unavailable.")}</td></tr>
        <tr><td><code>onTabChange</code></td><td><code>(tab) =&gt; void</code></td><td>–</td><td>{fr("Notifié au choix de l'autre onglet.", "Notified when the other tab is picked.")}</td></tr>
        <tr><td><code>onAnswer</code></td><td><code>(decisionId) =&gt; void</code></td><td>–</td><td>{fr("Notifié à la réponse directe (bouton Répondre).", "Notified on direct answer (Répondre button).")}</td></tr>
        <tr><td><code>onOpenDossier</code></td><td><code>(decisionId) =&gt; void</code></td><td>–</td><td>{fr("Notifié à l'ouverture du dossier (bouton Dossier).", "Notified when the dossier opens (Dossier button).")}</td></tr>
      </tbody>
    </table>
    <p class="section-desc">
      {fr(
        "Compose Tabs, Badge et EmptyState. Accessibilité : onglets natifs (tablist/tab/tabpanel), boutons Répondre/Dossier natifs, badges toujours libellés en texte.",
        "Composes Tabs, Badge, and EmptyState. Accessibility: native tabs (tablist/tab/tabpanel), native Répondre/Dossier buttons, badges always carry text labels."
      )}
    </p>
  </section>
</div>
