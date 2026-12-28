<script setup lang="ts">
import { ref, useAttrs, watch } from 'vue';
import { listenDrawerEscape } from './modal-layer.js';
import Icon from './Icon.vue';
import { classNames } from './classNames.js';

export type DrawerPlacement = 'left' | 'right' | 'bottom';

export type DrawerProps = {
  open?: boolean;
  title?: string;
  description?: string;
  placement?: DrawerPlacement;
  /**
   * Bound the drawer inside a positioned parent (for example a 520 px chat
   * dock with `position: relative` and no transform nor contain). The
   * backdrop switches from `position: fixed` to `position: absolute` so both
   * layers stay within that parent. Default `false` keeps the
   * viewport-fixed behaviour (REQ-R7-28).
   */
  contained?: boolean;
  fullBleed?: boolean;
  siteBar?: boolean;
  class?: string;
  closeLabel?: string;
};

defineOptions({ name: 'Drawer', inheritAttrs: false });
const props = withDefaults(defineProps<DrawerProps>(), {
  open: false,
  title: undefined,
  description: undefined,
  placement: 'right',
  contained: false,
  class: undefined,
  closeLabel: 'Close',
});
const emit = defineEmits<{ close: [] }>();
defineSlots<{
  default?: () => unknown;
  footer?: () => unknown;
}>();

const attrs = useAttrs();
const asideProps = () => {
  const { style: rawStyle, ...rest } = attrs;
  return {
    ...rest,
    ...(rawStyle !== undefined ? { style: rawStyle } : {}),
    class: classNames('st-drawer', `st-drawer--${props.placement}`, props.fullBleed && 'st-drawer--fullBleed', props.class),
    role: 'dialog',
    'aria-modal': true,
    'aria-label': props.title || (attrs['aria-labelledby'] ? undefined : (attrs['aria-label'] as string | undefined) ?? 'Drawer'),
    tabindex: -1,
  };
};

const panel = ref<HTMLElement>();
watch(panel, (element, _, cleanup) => {
  if (!element) return;
  const doc = element.ownerDocument;
  const opener = doc.activeElement;
  const previousOverflow = doc.body.style.overflow;
  doc.body.style.overflow = 'hidden';
  const focusStart = () => (element.querySelector<HTMLElement>('.st-drawer__close') ?? element).focus();
  focusStart();
  const stopEscape = listenDrawerEscape(element, () => emit('close'));
  function onKeyDown(event: KeyboardEvent) {
    if (event.defaultPrevented || !panel.value) return;
    if (event.key === 'Tab') {
      const stops = Array.from(panel.value.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'))
        .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[hidden], [inert]'));
      const edge = event.shiftKey ? stops[0] : stops.at(-1);
      if (!stops.length || doc.activeElement === edge || !panel.value.contains(doc.activeElement) || doc.activeElement === panel.value) {
        event.preventDefault();
        const target = event.shiftKey ? stops.at(-1) : stops[0];
        (target ?? panel.value).focus();
      }
    }
  }
  doc.addEventListener('keydown', onKeyDown);
  cleanup(() => {
    stopEscape();
    doc.removeEventListener('keydown', onKeyDown);
    doc.body.style.overflow = previousOverflow;
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  });
}, { flush: 'sync' });

const onBackdropClick = (event: MouseEvent) => {
  if (event.target === event.currentTarget) emit('close');
};
const onCloseClick = () => emit('close');
</script>

<template>
  <div v-if="props.open" :class="classNames('st-drawer__backdrop', props.contained && 'st-drawer__backdrop--contained')" data-testid="st-drawer-backdrop" role="presentation" @click="onBackdropClick">
    <aside ref="panel" v-bind="asideProps()">
      <div v-if="!props.fullBleed" class="st-drawer__header">
        <h2 v-if="props.title" class="st-drawer__title">{{ props.title }}</h2>
        <button type="button" class="st-drawer__close" :aria-label="props.closeLabel" @click="onCloseClick"><Icon v-if="props.siteBar" name="x" :size="18" /><span v-else aria-hidden="true">x</span></button>
      </div>
      <p v-if="!props.fullBleed && props.description" class="st-drawer__description">{{ props.description }}</p>
      <div class="st-drawer__body"><slot /></div>
      <div v-if="$slots.footer" class="st-drawer__footer"><slot name="footer" /></div>
    </aside>
  </div>
</template>
