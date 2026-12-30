<script setup lang="ts">
import { computed, useTemplateRef, watchEffect } from 'vue';

import Button from './Button.vue';
import Icon from './Icon.vue';
import Modal from './Modal.vue';
import { confirmDialogCopy } from './confirm-dialog-copy.js';
import { createConfirmDialogState } from './confirm-dialog-state.js';
import type { IconName } from './icon-data.js';

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  icon?: IconName;
  tone?: 'default' | 'danger';
  busy?: boolean;
  error?: string;
  locale?: string;
};

/** @attrs none The confirmation surface accepts only the documented dialog inputs. */
defineOptions({ name: 'ConfirmDialog', inheritAttrs: false });
const props = defineProps<ConfirmDialogProps>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();
defineSlots<{ default: () => unknown }>();

const copy = computed(() => confirmDialogCopy(props.locale));
const danger = computed(() => props.tone === 'danger');
const dialogState = createConfirmDialogState();
const content = useTemplateRef<HTMLDivElement>('content');
watchEffect(() => dialogState.update(props.open, props.busy ?? false, content.value), { flush: 'post' });

function requestConfirm(event: MouseEvent) {
  if (!props.busy) dialogState.confirm(event.detail, () => emit('confirm'));
}

function onConfirmKeyDown(event: KeyboardEvent) {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
}

function requestCancel() {
  if (!props.busy) emit('cancel');
}
</script>

<template>
  <Modal :open="props.open" :title="props.title.trim() || 'Modal'" class="st-confirm-dialog" :close-label="copy.close"
    close-on-outside-click lock-scroll :prevent-dismiss="props.busy" keep-close-focusable @close="emit('cancel')">
    <div ref="content" class="st-confirm-dialog__content">
      <div v-if="props.icon" class="st-confirm-dialog__icon" aria-hidden="true"><Icon :name="props.icon" :size="32" /></div>
      <div class="st-confirm-dialog__title" aria-hidden="true">{{ props.title }}</div>
      <div class="st-confirm-dialog__message"><slot /></div>
      <div class="st-confirm-dialog__status" role="status">{{ props.busy ? copy.busy : '' }}</div>
      <div class="st-confirm-dialog__error" role="alert">{{ props.error }}</div>
      <div class="st-confirm-dialog__actions">
        <Button :variant="danger ? 'danger' : 'primary'" :aria-disabled="props.busy || undefined" @keydown="onConfirmKeyDown" @click="requestConfirm"
          :data-st-modal-initial-focus="!danger ? '' : undefined">{{ copy.confirm }}</Button>
        <Button variant="secondary" :aria-disabled="props.busy || undefined" @click="requestCancel"
          :data-st-modal-initial-focus="danger ? '' : undefined">{{ copy.cancel }}</Button>
      </div>
    </div>
  </Modal>
</template>
