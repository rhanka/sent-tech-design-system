<script setup lang="ts">
import { computed, ref, useId } from "vue";
import {
  buildStatusMatrixTimelineModel, formatTimelineDate, momentAnchor, scrollTimeline,
  TIMELINE_MARKS, TIMELINE_STATUS_LABELS
} from "./timelineStatus.js";
import type {
  StatusMatrixTimelineProps, TimelineEntry, TimelineLane, TimelineLocale, TimelineMarkStatus, TimelineMoment
} from "./timelineStatus.js";

export type { StatusMatrixTimelineProps };
export type StatusMatrixTimelineStatus = TimelineMarkStatus;
export type StatusMatrixTimelineMoment = TimelineMoment;
export type StatusMatrixTimelineLane = TimelineLane;
export type StatusMatrixTimelineEntry = TimelineEntry;
export type StatusMatrixTimelineLocale = TimelineLocale;

const props = withDefaults(defineProps<StatusMatrixTimelineProps>(), { legend: false });
const model = computed(() => buildStatusMatrixTimelineModel(props));
const descriptionId = useId();
const monthStarts = computed(() => new Set(model.value.groups.map((group) => group.start)));
const legendOpen = ref(false);
const legendLabel = computed(() => model.value.locale === "fr" ? "Légende des statuts" : "Status legend");
const legendStatuses = ["validated", "rejected", "rule", "partial", "none"] as const;
</script>

<template>
  <figure :class="['st-statusMatrixTimeline', props.class]" :aria-label="model.label">
    <figcaption v-if="props.caption" class="st-statusMatrixTimeline__caption">{{ props.caption }}</figcaption>
    <div class="st-statusMatrixTimeline__viewport" tabindex="0" role="region"
      :aria-label="model.locale === 'fr' ? 'Défilement des moments' : 'Scroll moments'"
      @keydown="scrollTimeline($event, model.columns)">
      <table class="st-statusMatrixTimeline__grid" :aria-label="model.label" :style="{ '--st-timeline-columns': model.columns }">
        <colgroup><col class="st-statusMatrixTimeline__laneColumn" /></colgroup>
        <colgroup v-for="group in model.groups" :key="group.start" :span="group.span" />
        <thead>
          <tr>
            <th class="st-statusMatrixTimeline__corner" scope="col" :rowspan="model.moments.length ? 2 : 1">
              {{ model.locale === "fr" ? "Composant" : "Component" }}
            </th>
            <th v-for="group in model.groups" :key="group.start" class="st-statusMatrixTimeline__month"
              scope="colgroup" :colspan="group.span" :title="group.label">{{ group.label }}</th>
          </tr>
          <tr v-if="model.moments.length">
            <th v-for="(moment, column) in model.moments" :key="moment.id" class="st-statusMatrixTimeline__momentHead"
              :class="{ 'st-statusMatrixTimeline__monthStart': monthStarts.has(column) }" scope="col">
              <a class="st-statusMatrixTimeline__moment" :href="momentAnchor(moment.id)"
                :aria-label="`Moment ${moment.number}, ${formatTimelineDate(moment.date, model.locale)}`">{{ moment.number }}</a>
              <span v-if="moment.description" :id="descriptionId + '-' + column" hidden>{{ moment.description }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in model.rows" :key="row.lane.id">
            <th class="st-statusMatrixTimeline__lane" scope="row">
              <a v-if="row.href" class="st-statusMatrixTimeline__laneLink" :href="row.href">{{ row.lane.name }}</a>
              <template v-else>{{ row.lane.name }}</template>
            </th>
            <td v-for="(cell, column) in row.cells" :key="cell.moment.id" class="st-statusMatrixTimeline__cell"
              :class="{ 'st-statusMatrixTimeline__monthStart': monthStarts.has(column) }"
              :data-status="cell.status" :data-lane="row.lane.id" :data-moment="cell.moment.id">
              <a v-if="cell.href" class="st-statusMatrixTimeline__mark" :href="cell.href" :aria-label="cell.ariaLabel"
                :aria-describedby="cell.moment.description ? descriptionId + '-' + column : undefined" :title="cell.title">
                <span aria-hidden="true">{{ cell.mark }}</span>
              </a>
              <span v-else-if="cell.linked" class="st-statusMatrixTimeline__mark" role="img"
                :aria-label="cell.ariaLabel"
                :aria-describedby="cell.moment.description ? descriptionId + '-' + column : undefined" :title="cell.title">
                <span aria-hidden="true">{{ cell.mark }}</span>
              </span>
              <span v-else class="st-statusMatrixTimeline__slot" aria-hidden="true">{{ TIMELINE_MARKS.none }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <button v-if="props.legend === 'icon'" type="button" class="st-statusMatrixTimeline__legendToggle"
      :aria-label="legendLabel" :aria-expanded="legendOpen" @click="legendOpen = !legendOpen">
      <span aria-hidden="true">ⓘ</span>
    </button>
    <ul v-if="props.legend === true || (props.legend === 'icon' && legendOpen)"
      class="st-statusMatrixTimeline__legend" :aria-label="legendLabel">
      <li v-for="status in legendStatuses" :key="status" class="st-statusMatrixTimeline__legendItem" :data-status="status">
        <span class="st-statusMatrixTimeline__legendMark" :data-status="status" aria-hidden="true">{{ TIMELINE_MARKS[status] }}</span>
        {{ TIMELINE_STATUS_LABELS[model.locale][status] }}
      </li>
    </ul>
  </figure>
</template>

<style>
  .st-statusMatrixTimeline {
    --st-timeline-lane-width: calc(var(--st-spacing-16) * 2);
    margin: 0;
    min-inline-size: 0;
    color: var(--st-semantic-text-primary);
    font: var(--st-typography-label-size) / var(--st-typography-label-lineHeight) var(--st-font-sans);
  }

  .st-statusMatrixTimeline__caption {
    margin-block-end: var(--st-spacing-2);
    font-weight: var(--st-typography-label-weight);
  }

  .st-statusMatrixTimeline__viewport {
    overflow-x: auto;
    border: var(--st-border-width-thin, 1px) solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-none);
    scroll-padding-inline-start: var(--st-timeline-lane-width);
  }

  .st-statusMatrixTimeline__grid {
    width: 100%;
    min-inline-size: calc(var(--st-timeline-lane-width) + var(--st-timeline-columns) * var(--st-spacing-12));
    table-layout: fixed;
    border-collapse: separate;
    border-spacing: 0;
    background: var(--st-semantic-surface-default);
    font-size: inherit;
  }

  .st-statusMatrixTimeline__laneColumn {
    width: var(--st-timeline-lane-width);
  }

  .st-statusMatrixTimeline__grid th,
  .st-statusMatrixTimeline__grid td {
    padding: var(--st-spacing-1);
  }

  .st-statusMatrixTimeline__corner,
  .st-statusMatrixTimeline__lane {
    position: sticky;
    inset-inline-start: 0;
    z-index: 1;
    text-align: start;
    overflow-wrap: anywhere;
    background: var(--st-semantic-surface-default);
    border-inline-end: var(--st-border-width-thin, 1px) solid var(--st-semantic-border-subtle);
  }

  .st-statusMatrixTimeline__month {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: start;
    color: var(--st-semantic-text-secondary);
    background: var(--st-semantic-surface-subtle);
  }

  .st-statusMatrixTimeline__momentHead,
  .st-statusMatrixTimeline__cell {
    text-align: center;
    min-width: var(--st-spacing-8);
  }

  .st-statusMatrixTimeline__month,
  .st-statusMatrixTimeline__monthStart {
    border-inline-start: var(--st-border-width-thin, 1px) solid var(--st-semantic-border-subtle);
  }

  .st-statusMatrixTimeline__moment,
  .st-statusMatrixTimeline__laneLink {
    color: inherit;
  }

  .st-statusMatrixTimeline__moment,
  .st-statusMatrixTimeline__mark,
  .st-statusMatrixTimeline__legendMark {
    display: inline-grid;
    place-items: center;
    min-width: var(--st-spacing-6);
    min-height: var(--st-spacing-6);
  }

  .st-statusMatrixTimeline__mark,
  .st-statusMatrixTimeline__legendMark {
    border-radius: var(--st-radius-none);
    background: color-mix(in srgb, var(--st-timeline-status) 70%, var(--st-semantic-text-primary));
    color: var(--st-semantic-surface-default);
    font-weight: var(--st-typography-label-weight);
    text-decoration: none;
  }

  .st-statusMatrixTimeline__slot,
  .st-statusMatrixTimeline [data-status="none"] :is(.st-statusMatrixTimeline__legendMark, .st-statusMatrixTimeline__mark),
  .st-statusMatrixTimeline__legendMark[data-status="none"] {
    background: transparent;
    color: var(--st-semantic-text-secondary);
  }

  .st-statusMatrixTimeline [data-status="validated"] { --st-timeline-status: var(--st-semantic-feedback-success); }
  .st-statusMatrixTimeline [data-status="rejected"] { --st-timeline-status: var(--st-semantic-feedback-error); }
  .st-statusMatrixTimeline [data-status="rule"] { --st-timeline-status: var(--st-semantic-feedback-info); }
  .st-statusMatrixTimeline [data-status="partial"] { --st-timeline-status: var(--st-semantic-feedback-warning); }

  .st-statusMatrixTimeline a:hover {
    text-decoration: underline;
  }

  .st-statusMatrixTimeline__viewport:focus-visible,
  .st-statusMatrixTimeline__legendToggle:focus-visible,
  .st-statusMatrixTimeline a:focus-visible {
    outline: var(--st-focus-width) solid var(--st-focus-color);
    outline-offset: var(--st-focus-offset);
  }

  .st-statusMatrixTimeline__legendToggle {
    display: block;
    margin-block-start: var(--st-spacing-2);
    margin-inline-start: auto;
    min-inline-size: var(--st-spacing-8);
    min-block-size: var(--st-spacing-8);
    border: var(--st-border-width-thin, 1px) solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-none);
    background: var(--st-semantic-surface-default);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .st-statusMatrixTimeline__legend {
    display: flex;
    flex-wrap: wrap;
    justify-content: end;
    gap: var(--st-spacing-2) var(--st-spacing-4);
    margin: var(--st-spacing-2) 0 0;
    padding: 0;
    list-style: none;
  }

  .st-statusMatrixTimeline__legendItem {
    display: flex;
    align-items: center;
    gap: var(--st-spacing-1);
  }

  @media (forced-colors: active) {
    .st-statusMatrixTimeline__mark,
    .st-statusMatrixTimeline__legendMark {
      border: var(--st-border-width-thin, 1px) solid currentColor;
    }
  }
</style>
