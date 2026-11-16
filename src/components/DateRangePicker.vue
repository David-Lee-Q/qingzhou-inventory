<script setup>
import { computed } from 'vue'
import { dayKey, daysAgoKey } from '../lib/format'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  modelValue: { type: Object, required: true },
  compact: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])

const presets = [
  { key: 'today', label: '今天', from: () => dayKey(), to: () => dayKey() },
  { key: '7d', label: '近 7 天', from: () => daysAgoKey(6), to: () => dayKey() },
  { key: '30d', label: '近 30 天', from: () => daysAgoKey(29), to: () => dayKey() },
  {
    key: 'month',
    label: '本月',
    from: () => {
      const d = new Date(Date.now() + 8 * 3600000)
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`
    },
    to: () => dayKey()
  }
]

const activeKey = computed(() => {
  const match = presets.find((p) => p.from() === props.modelValue.from && p.to() === props.modelValue.to)
  return match ? match.key : 'custom'
})

function applyPreset(preset) {
  emit('update:modelValue', { from: preset.from(), to: preset.to() })
}

function update(key, value) {
  if (!value) return
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}
</script>

<template>
  <div class="range-picker" :class="{ compact }">
    <div class="range-presets">
      <button
        v-for="preset in presets"
        :key="preset.key"
        type="button"
        class="range-chip"
        :class="{ active: activeKey === preset.key }"
        @click="applyPreset(preset)"
      >
        {{ preset.label }}
      </button>
    </div>
    <div class="range-custom">
      <span class="range-input">
        <AppIcon name="calendar" :size="15" />
        <input type="date" :value="modelValue.from" aria-label="开始日期" @change="update('from', $event.target.value)" />
      </span>
      <span class="range-sep">至</span>
      <span class="range-input">
        <AppIcon name="calendar" :size="15" />
        <input type="date" :value="modelValue.to" aria-label="结束日期" @change="update('to', $event.target.value)" />
      </span>
    </div>
  </div>
</template>
