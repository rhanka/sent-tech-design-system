<script setup>
import { ref } from "vue";

const html = ref("<span>hi</span>");
</script>

<template>
  <div v-html="html"></div>
</template>
