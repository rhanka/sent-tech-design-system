<script setup lang="ts">
import Icon from './Icon.vue';
import { ref, useAttrs, watch } from 'vue';
import { enterModal } from './modal-layer.js';
import { classNames } from './classNames.js';

export type ModalProps = {
  open?: boolean;
  dismissible?: boolean;
  zIndex?: number;
  title?: string;
  description?: string;
  class?: string;
  closeLabel?: string;
};

defineOptions({ name: 'Modal', inheritAttrs: false });
const props = withDefaults(defineProps<ModalProps>(), {
  open: false, dismissible: true, title: undefined, description: undefined, class: undefined, closeLabel: 'Close',
});
const emit = defineEmits<{ close: [] }>();

const attrs = useAttrs();
const sectionProps = () => ({
  class: classNames('st-modal', props.class),
  role: 'dialog',
  'aria-modal': 'true' as const,
  'aria-label': props.title || (attrs['aria-labelledby'] ? undefined : (attrs['aria-label'] as string | undefined) ?? 'Modal'),
  tabindex: -1,
});

const dialog = ref<HTMLElement>();
watch(dialog, (element, _, cleanup) => {
  if (element) cleanup(enterModal(element, () => { if (props.dismissible) emit('close'); }));
}, { flush: 'sync' });

function onBackdropClick(event: MouseEvent) {
  if (props.dismissible && event.target === event.currentTarget) emit('close');
}
defineSlots<{ "default"?: () => unknown; "footer"?: () => unknown }>();
</script>

<template>
  <div v-if="props.open" class="st-modal__backdrop" :style="{ zIndex: props.zIndex }" @click="onBackdropClick">
    <section ref="dialog" v-bind="{ ...$attrs, ...sectionProps() }">
      <div class="st-modal__header">
        <h2 v-if="props.title" class="st-modal__title">{{ props.title }}</h2>
        <button type="button" class="st-modal__close" :aria-label="props.closeLabel" @click="emit('close')">
          <Icon name="x" :size="18" />
        </button>
      </div>
      <p v-if="props.description" class="st-modal__description">{{ props.description }}</p>
      <div class="st-modal__body"><slot /></div>
      <div v-if="$slots.footer" class="st-modal__footer"><slot name="footer" /></div>
    </section>
  </div>
</template>
