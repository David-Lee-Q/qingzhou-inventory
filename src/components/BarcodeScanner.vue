<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { BrowserMultiFormatReader } from '@zxing/browser'
import { BarcodeFormat, DecodeHintType } from '@zxing/library'
import BaseModal from './BaseModal.vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '扫码识别' }
})
const emit = defineEmits(['update:modelValue', 'detected'])

const videoRef = ref(null)
const error = ref('')
const starting = ref(false)
const manualCode = ref('')
let reader = null
let controls = null
let finished = false

const hints = new Map()
hints.set(DecodeHintType.TRY_HARDER, true)
hints.set(DecodeHintType.POSSIBLE_FORMATS, [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.DATA_MATRIX
])

function stop() {
  try {
    controls?.stop()
  } catch {
    /* ignore */
  }
  controls = null
  reader = null
}

function close() {
  stop()
  emit('update:modelValue', false)
}

function finish(text) {
  const value = String(text || '').trim()
  if (!value || finished) return
  finished = true
  stop()
  emit('detected', value)
  emit('update:modelValue', false)
}

function useManual() {
  const value = manualCode.value.trim()
  if (!value) {
    error.value = '请输入条形码或 SN 码'
    return
  }
  finish(value)
}

function fail(err) {
  const name = err?.name || ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    error.value = '相机权限被拒绝，请在浏览器设置中允许访问相机'
  } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    error.value = '未检测到可用相机'
  } else if (name === 'NotReadableError' || name === 'TrackStartError') {
    error.value = '相机被其他应用占用，请关闭后重试'
  } else {
    error.value = '无法启动相机，请检查设备权限和 HTTPS 环境'
  }
}

async function applyFocus() {
  try {
    const track = videoRef.value?.srcObject?.getVideoTracks?.()[0]
    if (!track?.applyConstraints) return
    const caps = track.getCapabilities?.() || {}
    const advanced = []
    if (Array.isArray(caps.focusMode)) {
      if (caps.focusMode.includes('continuous')) advanced.push({ focusMode: 'continuous' })
      else if (caps.focusMode.includes('single-shot')) advanced.push({ focusMode: 'single-shot' })
    }
    if (caps.zoom && caps.zoom.max > 1) {
      const zoom = Math.min(caps.zoom.max, Math.max(caps.zoom.min, 2))
      advanced.push({ zoom })
    }
    if (advanced.length) await track.applyConstraints({ advanced })
  } catch {
    /* ignore unsupported focus constraints */
  }
}

async function focusAt(event) {
  try {
    const track = videoRef.value?.srcObject?.getVideoTracks?.()[0]
    if (!track?.applyConstraints) return
    const caps = track.getCapabilities?.() || {}
    if (!Array.isArray(caps.focusMode) || !caps.focusMode.includes('single-shot')) return
    const rect = videoRef.value.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
    await track.applyConstraints({ advanced: [{ focusMode: 'single-shot', pointsOfInterest: [{ x, y }] }] })
  } catch {
    /* ignore unsupported focus points */
  }
}

async function start() {
  stop()
  error.value = ''
  finished = false
  manualCode.value = ''
  if (!navigator.mediaDevices?.getUserMedia) {
    error.value = '当前浏览器不支持相机扫码，请使用支持摄像头的浏览器'
    return
  }
  await nextTick()
  if (!videoRef.value) return
  starting.value = true
  try {
    reader = new BrowserMultiFormatReader(hints)
    controls = await reader.decodeFromConstraints(
      {
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        }
      },
      videoRef.value,
      (result) => {
        if (result) finish(result.getText())
      }
    )
    await applyFocus()
  } catch (err) {
    fail(err)
  } finally {
    starting.value = false
  }
}

async function decodeGallery(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  error.value = ''
  const url = URL.createObjectURL(file)
  try {
    const imageReader = new BrowserMultiFormatReader(hints)
    const result = await imageReader.decodeFromImageUrl(url)
    finish(result.getText())
  } catch {
    error.value = '未从图片中识别到条形码，请更换清晰图片或手动输入'
  } finally {
    URL.revokeObjectURL(url)
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) start()
    else stop()
  }
)

onBeforeUnmount(stop)
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    size="sm"
    :title="title"
    subtitle="将条形码或 SN 码放入取景框，识别成功后自动填入"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="barcode-scanner">
      <div class="barcode-view">
        <video ref="videoRef" autoplay muted playsinline @click="focusAt" />
        <span class="barcode-corner tl" />
        <span class="barcode-corner tr" />
        <span class="barcode-corner bl" />
        <span class="barcode-corner br" />
        <span v-if="starting" class="barcode-loading">
          <AppIcon name="refresh" :size="20" class="spin" />
          正在打开相机
        </span>
      </div>
      <p class="barcode-hint">请保持条码完整、光线充足。点击画面可对焦；识别困难时可拉近镜头，或使用下方手动输入和相册识别。</p>
      <p v-if="error" class="form-error barcode-error"><AppIcon name="alert" :size="15" />{{ error }}</p>

      <label class="field">
        <span class="field-label">手动输入编码</span>
        <span class="barcode-manual-row">
          <input
            v-model="manualCode"
            type="text"
            inputmode="text"
            placeholder="输入条形码、SN 或商品编码"
            maxlength="80"
            @keyup.enter="useManual"
          />
          <button type="button" class="btn btn-primary btn-sm" @click="useManual">填入</button>
        </span>
      </label>
      <label class="btn btn-ghost btn-sm barcode-gallery-btn">
        <AppIcon name="image" :size="16" /> 从相册识别
        <input type="file" accept="image/*" hidden @change="decodeGallery" />
      </label>
    </div>
    <template #footer>
      <button type="button" class="btn btn-ghost" @click="close">取消</button>
    </template>
  </BaseModal>
</template>
