<script setup>
import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue'
import { api } from '../lib/api'
import { store, showImage, toast } from '../store'
import { money } from '../lib/format'
import { pickRecognitionImages, recognizeProductImages } from '../lib/productOcr'
import BaseModal from './BaseModal.vue'
import VoiceButton from './VoiceButton.vue'
import PhotoGalleryPicker from './PhotoGalleryPicker.vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  product: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'saved'])
const BarcodeScanner = defineAsyncComponent(() => import('./BarcodeScanner.vue'))

const form = reactive({
  name: '',
  sku: '',
  category: '',
  unit: '件',
  spec: '',
  model: '',
  params: '',
  description: '',
  barcode: '',
  sn: '',
  purchase_price: 0,
  sale_price: 0,
  min_stock: 5,
  stock: 0,
  images: [],
  image: '',
  note: ''
})
const submitting = ref(false)
const isEdit = computed(() => Boolean(props.product?.id))

const FIELD_LABELS = {
  name: '名称',
  spec: '规格',
  barcode: '条码',
  sn: 'SN',
  category: '分类',
  unit: '单位',
  purchase_price: '进价',
  sale_price: '售价'
}

const scannerOpen = ref(false)
const scanTarget = ref('barcode')
const ocrLoading = ref(false)
const ocrPreparing = ref(false)
const ocrImages = ref([])
const ocrResult = ref(null)
const ocrWarning = ref('')
const ocrApplied = ref(false)
const ocrShowText = ref(false)
const ocrSnapshot = ref(null)
const autoFilled = reactive({})

const ocrItems = computed(() => {
  const result = ocrResult.value
  if (!result) return []
  return Object.entries(result.fields || {})
    .filter(([key, value]) => FIELD_LABELS[key] && value !== '' && value != null)
    .map(([key, value]) => ({
      key,
      label: FIELD_LABELS[key],
      value: key.includes('price') ? money(Number(value)) : String(value)
    }))
})

const categories = computed(() => {
  const set = new Set(store.settings.categories || [])
  for (const item of store.products) if (item.category) set.add(item.category)
  if (form.category) set.add(form.category)
  return [...set]
})

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    resetOcr()
    const p = props.product
    form.name = p?.name || ''
    form.sku = p?.sku || ''
    form.category = p?.category || '其他'
    form.unit = p?.unit || '件'
    form.spec = p?.spec || ''
    form.model = p?.model || ''
    form.params = p?.params || ''
    form.description = p?.description || ''
    form.barcode = p?.barcode || ''
    form.sn = p?.sn || ''
    const images = Array.isArray(p?.images) && p.images.length ? p.images : (p?.image ? [p.image] : [])
    form.images = images.slice(0, 6)
    form.image = images.includes(p?.image) ? p.image : images[0] || ''
    form.purchase_price = p?.purchase_price ?? 0
    form.sale_price = p?.sale_price ?? 0
    form.min_stock = p?.min_stock ?? Number(store.settings.low_stock_default || 5)
    form.stock = p?.stock ?? 0
    form.note = p?.note || ''
  }
)

function openScanner(target) {
  scanTarget.value = target
  scannerOpen.value = true
}

function applyScan(value) {
  const text = String(value || '').trim()
  if (!text) return
  if (scanTarget.value === 'barcode') form.barcode = text
  else form.sn = text
  toast(`已识别${scanTarget.value === 'barcode' ? '条形码' : ' SN 码'}：${text}`)
}

function resetOcr() {
  ocrImages.value = []
  ocrResult.value = null
  ocrWarning.value = ''
  ocrApplied.value = false
  ocrShowText.value = false
  ocrSnapshot.value = null
  Object.keys(autoFilled).forEach((key) => delete autoFilled[key])
}

function invalidateOcrResult() {
  ocrResult.value = null
  ocrWarning.value = ''
  ocrApplied.value = false
  ocrSnapshot.value = null
  ocrShowText.value = false
}

async function addOcrImages(camera = false) {
  if (ocrLoading.value || ocrPreparing.value || ocrImages.value.length >= 3) return
  const remaining = 3 - ocrImages.value.length
  ocrPreparing.value = true
  try {
    const dataUrls = await pickRecognitionImages({ camera, limit: remaining })
    if (dataUrls.length) {
      ocrImages.value = [...ocrImages.value, ...dataUrls].slice(0, 3)
      invalidateOcrResult()
    }
  } catch (err) {
    toast(err.message || '图片读取失败', 'error')
  } finally {
    ocrPreparing.value = false
  }
}

function removeOcrImage(index) {
  if (ocrLoading.value) return
  ocrImages.value = ocrImages.value.filter((_, itemIndex) => itemIndex !== index)
  invalidateOcrResult()
}

function clearOcrImages() {
  if (ocrLoading.value) return
  ocrImages.value = []
  invalidateOcrResult()
}

async function recognizeSelected() {
  if (ocrLoading.value) return
  if (!ocrImages.value.length) return toast('请先添加识别图片', 'error')
  ocrLoading.value = true
  ocrWarning.value = ''
  ocrApplied.value = false
  ocrSnapshot.value = null
  ocrShowText.value = false
  try {
    const result = await recognizeProductImages(ocrImages.value)
    ocrResult.value = result
    ocrWarning.value = result.warning || ''
    if (result.warning) toast(result.warning, 'info')
    if (!Object.keys(result.fields || {}).length && !result.warning) {
      ocrWarning.value = '没有识别到可用字段，请尝试更清晰的包装照片，或在下方手动填写'
    }
  } catch (err) {
    toast(err.message || '识别失败，请手动填写商品信息', 'error')
  } finally {
    ocrLoading.value = false
  }
}

function applyOcr() {
  const result = ocrResult.value
  if (!result) return
  ocrSnapshot.value = { ...form }
  let count = 0
  for (const [key, value] of Object.entries(result.fields || {})) {
    if (!(key in form) || value === '' || value == null) continue
    form[key] = key.includes('price') ? Number(value) || 0 : value
    autoFilled[key] = true
    count += 1
  }
  const recognizedImages = Array.isArray(result.images)
    ? result.images
    : result.imageUrl
      ? [result.imageUrl]
      : []
  let addedImages = 0
  for (const url of recognizedImages) {
    if (form.images.length >= 6) break
    if (!form.images.includes(url)) {
      form.images = [...form.images, url]
      addedImages += 1
    }
  }
  if (addedImages) {
    autoFilled.images = true
    count += addedImages
  }
  if (!form.image && form.images.length) {
    form.image = form.images[0]
  }
  ocrApplied.value = true
  setTimeout(() => {
    Object.keys(autoFilled).forEach((key) => delete autoFilled[key])
  }, 3200)
  toast(count ? `已自动填入 ${count} 项，未命中的字段请手动补充` : '没有可填入的字段，请手动填写', count ? 'success' : 'info')
}

function undoOcr() {
  if (!ocrSnapshot.value) return
  Object.assign(form, ocrSnapshot.value)
  ocrSnapshot.value = null
  ocrApplied.value = false
  Object.keys(autoFilled).forEach((key) => delete autoFilled[key])
  toast('已撤销自动填入', 'info')
}

function applyVoiceName(text) {
  const cleaned = String(text || '')
    .replace(/新增|添加|新建|商品名称|商品|品名|名称|叫做|叫|是/g, '')
    .trim()
  if (cleaned) form.name = cleaned.slice(0, 40)
}

async function submit() {
  if (!form.name.trim()) return toast('请填写商品名称', 'error')
  if (!isEdit.value && Number(form.stock) > 0 && !form.images.length) {
    return toast('有期初库存时请至少上传一张商品照片', 'error')
  }
  submitting.value = true
  try {
    const payload = {
      ...form,
      name: form.name.trim(),
      model: form.model.trim(),
      params: form.params.trim(),
      description: form.description.trim(),
      sn: form.sn.trim(),
      images: form.images.slice(0, 6),
      image: form.images.includes(form.image) ? form.image : form.images[0] || '',
      category: form.category.trim() || '未分类',
      unit: form.unit.trim() || '件',
      purchase_price: Number(form.purchase_price) || 0,
      sale_price: Number(form.sale_price) || 0,
      min_stock: Number(form.min_stock) || 0,
      stock: Number(form.stock) || 0
    }
    const saved = isEdit.value
      ? await api.put(`/products/${props.product.id}`, payload)
      : await api.post('/products', payload)
    toast(isEdit.value ? '商品已更新' : '商品已创建')
    emit('saved', saved)
    emit('update:modelValue', false)
  } catch (err) {
    toast(err.message || '保存失败', 'error')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    size="lg"
    :title="isEdit ? '编辑商品' : '新增商品'"
    :subtitle="isEdit ? '支持拍照识别补充信息；库存变动请使用盘点调整，确保台账可追溯' : '拍照识别包装信息，命中字段一键填入，缺失项手动补充'"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="ocr-card" :class="{ 'is-loading': ocrLoading }">
      <div class="ocr-top">
        <span class="ocr-badge"><AppIcon name="scan" :size="21" /></span>
        <div class="ocr-copy">
          <strong>拍照识别商品信息</strong>
          <p>最多 3 张包装图同时识别（相册可多选），自动合并名称、规格、条码、SN、分类、单位与价格</p>
        </div>
        <div class="ocr-actions">
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            :disabled="ocrLoading || ocrPreparing || ocrImages.length >= 3"
            @click="addOcrImages(true)"
          >
            <AppIcon name="camera" :size="16" /> 拍照
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            :disabled="ocrLoading || ocrPreparing || ocrImages.length >= 3"
            @click="addOcrImages(false)"
          >
            <AppIcon name="image" :size="16" /> 相册
          </button>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="ocrLoading || ocrPreparing || !ocrImages.length"
            @click="recognizeSelected"
          >
            <AppIcon :name="ocrLoading ? 'refresh' : 'scan'" :size="16" :class="{ spin: ocrLoading }" />
            {{ ocrLoading ? `识别中（${ocrImages.length}）…` : `开始识别${ocrImages.length ? `（${ocrImages.length}）` : ''}` }}
          </button>
        </div>
      </div>

      <div v-if="ocrImages.length" class="ocr-source-strip">
        <div v-for="(dataUrl, index) in ocrImages" :key="index" class="ocr-source-item">
          <img :src="dataUrl" :alt="`识别图片 ${index + 1}`" />
          <span class="ocr-source-index">{{ index + 1 }}</span>
          <button
            type="button"
            class="ocr-source-remove"
            :disabled="ocrLoading"
            aria-label="移除图片"
            @click="removeOcrImage(index)"
          >
            <AppIcon name="close" :size="12" />
          </button>
        </div>
        <div class="ocr-source-meta">
          <span>已选 {{ ocrImages.length }}/3 张</span>
          <em>相册可一次选择多张，识别结果自动合并</em>
          <button type="button" class="ocr-source-clear" :disabled="ocrLoading" @click="clearOcrImages">清空</button>
        </div>
      </div>

      <div v-if="ocrPreparing" class="ocr-loading">
        <span class="ocr-pulse" />
        正在读取图片，请稍候…
      </div>

      <div v-if="ocrLoading" class="ocr-loading">
        <span class="ocr-pulse" />
        正在识别 {{ ocrImages.length }} 张图片，约需 5-20 秒，请稍候…
      </div>

      <div v-if="ocrResult" class="ocr-result">
        <button type="button" class="ocr-thumb" title="查看识别照片" @click="showImage(ocrResult.imageUrl)">
          <img :src="ocrResult.imageUrl" alt="识别照片" />
          <span><AppIcon name="image" :size="14" /></span>
        </button>
        <div class="ocr-result-body">
          <p class="ocr-result-title">
            <span class="ocr-count"><AppIcon name="check" :size="14" /> 识别到 {{ ocrItems.length }} 项可用信息</span>
            <span v-if="ocrResult.engine?.includes('vision')" class="ocr-ai-badge">AI 识图</span>
            <span v-if="(ocrResult.images?.length || 1) > 1" class="ocr-applied">{{ ocrResult.images.length }} 张图合并</span>
            <span v-if="ocrApplied" class="ocr-applied">已填入表单</span>
          </p>
          <div v-if="ocrItems.length" class="ocr-chips">
            <span v-for="item in ocrItems" :key="item.key" class="ocr-chip">
              <b>{{ item.label }}</b>{{ item.value }}
            </span>
          </div>
          <p v-if="ocrWarning" class="ocr-warning"><AppIcon name="alert" :size="14" />{{ ocrWarning }}</p>
          <p v-else class="ocr-hint">未命中的字段请在下方手动补充，已填入内容仍可继续修改。</p>
          <button type="button" class="ocr-raw-toggle" @click="ocrShowText = !ocrShowText">
            {{ ocrShowText ? '收起识别原文' : '查看识别原文' }}
            <AppIcon :name="ocrShowText ? 'chevron-down' : 'chevron-right'" :size="13" />
          </button>
          <pre v-if="ocrShowText" class="ocr-raw">{{ ocrResult.text || '未识别到文字内容' }}</pre>
        </div>
        <div class="ocr-result-actions">
          <button type="button" class="btn btn-primary btn-sm" :disabled="!ocrItems.length" @click="applyOcr">
            {{ ocrApplied ? '再次填入' : '一键填入' }}
          </button>
          <button v-if="ocrApplied" type="button" class="btn btn-ghost btn-sm" @click="undoOcr">撤销</button>
        </div>
      </div>
    </div>

    <div class="product-media-block">
      <span class="field-label">商品照片 <em>最多 6 张；默认第一张为封面/缩略图，可点星标更换</em></span>
      <PhotoGalleryPicker v-model="form.images" :cover="form.image" :max="6" @update:cover="form.image = $event" />
    </div>

    <div class="product-form">
      <div class="product-fields">
        <label class="field" :class="{ autofilled: autoFilled.name }">
          <span class="field-label">商品名称 <em>*</em></span>
          <span class="input-with-action">
            <input v-model="form.name" type="text" placeholder="如：可口可乐" maxlength="40" />
            <VoiceButton @result="applyVoiceName" />
          </span>
        </label>
        <div class="form-grid cols-2">
          <label class="field">
            <span class="field-label">商品编码</span>
            <input v-model="form.sku" type="text" placeholder="留空自动生成" maxlength="30" :disabled="isEdit" />
          </label>
          <label class="field" :class="{ autofilled: autoFilled.category }">
            <span class="field-label">分类</span>
            <select v-model="form.category">
              <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
            </select>
          </label>
          <label class="field" :class="{ autofilled: autoFilled.unit }">
            <span class="field-label">单位</span>
            <input v-model="form.unit" type="text" placeholder="件 / 瓶 / 箱" maxlength="8" />
          </label>
          <label class="field" :class="{ autofilled: autoFilled.spec }">
            <span class="field-label">规格</span>
            <input v-model="form.spec" type="text" placeholder="如：330ml" maxlength="30" />
          </label>
          <label class="field" :class="{ autofilled: autoFilled.barcode }">
            <span class="field-label">条形码</span>
            <span class="input-with-icon">
              <AppIcon name="barcode" :size="16" />
              <input v-model="form.barcode" type="text" placeholder="扫码或拍照自动识别" maxlength="40" />
              <button type="button" class="input-action" title="扫码识别条形码" aria-label="扫码识别条形码" @click="openScanner('barcode')">
                <AppIcon name="scan" :size="16" />
              </button>
            </span>
          </label>
          <label class="field" :class="{ autofilled: autoFilled.sn }">
            <span class="field-label">SN 码</span>
            <span class="input-with-icon">
              <AppIcon name="tag" :size="16" />
              <input v-model="form.sn" type="text" placeholder="序列号 / Serial No." maxlength="64" />
              <button type="button" class="input-action" title="扫码识别 SN 码" aria-label="扫码识别 SN 码" @click="openScanner('sn')">
                <AppIcon name="scan" :size="16" />
              </button>
            </span>
          </label>
          <label class="field">
            <span class="field-label">预警库存</span>
            <input v-model.number="form.min_stock" type="number" min="0" step="1" />
          </label>
          <label class="field" :class="{ autofilled: autoFilled.purchase_price }">
            <span class="field-label">进价（元）</span>
            <input v-model.number="form.purchase_price" type="number" min="0" step="0.01" />
          </label>
          <label class="field" :class="{ autofilled: autoFilled.sale_price }">
            <span class="field-label">售价（元）</span>
            <input v-model.number="form.sale_price" type="number" min="0" step="0.01" />
          </label>
          <label v-if="!isEdit" class="field">
            <span class="field-label">期初库存</span>
            <input v-model.number="form.stock" type="number" min="0" step="1" />
          </label>
          <label v-else class="field">
            <span class="field-label">当前库存</span>
            <span class="readonly-value">{{ form.stock }} {{ form.unit }}</span>
          </label>
        </div>
        <label class="field">
          <span class="field-label">型号</span>
          <input v-model="form.model" type="text" placeholder="如：KFR-35GW" maxlength="60" />
        </label>
        <label class="field">
          <span class="field-label">参数</span>
          <textarea v-model="form.params" rows="2" placeholder="如：1.5 匹、冷暖变频、一级能效" maxlength="300" />
        </label>
        <label class="field">
          <span class="field-label">简介</span>
          <textarea v-model="form.description" rows="2" placeholder="选填，简要说明商品用途、适用场景等" maxlength="500" />
        </label>
        <label class="field">
          <span class="field-label">备注</span>
          <textarea v-model="form.note" rows="2" placeholder="选填，如存放位置、供货说明" maxlength="200" />
        </label>
      </div>
    </div>
    <template #footer>
      <button type="button" class="btn btn-ghost" @click="emit('update:modelValue', false)">取消</button>
      <button type="button" class="btn btn-primary" :disabled="submitting" @click="submit">
        {{ submitting ? '保存中…' : isEdit ? '保存修改' : '创建商品' }}
      </button>
    </template>
  </BaseModal>

  <BarcodeScanner
    v-model="scannerOpen"
    :title="scanTarget === 'barcode' ? '扫描条形码' : '扫描 SN 码'"
    @detected="applyScan"
  />
</template>
