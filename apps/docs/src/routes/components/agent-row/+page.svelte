<script lang="ts">
  import TabbedExample from "$lib/framework/TabbedExample.svelte";
  import { Badge } from "@sentropic/design-system-svelte";
  import { t } from "$lib/i18n";
  import { locale } from "$lib/locale.svelte";
  import type { NodeSpec } from "$lib/framework/examples";

  const fr = (frText: string, enText: string) => (locale.value === "fr" ? frText : enText);

  // Synthetic fixtures only (real role and portfolio names, no client content).
  const rowsDemo: NodeSpec[] = $derived([
    {
      comp: "AgentRow",
      props: {
        name: "opendb-d1",
        role: "conductor",
        status: "success",
        childCount: 3,
        decision: "blocking",
        pinned: true
      }
    },
    {
      comp: "AgentRow",
      props: { name: "Index", role: "builder", status: "info", decision: "awaiting" }
    },
    {
      comp: "AgentRow",
      props: { name: "Schéma", role: "archi", status: "neutral" }
    },
    {
      comp: "AgentRow",
      props: { name: "Relecture", status: "warning" }
    }
  ]);

  const compactDemo: NodeSpec[] = $derived([
    {
      comp: "AgentRow",
      props: {
        name: "opendb-d1 — session de travail au titre volontairement très long pour illustrer l'ellipse à 32 colonnes",
        role: "conductor",
        status: "success",
        childCount: 3,
        decision: "blocking"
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
        "Ligne agent compacte du volet Portefeuilles : pastille d'état (StatusDot), rôle déclaré (conductor, builder, archi, reviewer… — « agent » par défaut), nom ellipsé, compteur d'enfants repliés, badge de décision Bloquante (rouge) / Attendue (jaune) avec libellé texte, épingle de reprise et chevron séparé du bouton de nom (le chevron déplie localement, le nom active). Compose StatusDot et Badge ; style token-only (clair et sombre).",
        "Compact agent row of the Portfolios pane: status dot (StatusDot), declared role (conductor, builder, archi, reviewer… — “agent” by default), ellipsed name, folded-children counter, Bloquante (red) / Attendue (yellow) decision badge with a text label, resume pin, and a chevron separate from the name button (chevron unfolds locally, name activates). Composes StatusDot and Badge; token-only styling (light and dark)."
      )}
    </p>
  </section>

  <section class="docs-section">
    <h2>{fr("Quand l'utiliser", "When to use")}</h2>
    <ul class="docs-list docs-list--plain">
      <li>{fr("Lister les agents et délégués d'un workspace sous leur conductor, une ligne par agent.", "List a workspace's agents and delegates under their conductor, one line per agent.")}</li>
      <li>{fr("Remonter l'urgence au parent replié : la décision la plus sévère des enfants (rouge avant jaune via mostSevereDecision), chacun retrouvant son signal au dépliage.", "Bubble urgency to the folded parent: the children's most severe decision (red over yellow via mostSevereDecision); each child regains its own signal when unfolded.")}</li>
      <li>{fr("Pour l'en-tête de groupe, utilisez NavSection ; pour le rail complet, NavShell.", "For the group header use NavSection; for the full rail use NavShell.")}</li>
    </ul>
  </section>

  <section class="docs-section">
    <h2>{fr("Exemples", "Examples")}</h2>
    <p class="section-desc">
      {fr(
        "Rôles, pastille d'état, compteur, badges de décision et épingle. La dernière ligne montre le rôle par défaut « agent ».",
        "Roles, status dot, counter, decision badges, and pin. The last row shows the default “agent” role."
      )}
    </p>
    <TabbedExample nodes={rowsDemo} title={fr("Lignes d'agents", "Agent rows")} />
  </section>

  <section class="docs-section">
    <h2>{fr("Compacité", "Compactness")}</h2>
    <p class="section-desc">
      {fr(
        "Titre long ellipsé : le rôle et la pastille restent lisibles.",
        "Long title ellipsed: role and dot stay readable."
      )}
    </p>
    <TabbedExample nodes={compactDemo} title={fr("Titre long", "Long title")} />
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
        <tr><td><code>status</code></td><td><code>'neutral' | 'info' | 'success' | 'warning' | 'error'</code></td><td><code>'neutral'</code></td><td>{fr("Ton de la pastille StatusDot.", "StatusDot tone.")}</td></tr>
        <tr><td><code>childCount</code></td><td><code>number</code></td><td><code>0</code></td><td>{fr("Compteur d'enfants repliés (Badge circle, masqué à zéro).", "Folded-children counter (Badge circle, hidden at zero).")}</td></tr>
        <tr><td><code>decision</code></td><td><code>'blocking' | 'awaiting' | null</code></td><td><code>null</code></td><td>{fr("Décision la plus sévère (Bloquante rouge / Attendue jaune).", "Most severe decision (red Bloquante / yellow Attendue).")}</td></tr>
        <tr><td><code>pinned</code></td><td><code>boolean</code></td><td><code>false</code></td><td>{fr("Épingle de reprise automatique.", "Automatic-resume pin.")}</td></tr>
        <tr><td><code>expanded</code></td><td><code>boolean</code></td><td><code>false</code></td><td>{fr("État du dépliage (le chevron bascule localement).", "Fold state (chevron toggles locally).")}</td></tr>
        <tr><td><code>selected</code></td><td><code>boolean</code></td><td><code>false</code></td><td>{fr("Sélection du bouton de nom (propriété du parent).", "Name-button selection (parent-owned).")}</td></tr>
        <tr><td><code>onToggle</code></td><td><code>(expanded: boolean) =&gt; void</code></td><td>–</td><td>{fr("Notifié à chaque bascule du chevron.", "Notified on every chevron toggle.")}</td></tr>
        <tr><td><code>onActivate</code></td><td><code>() =&gt; void</code></td><td>–</td><td>{fr("Notifié à l'activation du bouton de nom.", "Notified when the name button is activated.")}</td></tr>
      </tbody>
    </table>
    <p class="section-desc">
      {fr(
        "mostSevereDecision(values) remonte rouge avant jaune (retourne null sans décision). Accessibilité : chevron et nom sont deux boutons natifs (aria-expanded, deux tab-stops), badges toujours libellés en texte, jamais la couleur seule.",
        "mostSevereDecision(values) bubbles red over yellow (null without a decision). Accessibility: chevron and name are two native buttons (aria-expanded, two tab stops); badges always carry text labels, never colour alone."
      )}
    </p>
  </section>
</div>
