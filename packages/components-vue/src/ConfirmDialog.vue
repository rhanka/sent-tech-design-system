<script setup lang="ts">
import { computed } from 'vue';

import Button from './Button.vue';
import Icon from './Icon.vue';
import Modal from './Modal.vue';
import { confirmDialogCopy } from './confirm-dialog-copy.js';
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
const pending = computed(() => props.busy && !props.error);
const danger = computed(() => props.tone === 'danger');
</script>

<template>
  <Modal :open="props.open" :title="props.title" class="st-confirm-dialog" :close-label="copy.close"
    close-on-outside-click :prevent-dismiss="pending" @close="emit('cancel')">
    <div class="st-confirm-dialog__content">
      <div v-if="props.icon" class="st-confirm-dialog__icon" aria-hidden="true"><Icon :name="props.icon" :size="32" /></div>
      <h2 class="st-confirm-dialog__title">{{ props.title }}</h2>
      <div class="st-confirm-dialog__message"><slot /></div>
      <div class="st-confirm-dialog__status" role="status">{{ pending ? copy.busy : '' }}</div>
      <div class="st-confirm-dialog__error" role="alert">{{ props.error }}</div>
      <div class="st-confirm-dialog__actions">
        <Button :variant="danger ? 'danger' : 'primary'" :disabled="pending" @click="emit('confirm')"
          :data-st-modal-initial-focus="!danger ? '' : undefined">{{ copy.confirm }}</Button>
        <Button variant="secondary" :disabled="pending" @click="emit('cancel')"
          :data-st-modal-initial-focus="danger ? '' : undefined">{{ copy.cancel }}</Button>
      </div>
    </div>
  </Modal>
</template>
