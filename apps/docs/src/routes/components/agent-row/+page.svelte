<script lang="ts">
  import TabbedExample from "$lib/framework/TabbedExample.svelte";
  import { AgentRow, Badge, CodeSnippet, PaneSign, type AgentRowProps } from "@sentropic/design-system-svelte";
  import { t } from "$lib/i18n";
  import { locale } from "$lib/locale.svelte";
  import type { NodeSpec } from "$lib/framework/examples";

  const fr = (frText: string, enText: string) => (locale.value === "fr" ? frText : enText);

  const signLabels: AgentRowProps["signLabels"] = $derived({
    halted: fr("Tout bloqué", "All work halted"),
    blocking: fr("Partielle", "Partially blocked"),
    awaiting: fr("Attendue", "Decision awaited"),
    success: fr("En cours", "Running"),
    neutral: fr("Inactif", "Idle"),
    info: fr("En attente", "Waiting"),
    warning: fr("En pause", "Paused"),
    error: fr("Bloqué ou en échec", "Blocked or failed")
  });

  // Interactive contract demo: the third action opens the bound conversation
  // without selecting the scope (name button) or folding the branch (chevron).
  let conversationOpened = $state<string | null>(null);

  const conversationSvelteCode = `<AgentRow
  name="opendb-d1"
  role="conductor"
  status="success"
  decision="blocking"
  signLabels={signLabels}
  onOpenConversation={openSession}
  openConversationLabel="Ouvrir la conversation opendb-d1"
/>`;

  const conversationVueCode = `<AgentRow
  name="opendb-d1"
  role="conductor"
  status="success"
  decision="blocking"
  :sign-labels="signLabels"
  :open-conversation-label="'Ouvrir la conversation opendb-d1'"
  @open-conversation="openSession"
/>`;

  // Synthetic fixtures only (real role and portfolio names, no client content).
  const rowsDemo: NodeSpec[] = $derived([
    {
      comp: "AgentRow",
      props: {
        name: "opendb-d1",
        role: "conductor",
        status: "success",
        childCount: 3,
        decision: "halted",
        signLabels,
        pinned: true
      }
    },
    {
      comp: "AgentRow",
      props: { name: "Index", role: "builder", status: "info", decision: "blocking", signLabels }
    },
    { comp: "AgentRow", props: { name: "Schéma", role: "archi", decision: "awaiting", signLabels } },
    { comp: "AgentRow", props: { name: "API", role: "builder", status: "success", signLabels } },
    { comp: "AgentRow", props: { name: "Migration", role: "archi", status: "neutral", signLabels } },
    { comp: "AgentRow", props: { name: "Intégration", role: "builder", status: "info", signLabels } },
    { comp: "AgentRow", props: { name: "Déploiement", role: "builder", status: "error", signLabels } },
    { comp: "AgentRow", props: { name: "Relecture", status: "warning", signLabels } }
  ]);

  const compactDemo: NodeSpec[] = $derived([
    {
      comp: "AgentRow",
      props: {
        name: "opendb-d1 — session de travail au titre volontairement très long pour illustrer l'ellipse à 32 colonnes",
        role: "conductor",
        status: "success",
        childCount: 3,
        decision: "blocking",
        signLabels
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
      <h1>AgentRow</h1>
      <Badge tone="success">{t(locale.value, "statusStable")}</Badge>
    </div>
    <p>
      {fr(
        "Ligne compacte du volet Portefeuilles avec un signe d’activité ou de décision, le rôle déclaré, le nom de la session, le compteur d’enfants repliés et l’épingle de reprise. Le chevron déplie la branche et le bouton de nom active la session.",
        "Compact Portfolios pane row with an activity or decision sign, the declared role, session name, folded-children count, and resume pin. The chevron unfolds the branch and the name button activates the session."
      )}
    </p>
  </section>

  <section class="docs-section">
    <h2>{fr("Quand l'utiliser", "When to use")}</h2>
    <ul class="docs-list docs-list--plain">
      <li>{fr("Lister les agents et délégués d'un workspace sous leur conductor, une ligne par agent.", "List a workspace's agents and delegates under their conductor, one line per agent.")}</li>
      <li>{fr("Remonter l'urgence au parent replié : la décision la plus sévère des enfants (rouge, orange, puis jaune via mostSevereDecision), chacun retrouvant son signal au dépliage.", "Bubble urgency to the folded parent: the children's most severe decision (red, orange, then yellow via mostSevereDecision); each child regains its own signal when unfolded.")}</li>
      <li>{fr("Pour l'en-tête de groupe, utilisez NavSection ; pour le rail complet, NavShell.", "For the group header use NavSection; for the full rail use NavShell.")}</li>
    </ul>
  </section>

  <section class="docs-section">
    <h2>{fr("Exemples", "Examples")}</h2>
    <p class="section-desc">
      {fr(
        "Les trois points de décision et les cinq signes d’activité. La dernière ligne montre le rôle par défaut « agent ».",
        "The three decision dots and five activity signs. The last row shows the default “agent” role."
      )}
    </p>
    <TabbedExample nodes={rowsDemo} title={fr("Lignes d'agents", "Agent rows")} />
  </section>

  <section class="docs-section">
    <h2>PaneSign</h2>
    <p class="section-desc">
      {fr(
        "AgentRow, PaneSign et ScopePanel sont disponibles en Svelte et Vue uniquement. Pour utiliser le signe seul, choisissez un état avec state et traduisez son nom accessible avec labels. Le mode compact distingue une réponse demandée.",
        "AgentRow, PaneSign and ScopePanel are available in Svelte and Vue only. To show an indicator on its own, set state and translate the accessible name with labels. Compact mode highlights a request for a reply."
      )}
    </p>
    <div class="docs-demo">
      <PaneSign state="awaiting" compact labels={{ awaiting: fr("Réponse demandée", "Reply requested") }} />
      {fr("Réponse demandée", "Reply requested")}
    </div>
  </section>

  <section class="docs-section">
    <h2>{fr("Compacité", "Compactness")}</h2>
    <p class="section-desc">
      {fr(
        "Titre long ellipsé : le rôle et le signe restent lisibles.",
        "Long title ellipsed: role and sign stay readable."
      )}
    </p>
    <TabbedExample nodes={compactDemo} title={fr("Titre long", "Long title")} />
  </section>

  <section class="docs-section">
    <h2>{fr("Ouvrir la conversation", "Open the conversation")}</h2>
    <p class="section-desc">
      {fr(
        "Troisième action distincte du chevron (dépliage local) et du bouton de nom (sélection du périmètre) : elle ouvre la session liée de l'agent. Le bouton n'est rendu que lorsque onOpenConversation est fourni (Vue : @open-conversation) ; son nom accessible reprend le nom de l'agent. Essayez au clavier : chevron, nom et conversation sont trois tab-stops avec chacun son nom.",
        "Third action distinct from the chevron (local unfolding) and the name button (scope selection): it opens the agent's bound session. The button renders only when onOpenConversation is provided (Vue: @open-conversation); its accessible name carries the agent name. Try it with a keyboard: chevron, name, and conversation are three tab stops, each with its own name."
      )}
    </p>
    <div class="docs-demo">
      <AgentRow
        name="opendb-d1"
        role="conductor"
        status="success"
        decision="blocking"
        {signLabels}
        onOpenConversation={() => (conversationOpened = "opendb-d1")}
      />
      <p class="section-desc" role="status">
        {conversationOpened
          ? fr(`Conversation ouverte : ${conversationOpened} (le périmètre sélectionné est inchangé).`, `Conversation opened: ${conversationOpened} (the selected scope is unchanged).`)
          : fr("Activez « Ouvrir la conversation opendb-d1 » : ni le chevron ni la sélection ne bougent.", "Activate “Ouvrir la conversation opendb-d1”: neither the chevron nor the selection moves.")}
      </p>
    </div>
    <h3>Svelte</h3>
    <CodeSnippet code={conversationSvelteCode} language="svelte" />
    <h3>Vue</h3>
    <CodeSnippet code={conversationVueCode} language="vue" />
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
        <tr><td><code>name</code></td><td><code>string</code></td><td>–</td><td>{fr("Titre de la session, ellipsé (requis).", "Session title, ellipsed (required).")}</td></tr>
        <tr><td><code>role</code></td><td><code>string</code></td><td><code>"agent"</code></td><td>{fr("Rôle déclaré (conductor, builder, archi, reviewer…).", "Declared role (conductor, builder, archi, reviewer…).")}</td></tr>
        <tr><td><code>status</code></td><td><code>'neutral' | 'info' | 'success' | 'warning' | 'error'</code></td><td><code>'neutral'</code></td><td>{fr("Signe affiché sans décision. success ▶, neutral ○, info ◐, warning ■, error ✖.", "Sign shown without a decision. success ▶, neutral ○, info ◐, warning ■, error ✖.")}</td></tr>
        <tr><td><code>childCount</code></td><td><code>number</code></td><td><code>0</code></td><td>{fr("Compteur d'enfants repliés (Badge circle, masqué à zéro).", "Folded-children counter (Badge circle, hidden at zero).")}</td></tr>
        <tr><td><code>decision</code></td><td><code>'halted' | 'blocking' | 'awaiting' | null</code></td><td><code>null</code></td><td>{fr("La décision remplace le signe d’activité. halted est rouge, blocking orange et awaiting jaune.", "The decision replaces the activity sign. halted is red, blocking orange, and awaiting yellow.")}</td></tr>
        <tr><td><code>signLabels</code></td><td><code>Partial&lt;Record&lt;AgentRowStatus | AgentRowDecision, string&gt;&gt;</code></td><td>–</td><td>{fr("Noms accessibles et infobulles personnalisables par valeur de status ou decision. Les valeurs omises utilisent les libellés français.", "Accessible names and tooltips keyed by status or decision value. Omitted values use the French defaults.")}</td></tr>
        <tr><td><code>pinned</code></td><td><code>boolean</code></td><td><code>false</code></td><td>{fr("Épingle de reprise automatique.", "Automatic-resume pin.")}</td></tr>
        <tr><td><code>expanded</code></td><td><code>boolean</code></td><td><code>false</code></td><td>{fr("État du dépliage (le chevron bascule localement ; Svelte : bindable, Vue : v-model:expanded via update:expanded).", "Fold state (chevron toggles locally; Svelte: bindable, Vue: v-model:expanded via update:expanded).")}</td></tr>
        <tr><td><code>selected</code></td><td><code>boolean</code></td><td><code>false</code></td><td>{fr("Sélection du bouton de nom (propriété du parent).", "Name-button selection (parent-owned).")}</td></tr>
        <tr><td><code>onToggle</code></td><td><code>(expanded: boolean) =&gt; void</code></td><td>–</td><td>{fr("Notifié à chaque bascule du chevron. Vue : événement toggle.", "Notified on every chevron toggle. Vue: toggle event.")}</td></tr>
        <tr><td><code>onActivate</code></td><td><code>() =&gt; void</code></td><td>–</td><td>{fr("Notifié à l'activation du bouton de nom (sélection du périmètre). Vue : événement activate.", "Notified when the name button is activated (scope selection). Vue: activate event.")}</td></tr>
        <tr><td><code>onOpenConversation</code></td><td><code>() =&gt; void</code></td><td>–</td><td>{fr("Troisième action « Ouvrir la conversation » (session liée), rendue uniquement si fournie. Vue : événement open-conversation (@open-conversation).", "Third “Ouvrir la conversation” action (bound session), rendered only when provided. Vue: open-conversation event (@open-conversation).")}</td></tr>
        <tr><td><code>openConversationLabel</code></td><td><code>string</code></td><td><code>"Ouvrir la conversation " + name</code></td><td>{fr("Nom accessible de la troisième action ; gardez-y le nom de l'agent.", "Accessible name of the third action; keep the agent name in it.")}</td></tr>
      </tbody>
    </table>
    <p class="section-desc">
      {fr(
        "mostSevereDecision(values) choisit halted, puis blocking, puis awaiting. Il renvoie null sans décision. L’ordre de focus est chevron, nom, puis conversation. Chaque signe porte un nom accessible et une infobulle.",
        "mostSevereDecision(values) picks halted, then blocking, then awaiting. It returns null without a decision. Focus moves through the chevron, name, and conversation in that order. Each sign has an accessible name and a tooltip."
      )}
    </p>
    <p class="section-desc">
      {fr("Les couleurs suivent data-color-mode ou la préférence système en mode automatique. Les propriétés CSS --st-pane-sign-red, --st-pane-sign-orange, --st-pane-sign-yellow, --st-pane-sign-green, --st-pane-sign-grey, --st-pane-sign-blue et --st-pane-sign-white sont héritées et communes à ScopePanel.", "Colors follow data-color-mode or the system preference in automatic mode. The inherited CSS properties --st-pane-sign-red, --st-pane-sign-orange, --st-pane-sign-yellow, --st-pane-sign-green, --st-pane-sign-grey, --st-pane-sign-blue, and --st-pane-sign-white also style ScopePanel.")}
    </p>
  </section>
</div>
