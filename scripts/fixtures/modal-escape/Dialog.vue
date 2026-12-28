<script setup>
import { ref } from "vue";
import Modal from "../../../packages/components-vue/src/Modal.vue";
import Drawer from "../../../packages/components-vue/src/Drawer.vue";
import OverflowMenu from "../../../packages/components-vue/src/OverflowMenu.vue";
import MenuPopover from "../../../packages/components-vue/src/MenuPopover.vue";
import Popover from "../../../packages/components-vue/src/Popover.vue";
import IconButton from "../../../packages/components-vue/src/IconButton.vue";

const props = defineProps({ drawer: Boolean });
const open = ref(true);
const menu = ref(false);
const anchor = ref(null);
</script>

<template>
  <component :is="props.drawer ? Drawer : Modal" :open="open" title="Review" @close="open = false">
    <IconButton aria-label="Disabled" href="#wrong" disabled>X</IconButton>
    <IconButton aria-label="Enabled" href="#right" :disabled="false">Y</IconButton>
    <OverflowMenu :items="[{ value: 'edit', label: 'Edit' }]" />
    <button id="options" ref="anchor" @click="menu = true">Options</button>
    <MenuPopover v-model:open="menu" :trigger="anchor" label="Options">
      <button>Option</button>
    </MenuPopover>
    <Popover label="Details">
      <template #trigger><button id="details">Details</button></template>
      <template #content><button>Action</button></template>
    </Popover>
  </component>
</template>
