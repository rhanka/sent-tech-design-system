<script setup lang="ts">
import { computed } from 'vue';
import { classNames } from './classNames.js';
import Badge from './Badge.vue';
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

export type ScopeDecisionSeverity = "blocking" | "awaiting";

export type ScopeDecision = {
  id: string;
  title: string;
  severity: ScopeDecisionSeverity;
};

export type ScopeTrackingItem = {
  id: string;
  title: string;
  state: string;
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
  /** Tracking items already filtered for `scope`. */
  tracking?: ScopeTrackingItem[];
  /** Source availability; an empty `ready` list is distinct from `unavailable`. */
  sourceState?: ScopeSourceState;
  /** Notified when the user picks the other tab. */
  onTabChange?: (tab: ScopeTab) => void;
  /** Notified when a decision is answered directly in the panel. */
  onAnswer?: (decisionId: string) => void;
  /** Notified when a decision opens its full dossier. */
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

const kindLabel = computed(() => KIND_LABELS[props.scope.kind] ?? props.scope.kind);
const unavailable = computed(() => props.sourceState === "unavailable");
const tabItems = computed(() => [
  { value: "decisions", label: "Décisions" },
  { value: "tracking", label: "Tracking" },
]);

function handleTab(value: string) {
  emit("tabChange", value as ScopeTab);
}

function answer(id: string) {
  emit("answer", id);
}

function openDossier(id: string) {
  emit("openDossier", id);
}
</script>

<template>
  <section v-bind="{ ...($attrs), class: classNames('st-scopePanel', props.class) }" :aria-label="`${kindLabel} ${props.scope.label}`">
    <p class="st-scopePanel__scope">
      <span class="st-scopePanel__kind">{{ kindLabel }}</span>
      <span class="st-scopePanel__label">{{ props.scope.label }}</span>
    </p>
    <Tabs
      label="Décisions ou suivi du périmètre"
      :items="tabItems"
      :activeValue="props.activeTab"
      @change="handleTab"
    >
      <template #panel="{ item }">
        <div v-if="item?.value === 'decisions' || (!item && props.activeTab === 'decisions')">
          <p v-if="unavailable" class="st-scopePanel__unavailable">Indisponible</p>
          <EmptyState
            v-else-if="props.decisions.length === 0"
            title="Aucune décision"
            message="Aucune décision dans ce périmètre."
            class="st-scopePanel__empty"
          />
          <ul v-else class="st-scopePanel__list">
            <li
              v-for="decision in props.decisions"
              :key="decision.id"
              class="st-scopePanel__decision"
              :data-severity="decision.severity"
            >
              <Badge v-if="decision.severity === 'blocking'" tone="error" class="st-scopePanel__severity"
                >Bloquante</Badge
              >
              <Badge v-else tone="warning" class="st-scopePanel__severity">Attendue</Badge>
              <span class="st-scopePanel__decisionTitle">{{ decision.title }}</span>
              <button type="button" class="st-scopePanel__answer" @click="answer(decision.id)">
                Répondre
              </button>
              <button type="button" class="st-scopePanel__dossier" @click="openDossier(decision.id)">
                Dossier
              </button>
            </li>
          </ul>
        </div>
        <div v-else>
          <p v-if="unavailable" class="st-scopePanel__unavailable">Indisponible</p>
          <EmptyState
            v-else-if="props.tracking.length === 0"
            title="Aucun suivi"
            message="Aucun élément suivi dans ce périmètre."
            class="st-scopePanel__empty"
          />
          <ul v-else class="st-scopePanel__list">
            <li v-for="entry in props.tracking" :key="entry.id" class="st-scopePanel__track">
              <span class="st-scopePanel__trackTitle">{{ entry.title }}</span>
              <span class="st-scopePanel__trackState">{{ entry.state }}</span>
            </li>
          </ul>
        </div>
      </template>
    </Tabs>
  </section>
</template>

<style scoped>
.st-scopePanel {
  display: grid;
  gap: var(--st-spacing-3, 0.75rem);
  inline-size: 100%;
  min-inline-size: 0;
}

.st-scopePanel__scope {
  align-items: baseline;
  color: var(--st-semantic-text-primary);
  display: flex;
  gap: var(--st-spacing-2, 0.5rem);
  margin: 0;
  min-inline-size: 0;
}

.st-scopePanel__kind {
  color: var(--st-semantic-text-secondary);
  flex: none;
  font-size: 0.8125rem;
  font-weight: 600;
}

.st-scopePanel__label {
  flex: 1 1 auto;
  font-weight: 650;
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.st-scopePanel__list {
  display: grid;
  gap: var(--st-spacing-2, 0.5rem);
  list-style: none;
  margin: 0;
  padding: 0;
}

.st-scopePanel__decision,
.st-scopePanel__track {
  align-items: center;
  display: flex;
  gap: var(--st-spacing-2, 0.5rem);
  min-inline-size: 0;
}

.st-scopePanel__decisionTitle,
.st-scopePanel__trackTitle {
  flex: 1 1 auto;
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.st-scopePanel__trackState {
  color: var(--st-semantic-text-secondary);
  flex: none;
  font-size: 0.8125rem;
}

.st-scopePanel__answer,
.st-scopePanel__dossier {
  background: transparent;
  border: 1px solid var(--st-semantic-border-subtle);
  border-radius: var(--st-radius-sm, 0.25rem);
  color: var(--st-semantic-text-primary);
  cursor: var(--st-cursor-interactive, pointer);
  flex: none;
  font: inherit;
  font-size: 0.8125rem;
  padding: 0.25rem 0.5rem;
}

.st-scopePanel__answer:focus-visible,
.st-scopePanel__dossier:focus-visible {
  outline: 2px solid var(--st-semantic-border-focus, currentColor);
  outline-offset: 1px;
}

.st-scopePanel__unavailable {
  color: var(--st-semantic-text-secondary);
  font-style: italic;
  margin: 0;
}
</style>
