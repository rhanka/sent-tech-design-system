<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from "vue";
import {
  carouselInitialIndex, carouselItemLabel, carouselLabels, carouselWaitingKey, mountCarousel,
} from "@sentropic/design-system-carousel-core";
import type {
  CarouselPresentationOptions, CarouselPreview, CarouselSlide, CarouselStage,
} from "@sentropic/design-system-carousel-core";

export interface CarouselItem extends CarouselSlide {
  content?: string;
}
export interface CarouselProps extends Omit<CarouselPresentationOptions, "onPosition" | "onPreview" | "onSettle" | "onLoadOrder" | "onStage"> {
  label: string;
  items: readonly CarouselItem[];
}

defineOptions({ name: "Carousel" });
const props = withDefaults(defineProps<CarouselProps>(), { dots: true, stageAvailable: true });
const emit = defineEmits<{
  position: [position: number, wrapped?: number];
  preview: [preview: CarouselPreview];
  settle: [index: number];
  loadOrder: [indices: readonly number[]];
  stage: [stage: CarouselStage];
}>();
const slots = defineSlots<{
  background?: () => unknown;
  details?: () => unknown;
  item?: (scope: { item: CarouselItem; index: number }) => unknown;
}>();
const track = shallowRef<HTMLDivElement>();
const mounted = shallowRef<ReturnType<typeof mountCarousel>>();
const controller = computed(() => mounted.value?.controller ?? null);
defineExpose({ controller });

const active = shallowRef(carouselInitialIndex(props.items.length, props.index));
const layout = computed(() => JSON.stringify(props.items.map(item => item.id)));
const labels = computed(() => props.labels ?? carouselLabels);
const staged = computed(() => Boolean(slots.background && props.stageAvailable !== false));
const waitingKey = computed(() => carouselWaitingKey(props.items, staged.value, props.waiting, props.holdDelay));
const calm = computed(() => Boolean(props.instant || props.stageAvailable === false));
const wraps = computed(() => props.loop && props.items.length > 1);
const name = (index: number) => carouselItemLabel(props.items, index, labels.value);
const isDisabled = (index: number) => Boolean(props.items[index]?.lockedReason || props.disabled?.(index));

onMounted(() => {
  if (!track.value) return;
  mounted.value = mountCarousel(track.value, () => ({
    index: props.index,
    items: props.items,
    staged: staged.value,
    waiting: props.waiting,
    holdDelay: props.holdDelay,
    onLoadOrder: order => { emit("loadOrder", order); },
    onStage: stage => { emit("stage", stage); },
    loop: props.loop,
    instant: calm.value,
    disabled: isDisabled,
    onPosition: (position, wrapped) => {
      emit("position", position, wrapped);
    },
    onPreview: preview => {
      emit("preview", preview);
    },
    onSettle: index => {
      active.value = index;
      emit("settle", index);
    },
  }));
});
onBeforeUnmount(() => mounted.value?.destroy());
watch(layout, () => mounted.value?.refresh(), { flush: "post" });
watch(() => props.listKey, () => {
  controller.value?.reset(carouselInitialIndex(props.items.length, props.index));
}, { flush: "post" });
watch([calm, waitingKey], () => controller.value?.syncMotion(), { flush: "post" });
</script>

<template>
  <div class="st-carousel" role="group" :aria-roledescription="labels.carousel" :aria-label="props.label">
    <div class="st-carousel__stage" :data-stage="staged ? '3d' : '2d'">
      <div v-if="staged" class="st-carousel__background" aria-hidden="true"><slot name="background" /></div>
      <div class="st-carousel__track" ref="track" tabindex="0" role="group" :aria-label="props.label">
        <div v-for="(item, index) in props.items" :key="item.id" class="st-carousel__item" :data-carousel-id="item.id" role="group"
          :aria-roledescription="labels.item" :aria-label="name(index)"
          :aria-hidden="index !== active || undefined" :aria-disabled="isDisabled(index) || undefined">
          <img v-if="!staged && item.image" class="st-carousel__image" :src="item.image.src" :alt="item.image.alt" />
          <slot name="item" :item="item" :index="index">{{ item.content }}</slot>
          <p v-if="item.lockedReason">{{ item.lockedReason }}</p>
        </div>
      </div>
    </div>
    <slot name="details" />
    <div v-if="props.items.length > 1" class="st-carousel__controls">
      <button type="button" :aria-label="labels.previous" :disabled="!wraps && active <= 0"
        @click="controller?.previous()"><span aria-hidden="true">←</span></button>
      <div v-if="props.dots" class="st-carousel__dots">
        <button v-for="(item, index) in props.items" :key="item.id" type="button"
          :aria-label="name(index)" :aria-current="index === active ? 'true' : undefined"
          @click="controller?.go(index)" />
      </div>
      <span v-else aria-hidden="true">{{ active + 1 }} / {{ props.items.length }}</span>
      <button type="button" :aria-label="labels.next" :disabled="!wraps && active >= props.items.length - 1"
        @click="controller?.next()"><span aria-hidden="true">→</span></button>
    </div>
    <div class="st-carousel__announcement" aria-live="polite" aria-atomic="true">
      {{ props.items[active] ? name(active) : "" }}
    </div>
  </div>
</template>
