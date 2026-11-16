<script setup>
import { ref } from 'vue'
import { pickAndUpload } from '../lib/image'
import { showImage, toast } from '../store'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  label: { type: String, default: '凭证照片' },
  compact: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'uploaded'])

const uploading = ref(false)

async function handlePick(camera) {
  if (uploading.value) return
  uploading.value = true
  try {
    const url = await pickAndUpload({ camera })
    if (url) {
      emit('update:modelValue', url)
      emit('uploaded', url)
    }
  } catch (err) {
    toast(err.message || '照片上传失败', 'error')
  } finally {
    uploading.value = false
  }
}

function clear() {
  emit('update:modelValue', '')
}
</script>

<template>
  <div class="photo-picker" :class="{ compact, 'has-image': modelValue }">
    <button v-if="!modelValue" type="button" class="photo-empty" :disabled="uploading" @click="handlePick(false)">
      <span class="photo-empty-icon">
        <AppIcon :name="uploading ? 'refresh' : 'camera'" :size="compact ? 20 : 24" :class="{ spin: uploading }" />
      </span>
      <span class="photo-empty-text">{{ uploading ? '上传中…' : label }}</span>
      <span v-if="!compact" class="photo-empty-hint">支持拍照或从相册选择</span>
    </button>
    <template v-else>
      <button type="button" class="photo-preview" @click="showImage(modelValue)">
        <img :src="modelValue" alt="照片预览" />
      </button>
      <div class="photo-actions">
        <button type="button" class="photo-action" @click="handlePick(true)">
          <AppIcon name="camera" :size="15" /> 重拍
        </button>
        <button type="button" class="photo-action" @click="handlePick(false)">
          <AppIcon name="image" :size="15" /> 相册
        </button>
        <button type="button" class="photo-action danger" @click="clear">
          <AppIcon name="trash" :size="15" /> 移除
        </button>
      </div>
    </template>
  </div>
</template>
