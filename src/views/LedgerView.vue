<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { api, downloadCsv } from '../lib/api'
import { store, toast, showImage } from '../store'
import { daysAgoKey, dayKey, fmtFullDateTime, money, qty as fmtQty, typeMeta } from '../lib/format'
import AppIcon from '../components/AppIcon.vue'
import VoiceButton from '../components/VoiceButton.vue'
import EmptyState from '../components/EmptyState.vue'
import DateRangePicker from '../components/DateRangePicker.vue'
import Pagination from '../components/Pagination.vue'
import BaseModal from '../components/BaseModal.vue'

const range = ref({ from: daysAgoKey(29), to: dayKey() })
const type = ref('')
const q = ref('')
const page = ref(1)
const size = 20
const data = ref({ items: [], total: 0, summary: {} })
const loading = ref(true)
const detail = ref(null)
const detailOpen = ref(false)

let searchTimer = null

const summary = computed(() => data.value.summary || {})
const items = computed(() => data.value.items || [])

const typeTabs = [
  { key: '', label: '全部', icon: 'layers' },
  { key: 'in', label: '入库', icon: 'arrow-in' },
  { key: 'out', label: '出库', icon: 'arrow-out' },
  { key: 'adjust', label: '盘点', icon: 'refresh' }
]

const filterQuery = computed(() => {
  const params = new URLSearchParams()
  params.set('from', range.value.from)
  params.set('to', range.value.to)
  if (type.value) params.set('type', type.value)
  if (q.value.trim()) params.set('q', q.value.trim())
  return params
})

async function load() {
  loading.value = true
  try {
    const params = filterQuery.value
    params.set('page', String(page.value))
    params.set('size', String(size))
    data.value = await api.get(`/records?${params.toString()}`)
  } catch (err) {
    toast(err.message || '加载台账失败', 'error')
  } finally {
    loading.value = false
  }
}

function openDetail(item) {
  detail.value = item
  detailOpen.value = true
}

async function exportData() {
  try {
    await downloadCsv(`/records/export?${filterQuery.value.toString()}`, `进销存台账-${range.value.from}-${range.value.to}.csv`)
    toast('台账已导出为 CSV')
  } catch (err) {
    toast(err.message || '导出失败', 'error')
  }
}

watch(range, () => {
  page.value = 1
  load()
})
watch(type, () => {
  page.value = 1
  load()
})
watch(q, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    load()
  }, 320)
})
watch(page, load)
watch(
  () => store.tick,
  () => load()
)

onMounted(load)
</script>

<template>
  <div class="page-stack">
    <section class="summary-strip ledger-summary">
      <div class="strip-item">
        <span class="strip-icon tone-green"><AppIcon name="arrow-in" :size="20" /></span>
        <div>
          <p>{{ money(summary.inAmount) }}</p>
          <span>入库金额 · {{ fmtQty(summary.inQty) }} 件</span>
        </div>
      </div>
      <div class="strip-item">
        <span class="strip-icon tone-blue"><AppIcon name="arrow-out" :size="20" /></span>
        <div>
          <p>{{ money(summary.outAmount) }}</p>
          <span>出库金额 · {{ fmtQty(summary.outQty) }} 件</span>
        </div>
      </div>
      <div class="strip-item">
        <span class="strip-icon tone-amber"><AppIcon name="trend-up" :size="20" /></span>
        <div>
          <p>{{ money(summary.profit) }}</p>
          <span>预估毛利</span>
        </div>
      </div>
      <div class="strip-item">
        <span class="strip-icon tone-purple"><AppIcon name="receipt" :size="20" /></span>
        <div>
          <p>{{ data.total }} <em>条</em></p>
          <span>筛选范围内记录</span>
        </div>
      </div>
    </section>

    <section class="toolbar-card ledger-toolbar">
      <div class="toolbar-row wrap">
        <div class="segmented">
          <button
            v-for="tab in typeTabs"
            :key="tab.key"
            type="button"
            :class="{ active: type === tab.key }"
            @click="type = tab.key"
          >
            {{ tab.label }}
          </button>
        </div>
        <label class="field search-field grow">
          <AppIcon name="search" :size="17" />
          <input v-model="q" type="text" placeholder="搜索商品 / 单号 / 往来单位 / 操作人" />
          <VoiceButton @result="q = $event" />
        </label>
        <button type="button" class="btn btn-ghost" @click="exportData">
          <AppIcon name="download" :size="16" /> 导出 CSV
        </button>
      </div>
      <DateRangePicker v-model="range" />
    </section>

    <section class="card table-card">
      <div class="table-head-bar">
        <h3>库存台账</h3>
        <span>{{ range.from }} 至 {{ range.to }}</span>
      </div>

      <div v-if="items.length" class="data-table-wrap">
        <table class="data-table ledger-table">
          <thead>
            <tr>
              <th>单据 / 类型</th>
              <th>商品</th>
              <th class="num">数量</th>
              <th class="num">单价 / 金额</th>
              <th class="num">库存变化</th>
              <th>往来单位</th>
              <th>操作人 / 时间</th>
              <th>凭证</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in items" :key="item.id" class="clickable" @click="openDetail(item)">
              <td>
                <p class="doc-no">{{ item.no }}</p>
                <span class="type-badge" :class="`type-${item.type}`">{{ typeMeta(item.type).label }}</span>
              </td>
              <td>
                <p class="cell-strong">{{ item.product_name }}</p>
                <p class="cell-sub">{{ item.sku }}</p>
              </td>
              <td class="num">
                <span :class="`text-${item.type}`">{{ typeMeta(item.type).sign }}{{ fmtQty(item.qty) }}</span>
                <em class="cell-unit">{{ item.unit }}</em>
              </td>
              <td class="num">
                <p class="cell-strong">{{ money(item.amount) }}</p>
                <p class="cell-sub">单价 {{ money(item.unit_price) }}</p>
              </td>
              <td class="num">
                <span class="stock-flow">{{ fmtQty(item.before_stock) }} → {{ fmtQty(item.after_stock) }}</span>
              </td>
              <td>{{ item.partner || '-' }}</td>
              <td>
                <p class="cell-strong">{{ item.operator || '-' }}</p>
                <p class="cell-sub">{{ fmtFullDateTime(item.created_at) }}</p>
              </td>
              <td>
                <button v-if="item.photo" type="button" class="photo-thumb" @click.stop="showImage(item.photo)">
                  <img :src="item.photo" alt="凭证" />
                </button>
                <span v-else class="cell-sub">无</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="items.length" class="ledger-cards">
        <button v-for="item in items" :key="item.id" type="button" class="ledger-card-item" @click="openDetail(item)">
          <div class="lc-head">
            <span class="type-badge" :class="`type-${item.type}`">{{ typeMeta(item.type).label }}</span>
            <span class="doc-no">{{ item.no }}</span>
            <span class="lc-amount">{{ money(item.amount) }}</span>
          </div>
          <div class="lc-body">
            <p class="cell-strong">{{ item.product_name }}</p>
            <p class="cell-sub">{{ fmtFullDateTime(item.created_at) }} · {{ item.operator }}</p>
          </div>
          <div class="lc-foot">
            <span :class="`text-${item.type}`">{{ typeMeta(item.type).sign }}{{ fmtQty(item.qty) }} {{ item.unit }}</span>
            <span>库存 {{ fmtQty(item.before_stock) }} → {{ fmtQty(item.after_stock) }}</span>
            <span v-if="item.partner">{{ item.partner }}</span>
          </div>
        </button>
      </div>

      <EmptyState
        v-if="!items.length && !loading"
        icon="receipt"
        title="该范围内暂无记录"
        desc="调整筛选条件，或去开单中心记录第一笔业务"
      />

      <Pagination v-model:page="page" :total="data.total" :size="size" />
    </section>

    <BaseModal v-model="detailOpen" size="md" title="台账详情" :subtitle="detail?.no">
      <div v-if="detail" class="detail-panel">
        <div class="detail-head">
          <span class="type-badge big" :class="`type-${detail.type}`">{{ typeMeta(detail.type).label }}</span>
          <div class="detail-amount">
            <span>金额</span>
            <strong>{{ money(detail.amount) }}</strong>
          </div>
        </div>
        <div class="detail-grid">
          <div><span>商品</span><p>{{ detail.product_name }}</p></div>
          <div><span>商品编码</span><p>{{ detail.sku || '-' }}</p></div>
          <div><span>数量</span><p>{{ typeMeta(detail.type).sign }}{{ fmtQty(detail.qty) }} {{ detail.unit }}</p></div>
          <div><span>单价</span><p>{{ money(detail.unit_price) }}</p></div>
          <div><span>库存变化</span><p>{{ fmtQty(detail.before_stock) }} → {{ fmtQty(detail.after_stock) }}</p></div>
          <div><span>{{ detail.type === 'in' ? '供应商' : '客户 / 渠道' }}</span><p>{{ detail.partner || '-' }}</p></div>
          <div><span>操作人</span><p>{{ detail.operator || '-' }}</p></div>
          <div><span>记录时间</span><p>{{ fmtFullDateTime(detail.created_at) }}</p></div>
        </div>
        <div v-if="detail.note" class="detail-note">
          <span>备注</span>
          <p>{{ detail.note }}</p>
        </div>
        <div v-if="detail.photo" class="detail-photo">
          <span>凭证照片</span>
          <button type="button" class="photo-large" @click="showImage(detail.photo)">
            <img :src="detail.photo" alt="凭证照片" />
          </button>
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-ghost" @click="detailOpen = false">关闭</button>
      </template>
    </BaseModal>
  </div>
</template>
