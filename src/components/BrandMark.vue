<script setup>
import { computed } from 'vue'
import { store } from '../store'
import { DEFAULT_LOGO } from '../lib/branding'

defineProps({
  size: { type: [Number, String], default: 44 }
})

const logoSrc = computed(() => store.settings.logo || DEFAULT_LOGO)
</script>

<template>
  <img
    :src="logoSrc"
    :width="size"
    :height="size"
    alt=""
    aria-hidden="true"
    draggable="false"
    class="brand-mark"
  />
</template>

<style scoped>
.brand-mark {
  display: block;
  flex: none;
  border-radius: 24%;
  object-fit: contain;
}
</style>
