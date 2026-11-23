<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { fmtShortDay, money, qty } from '../lib/format'

const props = defineProps({
  data: { type: Array, default: () => [] },
  series: {
    type: Array,
    default: () => [
      { key: 'outQty', label: '出库', color: 'var(--chart-2)' },
      { key: 'inQty', label: '入库', color: 'var(--chart-1)' }
    ]
  },
  unit: { type: String, default: '件' },
  height: { type: Number, default: 250 },
  showLegend: { type: Boolean, default: true }
})

const uid = Math.random().toString(36).slice(2, 8)
const hoverIndex = ref(-1)
const wrapRef = ref(null)
const width = ref(760)
const padding = { l: 46, r: 16, t: 18, b: 30 }
let observer = null

onMounted(() => {
  if (!wrapRef.value) return
  width.value = Math.max(300, wrapRef.value.clientWidth)
  observer = new ResizeObserver((entries) => {
    const w = entries[0]?.contentRect?.width
    if (w) width.value = Math.max(300, w)
  })
  observer.observe(wrapRef.value)
})

onBeforeUnmount(() => observer?.disconnect())

const chartHeight = computed(() => props.height)
const plotW = computed(() => width.value - padding.l - padding.r)
const plotH = computed(() => chartHeight.value - padding.t - padding.b)

const maxValue = computed(() => {
  let max = 0
  for (const row of props.data) {
    for (const s of props.series) max = Math.max(max, Number(row[s.key]) || 0)
  }
  if (max <= 0) return 10
  const magnitude = Math.pow(10, Math.floor(Math.log10(max)))
  const normalized = max / magnitude
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10
  return step * magnitude
})

const ticks = computed(() => {
  const count = 4
  return Array.from({ length: count + 1 }, (_, i) => {
    const value = (maxValue.value / count) * i
    return { value, y: padding.t + plotH.value - (value / maxValue.value) * plotH.value }
  })
})

const xAt = (index) => {
  const n = props.data.length
  if (n <= 1) return padding.l + plotW.value / 2
  return padding.l + (index / (n - 1)) * plotW.value
}

const yAt = (value) => padding.t + plotH.value - ((Number(value) || 0) / maxValue.value) * plotH.value

const pointsFor = (key) => props.data.map((row, i) => ({ x: xAt(i), y: yAt(row[key]), value: Number(row[key]) || 0 }))

function smoothPath(points) {
  if (!points.length) return ''
  if (points.length === 1) return `M${points[0].x},${points[0].y}`
  let d = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] || p2
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = p1.y + (p2.y - p0.y) / 6
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = p2.y - (p3.y - p1.y) / 6
    d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`
  }
  return d
}

const seriesData = computed(() =>
  props.series.map((s) => {
    const points = pointsFor(s.key)
    const line = smoothPath(points)
    const area = points.length
      ? `${line} L${points[points.length - 1].x.toFixed(1)},${padding.t + plotH.value} L${points[0].x.toFixed(1)},${padding.t + plotH.value} Z`
      : ''
    return { ...s, points, line, area }
  })
)

const xLabels = computed(() => {
  const n = props.data.length
  if (!n) return []
  const step = Math.max(1, Math.ceil(n / Math.max(4, Math.floor(width.value / 90))))
  return props.data
    .map((row, i) => ({ ...row, i }))
    .filter((row) => row.i % step === 0 || row.i === n - 1)
    .map((row) => ({ x: xAt(row.i), label: fmtShortDay(row.day) }))
})

const hoverRow = computed(() => (hoverIndex.value >= 0 ? props.data[hoverIndex.value] : null))
const tooltipStyle = computed(() => {
  if (hoverIndex.value < 0) return {}
  const n = props.data.length
  const ratio = n <= 1 ? 0.5 : hoverIndex.value / (n - 1)
  const px = padding.l + ratio * plotW.value
  const clamped = Math.min(Math.max(px, 78), Math.max(78, width.value - 78))
  return {
    left: `${(clamped / width.value) * 100}%`,
    top: `${padding.t + 6}px`
  }
})

function onMove(event) {
  const rect = wrapRef.value?.getBoundingClientRect()
  if (!rect) return
  const x = event.clientX - rect.left
  const ratio = (x - padding.l) / plotW.value
  const n = props.data.length
  if (!n) return
  hoverIndex.value = Math.min(n - 1, Math.max(0, Math.round(ratio * (n - 1))))
}

function formatValue(value) {
  if (props.unit === '元') return money(value)
  return `${qty(value)} ${props.unit}`
}
</script>

<template>
  <div
    class="trend-chart"
    ref="wrapRef"
    :style="{ height: `${height}px` }"
    @mousemove="onMove"
    @mouseleave="hoverIndex = -1"
  >
    <div v-if="showLegend" class="chart-legend">
      <span v-for="s in series" :key="s.key" class="legend-item">
        <i :style="{ background: s.color }" />{{ s.label }}
      </span>
    </div>
    <svg :width="width" :height="chartHeight" :viewBox="`0 0 ${width} ${chartHeight}`" class="chart-svg">
      <defs>
        <linearGradient v-for="s in series" :key="s.key" :id="`grad-${uid}-${s.key}`" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="s.color" stop-opacity="0.16" />
          <stop offset="100%" :stop-color="s.color" stop-opacity="0" />
        </linearGradient>
      </defs>
      <g>
        <line
          v-for="tick in ticks"
          :key="`g-${tick.y}`"
          :x1="padding.l"
          :x2="width - padding.r"
          :y1="tick.y"
          :y2="tick.y"
          class="grid-line"
        />
        <text
          v-for="tick in ticks"
          :key="`t-${tick.y}`"
          :x="padding.l - 10"
          :y="tick.y + 3.5"
          text-anchor="end"
          class="axis-text"
        >
          {{ unit === '元' ? (tick.value >= 10000 ? (tick.value / 10000).toFixed(1) + '万' : Math.round(tick.value)) : Math.round(tick.value) }}
        </text>
      </g>
      <g v-for="s in seriesData" :key="`area-${s.key}`">
        <path :d="s.area" :fill="`url(#grad-${uid}-${s.key})`" />
      </g>
      <g v-for="s in seriesData" :key="`line-${s.key}`">
        <path :d="s.line" fill="none" :stroke="s.color" stroke-width="2.6" stroke-linecap="round" />
      </g>
      <g v-if="hoverIndex >= 0">
        <line
          :x1="xAt(hoverIndex)"
          :x2="xAt(hoverIndex)"
          :y1="padding.t"
          :y2="padding.t + plotH"
          class="hover-line"
        />
        <circle
          v-for="s in seriesData"
          :key="`dot-${s.key}`"
          :cx="xAt(hoverIndex)"
          :cy="s.points[hoverIndex]?.y"
          r="4.2"
          fill="var(--surface)"
          :stroke="s.color"
          stroke-width="2.4"
        />
      </g>
      <g>
        <text
          v-for="label in xLabels"
          :key="label.x"
          :x="label.x"
          :y="chartHeight - 8"
          text-anchor="middle"
          class="axis-text"
        >
          {{ label.label }}
        </text>
      </g>
    </svg>
    <div v-if="hoverRow" class="chart-tooltip" :style="tooltipStyle">
      <p class="tip-day">{{ hoverRow.day }}</p>
      <p v-for="s in series" :key="s.key" class="tip-row">
        <i :style="{ background: s.color }" />
        <span>{{ s.label }}</span>
        <strong>{{ formatValue(hoverRow[s.key]) }}</strong>
      </p>
    </div>
  </div>
</template>
