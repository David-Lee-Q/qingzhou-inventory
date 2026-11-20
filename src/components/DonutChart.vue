<script setup>
import { computed } from 'vue'
import { smartMoney } from '../lib/format'

const props = defineProps({
  items: { type: Array, default: () => [] },
  centerLabel: { type: String, default: '库存市值' },
  valueFormatter: { type: Function, default: smartMoney },
  colors: {
    type: Array,
    default: () => ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)', 'var(--chart-7)', 'var(--chart-8)']
  }
})

const radius = 68
const thickness = 22
const circumference = 2 * Math.PI * radius

const total = computed(() => props.items.reduce((sum, item) => sum + (Number(item.value) || 0), 0))

const segments = computed(() => {
  let offset = 0
  return props.items.map((item, index) => {
    const value = Number(item.value) || 0
    const ratio = total.value > 0 ? value / total.value : 0
    const length = ratio * circumference
    const segment = {
      ...item,
      color: item.color || props.colors[index % props.colors.length],
      ratio,
      dasharray: `${Math.max(length - 2.5, 0)} ${circumference - Math.max(length - 2.5, 0)}`,
      dashoffset: -offset
    }
    offset += length
    return segment
  })
})
</script>

<template>
  <div class="donut-wrap">
    <div class="donut-figure">
      <svg viewBox="0 0 200 200" class="donut-svg">
        <circle cx="100" cy="100" :r="radius" fill="none" stroke="var(--line)" :stroke-width="thickness" />
        <circle
          v-for="segment in segments"
          :key="segment.label"
          cx="100"
          cy="100"
          :r="radius"
          fill="none"
          :stroke="segment.color"
          :stroke-width="thickness"
          :stroke-dasharray="segment.dasharray"
          :stroke-dashoffset="segment.dashoffset"
          transform="rotate(-90 100 100)"
          stroke-linecap="butt"
        />
      </svg>
      <div class="donut-center">
        <span class="donut-value">{{ valueFormatter(total) }}</span>
        <span class="donut-label">{{ centerLabel }}</span>
      </div>
    </div>
    <div v-if="items.length" class="donut-legend">
      <div v-for="segment in segments" :key="segment.label" class="donut-legend-item">
        <span class="donut-dot" :style="{ background: segment.color }" />
        <span class="donut-name">{{ segment.label }}</span>
        <span class="donut-pct">{{ Math.round(segment.ratio * 100) }}%</span>
        <span class="donut-money">{{ valueFormatter(segment.value) }}</span>
      </div>
    </div>
    <p v-else class="donut-empty">暂无库存数据</p>
  </div>
</template>
