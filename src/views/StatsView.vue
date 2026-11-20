<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { api } from '../lib/api'
import { store, toast } from '../store'
import { daysAgoKey, dayKey, money, qty as fmtQty, smartMoney } from '../lib/format'
import AppIcon from '../components/AppIcon.vue'
import TrendChart from '../components/TrendChart.vue'
import DonutChart from '../components/DonutChart.vue'
import DateRangePicker from '../components/DateRangePicker.vue'
import EmptyState from '../components/EmptyState.vue'

const range = ref({ from: daysAgoKey(29), to: dayKey() })
const metric = ref('amount')
const data = ref(null)
const loading = ref(true)

const summary = computed(() => data.value?.summary || {})
const daily = computed(() => data.value?.daily || [])
const topProducts = computed(() => data.value?.topProducts || [])
const categories = computed(() => data.value?.categories || [])
const partners = computed(() => data.value?.partners || [])

const margin = computed(() => {
  const amount = Number(summary.value.outAmount) || 0
  if (!amount) return 0
  return (Number(summary.value.profit) || 0) / amount * 100
})

const cards = computed(() => [
  {
    label: '销售出库额',
    value: smartMoney(summary.value.outAmount),
    foot: `${summary.value.outCount || 0} 张单据 · ${fmtQty(summary.value.outQty)} 件`,
    icon: 'arrow-out',
    tone: 'blue'
  },
  {
    label: '采购入库额',
    value: smartMoney(summary.value.inAmount),
    foot: `${summary.value.inCount || 0} 张单据 · ${fmtQty(summary.value.inQty)} 件`,
    icon: 'arrow-in',
    tone: 'green'
  },
  {
    label: '预估毛利',
    value: money(summary.value.profit),
    foot: `毛利率 ${margin.value.toFixed(1)}%`,
    icon: 'trend-up',
    tone: 'amber'
  },
  {
    label: '盘点次数',
    value: fmtQty(summary.value.adjustCount),
    foot: '库存盘点与调整',
    icon: 'refresh',
    tone: 'purple'
  }
])

const series = computed(() =>
  metric.value === 'amount'
    ? [
        { key: 'inAmount', label: '入库金额', color: 'var(--chart-1)' },
        { key: 'outAmount', label: '销售金额', color: 'var(--chart-2)' },
        { key: 'profit', label: '毛利', color: 'var(--chart-3)' }
      ]
    : [
        { key: 'inQty', label: '入库数量', color: 'var(--chart-1)' },
        { key: 'outQty', label: '出库数量', color: 'var(--chart-2)' }
      ]
)

const categoryItems = computed(() =>
  categories.value.map((c) => ({ label: c.category || '未分类', value: Number(c.value) || 0, count: c.count }))
)

const maxTopAmount = computed(() => Math.max(1, ...topProducts.value.map((p) => Number(p.amount) || 0)))
const maxPartnerAmount = computed(() => Math.max(1, ...partners.value.map((p) => Number(p.amount) || 0)))

async function load() {
  loading.value = true
  try {
    data.value = await api.get(`/stats?from=${range.value.from}&to=${range.value.to}`)
  } catch (err) {
    toast(err.message || '加载统计失败', 'error')
  } finally {
    loading.value = false
  }
}

watch(range, load)
watch(
  () => store.tick,
  () => load()
)

onMounted(load)
</script>

<template>
  <div class="page-stack">
    <section class="toolbar-card stats-toolbar">
      <DateRangePicker v-model="range" />
      <div class="range-presets metric-tabs">
        <button type="button" class="range-chip" :class="{ active: metric === 'amount' }" @click="metric = 'amount'">金额</button>
        <button type="button" class="range-chip" :class="{ active: metric === 'qty' }" @click="metric = 'qty'">数量</button>
      </div>
    </section>

    <section class="stat-grid">
      <article v-for="card in cards" :key="card.label" class="stat-card" :class="`tone-${card.tone}`">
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
            <h3>{{ metric === 'amount' ? '金额趋势' : '数量趋势' }}</h3>
            <p>{{ range.from }} 至 {{ range.to }} 的每日变化</p>
          </div>
        </div>
        <TrendChart :data="daily" :series="series" :unit="metric === 'amount' ? '元' : '件'" :height="280" />
      </article>

      <article class="card">
        <div class="card-head">
          <div>
            <h3>库存结构</h3>
            <p>当前库存成本分布</p>
          </div>
        </div>
        <DonutChart :items="categoryItems" center-label="库存成本" />
      </article>
    </section>

    <section class="content-grid even">
      <article class="card">
        <div class="card-head">
          <div>
            <h3>热销商品</h3>
            <p>按销售金额排序</p>
          </div>
        </div>
        <div v-if="topProducts.length" class="rank-list">
          <div v-for="(item, index) in topProducts" :key="item.product_id" class="rank-item">
            <span class="rank" :class="`rank-${index + 1}`">{{ index + 1 }}</span>
            <div class="rank-body">
              <div class="rank-line">
                <span class="rank-name">{{ item.product_name }}</span>
                <span class="rank-amount">{{ money(item.amount) }}</span>
              </div>
              <span class="rank-bar"><i :style="{ width: `${((Number(item.amount) || 0) / maxTopAmount) * 100}%` }" /></span>
              <div class="rank-meta">
                <span>销量 {{ fmtQty(item.qty) }} {{ item.unit }}</span>
                <span>毛利 {{ money(item.profit) }}</span>
              </div>
            </div>
          </div>
        </div>
        <EmptyState v-else compact icon="chart" title="暂无销售数据" desc="完成出库开单后即可查看热销排行" />
      </article>

      <article class="card">
        <div class="card-head">
          <div>
            <h3>客户 / 渠道贡献</h3>
            <p>按销售金额排序</p>
          </div>
        </div>
        <div v-if="partners.length" class="rank-list">
          <div v-for="(item, index) in partners" :key="item.partner" class="rank-item simple">
            <span class="rank" :class="`rank-${index + 1}`">{{ index + 1 }}</span>
            <div class="rank-body">
              <div class="rank-line">
                <span class="rank-name">{{ item.partner }}</span>
                <span class="rank-amount">{{ money(item.amount) }}</span>
              </div>
              <span class="rank-bar"><i :style="{ width: `${((Number(item.amount) || 0) / maxPartnerAmount) * 100}%` }" /></span>
              <div class="rank-meta"><span>{{ item.count }} 笔出库</span></div>
            </div>
          </div>
        </div>
        <EmptyState v-else compact icon="users" title="暂无客户数据" desc="出库时填写客户或渠道，即可统计贡献" />
      </article>
    </section>
  </div>
</template>
