<script setup>
defineProps({
  size: { type: [Number, String], default: 44 }
})
</script>

<template>
  <img
    :src="'/icons/icon-v4.svg'"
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
