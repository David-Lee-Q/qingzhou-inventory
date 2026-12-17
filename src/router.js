import { createRouter, createWebHashHistory } from 'vue-router'
import { store } from './store'

const routes = [
  {
    path: '/login',
    name: 'login',
    component: () => import('./views/LoginView.vue'),
    meta: { public: true, title: '登录' }
  },
  {
    path: '/',
    name: 'dashboard',
    component: () => import('./views/DashboardView.vue'),
    meta: { title: '经营总览', icon: 'dashboard' }
  },
  {
    path: '/products',
    name: 'products',
    component: () => import('./views/ProductsView.vue'),
    meta: { title: '商品管理', icon: 'box' }
  },
  {
    path: '/orders',
    name: 'orders',
    component: () => import('./views/OrdersView.vue'),
    meta: { title: '开单中心', icon: 'cart' }
  },
  {
    path: '/selection',
    name: 'selection',
    component: () => import('./views/SelectionCenterView.vue'),
    meta: { title: '选品中心', icon: 'star' }
  },
  {
    path: '/inventory',
    name: 'inventory',
    component: () => import('./views/InventoryView.vue'),
    meta: { title: '实时库存', icon: 'layers' }
  },
  {
    path: '/ledger',
    name: 'ledger',
    component: () => import('./views/LedgerView.vue'),
    meta: { title: '库存台账', icon: 'receipt' }
  },
  {
    path: '/stats',
    name: 'stats',
    component: () => import('./views/StatsView.vue'),
    meta: { title: '经营统计', icon: 'chart' }
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('./views/SettingsView.vue'),
    meta: { title: '系统设置', icon: 'settings' }
  },
  {
    path: '/mcp-key',
    name: 'mcp-key',
    component: () => import('./views/McpKeyView.vue'),
    meta: { title: 'MCP API Key', icon: 'lock' }
  },
  { path: '/:pathMatch(.*)*', redirect: '/' }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 })
})

router.beforeEach((to) => {
  if (to.meta.public) {
    if (store.user) return { path: '/' }
    return true
  }
  if (!store.user) {
    return { path: '/login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : {} }
  }
  return true
})

router.afterEach((to) => {
  const name = store.settings.system_name || '轻舟进销存'
  document.title = to.meta.public ? `${to.meta.title || ''} · ${name}` : `${to.meta.title || ''} · ${name}`
})

export default router
