<script setup>
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { api } from '../lib/api'
import { parseStockCommands } from '../lib/voice'
import { money, qty as fmtQty } from '../lib/format'
import { store, toast } from '../store'
import BaseModal from './BaseModal.vue'
import AppIcon from './AppIcon.vue'
import VoiceButton from './VoiceButton.vue'
import PhotoPicker from './PhotoPicker.vue'
import { findProductByCode } from '../lib/barcode'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  product: { type: Object, default: null },
  type: { type: String, default: 'in' }
})
const emit = defineEmits(['update:modelValue', 'saved'])

const type = ref('in')
const productId = ref(null)
const search = ref('')
const qty = ref(1)
const unitPrice = ref(0)
const partner = ref('')
const note = ref('')
const photo = ref('')
const submitting = ref(false)
const speechText = ref('')
const voiceListening = ref(false)
const voiceParsing = ref(false)
const voiceRef = ref(null)
const scanOpen = ref(false)
const BarcodeScanner = defineAsyncComponent(() => import('./BarcodeScanner.vue'))

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    type.value = props.type === 'out' ? 'out' : 'in'
    search.value = ''
    qty.value = 1
    partner.value = ''
    note.value = ''
    photo.value = ''
    speechText.value = ''
    voiceListening.value = false
    voiceParsing.value = false
    productId.value = props.product?.id || null
    if (props.product) applyPrice(props.product)
    else unitPrice.value = 0
  }
)

const selected = computed(() => {
  if (!productId.value) return null
  return store.products.find((p) => p.id === productId.value) || props.product || null
})

const results = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  const list = store.products.filter((p) => {
    if (!keyword) return true
    return [p.name, p.sku, p.barcode, p.category].some((v) => String(v || '').toLowerCase().includes(keyword))
  })
  return list.slice(0, 8)
})

const total = computed(() => (Number(qty.value) || 0) * (Number(unitPrice.value) || 0))

function applyPrice(product) {
  unitPrice.value = type.value === 'in' ? product.purchase_price : product.sale_price
}

function changeType(next) {
  if (type.value === next) return
  type.value = next
  if (selected.value) applyPrice(selected.value)
}

function selectProduct(product) {
  productId.value = product.id
  applyPrice(product)
  search.value = ''
}

function onBarcodeScanned(code) {
  const product = findProductByCode(store.products, code)
  if (!product) {
    toast(`未匹配到条码：${code}，请确认商品档案已填写该条形码或编码`, 'error')
    return
  }
  selectProduct(product)
  toast(`已选择 ${product.name}`, 'info')
}

function step(delta) {
  const next = Math.round(((Number(qty.value) || 0) + delta) * 100) / 100
  qty.value = Math.max(0.01, next)
}

async function applyVoice(text, meta = {}) {
  if (!text || voiceParsing.value) return
  speechText.value = text
  voiceParsing.value = true
  try {
    let matchedItem = null
    let parsedType = null
    let itemCount = 0
    let usedAi = false

    try {
      const ai = await api.post('/voice/parse', {
        text,
        type: type.value,
        alternatives: meta?.alternatives || []
      })
      if (ai?.items?.length) {
        matchedItem = ai.items[0]
        parsedType = ai.type
        itemCount = ai.items.length
        usedAi = true
      }
    } catch {
      /* local fallback below */
    }

    if (!matchedItem) {
      const commands = parseStockCommands(text, store.products)
      const matched = commands.filter((command) => command.product)
      const result = matched[0] || commands[0]
      if (!result?.product) {
        search.value = result?.keyword || text
        productId.value = null
        toast('未匹配到商品，请修改识别文本后点击「重新解析」', 'info')
        return
      }
      matchedItem = {
        product_id: result.product.id,
        qty: result.quantity,
        unit_price: result.unitPrice
      }
      parsedType = result.type
      itemCount = matched.length
    }

    const product = store.products.find((item) => item.id === Number(matchedItem.product_id))
    if (!product) {
      toast('识别到的商品不存在，请修改文本后重试', 'error')
      return
    }
    if (parsedType && parsedType !== type.value) changeType(parsedType)
    selectProduct(product)
    if (matchedItem.qty) qty.value = Number(matchedItem.qty)
    if (matchedItem.unit_price != null) unitPrice.value = Number(matchedItem.unit_price)
    else applyPrice(product)

    if (itemCount > 1) {
      toast(`已识别 ${itemCount} 个商品，快捷开单填入第一个；多商品请使用开单中心`, 'info')
    } else {
      toast(`${usedAi ? 'AI ' : ''}已识别：${product.name} · ${type.value === 'out' ? '出库' : '入库'} ${fmtQty(qty.value)}`, 'info')
    }
  } finally {
    voiceParsing.value = false
  }
}

async function submit() {
  const product = selected.value
  if (!product) return toast('请先选择商品', 'error')
  if (!(Number(qty.value) > 0)) return toast('请输入正确的数量', 'error')
  if (type.value === 'out' && Number(qty.value) > product.stock) {
    return toast(`库存不足，当前仅 ${fmtQty(product.stock)} ${product.unit}`, 'error')
  }
  if (!photo.value) return toast('请先拍摄或上传出入库照片', 'error')
  submitting.value = true
  try {
    const res = await api.post('/records', {
      type: type.value,
      items: [{ product_id: product.id, qty: Number(qty.value), unit_price: Number(unitPrice.value) || 0 }],
      partner: partner.value,
      note: note.value,
      photo: photo.value
    })
    toast(`${type.value === 'in' ? '入库' : '出库'}成功 · 单号 ${res.no}`)
    emit('saved', res)
    emit('update:modelValue', false)
  } catch (err) {
    toast(err.message || '提交失败', 'error')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    size="md"
    :title="type === 'in' ? '快捷入库' : '快捷出库'"
    subtitle="支持语音：说出「可乐 出库 10 罐」自动填单"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="type-switch">
      <button type="button" :class="{ active: type === 'in' }" class="type-in" @click="changeType('in')">
        <AppIcon name="arrow-in" :size="17" /> 入库
      </button>
      <button type="button" :class="{ active: type === 'out' }" class="type-out" @click="changeType('out')">
        <AppIcon name="arrow-out" :size="17" /> 出库
      </button>
    </div>

    <div class="voice-bar">
      <VoiceButton
        :label="speechText || '点击说话，自动识别商品和数量'"
        pill
        @result="applyVoice"
        @interim="speechText = $event"
        ref="voiceRef"
        @state="voiceListening = $event"
      />
      <span class="voice-mini-hint">说完停顿约 5 秒自动结束</span>
    </div>

    <div v-if="voiceListening || speechText || voiceParsing" class="voice-live" :class="{ listening: voiceListening }">
      <span class="voice-live-dot" />
      <div class="voice-live-body">
        <p>
          <b>{{ voiceListening ? '正在聆听' : voiceParsing ? '正在解析' : '识别文本' }}</b>
          <span v-if="voiceListening">{{ speechText || '请说出商品和数量，停顿约 5 秒自动结束' }}</span>
          <input
            v-else
            v-model="speechText"
            class="voice-edit-input"
            type="text"
            maxlength="120"
            :disabled="voiceParsing"
            placeholder="可修改识别文本后重新解析"
          />
        </p>
        <div v-if="!voiceListening" class="voice-edit-actions">
          <button
            type="button"
            class="voice-reparse"
            :disabled="voiceParsing || !speechText.trim()"
            @click="applyVoice(speechText)"
          >
            {{ voiceParsing ? 'AI 解析中…' : '重新解析' }}
          </button>
          <span class="voice-tip-mini">识别不准时可直接修改文字</span>
        </div>
      </div>
      <button v-if="voiceListening" type="button" class="voice-done" @click="voiceRef?.stop()">完成</button>
    </div>

    <div v-if="selected" class="selected-product">
      <div class="selected-thumb">
        <img v-if="selected.image" :src="selected.image" alt="" />
        <AppIcon v-else name="box" :size="22" />
      </div>
      <div class="selected-info">
        <p class="selected-name">{{ selected.name }}</p>
        <p class="selected-meta">{{ selected.sku }} · {{ selected.category }} · 库存 {{ fmtQty(selected.stock) }} {{ selected.unit }}</p>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" @click="productId = null">更换</button>
    </div>

    <div v-else class="product-picker">
      <div class="quick-scan-row">
        <label class="field search-field grow">
          <AppIcon name="search" :size="17" />
          <input v-model="search" type="text" placeholder="搜索商品名称 / 编码 / 条码" />
        </label>
        <button type="button" class="btn btn-ghost btn-sm" @click="scanOpen = true">
          <AppIcon name="scan" :size="16" /> 扫码
        </button>
      </div>
      <div class="picker-list">
        <button
          v-for="item in results"
          :key="item.id"
          type="button"
          class="picker-item"
          @click="selectProduct(item)"
        >
          <span class="picker-thumb">
            <img v-if="item.image" :src="item.image" alt="" />
            <AppIcon v-else name="box" :size="18" />
          </span>
          <span class="picker-info">
            <span class="picker-name">{{ item.name }}</span>
            <span class="picker-meta">{{ item.sku }} · 库存 {{ fmtQty(item.stock) }} {{ item.unit }}</span>
          </span>
          <span class="picker-price">{{ money(type === 'in' ? item.purchase_price : item.sale_price) }}</span>
        </button>
        <p v-if="!results.length" class="picker-empty">没有匹配的商品</p>
      </div>
    </div>

    <div class="form-grid cols-2">
      <label class="field">
        <span class="field-label">数量</span>
        <span class="stepper">
          <button type="button" class="stepper-btn" @click="step(-1)"><AppIcon name="minus" :size="16" /></button>
          <input v-model.number="qty" type="number" min="0.01" step="1" inputmode="decimal" />
          <button type="button" class="stepper-btn" @click="step(1)"><AppIcon name="plus" :size="16" /></button>
        </span>
      </label>
      <label class="field">
        <span class="field-label">{{ type === 'in' ? '入库单价' : '出库单价' }}</span>
        <span class="input-wrap">
          <span class="input-prefix">¥</span>
          <input v-model.number="unitPrice" type="number" min="0" step="0.01" inputmode="decimal" />
        </span>
      </label>
      <label class="field">
        <span class="field-label">{{ type === 'in' ? '供应商' : '客户 / 渠道' }}</span>
        <input v-model="partner" type="text" :placeholder="type === 'in' ? '如：城东批发部' : '如：门店零售'" maxlength="40" />
      </label>
      <label class="field">
        <span class="field-label">备注</span>
        <input v-model="note" type="text" placeholder="选填" maxlength="120" />
      </label>
    </div>

    <div class="form-row">
      <PhotoPicker v-model="photo" compact label="出入库照片（必填）" />
      <p v-if="!photo" class="required-hint">出入库需拍照留档，未上传照片无法提交</p>
    </div>

    <div class="order-total">
      <span>合计金额</span>
      <strong>{{ money(total) }}</strong>
    </div>

    <template #footer>
      <button type="button" class="btn btn-ghost" @click="emit('update:modelValue', false)">取消</button>
      <button type="button" class="btn" :class="type === 'in' ? 'btn-primary' : 'btn-blue'" :disabled="submitting || !photo" @click="submit">
        {{ submitting ? '提交中…' : type === 'in' ? '确认入库' : '确认出库' }}
      </button>
    </template>
  </BaseModal>

  <BarcodeScanner v-model="scanOpen" title="扫码选择商品" @detected="onBarcodeScanned" />
</template>
