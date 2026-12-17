<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from './lib/api'
import { store, resetStore, toast, tourStorageKey } from './store'
import AppIcon from './components/AppIcon.vue'
import BrandMark from './components/BrandMark.vue'
import ToastStack from './components/ToastStack.vue'
import QuickStockModal from './components/QuickStockModal.vue'
import SpotlightTour from './components/SpotlightTour.vue'
import AiGiftModal from './components/AiGiftModal.vue'

const route = useRoute()
const router = useRouter()

const quickOpen = ref(false)
const aiOpen = ref(false)
const userMenuOpen = ref(false)
const quickType = ref('in')
const quickProduct = ref(null)

const isPublic = computed(() => Boolean(route.meta.public))
const systemName = computed(() => store.settings.system_name || '轻舟进销存')
const subtitle = computed(() => store.settings.system_subtitle || '让每一件货都心中有数')
const lowStockCount = computed(() => store.products.filter((p) => p.stock <= p.min_stock).length)

const navGroups = [
  {
    label: '工作台',
    items: [
      { path: '/', label: '经营总览', icon: 'dashboard', tour: 'nav-dashboard' },
      { path: '/orders', label: '开单中心', icon: 'cart', tour: 'nav-orders' },
      { path: '/selection', label: '选品中心', icon: 'star', tour: 'nav-selection' }
    ]
  },
  {
    label: '经营管理',
    items: [
      { path: '/products', label: '商品管理', icon: 'box', badge: 'low', tour: 'nav-products' },
      { path: '/inventory', label: '实时库存', icon: 'layers', tour: 'nav-inventory' },
      { path: '/ledger', label: '库存台账', icon: 'receipt', tour: 'nav-ledger' },
      { path: '/stats', label: '经营统计', icon: 'chart', tour: 'nav-stats' }
    ]
  },
  {
    label: '系统',
    items: [{ path: '/settings', label: '系统设置', icon: 'settings', tour: 'nav-settings' }]
  }
]

const pageHints = {
  '/': '库存、销售与预警一屏掌握',
  '/orders': '语音开单，一站式完成出入库',
  '/selection': '收藏礼品方案，自主搭配核算成本',
  '/products': '维护商品档案与安全库存',
  '/inventory': '库存数量、货值与预警实时掌握',
  '/ledger': '每一笔出入库都可追溯',
  '/stats': '用数据看清经营质量',
  '/settings': '品牌、账号与数据安全'
}

const currentHint = computed(() => pageHints[route.path] || '')
const userInitial = computed(() => (store.user?.name || '管').slice(0, 1))
const roleLabel = computed(() => (store.user?.role === 'admin' ? '管理员' : '操作员'))

const mobileNav = [
  { path: '/', label: '总览', icon: 'dashboard', tour: 'nav-dashboard' },
  { path: '/products', label: '商品', icon: 'box', tour: 'nav-products' },
  { path: '/orders', label: '开单', icon: 'cart', center: true, tour: 'nav-orders' },
  { path: '/inventory', label: '库存', icon: 'layers', tour: 'nav-inventory' },
  { path: '/ledger', label: '台账', icon: 'receipt', tour: 'nav-ledger' }
]

const viewportWidth = ref(typeof window === 'undefined' ? 1200 : window.innerWidth)

const quickTourStep = {
  target: '[data-tour="quick-in"]',
  title: '快捷入库',
  description: '入库、出库都可以从这里开始，语音、扫码和拍照都能快速开单。'
}

const commonTourSteps = [
  {
    target: '[data-tour="ai-pick"]',
    title: 'AI选品',
    description: '说出活动场景、预算与份数，自动匹配商品生成奖项方案。'
  },
  {
    target: '[data-tour="nav-orders"]',
    title: '开单中心',
    description: '集中处理入库、出库与盘点，提交后自动更新库存并生成台账。'
  },
  {
    target: '[data-tour="nav-selection"]',
    title: '选品中心',
    description: '收藏礼品方案，自主搭配奖项并按零售货值核算总成本。'
  },
  {
    target: '[data-tour="nav-products"]',
    title: '商品管理',
    description: '在这里维护商品档案、照片、条码和安全库存。'
  },
  {
    target: '[data-tour="nav-inventory"]',
    title: '实时库存',
    description: '查看库存数量、货值和低库存预警，支持扫码盘点。'
  },
  {
    target: '[data-tour="nav-settings"]',
    title: '系统设置',
    description: '品牌、成员、工作区数据导出与 MCP 密钥都在这里。'
  }
]

const tourSteps = computed(() =>
  viewportWidth.value < 640 ? commonTourSteps : [quickTourStep, ...commonTourSteps]
)

const tourKey = computed(() => tourStorageKey())

function onViewportResize() {
  viewportWidth.value = window.innerWidth
}

watch(
  () => store.settings.system_name,
  (name) => {
    if (name) {
      const title = route.meta.title ? `${route.meta.title} · ${name}` : name
      document.title = title
    }
  }
)

function active(path) {
  if (path === '/') return route.path === '/'
  return route.path.startsWith(path)
}

function openQuick(type = 'in', product = null) {
  quickType.value = type
  quickProduct.value = product
  quickOpen.value = true
}

async function logout() {
  try {
    await api.post('/auth/logout')
  } catch {
    /* ignore */
  }
  resetStore()
  router.replace('/login')
  toast('已安全退出', 'info')
}

function onLightboxKey(event) {
  if (event.key === 'Escape') {
    store.lightbox = null
    userMenuOpen.value = false
  }
}

function closeUserMenu(event) {
  if (!event.target.closest('.topbar-user')) userMenuOpen.value = false
}

onMounted(() => {
  window.addEventListener('keydown', onLightboxKey)
  window.addEventListener('resize', onViewportResize)
  document.addEventListener('click', closeUserMenu)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onLightboxKey)
  window.removeEventListener('resize', onViewportResize)
  document.removeEventListener('click', closeUserMenu)
})

watch(
  () => route.fullPath,
  () => {
    userMenuOpen.value = false
  }
)
</script>

<template>
  <div v-if="isPublic" class="public-shell">
    <RouterView />
    <ToastStack />
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="store.lightbox" class="lightbox" @click="store.lightbox = null">
          <img :src="store.lightbox" alt="查看照片" />
          <button class="lightbox-close" type="button" aria-label="关闭"><AppIcon name="close" :size="22" /></button>
        </div>
      </Transition>
    </Teleport>
  </div>

  <div v-else class="app-shell">
    <aside class="sidebar">
      <div class="brand-block">
        <BrandMark :size="42" />
        <div class="brand-text">
          <strong>{{ systemName }}</strong>
          <span>{{ subtitle }}</span>
        </div>
      </div>

      <nav class="side-nav">
        <div v-for="group in navGroups" :key="group.label" class="nav-group">
          <p class="nav-label">{{ group.label }}</p>
          <RouterLink
            v-for="item in group.items"
            :key="item.path"
            :to="item.path"
            class="nav-item"
            :data-tour="item.tour"
            :class="{ active: active(item.path) }"
          >
            <span class="nav-icon"><AppIcon :name="item.icon" :size="19" /></span>
            <span>{{ item.label }}</span>
            <span v-if="item.badge === 'low' && lowStockCount" class="nav-badge">{{ lowStockCount }}</span>
          </RouterLink>
        </div>
      </nav>

      <RouterLink v-if="store.user?.role === 'admin'" to="/mcp-key" class="mcp-key-btn">
        <AppIcon name="lock" :size="17" />
        <span>生成 MCP API Key</span>
      </RouterLink>

      <div class="side-foot">
        <div class="sync-card" :class="{ online: store.online }">
          <span class="sync-dot" />
          <div>
            <p>{{ store.online ? '三端实时同步中' : '正在连接同步通道' }}</p>
            <span>{{ store.online ? '电脑 · 平板 · 手机' : '请检查网络连接' }}</span>
          </div>
        </div>
        <div class="user-card">
          <RouterLink to="/settings" class="user-main">
            <span class="avatar">{{ userInitial }}</span>
            <span class="user-text">
              <strong>{{ store.user?.name || '未登录' }}</strong>
              <span>@{{ store.user?.username }} · {{ roleLabel }}</span>
            </span>
          </RouterLink>
          <button class="icon-btn" type="button" title="退出登录" @click="logout">
            <AppIcon name="logout" :size="18" />
          </button>
        </div>
      </div>
    </aside>

    <div class="app-main">
      <header class="topbar">
        <div class="page-heading">
          <h1>{{ route.meta.title }}</h1>
          <p>{{ currentHint }}</p>
        </div>
        <div class="topbar-actions">
          <RouterLink to="/stats" class="icon-btn topbar-stat-link" title="经营统计">
            <AppIcon name="chart" :size="18" />
          </RouterLink>
          <RouterLink to="/settings" class="icon-btn topbar-settings-link" title="系统设置">
            <AppIcon name="settings" :size="18" />
          </RouterLink>
          <button class="quick-btn ai-pick-btn" type="button" data-tour="ai-pick" @click="aiOpen = true">
            <AppIcon name="spark" :size="17" /><span>AI选品</span>
          </button>
          <button class="quick-btn quick-in" type="button" data-tour="quick-in" @click="openQuick('in')">
            <AppIcon name="arrow-in" :size="17" /><span>快捷入库</span>
          </button>
          <button class="quick-btn quick-out" type="button" data-tour="quick-out" @click="openQuick('out')">
            <AppIcon name="arrow-out" :size="17" /><span>快捷出库</span>
          </button>
          <div class="topbar-user">
            <button
              type="button"
              class="topbar-avatar"
              :title="store.user?.name"
              :aria-expanded="userMenuOpen"
              @click.stop="userMenuOpen = !userMenuOpen"
            >
              {{ userInitial }}
            </button>
            <Transition name="pop">
              <div v-if="userMenuOpen" class="user-pop">
                <div class="user-pop-head">
                  <span class="avatar">{{ userInitial }}</span>
                  <div>
                    <strong>{{ store.user?.name }}</strong>
                    <span>@{{ store.user?.username }} · {{ roleLabel }}</span>
                  </div>
                </div>
                <RouterLink to="/settings" class="user-pop-item" @click="userMenuOpen = false">
                  <AppIcon name="settings" :size="16" /> 系统设置
                </RouterLink>
                <button type="button" class="user-pop-item danger" @click="logout">
                  <AppIcon name="logout" :size="16" /> 退出登录
                </button>
              </div>
            </Transition>
          </div>
        </div>
      </header>

      <main class="page">
        <RouterView v-slot="{ Component }">
          <Transition name="page" mode="out-in">
            <component :is="Component" />
          </Transition>
        </RouterView>
      </main>
    </div>

    <nav class="mobile-nav">
      <RouterLink
        v-for="item in mobileNav"
        :key="item.path"
        :to="item.path"
        class="mobile-nav-item"
        :data-tour="item.tour"
        :class="{ active: active(item.path), center: item.center }"
      >
        <span v-if="item.center" class="mobile-fab"><AppIcon :name="item.icon" :size="22" /></span>
        <template v-else>
          <AppIcon :name="item.icon" :size="20" />
          <span>{{ item.label }}</span>
        </template>
      </RouterLink>
    </nav>

    <QuickStockModal v-model="quickOpen" :type="quickType" :product="quickProduct" />
    <AiGiftModal v-model="aiOpen" />

    <SpotlightTour
      v-if="store.user"
      :storage-key="tourKey"
      :steps="tourSteps"
      :restart-token="store.tourToken"
    />

    <ToastStack />

    <Teleport to="body">
      <Transition name="fade">
        <div v-if="store.lightbox" class="lightbox" @click="store.lightbox = null">
          <img :src="store.lightbox" alt="查看照片" />
          <button class="lightbox-close" type="button" aria-label="关闭"><AppIcon name="close" :size="22" /></button>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
