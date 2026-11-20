<script setup>
import { computed, ref, watch } from 'vue'
import { pickImage, pickImages, uploadImage } from '../lib/image'
import { showImage, toast } from '../store'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  max: { type: Number, default: 6 },
  cover: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue', 'update:cover'])

const pending = ref([])
const uploadingCount = ref(0)
const batchDone = ref(0)
const batchTotal = ref(0)

const uploading = computed(() => uploadingCount.value > 0)
const images = computed(() => (Array.isArray(props.modelValue) ? props.modelValue : []).slice(0, props.max))
const remaining = computed(() => Math.max(0, props.max - images.value.length - pending.value.length))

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

function pendingSlot() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

async function addImages(camera = false) {
  if (uploading.value || remaining.value <= 0) return
  let files = []
  try {
    if (camera) {
      const file = await pickImage({ camera: true })
      if (file) files = [file]
    } else {
      files = await pickImages({ multiple: true })
    }
  } catch (err) {
    toast(err.message || '读取图片失败', 'error')
    return
  }
  files = files.slice(0, remaining.value)
  if (!files.length) return

  const slots = files.map(() => pendingSlot())
  pending.value = [...pending.value, ...slots]
  uploadingCount.value += files.length
  batchTotal.value = files.length
  batchDone.value = 0
  let next = [...images.value]

  await Promise.allSettled(
    files.map(async (file, index) => {
      try {
        const url = await uploadImage(file)
        if (url && !next.includes(url) && next.length < props.max) {
          next = [...next, url]
          emit('update:modelValue', next)
        }
      } catch (err) {
        toast(err.message || '照片上传失败', 'error')
      } finally {
        const slot = slots[index]
        pending.value = pending.value.filter((item) => item !== slot)
        uploadingCount.value -= 1
        batchDone.value += 1
      }
    })
  )
}

async function replaceImage(index, camera) {
  if (uploading.value) return
  let file = null
  try {
    file = await pickImage({ camera })
  } catch (err) {
    toast(err.message || '读取图片失败', 'error')
    return
  }
  if (!file) return
  uploadingCount.value += 1
  batchTotal.value = 1
  batchDone.value = 0
  try {
    const url = await uploadImage(file)
    if (url) {
      const next = [...images.value]
      next[index] = url
      emit('update:modelValue', next.filter(Boolean).slice(0, props.max))
    }
  } catch (err) {
    toast(err.message || '照片上传失败', 'error')
  } finally {
    uploadingCount.value -= 1
    batchDone.value += 1
  }
}

function removeImage(index) {
  emit('update:modelValue', images.value.filter((_, i) => i !== index))
}
</script>

<template>
  <div class="photo-gallery" :class="{ empty: images.length === 0 && !pending.length }">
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

    <div v-for="slot in pending" :key="slot" class="gallery-pending">
      <AppIcon name="refresh" :size="22" class="spin" />
      <span>上传中</span>
    </div>

    <div v-if="images.length + pending.length < max" class="gallery-add">
      <span class="gallery-add-icon">
        <AppIcon :name="uploading ? 'refresh' : 'camera'" :size="22" :class="{ spin: uploading }" />
      </span>
      <strong>{{ uploading ? `上传中 ${batchDone}/${batchTotal}…` : '添加商品照片' }}</strong>
      <div class="gallery-add-actions">
        <button type="button" :disabled="uploading" @click="addImages(true)">拍照</button>
        <button type="button" :disabled="uploading" @click="addImages(false)">相册多选</button>
      </div>
      <em>{{ images.length }}/{{ max }} 张 · 相册可一次选多张</em>
    </div>
  </div>
</template>
