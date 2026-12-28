<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { classNames } from './classNames.js';
import type { AgentRowDecision } from './agent-row-decision.js';
import Icon from './Icon.vue';
import PaneSign, { type PaneSignLabels, type PaneSignState } from './PaneSign.vue';
import EmptyState from './EmptyState.vue';
import Tabs from './Tabs.vue';

/** Scope level filtered by the bottom panel. */
export type ScopeKind = "portfolio" | "workspace" | "agent";

/** Selected scope (CONTROLLED: owned by the parent tree). */
export type ScopeRef = {
  kind: ScopeKind;
  id: string;
  label: string;
};

/** Bottom-panel tab (CONTROLLED: owned by the parent drawer). */
export type ScopeTab = "decisions" | "tracking";

export type ScopeDecisionSeverity = AgentRowDecision;

export type ScopeDecision = {
  id: string;
  title: string;
  severity: ScopeDecisionSeverity;
  context?: string;
};

export type ScopeTrackingItem = {
  id: string;
  title: string;
  state: string;
  context?: string;
  sign?: PaneSignState;
};

/** `ready` renders lists (or an empty state); `unavailable` renders « Indisponible ». */
export type ScopeSourceState = "ready" | "unavailable";

export type ScopePanelProps = {
  /** Active scope. The parent passes the already-filtered lists for it. */
  scope: ScopeRef;
  /** Active tab. The panel never switches it internally — it notifies via `tabChange`. */
  activeTab: ScopeTab;
  /** Decisions already filtered for `scope`. */
  decisions?: ScopeDecision[];
  /** Accessible names and tooltips, keyed by decision severity. */
  decisionLabels?: PaneSignLabels;
  words?: { answer?: string; noDecisions?: string; noTracking?: string; decisions?: string; tracking?: string; activityTabs?: string; kindLabel?: string };
  /** Tracking items already filtered for `scope`. */
  tracking?: ScopeTrackingItem[];
  /** Source availability; an empty `ready` list is distinct from `unavailable`. */
  sourceState?: ScopeSourceState;
  /** Notified when the user picks the other tab. */
  onTabChange?: (tab: ScopeTab) => void;
  /**
   * Answer intent for a decision. The panel never renders the answer form:
   * the host opens its inline form, keeps the same scope and tab, and
   * refreshes the rows; focus then moves to the next pending decision or
   * to the list heading.
   */
  onAnswer?: (decisionId: string) => void;
  /** Dossier intent: notified when a decision opens its full dossier. */
  onOpenDossier?: (decisionId: string) => void;
  class?: string;
};

defineOptions({ name: 'ScopePanel', inheritAttrs: false });
const props = withDefaults(defineProps<ScopePanelProps>(), {
  decisions: () => [],
  tracking: () => [],
  sourceState: "ready",
  onTabChange: undefined,
  onAnswer: undefined,
  onOpenDossier: undefined,
  class: undefined,
});
const emit = defineEmits<{
  tabChange: [tab: ScopeTab];
  answer: [decisionId: string];
  openDossier: [decisionId: string];
}>();

const KIND_LABELS: Record<ScopeKind, string> = {
  portfolio: "Portefeuille",
  workspace: "Workspace",
  agent: "Agent",
};

const kindLabel = computed(() => props.words?.kindLabel ?? KIND_LABELS[props.scope.kind] ?? props.scope.kind);
const unavailable = computed(() => props.sourceState === "unavailable");
const tabItems = computed(() => [
  { value: "decisions", label: props.words?.decisions ?? "Décisions" },
  { value: "tracking", label: props.words?.tracking ?? "Tracking" },
]);

function handleTab(value: string) {
  emit("tabChange", value as ScopeTab);
}

const panelEl = ref<HTMLElement | null>(null);
const listTitleEl = ref<HTMLElement | null>(null);
const answeredId = ref<string | null>(null);

function answer(id: string) {
  answeredId.value = id;
  emit("answer", id);
}

/**
 * Post-answer focus contract: the host keeps the same scope and tab, so the
 * panel moves focus to the next pending decision of the same list. When the
 * last decision settles, focus lands on the list heading (« Décisions »).
 */
watch(
  () => props.decisions,
  (next) => {
    if (answeredId.value === null) return;
    if (next.some((item) => item.id === answeredId.value)) return;
    answeredId.value = null;
    const nextButton = panelEl.value?.querySelector<HTMLButtonElement>(
      ".st-scopePanel__answer",
    );
    (nextButton ?? listTitleEl.value)?.focus();
  },
  // Post-render: the refreshed rows are in the DOM when focus moves, so the
  // next pending answer (or the list heading) receives it instead of a
  // removed node. Deep: like Svelte (content-tracked), an in-place mutation
  // of the list also moves focus.
  { flush: "post", deep: true },
);

function openDossier(id: string) {
  emit("openDossier", id);
}
</script>

<template>
  <section ref="panelEl" v-bind="{ ...($attrs), class: classNames('st-scopePanel', props.words && 'st-scopePanel--dense', props.class) }" :aria-label="`${kindLabel} ${props.scope.label}`">
    <p class="st-scopePanel__scope">
      <span class="st-scopePanel__kind">{{ kindLabel }}</span>
      <span class="st-scopePanel__label">{{ props.scope.label }}</span>
    </p>
    <Tabs
      :label="props.words?.activityTabs ?? 'Décisions ou suivi du périmètre'"
      :items="tabItems"
      :activeValue="props.activeTab"
      @change="handleTab"
    >
      <template #panel="{ item }">
        <div v-if="item?.value === 'decisions' || (!item && props.activeTab === 'decisions')">
          <h3 ref="listTitleEl" class="st-scopePanel__listTitle" tabindex="-1">{{ props.words?.decisions ?? "Décisions" }}</h3>
          <p v-if="unavailable" class="st-scopePanel__unavailable">Indisponible</p>
          <p v-else-if="props.words && !props.decisions.length" class="st-scopePanel__empty">{{ props.words.noDecisions ?? "Aucune décision" }}</p>
          <EmptyState
            v-else-if="props.decisions.length === 0"
            title="Aucune décision"
            message="Aucune décision dans ce périmètre."
            class="st-scopePanel__empty"
          />
          <ul v-else class="st-scopePanel__list" :aria-label="props.words?.decisions ?? 'Décisions du périmètre'">
            <li
              v-for="decision in props.decisions"
              :key="decision.id"
              class="st-scopePanel__decision"
              :data-severity="decision.severity"
            >
              <button v-if="props.words" type="button" class="st-scopePanel__answer st-scopePanel__line"
                :aria-label="(props.words.answer ?? 'Répondre') + ' · ' + decision.title" @click="answer(decision.id)">
                <PaneSign compact :state="decision.severity" :labels="props.decisionLabels" />
                <span class="st-scopePanel__decisionTitle">{{ decision.title }}<small v-if="decision.context">{{ decision.context }}</small></span>
                <Icon name="chevron-right" :size="15" bare />
              </button>
              <template v-else>
                <PaneSign :state="decision.severity" :labels="props.decisionLabels" />
                <span class="st-scopePanel__decisionTitle">{{ decision.title }}</span>
                <button type="button" class="st-scopePanel__answer" :aria-label="`Répondre à « ${decision.title} »`" @click="answer(decision.id)">
                  Répondre
                </button>
                <button type="button" class="st-scopePanel__dossier" :aria-label="`Ouvrir le dossier « ${decision.title} »`" @click="openDossier(decision.id)">
                  Dossier
                </button>
              </template>
            </li>
          </ul>
        </div>
        <div v-else>
          <p v-if="unavailable" class="st-scopePanel__unavailable">Indisponible</p>
          <p v-else-if="props.words && !props.tracking.length" class="st-scopePanel__empty">{{ props.words.noTracking ?? "Aucun suivi" }}</p>
          <EmptyState
            v-else-if="props.tracking.length === 0"
            title="Aucun suivi"
            message="Aucun élément suivi dans ce périmètre."
            class="st-scopePanel__empty"
          />
          <ul v-else class="st-scopePanel__list">
            <li v-for="entry in props.tracking" :key="entry.id" class="st-scopePanel__track">
              <PaneSign v-if="entry.sign" :compact="!!props.words" :state="entry.sign" :labels="props.decisionLabels" />
              <span class="st-scopePanel__trackTitle">{{ entry.title }}<small v-if="entry.context">{{ entry.context }}</small></span>
              <span v-if="entry.state" class="st-scopePanel__trackState">{{ entry.state }}</span>
            </li>
          </ul>
        </div>
      </template>
    </Tabs>
  </section>
</template>
