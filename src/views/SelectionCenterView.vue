<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { api } from '../lib/api'
import { store, toast, loadProducts } from '../store'
import { money, fmtFullDateTime } from '../lib/format'
import AppIcon from '../components/AppIcon.vue'
import EmptyState from '../components/EmptyState.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'

const tab = ref('build')
const records = ref([])
const loadingRecords = ref(false)
const saving = ref(false)
const editingId = ref(null)
const editingTitle = ref('')
const deleteTarget = ref(null)
const deleting = ref(false)
const expanded = ref([])

const AWARD_NAMES = ['一等奖', '二等奖', '三等奖', '四等奖', '参与奖', '纪念奖']

const form = reactive({ need: '', title: '', budget: '' })

function newItem() {
  return { product_id: '', qty: 1 }
}

function newTier(index) {
  return { award: AWARD_NAMES[index] || `奖项${index + 1}`, items: [newItem()] }
}

const tiers = ref([newTier(0), newTier(1)])

const productById = computed(() => {
  const map = new Map()
  for (const product of store.products || []) map.set(Number(product.id), product)
  return map
})

function priceOf(product) {
  if (!product) return 0
  const sale = Number(product.sale_price)
  if (Number.isFinite(sale) && sale > 0) return sale
  const purchase = Number(product.purchase_price)
  return Number.isFinite(purchase) && purchase > 0 ? purchase : 0
}

function coverOf(product) {
  if (!product) return ''
  let list = []
  if (Array.isArray(product.images)) list = product.images
  else {
    const text = String(product.images || '').trim()
    if (text.startsWith('[')) {
      try {
        list = JSON.parse(text)
      } catch {
        list = []
      }
    }
  }
  const first = Array.isArray(list) ? list.find((item) => String(item || '').trim()) : ''
  return String(first || product.image || '').trim()
}

function productOptions(tier) {
  const used = new Set(tier.items.map((item) => String(item.product_id)).filter(Boolean))
  return (store.products || []).map((product) => ({
    id: Number(product.id),
    label: `${product.name} · ${money(priceOf(product))}/${product.unit || '件'}${used.has(String(Number(product.id))) ? '（本档已选）' : ''}`,
    price: priceOf(product),
    unit: product.unit || '件',
    name: product.name,
    image: coverOf(product),
    category: product.category || ''
  }))
}

function tierAmount(tier) {
  return tier.items.reduce((sum, item) => {
    const product = productById.value.get(Number(item.product_id))
    if (!product) return sum
    return sum + priceOf(product) * (Number(item.qty) || 0)
  }, 0)
}

const totalCost = computed(() => tiers.value.reduce((sum, tier) => sum + tierAmount(tier), 0))
const totalQty = computed(() =>
  tiers.value.reduce(
    (sum, tier) => sum + tier.items.reduce((acc, item) => acc + (Number(item.qty) || 0), 0),
    0
  )
)
const budgetNum = computed(() => Number(form.budget) || 0)
const budgetOk = computed(() => {
  if (!budgetNum.value) return null
  return totalCost.value >= budgetNum.value * 0.8 && totalCost.value <= budgetNum.value * 1.2
})
const pickedCount = computed(() =>
  tiers.value.reduce((sum, tier) => sum + tier.items.filter((item) => item.product_id).length, 0)
)

function addTier() {
  if (tiers.value.length >= 6) return
  tiers.value.push(newTier(tiers.value.length))
}

function removeTier(index) {
  if (tiers.value.length <= 1) return
  tiers.value.splice(index, 1)
}

function addItem(tier) {
  if (tier.items.length >= 6) return
  tier.items.push(newItem())
}

function removeItem(tier, index) {
  tier.items.splice(index, 1)
  if (!tier.items.length) tier.items.push(newItem())
}

function buildTiers() {
  const built = []
  for (const tier of tiers.value) {
    const items = []
    for (const item of tier.items) {
      const product = productById.value.get(Number(item.product_id))
      if (!product) continue
      const qty = Math.max(1, Math.floor(Number(item.qty) || 1))
      items.push({
        product_id: Number(product.id),
        name: product.name,
        category: product.category || '',
        unit: product.unit || '件',
        image: coverOf(product),
        qty,
        unit_price: priceOf(product),
        subtotal: Math.round(priceOf(product) * qty * 100) / 100
      })
    }
    if (!items.length) continue
    built.push({
      award: tier.award.trim() || `奖项${built.length + 1}`,
      amount: Math.round(items.reduce((sum, entry) => sum + entry.subtotal, 0) * 100) / 100,
      quantity: items.reduce((sum, entry) => sum + entry.qty, 0),
      items
    })
  }
  return built
}

function resetForm() {
  editingId.value = null
  editingTitle.value = ''
  form.need = ''
  form.title = ''
  form.budget = ''
  tiers.value = [newTier(0), newTier(1)]
}

function startEdit(record) {
  editingId.value = record.id
  editingTitle.value = record.title
  form.need = record.need || ''
  form.title = record.title || ''
  form.budget = record.budget ? String(record.budget) : ''
  const source = Array.isArray(record.tiers) ? record.tiers : []
  tiers.value = source.length
    ? source.map((tier) => ({
        award: tier.award || '',
        items: (Array.isArray(tier.items) ? tier.items : []).map((item) => ({
          product_id: item.product_id,
          qty: item.qty
        }))
      }))
    : [newTier(0), newTier(1)]
  tab.value = 'build'
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function savePlan() {
  if (saving.value) return
  const built = buildTiers()
  if (!built.length) {
    toast('请至少为一个奖项选择商品', 'error')
    return
  }
  saving.value = true
  const payload = {
    title: form.title.trim(),
    need: form.need.trim(),
    budget: budgetNum.value,
    tiers: built
  }
  try {
    if (editingId.value) {
      const record = records.value.find((item) => item.id === editingId.value)
      payload.reason = record?.reason || '自主搭配的活动奖品方案'
      payload.source = record?.source || 'manual'
      await api.put(`/gift-plans/${editingId.value}`, payload)
      toast('方案已更新')
    } else {
      payload.reason = '自主搭配的活动奖品方案'
      payload.source = 'manual'
      await api.post('/gift-plans', payload)
      toast('方案已保存到选品中心')
    }
    resetForm()
    await loadRecords()
    tab.value = 'records'
  } catch (err) {
    toast(err.message || '保存失败', 'error')
  } finally {
    saving.value = false
  }
}

async function loadRecords() {
  loadingRecords.value = true
  try {
    const data = await api.get('/gift-plans')
    records.value = data.items || []
  } catch (err) {
    toast(err.message || '记录加载失败', 'error')
  } finally {
    loadingRecords.value = false
  }
}

function toggleExpand(id) {
  const index = expanded.value.indexOf(id)
  if (index >= 0) expanded.value.splice(index, 1)
  else expanded.value.push(id)
}

function askDelete(record) {
  deleteTarget.value = record
}

async function confirmDelete() {
  if (!deleteTarget.value || deleting.value) return
  deleting.value = true
  try {
    await api.del(`/gift-plans/${deleteTarget.value.id}`)
    records.value = records.value.filter((item) => item.id !== deleteTarget.value.id)
    toast('记录已删除')
    deleteTarget.value = null
  } catch (err) {
    toast(err.message || '删除失败', 'error')
  } finally {
    deleting.value = false
  }
}

function sourceLabel(source) {
  return source === 'manual' ? '自主搭配' : 'AI 智能'
}

watch(tab, (next) => {
  if (next === 'records') loadRecords()
})

onMounted(() => {
  if (!store.products.length) loadProducts()
  loadRecords()
})
</script>

<template>
  <div class="page-stack">
    <section class="summary-strip sel-summary">
      <div class="strip-item">
        <span class="strip-icon tone-blue"><AppIcon name="star" :size="20" /></span>
        <div>
          <p>{{ records.length }} <em>个</em></p>
          <span>收藏方案</span>
        </div>
      </div>
      <div class="strip-item">
        <span class="strip-icon tone-green"><AppIcon name="wallet" :size="20" /></span>
        <div>
          <p>{{ money(records.reduce((sum, item) => sum + Number(item.total || 0), 0)) }}</p>
          <span>收藏方案成本合计</span>
        </div>
      </div>
      <div class="strip-item">
        <span class="strip-icon tone-purple"><AppIcon name="edit" :size="20" /></span>
        <div>
          <p>{{ records.filter((item) => item.source === 'manual').length }} <em>个</em></p>
          <span>自主搭配方案</span>
        </div>
      </div>
      <div class="strip-item">
        <span class="strip-icon tone-amber"><AppIcon name="spark" :size="20" /></span>
        <div>
          <p>{{ pickedCount }} <em>件</em></p>
          <span>当前搭配商品数</span>
        </div>
      </div>
    </section>

    <div class="sel-tabs">
      <button type="button" class="sel-tab" :class="{ active: tab === 'build' }" @click="tab = 'build'">
        <AppIcon name="edit" :size="14" />
        自主搭配
      </button>
      <button type="button" class="sel-tab" :class="{ active: tab === 'records' }" @click="tab = 'records'">
        <AppIcon name="star" :size="14" />
        收藏记录
        <em v-if="records.length">{{ records.length }}</em>
      </button>
    </div>

    <section v-if="tab === 'build'" class="sel-build">
      <p v-if="editingId" class="sel-edit-note">
        <AppIcon name="edit" :size="13" />
        正在修改「{{ editingTitle }}」，保存后将覆盖原记录
        <button type="button" class="sel-link" @click="resetForm">取消修改</button>
      </p>
      <div class="sel-form">
        <label class="sel-field">
          <span>活动需求</span>
          <input v-model="form.need" type="text" maxlength="100" placeholder="例如：员工中秋福利，偏实用" />
        </label>
        <label class="sel-field">
          <span>方案名称</span>
          <input v-model="form.title" type="text" maxlength="30" placeholder="留空则按档位数自动生成" />
        </label>
        <label class="sel-field sel-budget">
          <span>总预算（元）</span>
          <input v-model="form.budget" type="number" min="0" placeholder="例如 500" />
        </label>
      </div>

      <section v-for="(tier, tierIndex) in tiers" :key="tierIndex" class="sel-tier">
        <header class="sel-tier-head">
          <input v-model="tier.award" type="text" maxlength="16" class="sel-award" :aria-label="`奖项${tierIndex + 1}名称`" />
          <span class="sel-tier-amount">{{ money(tierAmount(tier)) }}</span>
          <button
            type="button"
            class="sel-tier-remove"
            :disabled="tiers.length <= 1"
            :aria-label="`删除${tier.award}`"
            @click="removeTier(tierIndex)"
          >
            <AppIcon name="trash" :size="14" />
          </button>
        </header>

        <div v-for="(item, itemIndex) in tier.items" :key="itemIndex" class="sel-item">
          <select v-model="item.product_id" class="sel-product" aria-label="选择商品">
            <option value="">选择商品…</option>
            <option v-for="option in productOptions(tier)" :key="option.id" :value="String(option.id)">
              {{ option.label }}
            </option>
          </select>
          <input v-model.number="item.qty" type="number" min="1" class="sel-qty" aria-label="数量" />
          <span class="sel-subtotal">
            {{
              productById.get(Number(item.product_id))
                ? money(priceOf(productById.get(Number(item.product_id))) * (Number(item.qty) || 0))
                : '—'
            }}
          </span>
          <button type="button" class="sel-item-remove" :aria-label="`移除商品`" @click="removeItem(tier, itemIndex)">
            <AppIcon name="close" :size="13" />
          </button>
        </div>

        <button type="button" class="sel-add-item" @click="addItem(tier)">
          <AppIcon name="plus" :size="13" />
          添加商品
        </button>
      </section>

      <div class="sel-build-foot">
        <button type="button" class="btn btn-ghost" @click="addTier">
          <AppIcon name="plus" :size="14" />
          增加奖项
        </button>
        <div class="sel-total">
          <span>
            <span class="sel-total-cost">总成本 {{ money(totalCost) }}</span>
            <span class="sel-total-qty"> · 总数量 {{ totalQty }} 件</span>
          </span>
          <span v-if="budgetOk === null" class="sel-range">填写预算后自动核算区间</span>
          <span v-else-if="budgetOk" class="sel-range ok">在预算 80%~120% 区间内</span>
          <span v-else class="sel-range bad">
            {{ totalCost > budgetNum * 1.2 ? '超出预算上限' : '低于预算下限' }}（{{ money(budgetNum * 0.8) }}~{{ money(budgetNum * 1.2) }}）
          </span>
        </div>
        <button type="button" class="btn btn-primary" :disabled="saving || !pickedCount" @click="savePlan">
          {{ saving ? '保存中…' : editingId ? '保存修改' : '保存方案' }}
        </button>
      </div>
    </section>

    <section v-else class="sel-records">
      <p v-if="loadingRecords" class="sel-loading">记录加载中…</p>
      <EmptyState
        v-else-if="!records.length"
        icon="star"
        title="暂无收藏方案"
        desc="在 AI 选品中收藏方案，或用自主搭配保存组合"
      />
      <article v-for="record in records" :key="record.id" class="sel-record">
        <header class="sel-record-head">
          <strong>{{ record.title }}</strong>
          <span class="sel-source" :class="record.source">{{ sourceLabel(record.source) }}</span>
          <span class="sel-record-total">总成本 {{ money(record.total) }}</span>
        </header>
        <p class="sel-record-meta">
          {{ record.need || '未填写活动需求' }} · 预算 {{ money(record.budget) }} · 共 {{ record.quantity }} 件 ·
          {{ fmtFullDateTime(record.created_at) }}
        </p>
        <div class="sel-record-tiers">
          <span v-for="tier in record.tiers" :key="tier.award" class="sel-tier-chip">
            {{ tier.award }} · {{ tier.quantity }} 件 · {{ money(tier.amount) }}
          </span>
        </div>
        <div class="sel-record-actions">
          <button type="button" class="sel-link" @click="toggleExpand(record.id)">
            <AppIcon :name="expanded.includes(record.id) ? 'eye' : 'eye'" :size="13" />
            {{ expanded.includes(record.id) ? '收起明细' : '查看明细' }}
          </button>
          <button type="button" class="sel-link" @click="startEdit(record)">
            <AppIcon name="edit" :size="13" />
            修改
          </button>
          <button type="button" class="sel-link danger" @click="askDelete(record)">
            <AppIcon name="trash" :size="13" />
            删除
          </button>
        </div>
        <div v-if="expanded.includes(record.id)" class="sel-record-detail">
          <section v-for="tier in record.tiers" :key="tier.award" class="sel-detail-tier">
            <p class="sel-detail-award">{{ tier.award }}</p>
            <div v-for="item in tier.items" :key="`${tier.award}-${item.product_id}`" class="sel-detail-item">
              <span class="sel-thumb">
                <img v-if="item.image" :src="item.image" :alt="item.name" loading="lazy" />
                <span v-else class="sel-thumb-empty"><AppIcon name="image" :size="14" /></span>
              </span>
              <span class="sel-detail-info">
                <span class="sel-detail-name">{{ item.name }}</span>
                <span class="sel-detail-meta">
                  ×{{ item.qty }} · {{ money(item.unit_price) }}/{{ item.unit }} · 小计 {{ money(item.subtotal) }}
                </span>
              </span>
            </div>
          </section>
          <p v-if="record.reason" class="sel-detail-reason">{{ record.reason }}</p>
        </div>
      </article>
    </section>

    <ConfirmDialog
      v-model="deleteTarget"
      title="删除收藏方案"
      :message="`确定删除「${deleteTarget?.title || ''}」吗？删除后不可恢复。`"
      confirm-text="删除"
      danger
      :loading="deleting"
      @confirm="confirmDelete"
    />
  </div>
</template>