<script setup>
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue'
import { api } from '../lib/api'
import { showImage, store, toast } from '../store'
import { fmtDateTime, money, qty as fmtQty, smartMoney } from '../lib/format'
import AppIcon from '../components/AppIcon.vue'
import VoiceButton from '../components/VoiceButton.vue'
import EmptyState from '../components/EmptyState.vue'
import BaseModal from '../components/BaseModal.vue'
import PhotoPicker from '../components/PhotoPicker.vue'
import QuickStockModal from '../components/QuickStockModal.vue'
import ProductFormModal from '../components/ProductFormModal.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import { findProductByCode } from '../lib/barcode'

const search = ref('')
const category = ref('')
const lowOnly = ref(false)
const status = ref('active')
const sortBy = ref('updated')

const quickOpen = ref(false)
const quickType = ref('in')
const quickProduct = ref(null)

const formOpen = ref(false)
const editing = ref(null)

const adjustOpen = ref(false)
const adjustProduct = ref(null)
const adjustStock = ref(0)
const adjustNote = ref('')
const adjustPhoto = ref('')
const adjusting = ref(false)

const scanOpen = ref(false)
const BarcodeScanner = defineAsyncComponent(() => import('../components/BarcodeScanner.vue'))
const archiveOpen = ref(false)
const archiveTarget = ref(null)
const archiving = ref(false)

const detailOpen = ref(false)
const detailProduct = ref(null)

const rawProducts = ref([])
const activeProducts = computed(() => rawProducts.value.filter((p) => p.active !== 0))

const categories = computed(() => {
  const set = new Set()
  for (const item of activeProducts.value) if (item.category) set.add(item.category)
  return [...set]
})

const lowCount = computed(() => activeProducts.value.filter((p) => p.stock <= p.min_stock).length)
const totalValue = computed(() => activeProducts.value.reduce((sum, p) => sum + Number(p.stock_value || 0), 0))

const list = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  let items = rawProducts.value.filter((p) => {
    if (status.value === 'active' && p.active === 0) return false
    if (category.value && p.category !== category.value) return false
    if (lowOnly.value && p.stock > p.min_stock) return false
    if (!keyword) return true
    return [p.name, p.sku, p.barcode, p.sn, p.category, p.model, p.params, p.description].some((v) =>
      String(v || '').toLowerCase().includes(keyword)
    )
  })
  items = [...items]
  const stock = (item) => Number(item.stock) || 0
  const purchase = (item) => Number(item.purchase_price) || 0
  if (sortBy.value === 'stock_asc') items.sort((a, b) => stock(a) - stock(b))
  else if (sortBy.value === 'stock_desc') items.sort((a, b) => stock(b) - stock(a))
  else if (sortBy.value === 'purchase_asc') items.sort((a, b) => purchase(a) - purchase(b))
  else if (sortBy.value === 'purchase_desc') items.sort((a, b) => purchase(b) - purchase(a))
  else if (sortBy.value === 'value') items.sort((a, b) => b.stock_value - a.stock_value)
  else if (sortBy.value === 'name') items.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  return items
})

const sortState = computed(() => {
  const [field, dir] = String(sortBy.value).split('_')
  return { field, dir: dir || '' }
})

function toggleSort(field) {
  const asc = `${field}_asc`
  const desc = `${field}_desc`
  sortBy.value = sortBy.value === desc ? asc : desc
}

function sortIndicator(field) {
  if (sortState.value.field !== field) return '↕'
  return sortState.value.dir === 'asc' ? '↑' : '↓'
}

const adjustDiff = computed(() => {
  if (!adjustProduct.value) return 0
  return (Number(adjustStock.value) || 0) - Number(adjustProduct.value.stock || 0)
})

const detailImages = computed(() => {
  const product = detailProduct.value
  if (!product) return []
  const images = Array.isArray(product.images) && product.images.length ? product.images : product.image ? [product.image] : []
  return images.slice(0, 6)
})

function openQuick(type, product = null) {
  quickType.value = type
  quickProduct.value = product
  quickOpen.value = true
}

function openCreate() {
  editing.value = null
  formOpen.value = true
}

function openDetail(product) {
  detailProduct.value = product
  detailOpen.value = true
}

function openDetailQuick(type) {
  const product = detailProduct.value
  detailOpen.value = false
  if (product) openQuick(type, product)
}

function openDetailAdjust() {
  const product = detailProduct.value
  detailOpen.value = false
  if (product) openAdjust(product)
}

function openDetailEdit() {
  const product = detailProduct.value
  detailOpen.value = false
  if (product) openEdit(product)
}

function openDetailArchive() {
  const product = detailProduct.value
  detailOpen.value = false
  if (product) askArchive(product)
}

function openDetailReactivate() {
  const product = detailProduct.value
  detailOpen.value = false
  if (product) reactivate(product)
}

function openEdit(product) {
  editing.value = product
  formOpen.value = true
}

function onBarcodeScanned(code) {
  const product = findProductByCode(activeProducts.value, code)
  if (!product) {
    toast(`未匹配到条码：${code}，请确认商品档案已填写该条形码或编码`, 'error')
    return
  }
  openAdjust(product)
}

function openAdjust(product) {
  adjustProduct.value = product
  adjustStock.value = product.stock
  adjustNote.value = ''
  adjustPhoto.value = ''
  adjustOpen.value = true
}

async function submitAdjust() {
  if (!adjustProduct.value) return
  if (!adjustDiff.value) return toast('库存数量没有变化', 'info')
  adjusting.value = true
  try {
    await api.post(`/products/${adjustProduct.value.id}/adjust`, {
      stock: Number(adjustStock.value),
      note: adjustNote.value || '库存盘点调整',
      photo: adjustPhoto.value
    })
    toast(`盘点完成，库存已更新为 ${fmtQty(adjustStock.value)} ${adjustProduct.value.unit}`)
    adjustOpen.value = false
    await loadList()
  } catch (err) {
    toast(err.message || '盘点失败', 'error')
  } finally {
    adjusting.value = false
  }
}

function askArchive(product) {
  archiveTarget.value = product
  archiveOpen.value = true
}

async function confirmArchive() {
  if (!archiveTarget.value) return
  archiving.value = true
  try {
    await api.del(`/products/${archiveTarget.value.id}`)
    toast('商品已停用，可在“全部”状态中查看')
    archiveOpen.value = false
    await loadList()
  } catch (err) {
    toast(err.message || '操作失败', 'error')
  } finally {
    archiving.value = false
  }
}

async function reactivate(product) {
  try {
    await api.put(`/products/${product.id}`, { active: 1 })
    toast('商品已重新启用')
    await loadList()
  } catch (err) {
    toast(err.message || '操作失败', 'error')
  }
}

async function loadList() {
  try {
    rawProducts.value = await api.get('/products?status=all')
  } catch (err) {
    toast(err.message || '加载商品失败', 'error')
  }
}

onMounted(async () => {
  await loadList()
})

watch(
  () => store.tick,
  () => loadList()
)
</script>

<template>
  <div class="page-stack">
    <section class="summary-strip">
      <div class="strip-item">
        <span class="strip-icon tone-green"><AppIcon name="layers" :size="20" /></span>
        <div>
          <p>{{ categories.length }} <em>个种类</em></p>
          <span>共 {{ activeProducts.length }} 个商品</span>
        </div>
      </div>
      <div class="strip-item">
        <span class="strip-icon tone-blue"><AppIcon name="wallet" :size="20" /></span>
        <div>
          <p>{{ smartMoney(totalValue) }}</p>
          <span>当前库存成本</span>
        </div>
      </div>
      <div class="strip-item">
        <span class="strip-icon tone-red"><AppIcon name="alert" :size="20" /></span>
        <div>
          <p>{{ lowCount }} <em>项预警</em></p>
          <span>低于安全库存</span>
        </div>
      </div>
      <button type="button" class="btn btn-primary strip-action" @click="openCreate">
        <AppIcon name="plus" :size="17" /> 新增商品
      </button>
    </section>

    <section class="toolbar-card">
      <div class="toolbar-row">
        <label class="field search-field grow">
          <AppIcon name="search" :size="17" />
          <input v-model="search" type="text" placeholder="搜索名称 / 编码 / 条码 / SN / 分类" />
          <VoiceButton @result="search = $event" />
        </label>
        <button type="button" class="btn btn-ghost" @click="scanOpen = true">
          <AppIcon name="scan" :size="16" /> 扫码盘点
        </button>
        <select v-model="sortBy" class="select">
          <option value="updated">最近更新</option>
          <option value="stock_desc">库存从高到低</option>
          <option value="stock_asc">库存从低到高</option>
          <option value="purchase_desc">进价从高到低</option>
          <option value="purchase_asc">进价从低到高</option>
          <option value="value">库存成本从高到低</option>
          <option value="name">按名称排序</option>
        </select>
        <div class="segmented">
          <button type="button" :class="{ active: status === 'active' }" @click="status = 'active'">在售</button>
          <button type="button" :class="{ active: status === 'all' }" @click="status = 'all'">全部</button>
        </div>
      </div>
      <div class="chip-row">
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
        <button type="button" class="filter-chip warning" :class="{ active: lowOnly }" @click="lowOnly = !lowOnly">
          <AppIcon name="alert" :size="14" /> 仅看预警
        </button>
      </div>
    </section>

    <section class="card table-card">
      <div class="table-head-bar">
        <h3>商品列表</h3>
        <span>{{ list.length }} 条</span>
      </div>

      <div v-if="list.length" class="data-table-wrap">
        <table class="data-table product-table">
          <thead>
            <tr>
              <th>商品</th>
              <th>分类</th>
              <th>条码 / SN</th>
              <th class="num">
                <button
                  type="button"
                  class="sort-header"
                  :class="{ active: sortState.field === 'stock' }"
                  @click="toggleSort('stock')"
                >
                  库存 <span class="sort-ind">{{ sortIndicator('stock') }}</span>
                </button>
              </th>
              <th class="num">
                <button
                  type="button"
                  class="sort-header"
                  :class="{ active: sortState.field === 'purchase' }"
                  @click="toggleSort('purchase')"
                >
                  进价 / 售价 <span class="sort-ind">{{ sortIndicator('purchase') }}</span>
                </button>
              </th>
              <th class="num">库存成本</th>
              <th>最近更新</th>
              <th class="actions-col">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in list" :key="item.id" class="clickable" @click="openDetail(item)">
              <td>
                <div class="product-cell">
                  <span class="product-thumb">
                    <img v-if="item.image" :src="item.image" alt="" />
                    <AppIcon v-else name="box" :size="19" />
                  </span>
                  <div class="product-meta">
                    <p class="product-name">
                      {{ item.name }}
                      <span v-if="item.active === 0" class="badge badge-muted">已停用</span>
                    </p>
                    <p class="product-sub">{{ item.sku }} · {{ item.model || item.spec || item.unit }}</p>
                  </div>
                </div>
              </td>
              <td><span class="tag">{{ item.category }}</span></td>
              <td>
                <span v-if="item.barcode || item.sn" class="code-stack">
                  <em v-if="item.barcode">条码 {{ item.barcode }}</em>
                  <strong v-if="item.sn">SN {{ item.sn }}</strong>
                </span>
                <span v-else class="cell-sub">未填写</span>
              </td>
              <td class="num">
                <span class="stock-value" :class="{ low: item.stock <= item.min_stock }">
                  {{ fmtQty(item.stock) }} <em>{{ item.unit }}</em>
                </span>
                <span v-if="item.stock <= item.min_stock" class="stock-warn">低于 {{ fmtQty(item.min_stock) }}</span>
              </td>
              <td class="num">
                <span class="price-stack">
                  <em>{{ money(item.purchase_price) }}</em>
                  <strong>{{ money(item.sale_price) }}</strong>
                </span>
              </td>
              <td class="num">{{ money(item.stock_value) }}</td>
              <td class="muted-cell">{{ fmtDateTime(item.updated_at) }}</td>
              <td>
                <div class="row-actions" @click.stop>
                  <template v-if="item.active !== 0">
                    <button type="button" class="mini-btn in" title="入库" @click="openQuick('in', item)">
                      <AppIcon name="arrow-in" :size="15" /> 入库
                    </button>
                    <button type="button" class="mini-btn out" title="出库" @click="openQuick('out', item)">
                      <AppIcon name="arrow-out" :size="15" /> 出库
                    </button>
                    <button type="button" class="mini-btn" title="盘点" @click="openAdjust(item)">
                      <AppIcon name="refresh" :size="15" /> 盘点
                    </button>
                  </template>
                  <button type="button" class="mini-btn" title="编辑" @click="openEdit(item)">
                    <AppIcon name="edit" :size="15" /> 编辑
                  </button>
                  <button v-if="item.active !== 0" type="button" class="mini-btn danger" title="停用" @click="askArchive(item)">
                    <AppIcon name="trash" :size="15" /> 停用
                  </button>
                  <button v-else type="button" class="mini-btn in" title="启用" @click="reactivate(item)">
                    <AppIcon name="check" :size="15" /> 启用
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="list.length" class="product-cards">
        <div v-for="item in list" :key="item.id" class="product-card-item clickable-card" @click="openDetail(item)">
          <div class="pc-top">
            <span class="product-thumb large">
              <img v-if="item.image" :src="item.image" alt="" />
              <AppIcon v-else name="box" :size="22" />
            </span>
            <div class="pc-info">
              <p class="product-name">
                {{ item.name }}
                <span v-if="item.active === 0" class="badge badge-muted">已停用</span>
              </p>
              <p class="product-sub">{{ item.sku }} · {{ item.category }}</p>
              <p v-if="item.barcode || item.sn" class="pc-codes">
                <span v-if="item.barcode">条码 {{ item.barcode }}</span>
                <span v-if="item.sn">SN {{ item.sn }}</span>
              </p>
              <div class="pc-stock">
                <span class="stock-value" :class="{ low: item.stock <= item.min_stock }">
                  {{ fmtQty(item.stock) }} <em>{{ item.unit }}</em>
                </span>
                <span v-if="item.stock <= item.min_stock" class="stock-warn">安全库存 {{ fmtQty(item.min_stock) }}</span>
                <span v-else class="stock-ok">库存正常</span>
              </div>
            </div>
            <div class="pc-price">
              <strong>{{ money(item.sale_price) }}</strong>
              <span>进价 {{ money(item.purchase_price) }}</span>
            </div>
          </div>
          <div class="pc-foot" @click.stop>
            <template v-if="item.active !== 0">
              <button type="button" class="mini-btn in" @click="openQuick('in', item)"><AppIcon name="arrow-in" :size="15" /> 入库</button>
              <button type="button" class="mini-btn out" @click="openQuick('out', item)"><AppIcon name="arrow-out" :size="15" /> 出库</button>
              <button type="button" class="mini-btn" @click="openAdjust(item)"><AppIcon name="refresh" :size="15" /> 盘点</button>
            </template>
            <button type="button" class="mini-btn" @click="openEdit(item)"><AppIcon name="edit" :size="15" /> 编辑</button>
            <button v-if="item.active === 0" type="button" class="mini-btn in" @click="reactivate(item)"><AppIcon name="check" :size="15" /> 启用</button>
          </div>
        </div>
      </div>

      <EmptyState
        v-if="!list.length"
        icon="box"
        title="没有找到商品"
        :desc="search || category || lowOnly ? '换个关键词或筛选条件试试' : '先创建第一个商品，开始管理库存'"
      >
        <button v-if="!search && !category && !lowOnly" type="button" class="btn btn-primary btn-sm" @click="openCreate">
          <AppIcon name="plus" :size="15" /> 新增商品
        </button>
      </EmptyState>
    </section>

    <QuickStockModal v-model="quickOpen" :type="quickType" :product="quickProduct" @saved="loadList" />
    <ProductFormModal v-model="formOpen" :product="editing" @saved="loadList" />

    <BaseModal
      v-model="detailOpen"
      size="md"
      :title="detailProduct?.name || '商品详情'"
      :subtitle="detailProduct ? `${detailProduct.sku} · ${detailProduct.category}` : ''"
    >
      <div v-if="detailProduct" class="product-detail">
        <div class="detail-gallery">
          <button
            v-for="(image, index) in detailImages"
            :key="`${image}-${index}`"
            type="button"
            class="detail-photo"
            @click="showImage(image)"
          >
            <img :src="image" :alt="`商品照片 ${index + 1}`" />
          </button>
          <div v-if="!detailImages.length" class="detail-gallery-empty">
            <AppIcon name="image" :size="24" />
            <span>暂无商品照片</span>
          </div>
        </div>

        <div class="detail-chips">
          <span class="tag">{{ detailProduct.category }}</span>
          <span v-if="detailProduct.active === 0" class="badge badge-muted">已停用</span>
          <span v-if="detailProduct.stock <= detailProduct.min_stock" class="badge badge-red">库存预警</span>
          <span v-else class="badge badge-green">库存正常</span>
          <span class="badge badge-muted">{{ detailImages.length }}/6 张照片</span>
        </div>

        <div class="pd-grid">
          <div><span>商品编码</span><p>{{ detailProduct.sku }}</p></div>
          <div><span>型号</span><p>{{ detailProduct.model || '-' }}</p></div>
          <div><span>规格</span><p>{{ detailProduct.spec || '-' }}</p></div>
          <div><span>单位</span><p>{{ detailProduct.unit }}</p></div>
          <div><span>条形码</span><p>{{ detailProduct.barcode || '-' }}</p></div>
          <div><span>SN 码</span><p>{{ detailProduct.sn || '-' }}</p></div>
          <div><span>安全库存</span><p>{{ fmtQty(detailProduct.min_stock) }} {{ detailProduct.unit }}</p></div>
          <div><span>当前库存</span><p>{{ fmtQty(detailProduct.stock) }} {{ detailProduct.unit }}</p></div>
          <div><span>进价</span><p>{{ money(detailProduct.purchase_price) }}</p></div>
          <div><span>售价</span><p>{{ money(detailProduct.sale_price) }}</p></div>
          <div><span>库存成本</span><p>{{ money(detailProduct.stock_value) }}</p></div>
          <div><span>零售货值</span><p>{{ money(detailProduct.retail_value) }}</p></div>
          <div><span>最近更新</span><p>{{ fmtDateTime(detailProduct.updated_at) }}</p></div>
        </div>

        <div v-if="detailProduct.params" class="detail-note">
          <span>参数</span>
          <p>{{ detailProduct.params }}</p>
        </div>

        <div v-if="detailProduct.description" class="detail-note">
          <span>简介</span>
          <p>{{ detailProduct.description }}</p>
        </div>

        <div v-if="detailProduct.note" class="detail-note">
          <span>备注</span>
          <p>{{ detailProduct.note }}</p>
        </div>
      </div>

      <template #footer>
        <div class="detail-footer-actions">
          <template v-if="detailProduct?.active !== 0">
            <button type="button" class="btn btn-primary btn-sm" @click="openDetailQuick('in')">
              <AppIcon name="arrow-in" :size="15" /> 入库
            </button>
            <button type="button" class="btn btn-blue btn-sm" @click="openDetailQuick('out')">
              <AppIcon name="arrow-out" :size="15" /> 出库
            </button>
            <button type="button" class="btn btn-ghost btn-sm" @click="openDetailAdjust">
              <AppIcon name="refresh" :size="15" /> 盘点
            </button>
          </template>
          <button type="button" class="btn btn-ghost btn-sm" @click="openDetailEdit">
            <AppIcon name="edit" :size="15" /> 编辑
          </button>
          <button v-if="detailProduct?.active !== 0" type="button" class="btn btn-ghost btn-sm danger" @click="openDetailArchive">
            <AppIcon name="trash" :size="15" /> 停用
          </button>
          <button v-else type="button" class="btn btn-ghost btn-sm" @click="openDetailReactivate">
            <AppIcon name="check" :size="15" /> 启用
          </button>
          <button type="button" class="btn btn-ghost btn-sm" @click="detailOpen = false">关闭</button>
        </div>
      </template>
    </BaseModal>

    <BaseModal
      v-model="adjustOpen"
      size="sm"
      title="盘点调整"
      :subtitle="adjustProduct ? `${adjustProduct.name} · 当前库存 ${fmtQty(adjustProduct.stock)} ${adjustProduct.unit}` : ''"
    >
      <div v-if="adjustProduct" class="adjust-panel">
        <label class="field">
          <span class="field-label">盘点后库存</span>
          <span class="stepper big">
            <button type="button" class="stepper-btn" @click="adjustStock = Math.max(0, Number(adjustStock) - 1)">
              <AppIcon name="minus" :size="17" />
            </button>
            <input v-model.number="adjustStock" type="number" min="0" step="1" />
            <button type="button" class="stepper-btn" @click="adjustStock = Number(adjustStock) + 1">
              <AppIcon name="plus" :size="17" />
            </button>
          </span>
        </label>
        <p class="adjust-diff" :class="{ up: adjustDiff > 0, down: adjustDiff < 0 }">
          变动 {{ adjustDiff > 0 ? '+' : '' }}{{ fmtQty(adjustDiff) }} {{ adjustProduct.unit }}
        </p>
        <label class="field">
          <span class="field-label">盘点说明</span>
          <input v-model="adjustNote" type="text" placeholder="如：月度盘点、破损报损" maxlength="120" />
        </label>
        <PhotoPicker v-model="adjustPhoto" compact label="上传盘点凭证（选填）" />
      </div>
      <template #footer>
        <button type="button" class="btn btn-ghost" @click="adjustOpen = false">取消</button>
        <button type="button" class="btn btn-primary" :disabled="adjusting" @click="submitAdjust">
          {{ adjusting ? '保存中…' : '确认盘点' }}
        </button>
      </template>
    </BaseModal>

    <BarcodeScanner v-model="scanOpen" title="扫码盘点" @detected="onBarcodeScanned" />

    <ConfirmDialog
      v-model="archiveOpen"
      title="停用商品"
      :message="`确认停用「${archiveTarget?.name || ''}」吗？停用后不会出现在默认列表中，历史台账仍会保留。`"
      confirm-text="确认停用"
      danger
      :loading="archiving"
      @confirm="confirmArchive"
    />
  </div>
</template>
