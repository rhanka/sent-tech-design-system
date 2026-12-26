<script lang="ts">
const SIGNS = {
  halted: { glyph: "●", label: "Tout bloqué" },
  blocking: { glyph: "●", label: "Partielle" },
  awaiting: { glyph: "●", label: "Attendue" },
  success: { glyph: "▶", label: "En cours" },
  neutral: { glyph: "○", label: "Inactif" },
  info: { glyph: "◐", label: "En attente" },
  warning: { glyph: "■", label: "En pause" },
  error: { glyph: "✖", label: "Bloqué ou en échec" }
} as const;

type PaneSignState = keyof typeof SIGNS;

export interface DecisionSignLabels {
  halted?: string;
  blocking?: string;
  awaiting?: string;
}

export interface PaneSignLabels extends DecisionSignLabels {
  success?: string;
  neutral?: string;
  info?: string;
  warning?: string;
  error?: string;
}
</script>

<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ state: PaneSignState; labels?: PaneSignLabels }>();
const sign = computed(() => SIGNS[props.state]);
const label = computed(() => props.labels?.[props.state]?.trim() || sign.value.label);
</script>

<template>
  <span class="st-paneSign" :data-sign="props.state" role="img" :aria-label="label" :title="label">
    <span aria-hidden="true">{{ sign.glyph }}</span>
  </span>
</template>
