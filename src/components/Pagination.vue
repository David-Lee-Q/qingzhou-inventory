<script setup>
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  page: { type: Number, default: 1 },
  total: { type: Number, default: 0 },
  size: { type: Number, default: 20 }
})
const emit = defineEmits(['update:page'])

const pages = computed(() => Math.max(1, Math.ceil(props.total / props.size)))
const from = computed(() => (props.total === 0 ? 0 : (props.page - 1) * props.size + 1))
const to = computed(() => Math.min(props.total, props.page * props.size))

function go(page) {
  const next = Math.min(pages.value, Math.max(1, page))
  if (next !== props.page) emit('update:page', next)
}
</script>

<template>
  <div v-if="total > 0" class="pagination">
    <span class="page-info">共 {{ total }} 条 · {{ from }}-{{ to }}</span>
    <div class="page-actions">
      <button class="icon-btn" :disabled="page <= 1" aria-label="上一页" @click="go(page - 1)">
        <AppIcon name="chevron-left" :size="17" />
      </button>
      <span class="page-current">{{ page }} / {{ pages }}</span>
      <button class="icon-btn" :disabled="page >= pages" aria-label="下一页" @click="go(page + 1)">
        <AppIcon name="chevron-right" :size="17" />
      </button>
    </div>
  </div>
</template>
