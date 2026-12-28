<script setup lang="ts">
import IconButton from './IconButton.vue';
import { ref, useId } from 'vue';
import { scalarContent } from './slotContent.js';
import { classNames } from './classNames.js';

export interface NavRailItem {
  id: string;

  /** @slot item-label */
  label?: string | number;
  href?: string;
  active?: boolean;
  disabled?: boolean;

  /** @slot item-badge */
  badge?: string | number;

  /** @slot item-icon */
  icon?: string | number;
  indicator?: string | number;
  description?: string;
}

export type NavRailProps = {
  items?: NavRailItem[];
  iconOnly?: boolean;
  label?: string;
  activeItemId?: string;
  class?: string;
};

defineOptions({ name: 'NavRail', inheritAttrs: false });
const props = withDefaults(defineProps<NavRailProps>(), {
  items: () => [], label: 'Primary navigation', activeItemId: undefined, class: undefined,
});
const emit = defineEmits<{ itemSelect: [id: string, event?: MouseEvent] }>();

function isActive(item: NavRailItem) {
  return item.active === true || item.id === props.activeItemId;
}
function onItemClick(item: NavRailItem) {
  if (!item.disabled) emit('itemSelect', item.id);
}
const uid = useId();
const rail = ref<HTMLElement>();
defineExpose({
  focusItem(id: string) {
    const index = props.items.findIndex(item => item.id === id);
    rail.value?.querySelectorAll<HTMLElement>('.st-navRail__item')[index]?.focus();
  },
});
defineSlots<{'item-indicator'?: (scope: {item: NavRailItem}) => unknown; 'item-icon'?: (scope: {item: NavRailItem}) => unknown; 'item-badge'?: (scope: {item: NavRailItem}) => unknown;
default?: () => unknown; footer?: () => unknown;
  'item-label'?: (scope: { item: NavRailItem }) => unknown;
}>();
</script>

<template>
  <nav ref="rail" v-bind="{ ...($attrs), class: (classNames('st-navRail', props.iconOnly && 'st-navRail--icons', props.class)) }"  :aria-label="props.label">
    <div class="st-navRail__items">
      <template v-for="item in props.items" :key="item.id">
        <IconButton v-if="props.iconOnly" class="st-navRail__item" size="sm" variant="ghost"
          :href="item.disabled ? undefined : item.href" :disabled="item.disabled"
          :title="String(item.label ?? item.id)" :aria-label="String(item.label ?? item.id)"
          :aria-current="isActive(item) ? 'page' : undefined"
          :aria-describedby="item.description ? `${uid}-state-${item.id}` : undefined"
          @click="(event: MouseEvent) => !item.disabled && emit('itemSelect', item.id, event)"
        >
          <span v-if="$slots['item-icon'] || item.icon" class="st-navRail__icon"><slot name="item-icon" :item="item">{{ scalarContent(item.icon) }}</slot></span>
          <span v-if="item.indicator != null || $slots['item-indicator']" class="st-navRail__indicator" aria-hidden="true"><slot name="item-indicator" :item="item">{{ scalarContent(item.indicator) }}</slot></span>
          <span v-if="item.description" hidden :id="`${uid}-state-${item.id}`">{{ item.description }}</span>
          <span v-if="$slots['item-badge'] || item.badge != null" class="st-navRail__badge"><slot name="item-badge" :item="item">{{ scalarContent(item.badge) }}</slot></span>
        </IconButton>
        <a
          v-else-if="item.href && !item.disabled"
          :href="item.href"
          :class="classNames('st-navRail__item', isActive(item) && 'st-navRail__item--active')"
          :aria-current="isActive(item) ? 'page' : undefined"
          :title="String(item.label ?? item.id)"
          :aria-describedby="item.description ? `${uid}-state-${item.id}` : undefined"
          @click="onItemClick(item)"
        >
          <span v-if="$slots['item-icon'] || item.icon" class="st-navRail__icon"><slot name="item-icon" :item="item">{{ scalarContent(item.icon) }}</slot></span>
          <span v-if="item.indicator != null || $slots['item-indicator']" class="st-navRail__indicator" aria-hidden="true"><slot name="item-indicator" :item="item">{{ scalarContent(item.indicator) }}</slot></span>
          <span v-if="item.description" hidden :id="`${uid}-state-${item.id}`">{{ item.description }}</span>
          <span class="st-navRail__label"><slot v-if="$slots['item-label']" name="item-label" :item="item" /><template v-else>{{ scalarContent(item.label) }}</template></span>
          <span v-if="$slots['item-badge'] || item.badge != null" class="st-navRail__badge"><slot name="item-badge" :item="item">{{ scalarContent(item.badge) }}</slot></span>
        </a>
        <button
          v-else
          type="button"
          :class="classNames('st-navRail__item', isActive(item) && 'st-navRail__item--active')"
          :aria-current="isActive(item) ? 'page' : undefined"
          :disabled="item.disabled"
          :title="String(item.label ?? item.id)"
          :aria-describedby="item.description ? `${uid}-state-${item.id}` : undefined"
          @click="onItemClick(item)"
        >
          <span v-if="$slots['item-icon'] || item.icon" class="st-navRail__icon"><slot name="item-icon" :item="item">{{ scalarContent(item.icon) }}</slot></span>
          <span v-if="item.indicator != null || $slots['item-indicator']" class="st-navRail__indicator" aria-hidden="true"><slot name="item-indicator" :item="item">{{ scalarContent(item.indicator) }}</slot></span>
          <span v-if="item.description" hidden :id="`${uid}-state-${item.id}`">{{ item.description }}</span>
          <span class="st-navRail__label"><slot v-if="$slots['item-label']" name="item-label" :item="item" /><template v-else>{{ scalarContent(item.label) }}</template></span>
          <span v-if="$slots['item-badge'] || item.badge != null" class="st-navRail__badge"><slot name="item-badge" :item="item">{{ scalarContent(item.badge) }}</slot></span>
        </button>
      </template>
      <slot />
    </div>
    <footer v-if="$slots.footer" class="st-navRail__footer"><slot name="footer" /></footer>
  </nav>
</template>
