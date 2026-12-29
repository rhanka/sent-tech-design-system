<script lang="ts">
  import "../../../../../../packages/theme-games/css/games.css";
  import "../../../../../../packages/theme-games/css/fonts.css";
  import "../../../../../../packages/theme-games/css/long-name.css";

  const palettes = [
    { label: "House, day", age: undefined, mode: "light" },
    { label: "House, evening", age: undefined, mode: "dark" },
    { label: "Teen, day", age: "11-14", mode: "light" },
    { label: "Teen, evening", age: "11-14", mode: "dark" },
  ];
  const name = "The midnight garden and the clockwork maze";
</script>

<svelte:head>
  <title>Games theme | Sentropic Design System</title>
</svelte:head>

<h1>Games theme</h1>
<p>Use the Games theme for either age group in day or evening mode.</p>

<pre><code>{`import "@sentropic/design-system-theme-games/css/games.css";
import "@sentropic/design-system-theme-games/css/fonts.css";
import "@sentropic/design-system-theme-games/css/long-name.css";`}</code></pre>

<p>
  Set <code>data-st-theme="games"</code> on the element that owns the theme.
  Add <code>data-age="11-14"</code> for the teen palette and
  <code>data-color-mode="light"</code> or <code>data-color-mode="dark"</code>
  to select a light explicitly. The font and long-name stylesheets are optional.
</p>

<div class="palettes">
  {#each palettes as palette (palette.label)}
    <section data-st-theme="games" data-age={palette.age} data-color-mode={palette.mode}>
      <h2>{palette.label}</h2>
      <p class="st-game-name" style:--g-letters={name.length}>{name}</p>
      <span class="tag">Available</span>
    </section>
  {/each}
</div>

<style>
  pre {
    overflow-x: auto;
  }

  .palettes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
    gap: 1rem;
  }

  section {
    padding: 1rem;
    border: 1px solid var(--st-component-card-border);
    border-radius: var(--st-radius-lg);
    background: var(--st-component-card-background);
    color: var(--st-semantic-text-primary);
  }

  h2 {
    font: 700 1rem var(--st-semantic-game-font-label);
    margin-block-start: 0;
  }

  .tag {
    display: inline-block;
    padding: 0.125rem 0.625rem;
    border-radius: var(--st-radius-md);
    background: var(--st-component-tag-neutralBackground);
    color: var(--st-component-tag-neutralText);
    font: 700 var(--st-component-tag-fontSize) var(--st-semantic-game-font-label);
  }
</style>
