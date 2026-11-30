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
