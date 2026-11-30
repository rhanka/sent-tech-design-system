<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { classNames } from './classNames.js';
import type { AgentRowDecision } from './agent-row-decision.js';
import Badge from './Badge.vue';
import StatusDot, { type StatusDotTone } from './StatusDot.vue';

/** Liveness tone of the agent, rendered via StatusDot. */
export type AgentRowStatus = StatusDotTone;

export type AgentRowProps = {
  /** Session title (ellipsed when long, never drops the role). */
  name: string;
  /** Declared role (`conductor`, `builder`, `archi`, `reviewer`…). Defaults to `agent`. */
  role?: string;
  /** Agent liveness tone (StatusDot). */
  status?: AgentRowStatus;
  /** Compact folded-children counter, shown only when greater than zero. */
  childCount?: number;
  /** Most severe decision to surface on this line (bubbled from children when folded). */
  decision?: AgentRowDecision | null;
  /** Pin marker for automatic resume. */
  pinned?: boolean;
  /** Fold state. The chevron toggles it locally. */
  expanded?: boolean;
  /** Selected state of the name button (owned by the parent tree). */
  selected?: boolean;
  /** Non-interactive when true. */
  disabled?: boolean;
  /** Notified on every chevron toggle with the new fold state. */
  onToggle?: (expanded: boolean) => void;
  /** Notified when the name button is activated. */
  onActivate?: () => void;
  class?: string;
};

defineOptions({ name: 'AgentRow', inheritAttrs: false });
const props = withDefaults(defineProps<AgentRowProps>(), {
  role: "agent",
  status: "neutral",
  childCount: 0,
  decision: null,
  pinned: false,
  expanded: false,
  selected: false,
  disabled: false,
  onToggle: undefined,
  onActivate: undefined,
  class: undefined,
});
const emit = defineEmits<{ toggle: [expanded: boolean]; activate: [] }>();

const internalExpanded = ref(props.expanded);
watch(
  () => props.expanded,
  (next) => {
    internalExpanded.value = next;
  },
);

const roleLabel = computed(() => (props.role?.trim() ? props.role.trim() : "agent"));
const showCount = computed(() => Number(props.childCount) > 0);
const countLabel = computed(() => `${props.childCount} sub-agents`);
const toggleLabel = computed(() =>
  internalExpanded.value ? `Collapse ${props.name}` : `Expand ${props.name}`,
);
const decisionTone = computed(() => (props.decision === "blocking" ? "error" : "warning"));

function toggle() {
  if (props.disabled) return;
  internalExpanded.value = !internalExpanded.value;
  emit("toggle", internalExpanded.value);
}

function activate() {
  if (props.disabled) return;
  emit("activate");
}
</script>

<template>
  <div v-bind="{ ...($attrs), class: classNames('st-agentRow', props.class) }" :data-decision="props.decision ?? undefined">
    <button
      type="button"
      class="st-agentRow__toggle"
      :aria-expanded="internalExpanded"
      :aria-label="toggleLabel"
      :disabled="props.disabled"
      @click="toggle"
    >
      <span class="st-agentRow__chevron" aria-hidden="true"></span>
    </button>
    <button
      type="button"
      class="st-agentRow__main"
      :aria-current="props.selected ? 'true' : undefined"
      :disabled="props.disabled"
      @click="activate"
    >
      <StatusDot :tone="props.status" />
      <span class="st-agentRow__role">{{ roleLabel }}</span>
      <span class="st-agentRow__name" :title="props.name">{{ props.name }}</span>
      <Badge
        v-if="showCount"
        shape="circle"
        size="sm"
        class="st-agentRow__count"
        :aria-label="countLabel"
        >{{ props.childCount }}</Badge
      >
      <Badge v-if="props.decision === 'blocking'" :tone="decisionTone" class="st-agentRow__decision"
        >Bloquante</Badge
      >
      <Badge v-else-if="props.decision === 'awaiting'" :tone="decisionTone" class="st-agentRow__decision"
        >Attendue</Badge
      >
      <span v-if="props.pinned" class="st-agentRow__pin" role="img" :aria-label="`Pinned ${props.name}`">
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="3" />
        </svg>
      </span>
    </button>
  </div>
</template>

<style scoped>
.st-agentRow {
  align-items: center;
  display: flex;
  gap: var(--st-spacing-1, 0.25rem);
  inline-size: 100%;
  min-block-size: 2rem;
  min-inline-size: 0;
}

.st-agentRow__toggle {
  align-items: center;
  background: transparent;
  border: 0;
  border-radius: var(--st-radius-sm, 0.25rem);
  color: var(--st-semantic-text-secondary);
  cursor: var(--st-cursor-interactive, pointer);
  display: inline-flex;
  flex: none;
  justify-content: center;
  min-block-size: 1.5rem;
  min-inline-size: 1.5rem;
  padding: 0;
}

.st-agentRow__chevron {
  border-inline-start: 2px solid currentColor;
  border-block-start: 2px solid currentColor;
  display: inline-block;
  block-size: 0.45rem;
  inline-size: 0.45rem;
  transform: rotate(135deg);
}

.st-agentRow__toggle[aria-expanded="true"] .st-agentRow__chevron {
  transform: rotate(225deg);
}

.st-agentRow__main {
  align-items: center;
  background: transparent;
  border: 0;
  border-radius: var(--st-radius-sm, 0.25rem);
  color: var(--st-semantic-text-primary);
  cursor: var(--st-cursor-interactive, pointer);
  display: flex;
  flex: 1 1 auto;
  font: inherit;
  gap: var(--st-spacing-2, 0.5rem);
  min-inline-size: 0;
  min-block-size: 1.5rem;
  padding: 0;
  text-align: start;
}

.st-agentRow__role {
  color: var(--st-semantic-text-secondary);
  flex: none;
  font-size: 0.8125rem;
  font-weight: 600;
}

.st-agentRow__name {
  flex: 1 1 auto;
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.st-agentRow__pin {
  align-items: center;
  color: var(--st-semantic-text-secondary);
  display: inline-flex;
  flex: none;
}

.st-agentRow__toggle:focus-visible,
.st-agentRow__main:focus-visible {
  outline: 2px solid var(--st-semantic-border-focus, currentColor);
  outline-offset: 1px;
}

.st-agentRow__main[aria-current="true"] .st-agentRow__name {
  font-weight: 650;
}
</style>
