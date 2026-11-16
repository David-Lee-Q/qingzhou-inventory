<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { api } from '../lib/api'
import { store, toast } from '../store'
import {
  dayKey,
  fmtDayLabel,
  fmtDateTime,
  greeting,
  money,
  qty as fmtQty,
  smartMoney,
  typeMeta,
  weekday
} from '../lib/format'
import AppIcon from '../components/AppIcon.vue'
import TrendChart from '../components/TrendChart.vue'
import DonutChart from '../components/DonutChart.vue'
import EmptyState from '../components/EmptyState.vue'
import QuickStockModal from '../components/QuickStockModal.vue'

const data = ref(null)
const loading = ref(true)
const days = ref(7)
const quickOpen = ref(false)
const quickType = ref('in')
const quickProduct = ref(null)

const todayLabel = computed(() => `${fmtDayLabel(dayKey())} ${weekday()}`)
const summary = computed(() => data.value?.summary || {})
const lowStock = computed(() => data.value?.lowStock || [])
const recent = computed(() => data.value?.recent || [])
const topProducts = computed(() => data.value?.topProducts || [])
const categories = computed(() => data.value?.categories || [])
const trend = computed(() => data.value?.trend || [])

const categoryItems = computed(() =>
  categories.value.map((c) => ({ label: c.category || '未分类', value: Number(c.value) || 0, count: c.count }))
)

const maxTopQty = computed(() => Math.max(1, ...topProducts.value.map((p) => Number(p.qty) || 0)))

const statCards = computed(() => [
  {
    label: '库存总值',
    value: smartMoney(summary.value.stockCost),
    foot: `零售货值 ${smartMoney(summary.value.stockRetail)}`,
    icon: 'wallet',
    tone: 'green'
  },
  {
    label: '商品种类',
    value: fmtQty(categories.value.length),
    foot: `共 ${fmtQty(summary.value.productCount)} 个商品${summary.value.lowCount ? ` · ${summary.value.lowCount} 项预警` : ''}`,
    icon: 'boxOpen',
    tone: 'blue'
  },
  {
    label: '库存总量',
    value: fmtQty(summary.value.totalStock),
    foot: `覆盖 ${categories.value.length} 个分类`,
    icon: 'layers',
    tone: 'purple'
  },
  {
    label: '今日毛利',
    value: money(summary.value.todayProfit),
    foot: `出库额 ${money(summary.value.todayOutAmount)}`,
    icon: 'trend-up',
    tone: 'amber'
  }
])

async function load() {
  try {
    data.value = await api.get(`/dashboard?days=${days.value}`)
  } catch (err) {
    toast(err.message || '加载失败', 'error')
  } finally {
    loading.value = false
  }
}

function openQuick(type, product = null) {
  quickType.value = type
  quickProduct.value = product
  quickOpen.value = true
}

onMounted(load)
watch(days, load)
watch(
  () => store.tick,
  () => load()
)
</script>

<template>
  <div class="page-stack">
    <section class="hero-grid">
      <article class="welcome-card">
        <div class="welcome-copy">
          <p class="welcome-eyebrow">{{ todayLabel }}</p>
          <h2>{{ greeting() }}，{{ store.user?.name || '管理员' }}</h2>
          <p class="welcome-desc">
            <template v-if="summary.lowCount">
              有 <strong>{{ summary.lowCount }}</strong> 个商品低于安全库存，建议尽快补货。
            </template>
            <template v-else> 库存水位健康，今天也一起把生意经营得更好。 </template>
          </p>
          <div class="welcome-actions">
            <button type="button" class="btn btn-light" @click="openQuick('in')">
              <AppIcon name="arrow-in" :size="17" /> 入库开单
            </button>
            <button type="button" class="btn btn-glass" @click="openQuick('out')">
              <AppIcon name="arrow-out" :size="17" /> 出库开单
            </button>
            <RouterLink to="/ledger" class="welcome-link">
              查看台账 <AppIcon name="chevron-right" :size="15" />
            </RouterLink>
          </div>
        </div>
        <div class="welcome-orbit">
          <span class="orbit-ring ring-1" />
          <span class="orbit-ring ring-2" />
          <div class="orbit-core">
            <AppIcon name="sync" :size="26" />
            <span>{{ store.online ? '实时同步' : '连接中' }}</span>
          </div>
          <span class="orbit-chip chip-a"><AppIcon name="mic" :size="14" /> 语音开单</span>
          <span class="orbit-chip chip-b"><AppIcon name="camera" :size="14" /> 拍照记账</span>
        </div>
      </article>

      <article class="today-card">
        <div class="card-head">
          <div>
            <h3>今日速览</h3>
            <p>数据实时更新</p>
          </div>
          <RouterLink to="/stats" class="link-arrow">统计 <AppIcon name="chevron-right" :size="14" /></RouterLink>
        </div>
        <div class="today-list">
          <div class="today-row">
            <span class="today-icon tone-green"><AppIcon name="arrow-in" :size="16" /></span>
            <span class="today-label">今日入库</span>
            <span class="today-value">{{ fmtQty(summary.todayInQty) }} <em>件</em></span>
            <span class="today-money">{{ money(summary.todayInAmount) }}</span>
          </div>
          <div class="today-row">
            <span class="today-icon tone-blue"><AppIcon name="arrow-out" :size="16" /></span>
            <span class="today-label">今日出库</span>
            <span class="today-value">{{ fmtQty(summary.todayOutQty) }} <em>件</em></span>
            <span class="today-money">{{ money(summary.todayOutAmount) }}</span>
          </div>
          <div class="today-row">
            <span class="today-icon tone-amber"><AppIcon name="trend-up" :size="16" /></span>
            <span class="today-label">今日毛利</span>
            <span class="today-value">{{ money(summary.todayProfit) }}</span>
            <span class="today-money muted">销售额已扣除成本</span>
          </div>
        </div>
      </article>
    </section>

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

    <section class="content-grid wide-left">
      <article class="card">
        <div class="card-head">
          <div>
            <h3>出入库趋势</h3>
            <p>按天统计的出入库数量</p>
          </div>
          <div class="mini-tabs">
            <button v-for="d in [7, 14, 30]" :key="d" type="button" :class="{ active: days === d }" @click="days = d">
              {{ d }}天
            </button>
          </div>
        </div>
        <TrendChart :data="trend" unit="件" :height="268" />
      </article>

      <article class="card">
        <div class="card-head">
          <div>
            <h3>库存结构</h3>
            <p>按分类统计的库存成本</p>
          </div>
        </div>
        <DonutChart :items="categoryItems" center-label="库存成本" />
        <div v-if="topProducts.length" class="top-products">
          <p class="sub-title">近 30 天热销</p>
          <div v-for="(item, index) in topProducts.slice(0, 4)" :key="item.product_id" class="top-row">
            <span class="rank" :class="`rank-${index + 1}`">{{ index + 1 }}</span>
            <span class="top-name">{{ item.product_name }}</span>
            <span class="top-bar"><i :style="{ width: `${((Number(item.qty) || 0) / maxTopQty) * 100}%` }" /></span>
            <span class="top-qty">{{ fmtQty(item.qty) }}</span>
          </div>
        </div>
      </article>
    </section>

    <section class="content-grid wide-left">
      <article class="card">
        <div class="card-head">
          <div>
            <h3>最近动态</h3>
            <p>最新的出入库与盘点记录</p>
          </div>
          <RouterLink to="/ledger" class="link-arrow">全部 <AppIcon name="chevron-right" :size="14" /></RouterLink>
        </div>
        <div v-if="recent.length" class="record-list">
          <div v-for="record in recent" :key="record.id" class="record-item">
            <span class="record-icon" :class="`type-${record.type}`">
              <AppIcon :name="record.type === 'in' ? 'arrow-in' : record.type === 'out' ? 'arrow-out' : 'refresh'" :size="17" />
            </span>
            <div class="record-main">
              <p class="record-name">{{ record.product_name }}</p>
              <p class="record-sub">{{ record.partner || '内部调拨' }} · {{ record.operator }}</p>
            </div>
            <div class="record-amount">
              <p :class="`text-${record.type}`">
                {{ typeMeta(record.type).sign }}{{ fmtQty(record.qty) }} {{ record.unit }}
              </p>
              <p class="record-time">{{ fmtDateTime(record.created_at) }}</p>
            </div>
          </div>
        </div>
        <EmptyState v-else compact icon="receipt" title="还没有库存记录" desc="完成第一笔入库后，动态会显示在这里" />
      </article>

      <article class="card">
        <div class="card-head">
          <div>
            <h3>补货提醒</h3>
            <p>{{ lowStock.length ? `${summary.lowCount || 0} 个商品低于安全库存` : '库存水位健康' }}</p>
          </div>
          <RouterLink to="/products" class="link-arrow">商品 <AppIcon name="chevron-right" :size="14" /></RouterLink>
        </div>
        <div v-if="lowStock.length" class="low-list">
          <div v-for="item in lowStock" :key="item.id" class="low-item">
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
    </section>

    <QuickStockModal v-model="quickOpen" :type="quickType" :product="quickProduct" />
  </div>
</template>
