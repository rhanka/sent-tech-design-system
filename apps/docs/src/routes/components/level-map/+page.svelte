<script lang="ts">
  import { onMount, tick } from "svelte";
  import { Button, LevelMap, type LevelMapLevel } from "@sentropic/design-system-svelte";
  import { locale } from "$lib/locale.svelte";
  import {
    chapterCount, chapterOf, completeLevel, freshSave, levelNumbers, openMap, playableLevels,
    readSave, writeSave, type Difficulty, type Progress,
  } from "./demo-progress";

  let save = $state(freshSave());
  let chapterNumber = $state(1);
  let currentLevelId = $state<string | null>("4");
  let view = $state<"map" | "board" | "victory" | "closed">("map");
  let restoreView = $state<"board" | "victory" | "closed">("closed");
  let selected = $state(4);
  let autofocus = $state(false);
  let opener: HTMLElement | undefined;
  let demo: HTMLElement;
  let activity = $state<HTMLHeadingElement>();
  const fr = $derived(locale.value === "fr");

  const progress = $derived(save.progress[save.difficulty]);
  const scoring = $derived(save.difficulty === "trail" ? "stars" : "tiered");
  const playable = $derived(playableLevels(progress));
  const chapter = $derived({
    number: chapterNumber,
    title: chapterNumber === 1
      ? (fr ? "Le val de Mirelle" : "Mirelle Vale")
      : (fr ? "Les quais de Ressa" : "Ressa Docks"),
    summaryLabel: scoring === "stars" ? (fr ? "Étoiles" : "Stars") : (fr ? "Niveaux réussis" : "Levels passed"),
  });
  const labels = $derived({
    navigation: fr ? "Chapitres" : "Chapters",
    previous: fr ? "Chapitre précédent" : "Previous chapter",
    next: fr ? "Chapitre suivant" : "Next chapter",
    back: fr ? "Retour" : "Back",
  });

  function levelName(level: number, status: LevelMapLevel["status"], stars: number) {
    const state = fr
      ? { passed: "réussi", open: "ouvert", locked: "verrouillé" }[status]
      : { passed: "passed", open: "open", locked: "locked" }[status];
    const starScore = scoring === "stars" && status !== "locked" ? (fr ? `, ${stars} sur 3 étoiles` : `, ${stars} of 3 stars`) : "";
    return `${fr ? "Niveau" : "Level"} ${level}, ${state}${starScore}`;
  }

  const levels = $derived(levelNumbers.filter((level) => chapterOf(level) === chapterNumber).map((level): LevelMapLevel => {
    const won = progress.won[level];
    const status = won !== undefined ? "passed" : playable.has(level) ? "open" : "locked";
    return { id: String(level), number: level, status, stars: won ?? 0, accessibleName: levelName(level, status, won ?? 0) };
  }));
  const rewardNames = $derived(fr
    ? ["Noyau-prisme", "Lentille d’anse", "Bobine d’air", "Graine de verre", "Maille d’écho"]
    : ["Prism core", "Cove lens", "Wind spool", "Glass seed", "Echo lattice"]);
  const rewards = $derived(Array.from({ length: Math.floor(levels.length / 3) }, (_, index) => {
    const first = levels[index * 3].number;
    const last = first + 2;
    const earned = levels.slice(index * 3, index * 3 + 3).every((level) => level.status === "passed");
    const range = fr ? `niveaux ${first} à ${last}` : `levels ${first} to ${last}`;
    const state = fr ? (earned ? "acquis" : "à obtenir") : (earned ? "earned" : "unearned");
    return { id: String(first), accessibleName: `${rewardNames[index]}, ${range}, ${state}`, earned, artwork: [prism, lens, spool, seed, lattice][index] };
  }));
  const nextLevel = $derived(levelNumbers.find((level) => level > selected && playable.has(level)));

  onMount(() => {
    save = readSave(window.localStorage);
    selectChapter(save.progress[save.difficulty]);
  });

  function selectChapter(value: Progress) {
    const opening = openMap(value);
    chapterNumber = opening.chapter;
    currentLevelId = opening.currentLevelId;
  }

  function updateProgress(next: Progress) {
    save.progress[save.difficulty] = next;
    writeSave(window.localStorage, save);
  }

  function changeChapter(number: number) {
    chapterNumber = number;
    updateProgress({ ...progress, rememberedChapter: number });
  }

  function changeDifficulty(difficulty: Difficulty) {
    save.difficulty = difficulty;
    selectChapter(save.progress[difficulty]);
    writeSave(window.localStorage, save);
  }

  function showMap(event: MouseEvent) {
    opener = event.currentTarget as HTMLElement;
    restoreView = view === "map" ? "closed" : view;
    autofocus = event.detail === 0;
    selectChapter(progress);
    view = "map";
  }

  async function closeMap() {
    view = restoreView;
    await tick();
    // The synthetic board remounts its opener with the same function and label.
    (opener?.isConnected ? opener : demo.querySelector<HTMLButtonElement>("[data-map-opener]"))?.focus();
  }

  async function startLevel(id: string) {
    selected = Number(id);
    updateProgress({ ...progress, inProgress: selected });
    view = "board";
    await tick();
    activity?.focus();
  }

  async function finishLevel() {
    updateProgress(completeLevel(progress, selected, scoring === "stars" ? 2 : 0));
    view = "victory";
    await tick();
    activity?.focus();
  }
</script>

{#snippet prism()}
  <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
    <path d="M4 10 13 3l9 7-9 13Z M4 10h18M13 3l-3 7 3 13 3-13Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
  </svg>
{/snippet}
{#snippet lens()}
  <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
    <ellipse cx="13" cy="13" rx="10" ry="7" transform="rotate(-35 13 13)" stroke="currentColor" stroke-width="1.4" />
    <path d="M7 10c3-3 9-3 12 3-3 4-9 5-12-3Z" stroke="currentColor" stroke-width="1.4" />
    <circle cx="13" cy="12" r="2" fill="currentColor" />
  </svg>
{/snippet}
{#snippet spool()}
  <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
    <path d="M6 4h14v4l-4 2v6l4 2v4H6v-4l4-2v-6L6 8Zm4 8 6-2m-6 5 6-2" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
  </svg>
{/snippet}
{#snippet seed()}
  <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
    <path d="M20 4c1 6 1 13-5 16-6 3-10-1-9-6C7 8 14 8 20 4Zm-11 17 8-11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
  </svg>
{/snippet}
{#snippet lattice()}
  <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
    <path d="m13 3 9 5v10l-9 5-9-5V8Zm0 0v20M4 8l18 10M22 8 4 18" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
  </svg>
{/snippet}

<div class="docs-page">
  <header class="docs-hero">
    <h1>LevelMap</h1>
    <p>{fr ? "Sélection de niveau en chapitres pour un jeu à étoiles ou à paliers." : "Chapter-based level selection for games with star or tiered scoring."}</p>
  </header>

  <section class="docs-section" bind:this={demo} aria-label={fr ? "Démo interactive" : "Interactive demo"}>
    <label class="difficulty">
      {fr ? "Difficulté" : "Difficulty"}
      <select value={save.difficulty} onchange={(event) => changeDifficulty(event.currentTarget.value as Difficulty)}>
        <option value="trail">{fr ? "Sentier · étoiles" : "Trail · stars"}</option>
        <option value="summit">{fr ? "Sommet · paliers" : "Summit · tiers"}</option>
      </select>
    </label>
    {#if view === "map"}
      <LevelMap
        {chapter} {chapterCount} {scoring} {levels} {currentLevelId} {rewards} {labels}
        autoFocus={autofocus}
        onLevelActivate={startLevel}
        onChapterChange={changeChapter}
        onBack={closeMap}
      />
    {:else if view === "board"}
      <h2 tabindex="-1" bind:this={activity}>{fr ? "Niveau" : "Level"} {selected}</h2>
      <div class="demo-actions">
        <Button onclick={finishLevel}>{fr ? "Valider" : "Finish"}</Button>
        <Button variant="secondary" data-map-opener onclick={showMap}>{fr ? "Niveaux" : "Levels"}</Button>
      </div>
    {:else if view === "victory"}
      <h2 tabindex="-1" bind:this={activity}>{fr ? "Niveau réussi" : "Level passed"}</h2>
      <div class="demo-actions">
        <Button variant="secondary" onclick={() => startLevel(String(selected))}>{fr ? "Rejouer" : "Replay"}</Button>
        <Button disabled={nextLevel === undefined} onclick={() => startLevel(String(nextLevel))}>{fr ? "Suivant" : "Next"}</Button>
        <Button variant="secondary" data-map-opener onclick={showMap}>{fr ? "Niveaux" : "Levels"}</Button>
      </div>
    {:else}
      <Button data-map-opener onclick={showMap}>{fr ? "Niveaux" : "Levels"}</Button>
    {/if}
  </section>

  <section class="docs-section">
    <h2>{fr ? "Intégration" : "Integration"}</h2>
    <ul>
      <li>{fr ? "Disponible en Preact, Svelte, React et Vue. Preact, React et Vue chargent la feuille de style de leur paquet." : "Available in Preact, Svelte, React and Vue. Load the package stylesheet in Preact, React and Vue."}</li>
      <li>{fr ? "Publiez ensemble le chapitre, ses niveaux et ses récompenses. Pour un jeu généré, passez" : "Publish the chapter, levels and rewards together. For generated chapters, pass"} <code>chapterCount={"{null}"}</code>.</li>
      <li>{fr ? "Fournissez les noms localisés des niveaux et des récompenses. Chaque illustration est décorative et sans interaction. Le libellé visible de Retour est limité à 15 caractères." : "Provide localized names for levels and rewards. Each piece of artwork is decorative and noninteractive. The visible Back label is limited to 15 characters."}</li>
      <li><code>onLevelActivate</code> {fr ? "ouvre ou rejoue le niveau choisi." : "opens or replays the selected level."} <code>onChapterChange</code> {fr ? "demande le chapitre adjacent." : "requests the adjacent chapter."} <code>onBack</code> {fr ? "permet de fermer la carte." : "makes the map dismissible."}</li>
      <li>{fr ? "Tab suit l’ordre d’affichage. Dans la grille, les flèches suivent les lignes et colonnes, et Début et Fin atteignent les niveaux jouables aux extrémités." : "Tab follows display order. In the grid, arrows move by row and column, and Home and End reach the first and last playable levels."}</li>
      <li>{fr ? "Le jeu conserve la difficulté, les déblocages et le chapitre mémorisé. À l’ouverture, le niveau en cours a la priorité, puis le premier niveau ouvert non réussi." : "The game saves difficulty, unlocked levels and the remembered chapter. On open, prefer the level in progress, then the first open unbeaten level."}</li>
      <li>{fr ? "Rétablissez le focus sur le bouton d’ouverture après Retour ou Échap. Le troisième bouton de la barre de victoire s’intitule « Niveaux »." : "Restore focus to the opener after Back or Escape. “Levels” is the third action in the victory bar."}</li>
    </ul>
  </section>
</div>

<style>
  .difficulty, .demo-actions {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--st-spacing-2, 0.5rem);
    margin-block-end: var(--st-spacing-4, 1rem);
  }
</style>
