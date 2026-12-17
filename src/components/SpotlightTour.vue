<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({
  storageKey: { type: String, required: true },
  steps: { type: Array, default: () => [] },
  restartToken: { type: Number, default: 0 }
})

const active = ref(false)
const stepIndex = ref(0)
const rect = ref(null)
const settling = ref(false)
const tipH = ref(170)
const tipEl = ref(null)
const viewport = ref({ width: 0, height: 0 })
const marked = ref(false)
let timers = []

function later(fn, ms) {
  const id = setTimeout(() => {
    timers = timers.filter((item) => item !== id)
    fn()
  }, ms)
  timers.push(id)
  return id
}

function getStored(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function markSeen(key) {
  try {
    localStorage.setItem(key, '1')
  } catch {
    /* 隐私模式下静默降级 */
  }
}

function isVisible(el) {
  const r = el.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) return false
  const style = getComputedStyle(el)
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0'
}

function findVisibleTarget(selector) {
  if (!selector) return null
  for (const el of document.querySelectorAll(selector)) {
    if (isVisible(el)) return el
  }
  return null
}

function measure(index) {
  const el = findVisibleTarget(props.steps[index]?.target || '')
  if (!el) return false
  const r = el.getBoundingClientRect()
  rect.value = { top: r.top, left: r.left, width: r.width, height: r.height }
  return true
}

function finish() {
  if (!marked.value) {
    marked.value = true
    markSeen(props.storageKey)
  }
  active.value = false
  rect.value = null
  settling.value = false
}

function advance(nextIndex) {
  if (!props.steps.length) return
  if (nextIndex >= props.steps.length) {
    finish()
    return
  }
  if (!measure(nextIndex)) {
    stepIndex.value = nextIndex
    later(() => advance(nextIndex + 1), 120)
    return
  }
  stepIndex.value = nextIndex
  findVisibleTarget(props.steps[nextIndex].target)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  settling.value = true
  later(() => {
    measure(nextIndex)
    settling.value = false
  }, 420)
}

function start() {
  if (!props.steps.length) return
  marked.value = false
  active.value = true
  advance(0)
}

const step = computed(() => props.steps[stepIndex.value] || null)
const isLast = computed(() => stepIndex.value === props.steps.length - 1)

const layout = computed(() => {
  if (!rect.value) return { top: 0, left: 0, width: 340 }
  const pad = 6
  const gap = 10
  const margin = 12
  const vw = viewport.value.width || 360
  const vh = viewport.value.height || 640
  const width = Math.min(340, vw - margin * 2)
  const height = tipH.value
  const target = {
    top: rect.value.top - pad,
    left: rect.value.left - pad,
    right: rect.value.left + rect.value.width + pad,
    bottom: rect.value.top + rect.value.height + pad
  }
  const clampX = (x) => Math.min(Math.max(margin, x), Math.max(margin, vw - width - margin))
  const clampY = (y) => Math.min(Math.max(margin, y), Math.max(margin, vh - height - margin))
  const centerX = rect.value.left + rect.value.width / 2
  const centerY = rect.value.top + rect.value.height / 2
  const candidates = [
    { top: target.bottom + gap, left: clampX(centerX - width / 2) },
    { top: target.top - gap - height, left: clampX(centerX - width / 2) },
    { top: clampY(centerY - height / 2), left: clampX(target.right + gap) },
    { top: clampY(centerY - height / 2), left: clampX(target.left - gap - width) }
  ]
  const fits = (pos) =>
    pos.top >= margin && pos.left >= margin && pos.top + height <= vh - margin && pos.left + width <= vw - margin
  const overlaps = (pos) =>
    pos.left < target.right && pos.left + width > target.left && pos.top < target.bottom && pos.top + height > target.top
  const found = candidates.find((pos) => fits(pos) && !overlaps(pos)) || {
    top: clampY(target.bottom + gap),
    left: clampX(centerX - width / 2)
  }
  return { ...found, width }
})

function onViewportMove() {
  viewport.value = { width: window.innerWidth, height: window.innerHeight }
  if (active.value) measure(stepIndex.value)
}

watch(
  () => props.restartToken,
  () => {
    active.value = false
    rect.value = null
    settling.value = false
    later(start, 120)
  }
)

watch(
  [active, stepIndex, tipH],
  async () => {
    await nextTick()
    const height = tipEl.value?.offsetHeight || 0
    if (height > 0 && Math.abs(height - tipH.value) > 4) tipH.value = height
  },
  { flush: 'post' }
)

onMounted(() => {
  viewport.value = { width: window.innerWidth, height: window.innerHeight }
  window.addEventListener('scroll', onViewportMove, true)
  window.addEventListener('resize', onViewportMove)

  if (getStored(props.storageKey) === '1') return
  let retry = 0
  const tryStart = () => {
    if (active.value) return
    if (props.steps.some((item) => findVisibleTarget(item.target))) {
      start()
      return
    }
    if (retry++ < 10) later(tryStart, 400)
  }
  later(tryStart, 500)
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onViewportMove, true)
  window.removeEventListener('resize', onViewportMove)
  timers.forEach((id) => clearTimeout(id))
  timers = []
})
</script>

<template>
  <div
    v-if="active && rect && step"
    class="tour-root"
    role="dialog"
    aria-modal="true"
    aria-label="功能使用指引"
    @click="advance(stepIndex + 1)"
  >
    <div
      class="tour-spotlight"
      :style="{
        top: `${rect.top - 6}px`,
        left: `${rect.left - 6}px`,
        width: `${rect.width + 12}px`,
        height: `${rect.height + 12}px`
      }"
    />
    <div
      ref="tipEl"
      class="tour-tooltip"
      :class="{ 'tour-tooltip-dim': settling }"
      :style="{ top: `${layout.top}px`, left: `${layout.left}px`, width: `${layout.width}px` }"
      @click.stop
    >
      <div class="tour-counter">{{ stepIndex + 1 }} / {{ steps.length }}</div>
      <p class="tour-title">{{ step.title }}</p>
      <p class="tour-desc">{{ step.description }}</p>
      <div class="tour-actions">
        <button type="button" class="tour-btn tour-btn-ghost" @click="finish">跳过指引</button>
        <button type="button" class="tour-btn tour-btn-primary" @click="advance(stepIndex + 1)">
          {{ isLast ? '开始使用' : '下一步' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style>
.tour-root {
  --tour-bg: var(--surface, #fff);
  --tour-fg: var(--ink, #1b2b25);
  --tour-border: var(--line, #e7efeb);
  --tour-muted: var(--muted, #7c8f87);
  --tour-muted-bg: var(--surface-2, #f8fbfa);
  --tour-accent: var(--primary-600, #3aab85);
  --tour-accent-fg: #fff;
  position: fixed;
  inset: 0;
  z-index: 10000;
}

.tour-spotlight {
  position: absolute;
  border-radius: 12px;
  border: 2px solid var(--tour-accent);
  box-shadow:
    0 0 0 100vmax rgba(0, 0, 0, 0.68),
    0 0 24px 4px color-mix(in srgb, var(--tour-accent) 25%, transparent);
  pointer-events: none;
  transition: top 0.3s ease, left 0.3s ease, width 0.3s ease, height 0.3s ease;
}

.tour-spotlight::after {
  content: '';
  position: absolute;
  inset: -2px;
  border-radius: inherit;
  animation: tour-pulse 2s ease-out infinite;
}

@keyframes tour-pulse {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--tour-accent) 40%, transparent); }
  70% { box-shadow: 0 0 0 12px color-mix(in srgb, var(--tour-accent) 0%, transparent); }
  100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--tour-accent) 0%, transparent); }
}

.tour-tooltip {
  position: absolute;
  background: var(--tour-bg);
  color: var(--tour-fg);
  border: 1px solid var(--tour-border);
  border-radius: 14px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45);
  padding: 14px 16px 16px;
  transition: opacity 0.2s ease;
  animation: tour-in 0.25s ease;
}

.tour-tooltip-dim {
  opacity: 0.5;
}

@keyframes tour-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

.tour-counter {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  color: var(--tour-accent);
  background: color-mix(in srgb, var(--tour-accent) 12%, transparent);
  border-radius: 999px;
  padding: 2px 8px;
  margin-bottom: 8px;
}

.tour-title {
  margin: 0 0 6px;
  font-size: 14.5px;
  font-weight: 700;
  color: var(--tour-fg);
}

.tour-desc {
  margin: 0 0 14px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--tour-muted);
}

.tour-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.tour-btn {
  border-radius: 9px;
  padding: 6px 12px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
  transition: opacity 0.15s ease, background 0.15s ease;
  font-family: inherit;
}

.tour-btn-ghost {
  background: transparent;
  color: var(--tour-muted);
  border-color: var(--tour-border);
}

.tour-btn-ghost:hover {
  background: var(--tour-muted-bg);
}

.tour-btn-primary {
  background: var(--tour-accent);
  color: var(--tour-accent-fg);
}

.tour-btn-primary:hover {
  opacity: 0.9;
}

@media (prefers-reduced-motion: reduce) {
  .tour-spotlight,
  .tour-tooltip {
    transition: none;
    animation: none;
  }
  .tour-spotlight::after {
    animation: none;
  }
}
</style>
