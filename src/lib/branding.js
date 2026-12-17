export const DEFAULT_LOGO = '/icons/icon-512-v4.png'
export const DEFAULT_APPLE_ICON = '/icons/apple-touch-icon-v4.png'

export const THEMES = [
  {
    key: 'mint',
    name: '薄荷绿',
    description: '清新、轻盈',
    swatch: ['#4cbf99', '#eef9f4', '#f6faf8'],
    preview: 'linear-gradient(120deg, #eafaf3, #f6fcfa)',
    themeColor: '#f4faf7'
  },
  {
    key: 'ocean',
    name: '海盐蓝',
    description: '冷静、专业',
    swatch: ['#004baa', '#e8f0fb', '#f4f8fd'],
    preview: 'linear-gradient(120deg, #e8f0fb, #f7faff)',
    themeColor: '#f3f7fd'
  },
  {
    key: 'sand',
    name: '暖沙棕',
    description: '温暖、自然',
    swatch: ['#c1874b', '#fbf1e4', '#faf7f2'],
    preview: 'linear-gradient(120deg, #fbf3e8, #fdfaf6)',
    themeColor: '#faf6f0'
  },
  {
    key: 'violet',
    name: '雾紫',
    description: '柔和、雅致',
    swatch: ['#8b78d8', '#f3efff', '#f8f6fd'],
    preview: 'linear-gradient(120deg, #f3efff, #fbf9ff)',
    themeColor: '#f7f4fd'
  },
  {
    key: 'black',
    name: '深色',
    description: '沉稳、护眼',
    swatch: ['#6f9ef0', '#1d232c', '#0e1116'],
    preview: 'linear-gradient(120deg, #222a33, #0e1116)',
    themeColor: '#0e1116'
  },
  {
    key: 'white',
    name: '纯白',
    description: '极简、明亮',
    swatch: ['#1f2937', '#f3f4f6', '#ffffff'],
    preview: 'linear-gradient(120deg, #f8fafc, #ffffff)',
    themeColor: '#ffffff'
  },
  {
    key: 'system',
    name: '跟随系统',
    description: '自动切换深色 / 纯白',
    swatch: ['#8a94a6', '#ffffff', '#0e1116'],
    preview: 'linear-gradient(120deg, #ffffff 0 50%, #0e1116 50% 100%)',
    themeColor: '#ffffff'
  }
]

const THEME_MAP = new Map(THEMES.map((theme) => [theme.key, theme]))

export function normalizeTheme(value) {
  const key = String(value || '').trim()
  return THEME_MAP.has(key) ? key : 'mint'
}

export function resolveTheme(value) {
  const key = normalizeTheme(value)
  if (key !== 'system') return key
  if (typeof window === 'undefined') return 'white'
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'black' : 'white'
}

export function themeInfo(value) {
  return THEME_MAP.get(normalizeTheme(value))
}

export function themePreview(value) {
  const key = normalizeTheme(value)
  if (key === 'system') return THEME_MAP.get(resolveTheme('system')).preview
  return THEME_MAP.get(key).preview
}

let currentSettings = {}
let systemWatcher = null

function watchSystemTheme() {
  if (systemWatcher || typeof window === 'undefined' || !window.matchMedia) return
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const handler = () => {
    if (normalizeTheme(currentSettings.theme) === 'system') {
      applyBranding({})
    }
  }
  if (media.addEventListener) media.addEventListener('change', handler)
  else media.addListener?.(handler)
  systemWatcher = { media, handler }
}

export function applyBranding(settings = {}) {
  if (typeof document === 'undefined') return
  currentSettings = { ...currentSettings, ...settings }
  const theme = normalizeTheme(currentSettings.theme)
  const resolved = resolveTheme(theme)
  const info = themeInfo(resolved)
  document.documentElement.dataset.theme = resolved
  document.documentElement.dataset.themeMode = theme
  watchSystemTheme()

  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute(
      'content',
      theme === 'system' ? (resolved === 'black' ? '#0e1116' : '#ffffff') : info.themeColor
    )
  }

  const logo = String(currentSettings.logo || '').trim() || DEFAULT_LOGO
  let favicon = document.getElementById('brand-favicon-link')
  const iconLinks = Array.from(document.querySelectorAll('link[rel~="icon"]'))
  for (const link of iconLinks) {
    if (link !== favicon) link.remove()
  }
  if (!favicon) {
    favicon = document.createElement('link')
    favicon.id = 'brand-favicon-link'
    favicon.rel = 'icon'
    document.head.appendChild(favicon)
  }
  favicon.href = logo
  favicon.type = /\.svg(\?|$)/i.test(logo)
    ? 'image/svg+xml'
    : /\.webp(\?|$)/i.test(logo)
      ? 'image/webp'
      : /\.png(\?|$)/i.test(logo)
        ? 'image/png'
        : 'image/jpeg'

  let apple = document.getElementById('brand-apple-icon-link')
  const appleLinks = Array.from(document.querySelectorAll('link[rel^="apple-touch-icon"]'))
  for (const link of appleLinks) {
    if (link !== apple) link.remove()
  }
  if (!apple) {
    apple = document.createElement('link')
    apple.id = 'brand-apple-icon-link'
    apple.rel = 'apple-touch-icon'
    apple.sizes = '180x180'
    document.head.appendChild(apple)
  }
  apple.href = String(currentSettings.logo || '').trim() || DEFAULT_APPLE_ICON

  const appName = String(currentSettings.system_name || '').trim()
  if (appName) {
    for (const name of ['apple-mobile-web-app-title', 'application-name']) {
      const tag = document.querySelector(`meta[name="${name}"]`)
      if (tag) tag.setAttribute('content', appName)
    }
  }
}
