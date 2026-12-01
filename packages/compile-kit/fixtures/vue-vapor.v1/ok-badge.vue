<script setup>
import { ref } from "vue";
import { Badge } from "@sentropic/design-system-vue/vapor";

const count = ref(0);
</script>

<template>
  <div><span>Badge</span><Badge tone="info">{{ count }}</Badge></div>
</template>
