<script setup>
import { watch } from 'vue'
import { useSpeech } from '../lib/useSpeech'
import { toast } from '../store'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  label: { type: String, default: '' },
  pill: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['result', 'interim', 'state'])

const { supported, listening, interim, start, stop } = useSpeech({
  onResult: (text, meta) => emit('result', text, meta),
  onInterim: (text) => emit('interim', text),
  onError: (message) => toast(message, 'error')
})

watch(
  listening,
  (value) => emit('state', value),
  { immediate: true }
)

function toggle() {
  if (props.disabled) return
  if (!supported) {
    toast('当前浏览器不支持语音输入，请使用 Chrome 或 Edge', 'error')
    return
  }
  start()
}

defineExpose({ stop })
</script>

<template>
  <button
    type="button"
    class="voice-trigger"
    :class="{ listening, 'is-pill': pill }"
    :title="listening ? '正在聆听，再次点击结束' : '语音输入'"
    :aria-pressed="listening"
    @click="toggle"
  >
    <span v-if="listening" class="voice-ripple" />
    <AppIcon name="mic" :size="pill ? 16 : 18" />
    <span v-if="pill" class="voice-label">{{ listening ? (interim || '正在聆听…') : label || '语音输入' }}</span>
  </button>
</template>
