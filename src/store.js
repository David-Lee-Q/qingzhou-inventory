import { reactive } from 'vue'
import { api } from './lib/api'
import { applyBranding } from './lib/branding'

export const store = reactive({
  user: null,
  settings: {
    system_name: '轻舟进销存',
    system_subtitle: '让每一件货都心中有数',
    low_stock_default: '5',
    theme: 'mint',
    logo: ''
  },
  products: [],
  tick: 0,
  online: false,
  lastSync: 0,
  toasts: [],
  lightbox: null
})

let events = null
let toastId = 0

export async function loadMe() {
  try {
    const user = await api.get('/auth/state')
    store.user = user || null
    return Boolean(user)
  } catch {
    store.user = null
    return false
  }
}

export async function loadSettings() {
  try {
    const data = await api.get('/settings')
    store.settings = { ...store.settings, ...data }
    applyBranding(store.settings)
    if (data.system_name) {
      document.title = data.system_name
      const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]')
      const appName = document.querySelector('meta[name="application-name"]')
      if (appleTitle) appleTitle.setAttribute('content', data.system_name)
      if (appName) appName.setAttribute('content', data.system_name)
    }
  } catch {
    /* ignore */
  }
}

export async function loadProducts() {
  try {
    store.products = await api.get('/products')
  } catch {
    /* ignore */
  }
}

export async function bootstrapSession() {
  await Promise.all([loadSettings(), loadProducts()])
  connectEvents()
}

export function connectEvents() {
  if (events || typeof EventSource === 'undefined') return
  events = new EventSource('/api/events')
  events.onopen = () => {
    store.online = true
  }
  events.onmessage = (event) => {
    let payload
    try {
      payload = JSON.parse(event.data)
    } catch {
      return
    }
    if (payload.type === 'connected') {
      store.online = true
      return
    }
    if (payload.type === 'refresh') {
      store.online = true
      store.tick += 1
      store.lastSync = payload.at || Date.now()
      const scope = payload.scope || 'all'
      if (scope === 'all' || scope === 'products' || scope === 'records' || scope === 'settings') {
        loadProducts().catch(() => {})
      }
      if (scope === 'all' || scope === 'settings') {
        loadSettings().catch(() => {})
      }
    }
  }
  events.onerror = () => {
    store.online = false
  }
}

export function disconnectEvents() {
  events?.close()
  events = null
  store.online = false
}

export function toast(message, type = 'success') {
  const id = ++toastId
  store.toasts.push({ id, message, type })
  setTimeout(() => {
    const index = store.toasts.findIndex((t) => t.id === id)
    if (index > -1) store.toasts.splice(index, 1)
  }, 2800)
}

export function showImage(url) {
  store.lightbox = url
}

export function resetStore() {
  disconnectEvents()
  store.user = null
  store.products = []
  store.tick = 0
  store.settings = {
    system_name: '轻舟进销存',
    system_subtitle: '让每一件货都心中有数',
    low_stock_default: '5',
    theme: 'mint',
    logo: ''
  }
  applyBranding(store.settings)
}
