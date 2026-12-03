<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from './lib/api'
import { store, resetStore, toast } from './store'
import AppIcon from './components/AppIcon.vue'
import BrandMark from './components/BrandMark.vue'
import ToastStack from './components/ToastStack.vue'
import QuickStockModal from './components/QuickStockModal.vue'
import BaseModal from './components/BaseModal.vue'

const route = useRoute()
const router = useRouter()

const quickOpen = ref(false)
const userMenuOpen = ref(false)
const quickType = ref('in')
const quickProduct = ref(null)
const mcpKeyOpen = ref(false)
const mcpKeyLoading = ref(false)
const mcpKeyData = ref(null)

const isPublic = computed(() => Boolean(route.meta.public))
const systemName = computed(() => store.settings.system_name || '轻舟进销存')
const subtitle = computed(() => store.settings.system_subtitle || '让每一件货都心中有数')
const lowStockCount = computed(() => store.products.filter((p) => p.stock <= p.min_stock).length)

const navGroups = [
  {
    label: '工作台',
    items: [
      { path: '/', label: '经营总览', icon: 'dashboard' },
      { path: '/orders', label: '开单中心', icon: 'cart' }
    ]
  },
  {
    label: '经营管理',
    items: [
      { path: '/products', label: '商品管理', icon: 'box', badge: 'low' },
      { path: '/inventory', label: '实时库存', icon: 'layers' },
      { path: '/ledger', label: '库存台账', icon: 'receipt' },
      { path: '/stats', label: '经营统计', icon: 'chart' }
    ]
  },
  {
    label: '系统',
    items: [{ path: '/settings', label: '系统设置', icon: 'settings' }]
  }
]

const pageHints = {
  '/': '库存、销售与预警一屏掌握',
  '/orders': '语音开单，一站式完成出入库',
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
  { path: '/', label: '总览', icon: 'dashboard' },
  { path: '/products', label: '商品', icon: 'box' },
  { path: '/orders', label: '开单', icon: 'cart', center: true },
  { path: '/inventory', label: '库存', icon: 'layers' },
  { path: '/ledger', label: '台账', icon: 'receipt' }
]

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

async function generateMcpKey() {
  if (mcpKeyLoading.value) return
  mcpKeyLoading.value = true
  try {
    const data = await api.post('/mcp/key', {})
    mcpKeyData.value = data
    mcpKeyOpen.value = true
    toast('MCP API Key 已生成')
  } catch (err) {
    toast(err.message || '生成失败', 'error')
  } finally {
    mcpKeyLoading.value = false
  }
}

async function copyText(value, message = '已复制') {
  try {
    await navigator.clipboard.writeText(value)
    toast(message)
  } catch {
    toast('复制失败，请手动选择复制', 'error')
  }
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
  document.addEventListener('click', closeUserMenu)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onLightboxKey)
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
            :class="{ active: active(item.path) }"
          >
            <span class="nav-icon"><AppIcon :name="item.icon" :size="19" /></span>
            <span>{{ item.label }}</span>
            <span v-if="item.badge === 'low' && lowStockCount" class="nav-badge">{{ lowStockCount }}</span>
          </RouterLink>
        </div>
      </nav>

      <button
        v-if="store.user?.role === 'admin'"
        type="button"
        class="mcp-key-btn"
        :disabled="mcpKeyLoading"
        @click="generateMcpKey"
      >
        <AppIcon name="lock" :size="17" />
        <span>{{ mcpKeyLoading ? '生成中…' : '生成 MCP API Key' }}</span>
      </button>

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
          <button class="quick-btn quick-in" type="button" @click="openQuick('in')">
            <AppIcon name="arrow-in" :size="17" /><span>快捷入库</span>
          </button>
          <button class="quick-btn quick-out" type="button" @click="openQuick('out')">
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
        :class="{ active: active(item.path), center: item.center }"
      >
        <span v-if="item.center" class="mobile-fab"><AppIcon :name="item.icon" :size="22" /></span>
        <template v-else>
          <AppIcon :name="item.icon" :size="20" />
          <span>{{ item.label }}</span>
        </template>
      </RouterLink>
    </nav>

    <BaseModal v-model="mcpKeyOpen" size="sm" title="MCP API Key" subtitle="密钥只显示一次，请妥善保存">
      <div v-if="mcpKeyData" class="mcp-key-body">
        <p>用于外部平台通过 MCP 查询当前账号工作区数据。</p>
        <code class="mcp-key-code">{{ mcpKeyData.key }}</code>
        <div class="mcp-key-actions">
          <button type="button" class="btn btn-primary btn-sm" @click="copyText(mcpKeyData.key, 'API Key 已复制')">复制 API Key</button>
          <button type="button" class="btn btn-ghost btn-sm" @click="copyText(mcpKeyData.mcpUrl, 'MCP 地址已复制')">复制 MCP 地址</button>
        </div>
        <p class="mcp-key-url">{{ mcpKeyData.mcpUrl }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-ghost" @click="mcpKeyOpen = false">关闭</button>
      </template>
    </BaseModal>

    <QuickStockModal v-model="quickOpen" :type="quickType" :product="quickProduct" />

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
