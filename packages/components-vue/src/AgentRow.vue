<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { classNames } from './classNames.js';
import type { AgentRowDecision } from './agent-row-decision.js';
import Icon from './Icon.vue';
const pin = { name: "pin", nodes: [["path", { "d": "M12 17v5" }], ["path", { "d": "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" }]] } as const;
import Badge from './Badge.vue';
import PaneSign, { type PaneSignLabels } from './PaneSign.vue';
import type { StatusDotTone } from './StatusDot.vue';

/** Liveness tone of the agent. */
export type AgentRowStatus = StatusDotTone;

export type AgentRowProps = {
  /** Session title (ellipsed when long, never drops the role). */
  name: string;
  compact?: boolean;
  activity?: "done" | "background" | "loop" | "paused" | AgentRowStatus;
  /** Declared role (`conductor`, `builder`, `archi`, `reviewer`…). Defaults to `agent`. */
  role?: string;
  /** Agent liveness tone, shown when there is no decision. */
  status?: AgentRowStatus;
  /** Compact folded-children counter, shown only when greater than zero. */
  childCount?: number;
  /** Most severe decision to surface on this line (bubbled from children when folded). */
  decision?: AgentRowDecision | null;
  /** Accessible names and tooltips, keyed by decision severity or status tone. */
  signLabels?: PaneSignLabels;
  /** Pin marker for automatic resume. */
  pinned?: boolean;
  /** Fold state. The chevron toggles it locally; syncs via `update:expanded` (v-model:expanded). */
  expanded?: boolean;
  /** Selected state of the name button (owned by the parent tree). */
  selected?: boolean;
  /** Non-interactive when true. */
  disabled?: boolean;
  /** Notified on every chevron toggle with the new fold state. */
  onToggle?: (expanded: boolean) => void;
  /** Notified when the name button is activated. */
  onActivate?: () => void;
  /**
   * Notified when the distinct « Ouvrir la conversation » action is
   * activated. The third button renders only when this handler is provided.
   */
  onOpenConversation?: () => void;
  /**
   * Accessible name of the conversation action. Defaults to
   * `Ouvrir la conversation ${name}`; include the agent name when overriding
   * so sibling rows stay distinguishable.
   */
  openConversationLabel?: string;
  class?: string;
};

defineSlots<{ tool?: () => unknown }>();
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
  onOpenConversation: undefined,
  openConversationLabel: undefined,
  class: undefined,
});
const emit = defineEmits<{
  toggle: [expanded: boolean];
  /** v-model:expanded sync (parity with Svelte bindable `expanded`). */
  "update:expanded": [expanded: boolean];
  activate: [];
  openConversation: [];
}>();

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
const hasConversation = computed(() => typeof props.onOpenConversation === "function");
const conversationLabel = computed(() =>
  props.openConversationLabel?.trim()
    ? props.openConversationLabel
    : `Ouvrir la conversation ${props.name}`,
);

function toggle() {
  if (props.disabled) return;
  internalExpanded.value = !internalExpanded.value;
  emit("toggle", internalExpanded.value);
  emit("update:expanded", internalExpanded.value);
}

function activate() {
  if (props.disabled) return;
  emit("activate");
}

function openConversation() {
  if (props.disabled) return;
  emit("openConversation");
}
</script>

<template>
  <div v-bind="{ ...($attrs), class: classNames('st-agentRow', props.compact && 'st-agentRow--compact', props.compact && !showCount && 'st-agentRow--leaf', props.class) }" :data-decision="props.decision ?? undefined">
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
      <PaneSign v-if="!props.compact" :state="props.decision ?? props.status" :labels="props.signLabels" />
      <span class="st-agentRow__role">{{ roleLabel }}</span>
      <span v-if="props.compact" class="st-agentRow__separator" aria-hidden="true">·</span>
      <span class="st-agentRow__name" :title="props.name">{{ props.name }}</span>
      <span v-if="props.compact && props.pinned" class="st-agentRow__pin" aria-hidden="true"><Icon :glyph="pin" :size="12" bare /></span>
      <span v-if="props.compact && showCount" class="st-agentRow__total">({{ props.childCount }})</span>
      <Badge
        v-else-if="showCount"
        shape="circle"
        size="sm"
        class="st-agentRow__count"
        :aria-label="countLabel"
        >{{ props.childCount }}</Badge
      >
      <template v-if="props.compact">
        <span class="st-agentRow__tool"><slot name="tool" /></span>
        <PaneSign compact :state="props.decision ?? props.activity ?? props.status" :labels="props.signLabels" />
      </template>
      <span v-else-if="props.pinned" class="st-agentRow__pin" role="img" :aria-label="`Pinned ${props.name}`">
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="3" />
        </svg>
      </span>
    </button>
    <button
      v-if="hasConversation"
      type="button"
      class="st-agentRow__conversation"
      :aria-label="conversationLabel"
      :disabled="props.disabled"
      @click="openConversation"
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
      </svg>
    </button>
  </div>
</template>
