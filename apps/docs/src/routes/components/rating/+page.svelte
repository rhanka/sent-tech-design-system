<script lang="ts">
  import TabbedExample from "$lib/framework/TabbedExample.svelte";
  import { Badge } from "@sentropic/design-system-svelte";
  import { t } from "$lib/i18n";
  import { locale } from "$lib/locale.svelte";
  import type { NodeSpec } from "$lib/framework/examples";

  const fr = $derived(locale.value === "fr");

  const interactiveDemo = $derived<NodeSpec[]>([
    {
      comp: "Rating",
      props: { value: 3, max: 5, label: fr ? "Note du produit" : "Product rating" }
    }
  ]);
  const halfDemo = $derived<NodeSpec[]>([
    {
      comp: "Rating",
      props: { value: 3.5, max: 5, allowHalf: true, label: fr ? "Avis" : "Review" }
    }
  ]);
  const compactDemo = $derived<NodeSpec[]>([
    {
      comp: "Rating",
      props: { value: 2, max: 3, readonly: true, compact: true, label: fr ? "Étoiles" : "Stars" }
    }
  ]);
  const readonlyDemo = $derived<NodeSpec[]>([
    {
      comp: "Rating",
      props: { value: 4, max: 5, readonly: true, size: "sm", label: fr ? "Moyenne" : "Average" }
    }
  ]);
</script>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">{fr ? "Composant · Feedback" : "Component · Feedback"}</p>
    <div class="docs-hero-title">
      <h1>Rating</h1>
      <Badge tone="success">{t(locale.value, "statusStable")}</Badge>
    </div>
    <p>
      {fr
        ? "Note par étoiles, contrôlée par value. Cliquable et navigable au clavier, ou en lecture seule ; option de demi-étoiles."
        : "Star rating controlled by value. Clickable and keyboard-navigable, or read-only; optional half-star precision."}
    </p>
  </section>


  <section class="docs-section">
    <h2>{t(locale.value, "examplesTitle")}</h2>
    <TabbedExample nodes={interactiveDemo} title={fr ? "Interactif" : "Interactive"} />
    <TabbedExample nodes={halfDemo} title="allowHalf" />
    <TabbedExample nodes={readonlyDemo} title="readonly" />
    <TabbedExample nodes={compactDemo} title="compact" frameworks={["svelte", "react", "vue"]} />
  </section>

  <section class="docs-section">
    <h2>{t(locale.value, "apiTitle")}</h2>
    <table class="docs-table">
      <thead>
        <tr><th>Prop</th><th>Type</th><th>Default</th></tr>
      </thead>
      <tbody>
        <tr><td><code>value</code></td><td><code>number</code></td><td><code>0</code></td></tr>
        <tr><td><code>max</code></td><td><code>number</code></td><td><code>5</code></td></tr>
        <tr><td><code>onChange</code></td><td><code>(value: number) =&gt; void</code></td><td><em>–</em></td></tr>
        <tr><td><code>readonly</code></td><td><code>boolean</code></td><td><code>false</code></td></tr>
        <tr><td><code>compact</code></td><td><code>boolean</code></td><td><code>false</code></td></tr>
        <tr><td><code>allowHalf</code></td><td><code>boolean</code></td><td><code>false</code></td></tr>
        <tr><td><code>size</code></td><td><code>"sm" | "md" | "lg"</code></td><td><code>"md"</code></td></tr>
        <tr><td><code>label</code></td><td><code>string</code></td><td><em>–</em></td></tr>
      </tbody>
    </table>
    <p>{fr ? "Avec readonly, compact affiche la note dans un élément span. La lecture seule peut ainsi s’insérer dans un bouton qui fournit son propre nom accessible." : "With readonly, compact renders the rating in a span. It can sit inside a button that provides its own accessible name."}</p>
    <p>{fr ? "Recliquer l'étoile déjà sélectionnée remet la note à zéro. Le groupe expose un rôle accessible étiqueté par label." : "Clicking the already-selected star resets to zero. The group exposes an accessible role labelled by label."}</p>
  </section>

  <section class="docs-section">
    <h2>{t(locale.value, "tokensTitle")}</h2>
    <ul class="docs-token-list">
      <li><code>--st-semantic-text-primary</code></li>
      <li><code>--st-semantic-border-subtle</code></li>
    </ul>
  </section>
</div>
