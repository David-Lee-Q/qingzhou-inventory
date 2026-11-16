<script setup>
import { computed, ref, watch } from 'vue'
import { pickAndUpload } from '../lib/image'
import { showImage, toast } from '../store'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  max: { type: Number, default: 3 },
  cover: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue', 'update:cover'])

const uploading = ref(false)

const images = computed(() => (Array.isArray(props.modelValue) ? props.modelValue : []).slice(0, props.max))

watch(
  [images, () => props.cover],
  () => {
    const list = images.value
    if (!list.length) {
      if (props.cover) emit('update:cover', '')
      return
    }
    if (!props.cover || !list.includes(props.cover)) {
      emit('update:cover', list[0])
    }
  },
  { immediate: true }
)

function setCover(image) {
  emit('update:cover', image)
}

async function addImage(camera) {
  if (uploading.value || images.value.length >= props.max) return
  uploading.value = true
  try {
    const url = await pickAndUpload({ camera })
    if (url) {
      emit('update:modelValue', [...images.value, url].slice(0, props.max))
    }
  } catch (err) {
    toast(err.message || '照片上传失败', 'error')
  } finally {
    uploading.value = false
  }
}

async function replaceImage(index, camera) {
  if (uploading.value) return
  uploading.value = true
  try {
    const url = await pickAndUpload({ camera })
    if (url) {
      const next = [...images.value]
      next[index] = url
      emit('update:modelValue', next.filter(Boolean).slice(0, props.max))
    }
  } catch (err) {
    toast(err.message || '照片上传失败', 'error')
  } finally {
    uploading.value = false
  }
}

function removeImage(index) {
  emit('update:modelValue', images.value.filter((_, i) => i !== index))
}
</script>

<template>
  <div class="photo-gallery" :class="{ empty: images.length === 0 }">
    <div v-for="(image, index) in images" :key="`${image}-${index}`" class="gallery-item">
      <button type="button" class="gallery-preview" title="查看照片" @click="showImage(image)">
        <img :src="image" alt="商品照片" />
      </button>
      <span class="gallery-num">{{ index + 1 }}</span>
      <span v-if="image === cover" class="gallery-tag cover">封面</span>
      <button
        v-else
        type="button"
        class="gallery-cover-btn"
        title="设为封面和缩略图"
        aria-label="设为封面和缩略图"
        @click="setCover(image)"
      >
        <AppIcon name="star" :size="12" />
      </button>
      <div class="gallery-tools">
        <button type="button" :disabled="uploading" @click="replaceImage(index, true)">
          <AppIcon name="camera" :size="13" /> 重拍
        </button>
        <button type="button" :disabled="uploading" @click="replaceImage(index, false)">相册</button>
        <button type="button" class="danger" :disabled="uploading" @click="removeImage(index)">
          <AppIcon name="trash" :size="13" /> 移除
        </button>
      </div>
    </div>

    <div v-if="images.length < max" class="gallery-add">
      <span class="gallery-add-icon">
        <AppIcon :name="uploading ? 'refresh' : 'camera'" :size="22" :class="{ spin: uploading }" />
      </span>
      <strong>{{ uploading ? '上传中…' : '添加商品照片' }}</strong>
      <div class="gallery-add-actions">
        <button type="button" :disabled="uploading" @click="addImage(true)">拍照</button>
        <button type="button" :disabled="uploading" @click="addImage(false)">相册</button>
      </div>
      <em>{{ images.length }}/{{ max }} 张</em>
    </div>
  </div>
</template>
