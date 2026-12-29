<script lang="ts">
  import { Badge, Card } from "@sentropic/design-system-svelte";
  import { locale } from "$lib/locale.svelte";
  import "../../../../../../packages/theme-games/css/games.css";
  import "../../../../../../packages/theme-games/css/fonts.css";
  import "../../../../../../packages/theme-games/css/long-name.css";

  const fr = $derived(locale.value === "fr");
  const title = $derived(fr ? "Thème Jeux" : "Games theme");
  const name = $derived(fr ? "Kaléidoscope" : "Kaleidoscope");
  const ages = [
    { value: undefined, en: "House", fr: "Maison" },
    { value: "11-14", en: "Teen", fr: "Ados" },
  ];
  const modes = [
    { value: "light", en: "Day", fr: "Jour" },
    { value: "dark", en: "Evening", fr: "Soir" },
  ];
  const stylesheets = [
    "@sentropic/design-system-themes/css/sent-tech.css",
    "@sentropic/design-system-theme-games/css/games.css",
    "@sentropic/design-system-theme-games/css/fonts.css",
    "@sentropic/design-system-theme-games/css/long-name.css",
  ].map((path) => `@import "${path}";`).join("\n");
</script>

<svelte:head>
  <title>{title} | Sentropic Design System</title>
</svelte:head>

<div class="docs-page">
  <section class="docs-hero">
    <h1>{title}</h1>
    <p>{fr
      ? "Ajoutez les couleurs, les polices et les courbes d’animation des jeux à votre thème de base."
      : "Add the Games colors, type and motion curves to your base theme."}</p>
  </section>

  <section class="docs-section">
    <h2>{fr ? "Installation" : "Setup"}</h2>
    <p>{fr
      ? "Chargez d’abord la feuille de style du thème de base. Les feuilles des polices et des noms longs sont facultatives."
      : "Load the base theme stylesheet first. The fonts and long-name stylesheets are optional."}</p>
    <pre><code>{stylesheets}</code></pre>
    <p>{fr
      ? "Gardez le thème de base sur la page. Il fournit les espacements et les styles des composants que Jeux ne redéfinit pas."
      : "Keep the base theme on the page. It supplies spacing and component styles outside the Games overlay."}</p>
    <pre><code>{'<html data-st-theme="sent-tech" data-theme="games" data-age="11-14" data-color-mode="dark">'}</code></pre>
    <p>{fr
      ? "Placez les attributs Jeux sur une section pour limiter le thème à cette section. Omettez l’âge pour Maison. Sans mode explicite sur la section, elle suit la préférence de l’appareil."
      : "Place the Games attributes on a section to scope the overlay there. Omit the age for House. A section without its own mode follows the device preference."}</p>
  </section>

  <section class="docs-section">
    <h2>{fr ? "Nom long dans une carte étroite" : "Long name in a narrow card"}</h2>
    <p>{fr
      ? "Le nom de douze lettres rétrécit avec la carte. À la taille minimale, il peut se couper pour rester visible."
      : "The twelve-letter name shrinks with the card. At the minimum size it can break across lines to stay visible."}</p>

    <div class="docs-example palettes">
      {#each ages as age (age.en)}
        {#each modes as mode (mode.value)}
          <Card
            class="st-game-name-container"
            data-theme="games"
            data-age={age.value}
            data-color-mode={mode.value}
          >
            <div class="palette-heading">
              <h3>{fr ? age.fr : age.en}</h3>
              <Badge tone="neutral">{fr ? mode.fr : mode.en}</Badge>
            </div>
            <div class="st-game-name" style:--g-letters={name.length}>{name}</div>
          </Card>
        {/each}
      {/each}
    </div>
  </section>
</div>

<style>
  pre {
    overflow-x: auto;
  }

  .palettes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 18rem));
    gap: 1rem;
  }

  .palette-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .palette-heading h3 {
    font: 700 1rem var(--st-semantic-game-font-label);
    margin: 0;
  }

  .st-game-name {
    margin: 0.75rem 0 0;
  }
</style>
