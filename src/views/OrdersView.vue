<script setup>
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'
import { api } from '../lib/api'
import { loadProducts, store, toast } from '../store'
import { money, qty as fmtQty } from '../lib/format'
import { parseStockCommands } from '../lib/voice'
import AppIcon from '../components/AppIcon.vue'
import VoiceButton from '../components/VoiceButton.vue'
import PhotoPicker from '../components/PhotoPicker.vue'
import EmptyState from '../components/EmptyState.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import { findProductByCode } from '../lib/barcode'

const type = ref('in')
const keyword = ref('')
const category = ref('')
const cart = ref([])
const partner = ref('')
const note = ref('')
const photo = ref('')
const submitting = ref(false)
const speechText = ref('')
const voiceListening = ref(false)
const voiceParsing = ref(false)
const currentVoiceAdded = ref([])
const voiceRef = ref(null)
const pendingType = ref('')
const switchOpen = ref(false)
const scanOpen = ref(false)
const BarcodeScanner = defineAsyncComponent(() => import('../components/BarcodeScanner.vue'))

const categories = computed(() => {
  const set = new Set()
  for (const item of store.products) if (item.category) set.add(item.category)
  return [...set]
})

const products = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  return store.products.filter((p) => {
    if (p.active === 0) return false
    if (category.value && p.category !== category.value) return false
    if (!q) return true
    return [p.name, p.sku, p.barcode, p.category].some((v) => String(v || '').toLowerCase().includes(q))
  })
})

const totalQty = computed(() => cart.value.reduce((sum, item) => sum + (Number(item.qty) || 0), 0))
const totalAmount = computed(() =>
  cart.value.reduce((sum, item) => sum + (Number(item.qty) || 0) * (Number(item.unit_price) || 0), 0)
)

const submitLabel = computed(() => (type.value === 'in' ? '确认入库' : '确认出库'))

function priceFor(product) {
  return Number(type.value === 'in' ? product.purchase_price : product.sale_price) || 0
}

function onBarcodeScanned(code) {
  const product = findProductByCode(store.products, code)
  if (!product) {
    toast(`未匹配到条码：${code}，请确认商品档案已填写该条形码或编码`, 'error')
    return
  }
  addToCart(product)
}

function addToCart(product, quantity = 1, customPrice = null, silent = false) {
  if (!product) return false
  const qty = Math.max(0.01, Number(quantity) || 1)
  if (type.value === 'out' && qty > product.stock) {
    toast(`「${product.name}」库存不足，当前仅 ${fmtQty(product.stock)} ${product.unit}`, 'error')
    return false
  }
  const existing = cart.value.find((item) => item.product_id === product.id)
  if (existing) {
    const next = Number(existing.qty) + qty
    if (type.value === 'out' && next > product.stock) {
      toast(`「${product.name}」库存不足，最多可出 ${fmtQty(product.stock)} ${product.unit}`, 'error')
      return false
    }
    existing.qty = next
    if (customPrice != null) existing.unit_price = customPrice
  } else {
    cart.value.push({
      product_id: product.id,
      name: product.name,
      sku: product.sku,
      unit: product.unit,
      image: product.image,
      stock: product.stock,
      qty,
      unit_price: customPrice != null ? customPrice : priceFor(product)
    })
  }
  if (!silent) toast(`已添加 ${product.name} × ${fmtQty(qty)}`, 'info')
  return true
}

function step(item, delta) {
  const next = Math.round(((Number(item.qty) || 0) + delta) * 100) / 100
  if (next <= 0) return removeItem(item)
  if (type.value === 'out') {
    const current = store.products.find((p) => p.id === item.product_id)
    if (current && next > current.stock) {
      toast(`库存仅剩 ${fmtQty(current.stock)} ${current.unit}`, 'error')
      return
    }
  }
  item.qty = next
}

function removeItem(item) {
  cart.value = cart.value.filter((row) => row.product_id !== item.product_id)
}

function clearCart() {
  cart.value = []
  partner.value = ''
  note.value = ''
  photo.value = ''
  speechText.value = ''
  currentVoiceAdded.value = []
}

function removeVoiceAdded() {
  for (const added of currentVoiceAdded.value) {
    const item = cart.value.find((row) => row.product_id === added.product_id)
    if (!item) continue
    const next = Number(item.qty) - Number(added.qty)
    if (next <= 0) {
      cart.value = cart.value.filter((row) => row.product_id !== added.product_id)
    } else {
      item.qty = next
    }
  }
  currentVoiceAdded.value = []
}

function requestType(next) {
  if (next === type.value) return
  if (cart.value.length) {
    pendingType.value = next
    switchOpen.value = true
    return
  }
  applyType(next)
}

function applyType(next) {
  type.value = next
  switchOpen.value = false
}

function confirmSwitch() {
  clearCart()
  applyType(pendingType.value)
  toast(`已切换为${pendingType.value === 'in' ? '入库' : '出库'}单`, 'info')
}

async function applyVoice(text, meta = {}, options = {}) {
  if (!text || voiceParsing.value) return
  speechText.value = text
  voiceParsing.value = true
  try {
    if (options.reparse) removeVoiceAdded()
    else currentVoiceAdded.value = []

    let parsedType = type.value
    let items = []
    let usedAi = false

    try {
      const ai = await api.post('/voice/parse', {
        text,
        type: type.value,
        alternatives: meta?.alternatives || []
      })
      if (ai?.items?.length) {
        usedAi = true
        parsedType = ai.type || type.value
        items = ai.items
          .map((item) => {
            const product = store.products.find((row) => row.id === Number(item.product_id))
            if (!product) return null
            return {
              product,
              qty: Number(item.qty) || 1,
              unit_price: item.unit_price != null ? Number(item.unit_price) : null,
              type: null
            }
          })
          .filter(Boolean)
      }
    } catch {
      /* local fallback below */
    }

    if (!items.length) {
      const commands = parseStockCommands(text, store.products)
      const matched = commands.filter((command) => command.product)
      if (!matched.length) {
        keyword.value = commands[0]?.keyword || text
        toast('未匹配到具体商品，请修改识别文本后点击「重新解析」', 'info')
        return
      }
      parsedType = matched.find((command) => command.type)?.type || type.value
      items = matched.map((command) => ({
        product: command.product,
        qty: command.quantity || 1,
        unit_price: command.unitPrice,
        type: command.type
      }))
    }

    const targetType = parsedType || type.value
    if (targetType !== type.value) {
      if (cart.value.length) {
        toast(`当前是${type.value === 'in' ? '入库' : '出库'}单，语音识别为${targetType === 'in' ? '入库' : '出库'}，请先切换单据类型`, 'error')
        return
      }
      applyType(targetType)
    }

    let added = 0
    let skipped = 0
    for (const item of items) {
      if (item.type && item.type !== targetType) {
        skipped += 1
        continue
      }
      if (addToCart(item.product, item.qty, item.unit_price, true)) {
        added += 1
        currentVoiceAdded.value.push({ product_id: item.product.id, qty: item.qty })
      }
    }
    if (added) {
      toast(`${usedAi ? 'AI ' : ''}语音已加入 ${added} 个商品${skipped ? `，${skipped} 个类型不同已跳过` : ''}`, 'info')
    }
  } finally {
    voiceParsing.value = false
  }
}

async function submit() {
  if (!cart.value.length) return toast('请先添加商品', 'error')
  if (cart.value.some((item) => !(Number(item.qty) > 0))) return toast('请检查商品数量', 'error')
  if (!photo.value) return toast('请先拍摄或上传出入库照片', 'error')
  submitting.value = true
  try {
    const res = await api.post('/records', {
      type: type.value,
      partner: partner.value,
      note: note.value,
      photo: photo.value,
      items: cart.value.map((item) => ({
        product_id: item.product_id,
        qty: Number(item.qty),
        unit_price: Number(item.unit_price) || 0
      }))
    })
    toast(`${type.value === 'in' ? '入库' : '出库'}成功 · 单号 ${res.no}`)
    clearCart()
    await loadProducts()
  } catch (err) {
    toast(err.message || '提交失败', 'error')
  } finally {
    submitting.value = false
  }
}

onMounted(loadProducts)
</script>

<template>
  <div class="page-stack">
    <section class="order-head">
      <div class="type-switch large">
        <button type="button" class="type-in" :class="{ active: type === 'in' }" @click="requestType('in')">
          <AppIcon name="arrow-in" :size="18" /> 入库单
          <span>采购、补货、退货入库</span>
        </button>
        <button type="button" class="type-out" :class="{ active: type === 'out' }" @click="requestType('out')">
          <AppIcon name="arrow-out" :size="18" /> 出库单
          <span>销售、领用、报损出库</span>
        </button>
      </div>
      <div class="voice-banner">
        <VoiceButton
          :label="speechText || '点击说话，例如：可乐 出库 10 罐'"
          pill
          @result="applyVoice"
          @interim="speechText = $event"
          ref="voiceRef"
          @state="voiceListening = $event"
        />
        <span class="voice-tip"><AppIcon name="spark" :size="14" /> 可连续说多个商品，如：可乐 10 罐，薯片 5 袋</span>
      </div>

      <div v-if="voiceListening || speechText || voiceParsing" class="voice-live" :class="{ listening: voiceListening }">
        <span class="voice-live-dot" />
        <div class="voice-live-body">
          <p>
            <b>{{ voiceListening ? '正在聆听' : voiceParsing ? '正在解析' : '识别文本' }}</b>
            <span v-if="voiceListening">{{ speechText || '请说出商品和数量，停顿约 5 秒自动结束；支持一句话多个商品' }}</span>
            <input
              v-else
              v-model="speechText"
              class="voice-edit-input"
              type="text"
              maxlength="160"
              :disabled="voiceParsing"
              placeholder="可修改识别文本后重新解析"
            />
          </p>
          <div v-if="!voiceListening" class="voice-edit-actions">
            <button
              type="button"
              class="voice-reparse"
              :disabled="voiceParsing || !speechText.trim()"
              @click="applyVoice(speechText, {}, { reparse: true })"
            >
              {{ voiceParsing ? 'AI 解析中…' : '重新解析' }}
            </button>
            <span class="voice-tip-mini">识别不准时可直接修改文字，重新解析会替换本次语音加入的商品</span>
          </div>
        </div>
        <button v-if="voiceListening" type="button" class="voice-done" @click="voiceRef?.stop()">完成</button>
      </div>
    </section>

    <section class="order-layout">
      <article class="card picker-card">
        <div class="card-head">
          <div>
            <h3>选择商品</h3>
            <p>共 {{ products.length }} 个可选商品</p>
          </div>
        </div>
        <div class="picker-search">
          <label class="field search-field grow">
            <AppIcon name="search" :size="17" />
            <input v-model="keyword" type="text" placeholder="搜索商品名称 / 编码 / 条码" />
            <VoiceButton @result="keyword = $event" />
          </label>
          <button type="button" class="btn btn-ghost btn-sm scan-picker-btn" @click="scanOpen = true">
            <AppIcon name="scan" :size="16" /> 扫码
          </button>
        </div>
        <div class="chip-row scroll-x">
          <button type="button" class="filter-chip" :class="{ active: !category }" @click="category = ''">全部</button>
          <button
            v-for="item in categories"
            :key="item"
            type="button"
            class="filter-chip"
            :class="{ active: category === item }"
            @click="category = item"
          >
            {{ item }}
          </button>
        </div>
        <div v-if="products.length" class="pick-grid">
          <button
            v-for="item in products"
            :key="item.id"
            type="button"
            class="pick-card"
            :class="{ disabled: type === 'out' && item.stock <= 0 }"
            @click="addToCart(item)"
          >
            <span class="pick-thumb">
              <img v-if="item.image" :src="item.image" alt="" />
              <AppIcon v-else name="box" :size="20" />
            </span>
            <span class="pick-body">
              <span class="pick-name">{{ item.name }}</span>
              <span class="pick-meta">{{ item.sku }} · {{ item.category }}</span>
              <span class="pick-bottom">
                <span class="pick-stock" :class="{ low: item.stock <= item.min_stock }">
                  库存 {{ fmtQty(item.stock) }} {{ item.unit }}
                </span>
                <span class="pick-price">{{ money(priceFor(item)) }}</span>
              </span>
            </span>
            <span class="pick-add"><AppIcon name="plus" :size="16" /></span>
          </button>
        </div>
        <p v-if="products.length > 3" class="pick-scroll-hint">
          <AppIcon name="chevron-down" :size="12" /> 上下滑动查看更多商品
        </p>
        <EmptyState v-else compact icon="search" title="没有匹配的商品" desc="换个关键词或分类试试" />
      </article>

      <article class="card cart-card">
        <div class="card-head">
          <div>
            <h3>当前单据</h3>
            <p>{{ type === 'in' ? '入库' : '出库' }} · 共 {{ cart.length }} 种 / {{ fmtQty(totalQty) }} 件</p>
          </div>
          <button v-if="cart.length" type="button" class="link-arrow danger" @click="clearCart">
            <AppIcon name="trash" :size="14" /> 清空
          </button>
        </div>

        <div v-if="cart.length" class="cart-list">
          <div v-for="item in cart" :key="item.product_id" class="cart-item">
            <span class="cart-thumb">
              <img v-if="item.image" :src="item.image" alt="" />
              <AppIcon v-else name="box" :size="18" />
            </span>
            <div class="cart-main">
              <p class="cart-name">{{ item.name }}</p>
              <p class="cart-sub">{{ item.sku }} · 库存 {{ fmtQty(item.stock) }} {{ item.unit }}</p>
              <div class="cart-controls">
                <span class="stepper small">
                  <button type="button" class="stepper-btn" @click="step(item, -1)"><AppIcon name="minus" :size="13" /></button>
                  <input v-model.number="item.qty" type="number" min="0.01" step="1" inputmode="decimal" />
                  <button type="button" class="stepper-btn" @click="step(item, 1)"><AppIcon name="plus" :size="13" /></button>
                </span>
                <span class="cart-price">
                  <span>¥</span>
                  <input v-model.number="item.unit_price" type="number" min="0" step="0.01" inputmode="decimal" />
                </span>
              </div>
            </div>
            <div class="cart-side">
              <p class="cart-amount">{{ money((Number(item.qty) || 0) * (Number(item.unit_price) || 0)) }}</p>
              <button type="button" class="icon-btn" title="移除" @click="removeItem(item)"><AppIcon name="close" :size="15" /></button>
            </div>
          </div>
        </div>
        <EmptyState
          v-else
          compact
          icon="cart"
          title="单据还是空的"
          desc="点击左侧商品加入单据，或直接语音开单"
        />

        <div class="cart-form">
          <div class="form-grid cols-2">
            <label class="field">
              <span class="field-label">{{ type === 'in' ? '供应商' : '客户 / 渠道' }}</span>
              <input v-model="partner" type="text" :placeholder="type === 'in' ? '如：城东批发部' : '如：门店零售'" maxlength="40" />
            </label>
            <label class="field">
              <span class="field-label">备注</span>
              <input v-model="note" type="text" placeholder="选填" maxlength="120" />
            </label>
          </div>
          <PhotoPicker v-model="photo" compact :label="type === 'in' ? '收货照片（必填）' : '发货照片（必填）'" />
          <p v-if="!photo" class="required-hint">出入库需拍照留档，未上传照片无法提交</p>
        </div>

        <div class="cart-total">
          <div class="cart-total-row">
            <span>合计数量</span>
            <strong>{{ fmtQty(totalQty) }} 件</strong>
          </div>
          <div class="cart-total-main">
            <span>单据金额</span>
            <strong>{{ money(totalAmount) }}</strong>
          </div>
        </div>

        <button type="button" class="btn btn-block" :class="type === 'in' ? 'btn-primary' : 'btn-blue'" :disabled="submitting || !cart.length || !photo" @click="submit">
          {{ submitting ? '提交中…' : submitLabel }}
        </button>
      </article>
    </section>

    <div class="mobile-submit-bar">
      <div>
        <span>合计金额</span>
        <strong>{{ money(totalAmount) }}</strong>
      </div>
      <button type="button" class="btn" :class="type === 'in' ? 'btn-primary' : 'btn-blue'" :disabled="submitting || !cart.length || !photo" @click="submit">
        {{ submitting ? '提交中…' : submitLabel }}
      </button>
    </div>

    <BarcodeScanner v-model="scanOpen" title="扫码开单" @detected="onBarcodeScanned" />

    <ConfirmDialog
      v-model="switchOpen"
      title="切换单据类型"
      message="切换后当前单据中的商品会被清空，确认切换吗？"
      confirm-text="确认切换"
      @confirm="confirmSwitch"
    />
  </div>
</template>
