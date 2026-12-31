<script setup lang="ts">
import Icon from './Icon.vue';
import { ref, useAttrs, watch } from 'vue';
import { enterModal } from './modal-layer.js';
import { classNames } from './classNames.js';

export type ModalProps = {
  open?: boolean;
  dismissible?: boolean;
  closeOnOutsideClick?: boolean;
  preventDismiss?: boolean;
  keepCloseFocusable?: boolean;
  lockScroll?: boolean;
  zIndex?: number;
  title?: string;
  description?: string;
  /** Set the alignment of the dialog text and footer actions. */
  alignment?: "start" | "center";
  class?: string;
  closeLabel?: string;
};

defineOptions({ name: 'Modal', inheritAttrs: false });
const props = withDefaults(defineProps<ModalProps>(), {
  open: false, dismissible: true, closeOnOutsideClick: false, preventDismiss: false, keepCloseFocusable: false, lockScroll: true, title: undefined, description: undefined, class: undefined, closeLabel: 'Close',
});
const emit = defineEmits<{ close: [] }>();

const attrs = useAttrs();
const sectionProps = () => ({
  class: classNames('st-modal', props.alignment && `st-modal--${props.alignment}`, props.class),
  role: 'dialog',
  'aria-modal': 'true' as const,
  'aria-label': props.title || (attrs['aria-labelledby'] ? undefined : (attrs['aria-label'] as string | undefined) ?? 'Modal'),
  tabindex: -1,
});

const dialog = ref<HTMLElement>();
let current: ReturnType<typeof enterModal> | undefined;
function requestClose() {
  if (!props.preventDismiss) current?.close(() => emit('close'));
}
watch(dialog, (element, _, cleanup) => {
  if (!element) return;
  current = enterModal(element, () => {
    if (!props.dismissible || props.preventDismiss) return false;
    requestClose();
    return true;
  }, props.lockScroll);
  cleanup(current.destroy);
}, { flush: 'sync' });
watch(() => props.lockScroll, value => { if (dialog.value) current?.setLockScroll(value); });

function onBackdropClick(event: MouseEvent) {
  if (props.dismissible && props.closeOnOutsideClick && event.target === event.currentTarget) requestClose();
}
defineSlots<{ "default"?: () => unknown; "footer"?: () => unknown }>();
</script>

<template>
  <div v-if="props.open" class="st-modal__backdrop" :style="{ zIndex: props.zIndex }" @click="onBackdropClick">
    <section ref="dialog" v-bind="{ ...$attrs, ...sectionProps() }">
      <div class="st-modal__header">
        <h2 v-if="props.title" class="st-modal__title">{{ props.title }}</h2>
        <button v-if="!props.preventDismiss || props.keepCloseFocusable" type="button" :aria-disabled="props.preventDismiss || undefined" class="st-modal__close" :aria-label="props.closeLabel" @click="requestClose">
          <Icon name="x" :size="18" />
        </button>
      </div>
      <p v-if="props.description" class="st-modal__description">{{ props.description }}</p>
      <div class="st-modal__body"><slot /></div>
      <div v-if="$slots.footer" class="st-modal__footer"><slot name="footer" /></div>
    </section>
  </div>
</template>
