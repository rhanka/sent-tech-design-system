<script lang="ts" module>
  const SIGNS = {
    halted: { glyph: "●", label: "Tout bloqué" },
    blocking: { glyph: "●", label: "Partielle" },
    awaiting: { glyph: "●", label: "Attendue" },
    done: { glyph: "✕", label: "Terminé" },
    background: { glyph: "•••", label: "En arrière-plan" },
    loop: { glyph: "↻", label: "Reprise automatique" },
    paused: { glyph: "Ⅱ", label: "En pause" },
    success: { glyph: "▶", label: "En cours" },
    neutral: { glyph: "○", label: "Inactif" },
    info: { glyph: "◐", label: "En attente" },
    warning: { glyph: "■", label: "En pause" },
    error: { glyph: "✖", label: "Bloqué ou en échec" }
  } as const;

  export type PaneSignState = keyof typeof SIGNS;

  export interface DecisionSignLabels {
    halted?: string;
    blocking?: string;
    awaiting?: string;
  }

  export interface PaneSignLabels extends DecisionSignLabels {
    done?: string;
    background?: string;
    loop?: string;
    paused?: string;
    success?: string;
    neutral?: string;
    info?: string;
    warning?: string;
    error?: string;
  }
</script>

<script lang="ts">
  let { state, labels, compact = false }: { compact?: boolean; state: PaneSignState; labels?: PaneSignLabels } = $props();

  const sign = $derived(SIGNS[state]);
  const label = $derived(labels?.[state]?.trim() || (compact && state === "awaiting" ? "Réponse demandée" : sign.label));
</script>

<span class="st-paneSign" class:st-paneSign--compact={compact} data-sign={state} role="img" aria-label={label} title={label}>
  <span aria-hidden="true">{sign.glyph}</span>
</span>

<style>
  .st-paneSign {
    align-items: center;
    color: var(--_st-pane-sign-light);
    display: inline-flex;
    flex: none;
    font: 1rem/1 system-ui, sans-serif;
    inline-size: 1rem;
    justify-content: center;
  }

  @media (prefers-color-scheme: dark) {
    .st-paneSign:where(:global(:root:not([data-color-mode="light"]) *)) {
      color: var(--_st-pane-sign-dark);
    }
  }

  .st-paneSign:where(:global([data-color-mode="dark"] *)) {
    color: var(--_st-pane-sign-dark);
  }

  .st-paneSign:where(:global([data-color-mode="light"] *)) {
    color: var(--_st-pane-sign-light);
  }

  .st-paneSign[data-sign="halted"],
  .st-paneSign[data-sign="error"] {
    --_st-pane-sign-light: var(--st-pane-sign-red, rgb(255 75 75));
    --_st-pane-sign-dark: var(--st-pane-sign-red, rgb(255 75 75));
  }

  .st-paneSign[data-sign="blocking"] {
    --_st-pane-sign-light: var(--st-pane-sign-orange, rgb(206 125 25));
    --_st-pane-sign-dark: var(--st-pane-sign-orange, rgb(255 154 31));
  }

  .st-paneSign[data-sign="awaiting"] {
    --_st-pane-sign-light: var(--st-pane-sign-yellow, rgb(170 142 0));
    --_st-pane-sign-dark: var(--st-pane-sign-yellow, rgb(255 212 0));
  }

  .st-paneSign[data-sign="success"] {
    --_st-pane-sign-light: var(--st-pane-sign-green, rgb(52 163 91));
    --_st-pane-sign-dark: var(--st-pane-sign-green, rgb(62 196 109));
  }

  .st-paneSign[data-sign="neutral"] {
    --_st-pane-sign-light: var(--st-pane-sign-grey, rgb(149 142 147));
    --_st-pane-sign-dark: var(--st-pane-sign-grey, rgb(189 179 186));
  }

  .st-paneSign--compact[data-sign="success"] { animation: st-working 2.25s ease-in-out infinite; }
  @keyframes st-working { 50% { transform: scale(.88); } }
  @media (prefers-reduced-motion: reduce) { .st-paneSign--compact[data-sign="success"] { animation: none; } }

  .st-paneSign--compact[data-sign="halted"],
  .st-paneSign--compact[data-sign="error"] {
    --_st-pane-sign-light: var(--st-pane-sign-red, rgb(216 48 51));
    --_st-pane-sign-dark: var(--st-pane-sign-red, rgb(255 75 75));
  }

  .st-paneSign--compact[data-sign="blocking"] {
    --_st-pane-sign-light: var(--st-pane-sign-orange, rgb(181 98 9));
    --_st-pane-sign-dark: var(--st-pane-sign-orange, rgb(255 154 31));
  }

  .st-paneSign--compact[data-sign="awaiting"] {
    --_st-pane-sign-light: var(--st-pane-sign-yellow, rgb(150 122 0));
    --_st-pane-sign-dark: var(--st-pane-sign-yellow, rgb(255 212 0));
  }

  .st-paneSign--compact[data-sign="success"] {
    --_st-pane-sign-light: var(--st-pane-sign-green, rgb(27 138 69));
    --_st-pane-sign-dark: var(--st-pane-sign-green, rgb(62 196 109));
  }

  .st-paneSign[data-sign="background"] { font-size: 10px; letter-spacing: -1px; }
  .st-paneSign[data-sign="paused"],
  .st-paneSign[data-sign="done"],
  .st-paneSign[data-sign="loop"],
  .st-paneSign[data-sign="background"],
  .st-paneSign--compact[data-sign="neutral"] {
    --_st-pane-sign-light: var(--st-pane-sign-grey, rgb(104 116 134));
    --_st-pane-sign-dark: var(--st-pane-sign-grey, rgb(189 179 186));
  }

  .st-paneSign[data-sign="info"] {
    --_st-pane-sign-light: var(--st-pane-sign-blue, rgb(85 146 222));
    --_st-pane-sign-dark: var(--st-pane-sign-blue, rgb(96 165 250));
  }

  .st-paneSign[data-sign="warning"] {
    --_st-pane-sign-light: var(--st-pane-sign-white, rgb(144 144 144));
    --_st-pane-sign-dark: var(--st-pane-sign-white, rgb(255 255 255));
  }
</style>
