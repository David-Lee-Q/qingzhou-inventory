<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { downloadCsv } from '../lib/api'
import { loadProducts, store, toast } from '../store'
import { dayKey, fmtDateTime, money, qty as fmtQty, smartMoney } from '../lib/format'
import AppIcon from '../components/AppIcon.vue'
import VoiceButton from '../components/VoiceButton.vue'
import QuickStockModal from '../components/QuickStockModal.vue'
import EmptyState from '../components/EmptyState.vue'

const search = ref('')
const category = ref('')
const lowOnly = ref(false)
const sortBy = ref('stock')
const refreshing = ref(false)
const lastRefresh = ref(Date.now())
const quickOpen = ref(false)
const quickType = ref('in')
const quickProduct = ref(null)
let refreshTimer = null

const products = computed(() => store.products)
const categories = computed(() =>
  [...new Set(products.value.map((item) => item.category || '未分类'))].sort((a, b) => a.localeCompare(b, 'zh-CN'))
)

const summary = computed(() => {
  const rows = products.value
  return {
    productCount: rows.length,
    categoryCount: categories.value.length,
    totalStock: rows.reduce((sum, item) => sum + (Number(item.stock) || 0), 0),
    stockCost: rows.reduce((sum, item) => sum + (Number(item.stock_value) || 0), 0),
    stockRetail: rows.reduce((sum, item) => sum + (Number(item.retail_value) || 0), 0),
    lowCount: rows.filter((item) => Number(item.stock) <= Number(item.min_stock)).length
  }
})

const categoryStats = computed(() => {
  const map = new Map()
  for (const item of products.value) {
    const key = item.category || '未分类'
    const row = map.get(key) || { category: key, count: 0, stock: 0, value: 0, retail: 0, low: 0 }
    row.count += 1
    row.stock += Number(item.stock) || 0
    row.value += Number(item.stock_value) || 0
    row.retail += Number(item.retail_value) || 0
    if (Number(item.stock) <= Number(item.min_stock)) row.low += 1
    map.set(key, row)
  }
  return [...map.values()].sort((a, b) => b.value - a.value)
})

const maxCategoryValue = computed(() => Math.max(1, ...categoryStats.value.map((item) => item.value)))

const lowStock = computed(() =>
  products.value
    .filter((item) => Number(item.stock) <= Number(item.min_stock))
    .sort((a, b) => a.stock - a.min_stock - (b.stock - b.min_stock))
)

const list = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  let rows = products.value.filter((item) => {
    if (category.value && item.category !== category.value) return false
    if (lowOnly.value && Number(item.stock) > Number(item.min_stock)) return false
    if (!keyword) return true
    return [item.name, item.sku, item.barcode, item.sn, item.category].some((value) =>
      String(value || '').toLowerCase().includes(keyword)
    )
  })
  rows = [...rows]
  if (sortBy.value === 'stock') rows.sort((a, b) => a.stock - b.stock)
  else if (sortBy.value === 'value') rows.sort((a, b) => b.stock_value - a.stock_value)
  else if (sortBy.value === 'name') rows.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  return rows
})

const lastSyncText = computed(() => {
  const ts = Math.max(store.lastSync || 0, lastRefresh.value)
  return ts ? fmtDateTime(new Date(ts).toISOString()) : '刚刚'
})

const statCards = computed(() => [
  {
    label: '商品种类',
    value: fmtQty(summary.value.categoryCount),
    foot: `共 ${fmtQty(summary.value.productCount)} 个商品`,
    icon: 'layers',
    tone: 'green'
  },
  {
    label: '库存总量',
    value: fmtQty(summary.value.totalStock),
    foot: `覆盖 ${summary.value.categoryCount} 个分类`,
    icon: 'boxOpen',
    tone: 'blue'
  },
  {
    label: '库存成本',
    value: smartMoney(summary.value.stockCost),
    foot: `零售货值 ${smartMoney(summary.value.stockRetail)}`,
    icon: 'wallet',
    tone: 'purple'
  },
  {
    label: '补货预警',
    value: fmtQty(summary.value.lowCount),
    foot: summary.value.lowCount ? '低于安全库存' : '库存水位健康',
    icon: 'alert',
    tone: 'amber'
  }
])

function openQuick(type, product = null) {
  quickType.value = type
  quickProduct.value = product
  quickOpen.value = true
}

async function refresh() {
  if (refreshing.value) return
  refreshing.value = true
  await loadProducts()
  lastRefresh.value = Date.now()
  refreshing.value = false
  toast('库存数据已刷新', 'info')
}

async function exportList() {
  const params = new URLSearchParams()
  if (search.value.trim()) params.set('q', search.value.trim())
  if (category.value) params.set('category', category.value)
  if (lowOnly.value) params.set('low', '1')
  try {
    await downloadCsv(`/inventory/export?${params.toString()}`, `库存清单-${dayKey()}.csv`)
    toast('库存清单已导出')
  } catch (err) {
    toast(err.message || '导出失败', 'error')
  }
}

onMounted(() => {
  loadProducts()
  refreshTimer = setInterval(() => {
    loadProducts()
    lastRefresh.value = Date.now()
  }, 30000)
})

onBeforeUnmount(() => {
  clearInterval(refreshTimer)
})
</script>

<template>
  <div class="page-stack">
    <section class="stat-grid">
      <article v-for="card in statCards" :key="card.label" class="stat-card" :class="`tone-${card.tone}`">
        <div class="stat-top">
          <span class="stat-icon"><AppIcon :name="card.icon" :size="21" /></span>
          <span class="stat-label">{{ card.label }}</span>
        </div>
        <p class="stat-value">{{ card.value }}</p>
        <p class="stat-foot">{{ card.foot }}</p>
      </article>
    </section>

    <section class="toolbar-card inventory-toolbar">
      <div class="toolbar-row wrap">
        <span class="inv-live" :class="{ online: store.online }">
          <i />
          {{ store.online ? '实时同步中' : '同步连接中' }}
        </span>
        <span class="inv-last">最近同步 {{ lastSyncText }}</span>
        <span class="grow" />
        <button type="button" class="btn btn-ghost" :disabled="refreshing" @click="refresh">
          <AppIcon name="refresh" :size="16" :class="{ spin: refreshing }" />
          {{ refreshing ? '刷新中…' : '刷新库存' }}
        </button>
        <button type="button" class="btn btn-primary" @click="exportList">
          <AppIcon name="download" :size="16" /> 导出库存清单
        </button>
      </div>
      <div class="toolbar-row wrap">
        <label class="field search-field grow">
          <AppIcon name="search" :size="17" />
          <input v-model="search" type="text" placeholder="搜索名称 / 编码 / 条码 / SN / 分类" />
          <VoiceButton @result="search = $event" />
        </label>
        <select v-model="sortBy" class="select">
          <option value="stock">库存从低到高</option>
          <option value="value">库存价值从高到低</option>
          <option value="name">按名称排序</option>
        </select>
        <button type="button" class="filter-chip warning" :class="{ active: lowOnly }" @click="lowOnly = !lowOnly">
          <AppIcon name="alert" :size="14" /> 仅看预警
        </button>
      </div>
      <div class="chip-row scroll-x">
        <button type="button" class="filter-chip" :class="{ active: !category }" @click="category = ''">全部分类</button>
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
    </section>

    <section class="content-grid wide-left">
      <article class="card table-card">
        <div class="table-head-bar">
          <div>
            <h3>实时库存清单</h3>
            <p class="table-sub">当前筛选 {{ list.length }} 个商品</p>
          </div>
          <span>{{ summary.productCount }} 个商品 · {{ store.online ? '实时更新' : '连接中' }}</span>
        </div>

        <div v-if="list.length" class="data-table-wrap">
          <table class="data-table inventory-table">
            <thead>
              <tr>
                <th>商品</th>
                <th>分类</th>
                <th class="num">库存 / 安全</th>
                <th>状态</th>
                <th class="num">库存成本</th>
                <th class="num">零售货值</th>
                <th>条码 / SN</th>
                <th>更新时间</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in list" :key="item.id">
                <td>
                  <div class="product-cell">
                    <span class="product-thumb">
                      <img v-if="item.image" :src="item.image" alt="" />
                      <AppIcon v-else name="box" :size="19" />
                    </span>
                    <div class="product-meta">
                      <p class="product-name">{{ item.name }}</p>
                      <p class="product-sub">{{ item.sku }} · {{ item.spec || item.unit }}</p>
                    </div>
                  </div>
                </td>
                <td><span class="tag">{{ item.category }}</span></td>
                <td class="num">
                  <span class="stock-value" :class="{ low: item.stock <= item.min_stock }">
                    {{ fmtQty(item.stock) }} <em>{{ item.unit }}</em>
                  </span>
                  <p class="cell-sub">安全 {{ fmtQty(item.min_stock) }}</p>
                </td>
                <td>
                  <span class="badge" :class="item.stock <= item.min_stock ? 'badge-red' : 'badge-green'">
                    {{ item.stock <= item.min_stock ? '需补货' : '正常' }}
                  </span>
                </td>
                <td class="num">{{ money(item.stock_value) }}</td>
                <td class="num">{{ money(item.retail_value) }}</td>
                <td>
                  <span v-if="item.barcode || item.sn" class="code-stack">
                    <em v-if="item.barcode">条码 {{ item.barcode }}</em>
                    <strong v-if="item.sn">SN {{ item.sn }}</strong>
                  </span>
                  <span v-else class="cell-sub">未填写</span>
                </td>
                <td class="muted-cell">{{ fmtDateTime(item.updated_at) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="list.length" class="product-cards inventory-cards">
          <div v-for="item in list" :key="item.id" class="product-card-item">
            <div class="pc-top">
              <span class="product-thumb large">
                <img v-if="item.image" :src="item.image" alt="" />
                <AppIcon v-else name="box" :size="22" />
              </span>
              <div class="pc-info">
                <p class="product-name">{{ item.name }}</p>
                <p class="product-sub">{{ item.sku }} · {{ item.category }}</p>
                <p v-if="item.barcode || item.sn" class="pc-codes">
                  <span v-if="item.barcode">条码 {{ item.barcode }}</span>
                  <span v-if="item.sn">SN {{ item.sn }}</span>
                </p>
                <div class="pc-stock">
                  <span class="stock-value" :class="{ low: item.stock <= item.min_stock }">
                    {{ fmtQty(item.stock) }} <em>{{ item.unit }}</em>
                  </span>
                  <span class="badge" :class="item.stock <= item.min_stock ? 'badge-red' : 'badge-green'">
                    {{ item.stock <= item.min_stock ? '需补货' : '正常' }}
                  </span>
                </div>
              </div>
              <div class="pc-price">
                <strong>{{ money(item.stock_value) }}</strong>
                <span>库存成本</span>
              </div>
            </div>
            <div class="pc-foot">
              <button v-if="item.stock <= item.min_stock" type="button" class="mini-btn in" @click="openQuick('in', item)">
                <AppIcon name="plus" :size="14" /> 补货
              </button>
              <span class="pc-update">更新于 {{ fmtDateTime(item.updated_at) }}</span>
            </div>
          </div>
        </div>

        <EmptyState
          v-if="!list.length"
          icon="boxOpen"
          title="没有匹配的库存商品"
          :desc="search || category || lowOnly ? '换个关键词或筛选条件试试' : '商品入库后会显示在这里'"
        />
      </article>

      <div class="side-stack">
        <article class="card">
          <div class="card-head">
            <div>
              <h3>分类库存统计</h3>
              <p>按分类统计库存成本</p>
            </div>
          </div>
          <div v-if="categoryStats.length" class="inv-category-list">
            <div v-for="item in categoryStats" :key="item.category" class="inv-category-row">
              <div class="inv-category-line">
                <span>{{ item.category }}</span>
                <strong>{{ smartMoney(item.value) }}</strong>
              </div>
              <span class="inv-category-bar">
                <i :style="{ width: `${(item.value / maxCategoryValue) * 100}%` }" />
              </span>
              <div class="inv-category-meta">
                <span>{{ item.count }} 个商品</span>
                <span>库存 {{ fmtQty(item.stock) }}</span>
                <span v-if="item.low" class="warn">预警 {{ item.low }}</span>
              </div>
            </div>
          </div>
          <p v-else class="inv-empty">暂无库存分类数据</p>
        </article>

        <article class="card">
          <div class="card-head">
            <div>
              <h3>补货提醒</h3>
              <p>{{ lowStock.length ? `${lowStock.length} 个商品低于安全库存` : '库存水位健康' }}</p>
            </div>
          </div>
          <div v-if="lowStock.length" class="low-list">
            <div v-for="item in lowStock.slice(0, 8)" :key="item.id" class="low-item">
              <span class="low-thumb">
                <img v-if="item.image" :src="item.image" alt="" />
                <AppIcon v-else name="box" :size="18" />
              </span>
              <div class="low-info">
                <p class="low-name">{{ item.name }}</p>
                <div class="low-bar">
                  <i :style="{ width: `${Math.min(100, (item.stock / Math.max(item.min_stock, 1)) * 100)}%` }" />
                </div>
                <p class="low-meta">库存 {{ fmtQty(item.stock) }} / 安全 {{ fmtQty(item.min_stock) }} {{ item.unit }}</p>
              </div>
              <button type="button" class="btn btn-soft btn-sm" @click="openQuick('in', item)">补货</button>
            </div>
          </div>
          <div v-else class="healthy-state">
            <span class="healthy-icon"><AppIcon name="check" :size="26" /></span>
            <p>全部商品库存正常</p>
            <span>继续保持良好的补货节奏</span>
          </div>
        </article>
      </div>
    </section>

    <QuickStockModal v-model="quickOpen" :type="quickType" :product="quickProduct" @saved="refresh" />
  </div>
</template>
