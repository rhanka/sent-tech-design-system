<script lang="ts">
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

<script setup lang="ts">
import { computed } from 'vue';

export type PaneSignProps = {
  compact?: boolean;
  state: PaneSignState;
  labels?: PaneSignLabels;
};

const props = defineProps<PaneSignProps>();
const sign = computed(() => SIGNS[props.state]);
const label = computed(() => props.labels?.[props.state]?.trim() || (props.compact && props.state === "awaiting" ? "Réponse demandée" : sign.value.label));
</script>

<template>
  <span :class="['st-paneSign', { 'st-paneSign--compact': props.compact }]" :data-sign="props.state" role="img" :aria-label="label" :title="label">
    <span aria-hidden="true">{{ sign.glyph }}</span>
  </span>
</template>
