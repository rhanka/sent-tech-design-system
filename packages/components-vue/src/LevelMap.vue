<script setup lang="ts">
import { computed, onMounted, useId, useTemplateRef, watch, type Component } from "vue";
import Button from "./Button.vue";
import Grid from "./Grid.vue";
import Icon from "./Icon.vue";
import PaginationNav from "./PaginationNav.vue";
import Rating from "./Rating.vue";
import Tile from "./Tile.vue";

export interface LevelMapChapter {
  number: number;
  title: string;
  summaryLabel: string;
}

export interface LevelMapLevel {
  id: string;
  number: number;
  status: "passed" | "open" | "locked";
  accessibleName: string;
  /** Required in star mode. Open and locked levels carry zero stars. */
  stars?: 0 | 1 | 2 | 3;
}

export interface LevelMapReward {
  id: string;
  earned: boolean;
  accessibleName: string;
  /** Noninteractive, decorative artwork. */
  artwork: Component;
}

export interface LevelMapLabels {
  navigation: string;
  previous: string;
  next: string;
  /** Supply alongside onBack. Keep the visible label within 15 characters. */
  back?: string;
}

export interface LevelMapProps {
  chapter: LevelMapChapter;
  chapterCount: number | null;
  scoring: "stars" | "tiered";
  levels: readonly LevelMapLevel[];
  currentLevelId: string | null;
  rewards: readonly LevelMapReward[];
  labels: LevelMapLabels;
  onLevelActivate: (id: string) => void;
  onChapterChange: (chapter: number) => void;
  onBack?: () => void;
  /** Override keyboard-opener detection when the host replaces or manages the opener. */
  autoFocus?: boolean;
}

function revealFocus(map: HTMLElement, target: EventTarget | null) {
  if (!(target instanceof HTMLElement) || !target.matches(".st-levelMap__tile, h2")) return;
  const dock = map.querySelector(".st-levelMap__dock");
  if (!dock) return;
  // The dock can wrap as text grows. Use its actual height when bringing a tile into view.
  map.style.setProperty("--st-levelMap-dock-space", `${Math.ceil(dock.getBoundingClientRect().height) + 4}px`);
  target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

function moveTileFocus(event: KeyboardEvent, index: number) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
  const list = (event.currentTarget as HTMLElement).closest("ol");
  if (!list) return;
  const buttons = Array.from(list.querySelectorAll("button"));
  const style = getComputedStyle(list);
  const columns = Number(style.getPropertyValue("--st-levelMap-columns")) || 5;
  const rowStart = index - index % columns;
  const direction = style.direction === "rtl" ? -1 : 1;

  let next: HTMLButtonElement | undefined;
  switch (event.key) {
    case "Home":
      next = buttons.find((button) => !button.disabled);
      break;
    case "End":
      next = buttons.reverse().find((button) => !button.disabled);
      break;
    case "ArrowLeft":
    case "ArrowRight": {
      const step = event.key === "ArrowRight" ? direction : -direction;
      for (let target = index + step; target >= rowStart && target < rowStart + columns; target += step) {
        const button = buttons[target];
        if (button && !button.disabled) {
          next = button;
          break;
        }
      }
      break;
    }
    case "ArrowUp":
    case "ArrowDown": {
      const step = event.key === "ArrowDown" ? columns : -columns;
      for (let target = index + step; target >= 0 && target < buttons.length; target += step) {
        if (!buttons[target].disabled) {
          next = buttons[target];
          break;
        }
      }
      break;
    }
    default:
      return;
  }
  event.preventDefault();
  next?.focus();
}

const props = withDefaults(defineProps<LevelMapProps>(), { autoFocus: undefined });
const id = useId();
const section = useTemplateRef<HTMLElement>("section");
const heading = useTemplateRef<HTMLHeadingElement>("heading");
const stars = computed(() => props.scoring === "stars");
const score = computed(() => props.levels.reduce((total, level) => (
  level.status === "passed" ? total + (stars.value ? level.stars ?? 0 : 1) : total
), 0));
const back = computed(() => props.labels.back ? props.onBack : undefined);
const rewards = computed(() => props.rewards.slice(0, Math.floor(props.levels.length / 3)));
let requestedChapter: number | undefined;

// Lucide Lock (ISC), as used by the other LevelMap ports.
const lock = {
  name: "lock",
  nodes: [
    ["rect", { width: 18, height: 11, x: 3, y: 11, rx: 2, ry: 2 }],
    ["path", { d: "M7 11V7a5 5 0 0 1 10 0v4" }],
  ],
} as const;

onMounted(() => {
  const current = section.value?.querySelector<HTMLButtonElement>('button[aria-current="step"]');
  const opener = section.value?.ownerDocument.activeElement;
  if (props.autoFocus ?? opener?.matches(":focus-visible")) (current ?? heading.value)?.focus();
  current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
});

watch(() => props.chapter.number, (number) => {
  if (requestedChapter === number) heading.value?.focus();
  requestedChapter = undefined;
}, { flush: "post" });

function requestChapter(target: number) {
  requestedChapter = target;
  props.onChapterChange(target);
}

function activate(level: LevelMapLevel) {
  if (level.status !== "locked") props.onLevelActivate(level.id);
}

function dismiss(event: KeyboardEvent) {
  if (event.key === "Escape" && !event.defaultPrevented && back.value) {
    event.preventDefault();
    event.stopPropagation();
    back.value();
  }
}
</script>

<template>
  <section ref="section" class="st-levelMap" :aria-labelledby="`${id}-heading`" @keydown="dismiss" @focus.capture="revealFocus($event.currentTarget as HTMLElement, $event.target)">
    <div class="st-levelMap__layout">
      <header class="st-levelMap__header">
        <h2 :id="`${id}-heading`" ref="heading" tabindex="-1" :aria-describedby="`${id}-summary`">{{ props.chapter.title }}</h2>
        <p :id="`${id}-summary`" aria-hidden="true">
          {{ props.chapter.summaryLabel }} {{ score }} / {{ props.levels.length * (stars ? 3 : 1) }}
        </p>
      </header>
      <div class="st-levelMap__board">
        <Grid as="ol" class="st-levelMap__levels" role="list">
          <li v-for="(level, index) in props.levels" :key="level.id" :value="level.number">
            <Tile
              class="st-levelMap__tile"
              variant="clickable"
              :disabled="level.status === 'locked'"
              :aria-current="level.status !== 'locked' && level.id === props.currentLevelId ? 'step' : undefined"
              :aria-label="level.accessibleName"
              @click="activate(level)"
              @keydown="moveTileFocus($event, index)"
            >
              <span class="st-levelMap__number" aria-hidden="true">
                {{ level.number }}
                <Icon v-if="level.status === 'passed' && (!stars || level.stars === 0)" name="check" :size="12" class="st-levelMap__check" />
              </span>
              <Icon v-if="level.status === 'locked'" :glyph="lock" :size="14" />
              <Rating v-if="stars && level.status !== 'locked'" :max="3" :value="level.stars ?? 0" readonly compact aria-hidden="true" />
            </Tile>
          </li>
        </Grid>
        <ul v-if="rewards.length" class="st-levelMap__rewards" role="list">
          <li v-for="reward in rewards" :key="reward.id">
            <span class="st-levelMap__reward" :data-earned="reward.earned ? 'true' : undefined" role="img" :aria-label="reward.accessibleName">
              <span class="st-levelMap__artwork" aria-hidden="true"><component :is="reward.artwork" /></span>
              <Icon v-if="reward.earned" name="check" class="st-levelMap__check" :size="14" />
            </span>
          </li>
        </ul>
      </div>
      <div class="st-levelMap__dock">
        <PaginationNav
          mode="adjacent"
          :page="props.chapter.number"
          :page-count="props.chapterCount ?? undefined"
          :label="props.labels.navigation"
          :previous-label="props.labels.previous"
          :next-label="props.labels.next"
          @page-change="requestChapter"
        />
        <Button v-if="back" variant="secondary" @click="back">{{ props.labels.back }}</Button>
      </div>
    </div>
  </section>
</template>
