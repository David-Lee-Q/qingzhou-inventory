<script setup>
import AppIcon from './AppIcon.vue'

defineProps({
  icon: { type: String, default: 'boxOpen' },
  title: { type: String, default: '暂无数据' },
  desc: { type: String, default: '' },
  compact: { type: Boolean, default: false }
})
</script>

<template>
  <div class="empty-state" :class="{ compact }">
    <span class="empty-icon"><AppIcon :name="icon" :size="compact ? 24 : 30" /></span>
    <p class="empty-title">{{ title }}</p>
    <p v-if="desc" class="empty-desc">{{ desc }}</p>
    <slot />
  </div>
</template>
