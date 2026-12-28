<script setup>
import { ref } from "vue";
import AppHeader from "../../../packages/components-vue/src/AppHeader.vue";
import IdentityMenu from "../../../packages/components-vue/src/IdentityMenu.vue";
import IconButton from "../../../packages/components-vue/src/IconButton.vue";
import Drawer from "../../../packages/components-vue/src/Drawer.vue";

const user = { displayName: "Sam" };
const menuOpen = ref(false);
const open = ref(false);
</script>

<template>
  <AppHeader compact :menu-open="menuOpen" @menu-toggle="menuOpen = !menuOpen">
    <template #nav>Desktop nav</template>
    <template #actions>Desktop actions</template>
    <template #drawer>Pages</template>
  </AppHeader>
  <IdentityMenu :user="user" is-authenticated variant="accordion" />
  <IdentityMenu :user="user" is-authenticated variant="accordion" site-bar />
  <IconButton href="#file" aria-label="Save" id="save" target="_blank" rel="noreferrer" download="file.txt">Y</IconButton>
  <button id="open" @click="open = true">Tools</button>
  <Drawer :open="open" title="Tools" />
</template>
