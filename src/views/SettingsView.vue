<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, downloadCsv } from '../lib/api'
import { loadSettings, resetStore, restartTour, store, toast, tourStorageKey } from '../store'
import { daysAgoKey, dayKey, fmtDateTime } from '../lib/format'
import { isIOSDevice, isMobileDevice, isStandalone } from '../lib/pwa'
import { downloadImageAsPng, pickAndUploadPng } from '../lib/image'
import { APP_VERSION, RELEASES } from '../lib/changelog'
import { DEFAULT_LOGO, THEMES, themeInfo, themePreview } from '../lib/branding'
import AppIcon from '../components/AppIcon.vue'
import BaseModal from '../components/BaseModal.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'

const router = useRouter()
const isAdmin = computed(() => store.user?.role === 'admin')
const isPlatform = computed(() => isAdmin.value && Boolean(store.user?.is_platform))

const brandForm = reactive({
  system_name: store.settings.system_name || '轻舟进销存',
  system_subtitle: store.settings.system_subtitle || '',
  low_stock_default: Number(store.settings.low_stock_default || 5),
  theme: store.settings.theme || 'mint',
  logo: store.settings.logo || ''
})
const savingBrand = ref(false)
const versionOpen = ref(false)
const uploadingLogo = ref(false)
const brandLogo = computed(() => brandForm.logo || DEFAULT_LOGO)
const brandTheme = computed(() => themeInfo(brandForm.theme))
const brandPreview = computed(() => themePreview(brandForm.theme))

async function uploadLogo() {
  if (!isAdmin.value || uploadingLogo.value) return
  uploadingLogo.value = true
  try {
    const url = await pickAndUploadPng()
    if (url) brandForm.logo = url
  } catch (err) {
    toast(err.message || 'Logo 上传失败', 'error')
  } finally {
    uploadingLogo.value = false
  }
}

function resetLogo() {
  if (!isAdmin.value) return
  brandForm.logo = ''
}

function safeFileName(name) {
  const value = String(name || '轻舟进销存').replace(/[\\/:*?"<>|]/g, '_').trim()
  return value || '轻舟进销存'
}

async function downloadLogo() {
  try {
    await downloadImageAsPng(brandLogo.value, `${safeFileName(brandForm.system_name)}.png`)
    toast('Logo 已下载为 PNG')
  } catch (err) {
    toast(err.message || 'Logo 下载失败', 'error')
  }
}
const backingUp = ref(false)

const passwordForm = reactive({ oldPassword: '', newPassword: '', confirm: '' })
const savingPassword = ref(false)

const users = ref([])
const userOpen = ref(false)
const userEditing = ref(null)
const userForm = reactive({ username: '', name: '', password: '', role: 'staff', active: 1 })
const savingUser = ref(false)
const disableOpen = ref(false)
const disableTarget = ref(null)
const disabling = ref(false)

const storage = ref(null)
const storageLoading = ref(false)
const storageBusy = ref('')

const tenant = ref(null)
const tenantName = ref('')
const tenantSaving = ref(false)
const tenantExporting = ref(false)

const standalone = ref(isStandalone())
const isIOS = computed(() => isIOSDevice())
const isMobile = computed(() => isMobileDevice())
const installGuideOpen = ref(false)
const iconUrl = '/icons/icon-192-v4.png'
let deferredPrompt = null

const installSteps = computed(() => {
  if (isIOS.value) {
    return [
      { title: '用 Safari 打开', text: '在 iPhone 或 iPad 的 Safari 中访问本系统。' },
      { title: '点击分享按钮', text: '点击底部工具栏的「分享」，选择「添加到主屏幕」。' },
      { title: '确认添加', text: '确认名称后点击「添加」，桌面即会出现应用图标。' }
    ]
  }
  if (isMobile.value) {
    return [
      { title: '用浏览器打开', text: '在安卓手机上用 Chrome、Edge 等浏览器访问本系统。' },
      { title: '打开菜单', text: '点击右上角菜单，选择「安装应用」或「添加到主屏幕」。' },
      { title: '确认安装', text: '确认后桌面即会出现应用图标，可独立窗口运行。' }
    ]
  }
  return [
    { title: '使用 Chrome / Edge', text: '在电脑上用 Chrome 或 Edge 打开本系统。' },
    { title: '点击安装图标', text: '点击地址栏右侧的安装图标，或打开浏览器菜单选择「安装应用」。' },
    { title: '确认安装', text: '确认后即可从桌面或开始菜单直接打开，独立窗口运行。' }
  ]
})

function onBeforeInstall(event) {
  event.preventDefault()
  deferredPrompt = event
}

function onInstalled() {
  standalone.value = true
  installGuideOpen.value = false
  toast('已添加到桌面，可直接从主屏幕打开')
}

async function installApp() {
  if (standalone.value) {
    toast('应用已安装，可直接从桌面打开', 'info')
    return
  }
  if (deferredPrompt) {
    deferredPrompt.prompt()
    try {
      await deferredPrompt.userChoice
    } catch {
      /* ignore */
    }
    deferredPrompt = null
    return
  }
  installGuideOpen.value = true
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

function fmtBytes(value) {
  const n = Number(value) || 0
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${n} B`
}

function fmtTs(ms) {
  return ms ? fmtDateTime(new Date(ms).toISOString()) : '暂无'
}

async function loadTenant() {
  try {
    tenant.value = await api.get('/tenant')
    tenantName.value = tenant.value.name || ''
  } catch (err) {
    toast(err.message || '读取工作区失败', 'error')
  }
}

async function saveTenant() {
  const name = tenantName.value.trim()
  if (name.length < 2) return toast('工作区名称至少 2 个字符', 'error')
  tenantSaving.value = true
  try {
    tenant.value = await api.put('/tenant', { name })
    tenantName.value = tenant.value.name
    if (store.user) {
      store.user = { ...store.user, tenant: { ...(store.user.tenant || {}), name: tenant.value.name } }
    }
    toast('工作区名称已更新')
  } catch (err) {
    toast(err.message || '保存工作区失败', 'error')
  } finally {
    tenantSaving.value = false
  }
}

async function exportWorkspace() {
  tenantExporting.value = true
  try {
    const res = await fetch('/api/tenant/export', { credentials: 'same-origin' })
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}))
      throw new Error(payload.message || '工作区导出失败')
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `工作区数据-${tenant.value?.name || '当前工作区'}-${dayKey()}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    toast('当前工作区数据已导出')
  } catch (err) {
    toast(err.message || '工作区导出失败', 'error')
  } finally {
    tenantExporting.value = false
  }
}

function startGuide() {
  try {
    localStorage.removeItem(tourStorageKey())
  } catch {
    /* ignore */
  }
  if (router.currentRoute.value.path !== '/') router.push('/')
  setTimeout(() => restartTour(), 350)
  toast('正在打开首用引导', 'info')
}

async function loadStorageStatus() {
  if (!isAdmin.value) return
  storageLoading.value = true
  try {
    storage.value = await api.get('/storage/status')
  } catch (err) {
    toast(err.message || '读取存储状态失败', 'error')
  } finally {
    storageLoading.value = false
  }
}

async function storageBackup() {
  storageBusy.value = 'backup'
  try {
    const res = await api.post('/storage/backup')
    storage.value = res.status
    toast('本地快照已创建')
  } catch (err) {
    toast(err.message || '备份失败', 'error')
  } finally {
    storageBusy.value = ''
  }
}

async function storageCloudSync() {
  storageBusy.value = 'sync'
  try {
    const res = await api.post('/storage/cloud-sync')
    storage.value = res.status
    toast('数据已同步到云端')
  } catch (err) {
    toast(err.message || '云端同步失败', 'error')
    await loadStorageStatus()
  } finally {
    storageBusy.value = ''
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.origin + window.location.pathname)
    toast('访问链接已复制，可在 Safari 中打开并添加到主屏幕')
  } catch {
    toast('复制失败，请手动复制浏览器地址栏链接', 'error')
  }
}

onMounted(() => {
  loadTenant()
  if (isAdmin.value) {
    loadUsers()
    loadStorageStatus()
  }
  window.addEventListener('beforeinstallprompt', onBeforeInstall)
  window.addEventListener('appinstalled', onInstalled)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeinstallprompt', onBeforeInstall)
  window.removeEventListener('appinstalled', onInstalled)
})

async function saveBrand() {
  if (!isAdmin.value) return
  if (!brandForm.system_name.trim()) return toast('请填写系统名称', 'error')
  savingBrand.value = true
  try {
    await api.put('/settings', {
      system_name: brandForm.system_name.trim(),
      system_subtitle: brandForm.system_subtitle.trim(),
      low_stock_default: Number(brandForm.low_stock_default) || 0,
      theme: brandForm.theme,
      logo: brandForm.logo
    })
    await loadSettings()
    toast('系统设置已更新')
  } catch (err) {
    toast(err.message || '保存失败', 'error')
  } finally {
    savingBrand.value = false
  }
}

async function changePassword() {
  if (!passwordForm.oldPassword || !passwordForm.newPassword) return toast('请填写完整密码', 'error')
  if (passwordForm.newPassword.length < 6) return toast('新密码至少 6 位', 'error')
  if (passwordForm.newPassword !== passwordForm.confirm) return toast('两次输入的新密码不一致', 'error')
  savingPassword.value = true
  try {
    await api.post('/auth/password', {
      oldPassword: passwordForm.oldPassword,
      newPassword: passwordForm.newPassword
    })
    toast('密码修改成功，请牢记新密码')
    passwordForm.oldPassword = ''
    passwordForm.newPassword = ''
    passwordForm.confirm = ''
  } catch (err) {
    toast(err.message || '修改失败', 'error')
  } finally {
    savingPassword.value = false
  }
}

async function loadUsers() {
  try {
    users.value = await api.get('/users')
  } catch (err) {
    toast(err.message || '加载成员失败', 'error')
  }
}

function openCreateUser() {
  userEditing.value = null
  Object.assign(userForm, { username: '', name: '', password: '', role: 'staff', active: 1 })
  userOpen.value = true
}

function openEditUser(user) {
  userEditing.value = user
  Object.assign(userForm, {
    username: user.username,
    name: user.name,
    password: '',
    role: user.role,
    active: user.active
  })
  userOpen.value = true
}

async function saveUser() {
  if (!userEditing.value) {
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(userForm.username)) return toast('账号需为 3-20 位字母、数字或下划线', 'error')
    if (userForm.password.length < 6) return toast('初始密码至少 6 位', 'error')
  }
  if (!userForm.name.trim()) return toast('请填写成员姓名', 'error')
  if (userForm.password && userForm.password.length < 6) return toast('密码至少 6 位', 'error')
  savingUser.value = true
  try {
    if (userEditing.value) {
      await api.put(`/users/${userEditing.value.id}`, {
        name: userForm.name.trim(),
        role: userForm.role,
        active: userForm.active,
        password: userForm.password || undefined
      })
      toast('成员信息已更新')
    } else {
      await api.post('/users', {
        username: userForm.username.trim(),
        name: userForm.name.trim(),
        role: userForm.role,
        password: userForm.password
      })
      toast('成员账号已创建')
    }
    userOpen.value = false
    await loadUsers()
  } catch (err) {
    toast(err.message || '保存失败', 'error')
  } finally {
    savingUser.value = false
  }
}

function askDisable(user) {
  disableTarget.value = user
  disableOpen.value = true
}

async function toggleActive(user) {
  if (user.active) {
    askDisable(user)
    return
  }
  try {
    await api.put(`/users/${user.id}`, { active: 1 })
    toast('成员已启用')
    await loadUsers()
  } catch (err) {
    toast(err.message || '操作失败', 'error')
  }
}

async function confirmDisable() {
  if (!disableTarget.value) return
  disabling.value = true
  try {
    await api.delete(`/users/${disableTarget.value.id}`)
    toast('成员已停用')
    disableOpen.value = false
    await loadUsers()
  } catch (err) {
    toast(err.message || '操作失败', 'error')
  } finally {
    disabling.value = false
  }
}

async function exportRecent(days) {
  try {
    await downloadCsv(
      `/records/export?from=${daysAgoKey(days - 1)}&to=${dayKey()}`,
      `进销存台账-近${days}天.csv`
    )
    toast('台账已导出')
  } catch (err) {
    toast(err.message || '导出失败', 'error')
  }
}

async function backup() {
  backingUp.value = true
  try {
    const res = await fetch('/api/backup', { credentials: 'same-origin' })
    if (!res.ok) throw new Error('备份失败')
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `进销存备份-${dayKey()}.db`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    toast('数据库备份已开始下载')
  } catch (err) {
    toast(err.message || '备份失败', 'error')
  } finally {
    backingUp.value = false
  }
}

const roleLabel = (role) => (role === 'admin' ? '管理员' : '操作员')
</script>

<template>
  <div class="page-stack settings-page">
    <section class="content-grid even settings-grid">
      <article class="card brand-card">
        <div class="card-head">
          <div>
            <h3>系统品牌</h3>
            <p>品牌与主题仅对当前账号工作区生效</p>
          </div>
          <span class="brand-scope-badge">仅当前账号</span>
        </div>
        <div class="brand-layout">
          <div class="brand-main">
            <div class="brand-fields">
              <label class="field">
                <span class="field-label">系统名称</span>
                <input v-model="brandForm.system_name" type="text" maxlength="24" :disabled="!isAdmin" placeholder="如：轻舟进销存" />
              </label>
              <label class="field">
                <span class="field-label">副标题</span>
                <input v-model="brandForm.system_subtitle" type="text" maxlength="40" :disabled="!isAdmin" placeholder="如：让每一件货都心中有数" />
              </label>
              <label class="field">
                <span class="field-label">默认预警库存</span>
                <input v-model.number="brandForm.low_stock_default" type="number" min="0" step="1" :disabled="!isAdmin" title="新建商品时的默认安全库存值" />
              </label>
              <div class="field">
                <span class="field-label">品牌 Logo</span>
                <div class="logo-inline">
                  <img :src="brandLogo" alt="品牌 Logo 预览" />
                  <span class="logo-inline-name">{{ brandForm.logo ? '自定义 Logo' : '默认图标' }}</span>
                  <button v-if="isAdmin" type="button" class="btn btn-ghost btn-sm" :disabled="uploadingLogo" @click="uploadLogo">
                    <AppIcon name="camera" :size="14" /> {{ uploadingLogo ? '上传中…' : '上传' }}
                  </button>
                  <button v-if="isAdmin && brandForm.logo" type="button" class="btn btn-ghost btn-sm" @click="resetLogo">默认</button>
                </div>
              </div>
              <label class="field brand-theme-field">
                <span class="field-label">主题配色</span>
                <div class="theme-select">
                  <span class="theme-dot" :style="{ background: brandPreview }"></span>
                  <select v-model="brandForm.theme" :disabled="!isAdmin">
                    <option v-for="item in THEMES" :key="item.key" :value="item.key">
                      {{ item.name }} · {{ item.description }}
                    </option>
                  </select>
                </div>
              </label>
            </div>
            <div class="brand-actions">
              <span class="field-hint">Logo 统一保存为 PNG，并同步应用内标识、favicon 与登录页</span>
              <button type="button" class="btn btn-ghost btn-sm" @click="downloadLogo">
                <AppIcon name="download" :size="14" /> 下载 Logo
              </button>
              <template v-if="isAdmin">
                <button type="button" class="btn btn-primary btn-sm" :disabled="savingBrand" @click="saveBrand">
                  {{ savingBrand ? '保存中…' : '保存品牌设置' }}
                </button>
              </template>
              <p v-else class="field-hint">仅管理员可修改系统品牌设置</p>
            </div>
          </div>
          <aside class="brand-preview-panel" :style="{ background: brandPreview }">
            <span class="brand-preview-label">实时预览</span>
            <div class="brand-preview-card">
              <img :src="brandLogo" alt="品牌 Logo" />
              <div>
                <strong>{{ brandForm.system_name || '未命名系统' }}</strong>
                <span>{{ brandForm.system_subtitle || '一句话介绍你的门店或仓库' }}</span>
              </div>
            </div>
            <div class="brand-theme-summary">
              <span class="theme-dot" :style="{ background: brandPreview }"></span>
              <div>
                <strong>{{ brandTheme?.name }}</strong>
                <span>{{ brandTheme?.description }}</span>
              </div>
            </div>
            <p class="brand-preview-tip">当前账号独立配置，其他账号保持自己的品牌与主题。</p>
          </aside>
        </div>
      </article>

      <article class="card account-card">
        <div class="card-head">
          <div>
            <h3>账号安全</h3>
            <p>当前账号：{{ store.user?.username }} · {{ roleLabel(store.user?.role) }}</p>
          </div>
        </div>
        <div class="form-stack password-form">
          <label class="field">
            <span class="field-label">原密码</span>
            <input v-model="passwordForm.oldPassword" type="password" autocomplete="current-password" placeholder="请输入当前密码" />
          </label>
          <label class="field">
            <span class="field-label">新密码</span>
            <input v-model="passwordForm.newPassword" type="password" autocomplete="new-password" placeholder="至少 6 位" />
          </label>
          <label class="field">
            <span class="field-label">确认新密码</span>
            <input v-model="passwordForm.confirm" type="password" autocomplete="new-password" placeholder="再次输入新密码" />
          </label>
          <div class="account-actions">
            <button type="button" class="btn btn-primary" :disabled="savingPassword" @click="changePassword">
              {{ savingPassword ? '提交中…' : '修改密码' }}
            </button>
            <button type="button" class="btn btn-ghost logout-btn" @click="logout">
              <AppIcon name="logout" :size="17" /> 退出当前账号
            </button>
          </div>
        </div>
        <div class="sync-info">
          <span class="sync-icon" :class="{ online: store.online }"><AppIcon name="sync" :size="17" /></span>
          <div>
            <p>{{ store.online ? '三端实时同步已连接' : '同步通道未连接' }}</p>
            <span>任何设备上的操作都会实时同步到其他端</span>
          </div>
        </div>
      </article>
    </section>

    <section class="card workspace-card">
      <div class="card-head">
        <div>
          <h3>工作区与多租户</h3>
          <p>每个工作区拥有独立的商品、台账、成员、品牌与 MCP 密钥</p>
        </div>
        <span class="workspace-plan" :class="{ platform: tenant?.is_platform }">
          {{ tenant?.is_platform ? '平台工作区' : '独立工作区' }}
        </span>
      </div>
      <div v-if="tenant" class="workspace-body">
        <div class="workspace-main">
          <label class="field">
            <span class="field-label">工作区名称</span>
            <div class="workspace-name-row">
              <input v-model="tenantName" type="text" maxlength="30" :disabled="!isAdmin" placeholder="如：城东便利店" />
              <button v-if="isAdmin" type="button" class="btn btn-primary btn-sm" :disabled="tenantSaving" @click="saveTenant">
                {{ tenantSaving ? '保存中…' : '保存名称' }}
              </button>
            </div>
            <span class="field-hint">用于区分不同门店或企业，仅影响工作区显示名称。</span>
          </label>
          <div class="workspace-meta">
            <div>
              <span>工作区编号</span>
              <p>T-{{ String(tenant.id).padStart(4, '0') }}</p>
            </div>
            <div>
              <span>成员账号</span>
              <p>{{ tenant.counts?.active_members || 0 }} / {{ tenant.counts?.members || 0 }} 个启用</p>
            </div>
            <div>
              <span>商品档案</span>
              <p>{{ tenant.counts?.products || 0 }} 个</p>
            </div>
            <div>
              <span>台账记录</span>
              <p>{{ tenant.counts?.records || 0 }} 条</p>
            </div>
          </div>
          <div class="workspace-isolation">
            <span>已隔离数据</span>
            <div class="workspace-chips">
              <span v-for="item in tenant.isolation" :key="item" class="workspace-chip">
                <AppIcon name="check" :size="12" />{{ item }}
              </span>
            </div>
          </div>
        </div>
        <aside class="workspace-side">
          <p>当前工作区与其他账号互不可见。新成员加入后继承同一工作区，共享库存与台账。</p>
          <div class="workspace-actions">
            <button v-if="isAdmin" type="button" class="btn btn-ghost btn-sm" :disabled="tenantExporting" @click="exportWorkspace">
              <AppIcon name="download" :size="15" /> {{ tenantExporting ? '导出中…' : '导出当前工作区' }}
            </button>
            <button type="button" class="btn btn-ghost btn-sm" @click="startGuide">
              <AppIcon name="spark" :size="15" /> 重新查看新手引导
            </button>
          </div>
          <p class="workspace-note">
            <AppIcon name="lock" :size="13" />
            {{ tenant.is_platform ? '平台工作区可使用全库备份与云端同步。' : '独立工作区只可导出本工作区数据，全库备份仅平台工作区可用。' }}
          </p>
        </aside>
      </div>
    </section>

    <section v-if="isAdmin" class="card members-card">
      <div class="card-head">
        <div>
          <h3>成员管理</h3>
          <p>管理员可添加操作员，多人协作共享同一份库存数据</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" @click="openCreateUser">
          <AppIcon name="plus" :size="15" /> 新增成员
        </button>
      </div>
      <div class="member-list">
        <div v-for="user in users" :key="user.id" class="member-item">
          <span class="avatar" :class="{ muted: !user.active }">{{ user.name.slice(0, 1) }}</span>
          <div class="member-main">
            <p class="member-name">
              {{ user.name }}
              <span class="badge" :class="user.role === 'admin' ? 'badge-green' : 'badge-muted'">{{ roleLabel(user.role) }}</span>
              <span v-if="!user.active" class="badge badge-red">已停用</span>
            </p>
            <p class="member-sub">@{{ user.username }} · 创建于 {{ fmtDateTime(user.created_at) }}</p>
          </div>
          <div class="member-actions">
            <button type="button" class="btn btn-ghost btn-sm" @click="openEditUser(user)">编辑</button>
            <button v-if="user.id !== store.user.id" type="button" class="btn btn-ghost btn-sm" :class="{ danger: user.active }" @click="toggleActive(user)">
              {{ user.active ? '停用' : '启用' }}
            </button>
            <span v-else class="member-self">当前账号</span>
          </div>
        </div>
      </div>
    </section>

    <section class="card install-card">
      <div class="card-head">
        <div>
          <h3>保存到桌面</h3>
          <p>添加到手机主屏幕或电脑桌面，像原生应用一样独立打开</p>
        </div>
        <span class="install-badge"><AppIcon name="phone" :size="14" /> 桌面应用</span>
      </div>
      <div class="install-body">
        <div class="install-preview">
          <img :src="store.settings.logo || iconUrl" alt="应用图标" />
          <div>
            <strong>{{ store.settings.system_name }}</strong>
            <span>图标与系统 Logo 同步 · 独立窗口运行</span>
          </div>
          <button type="button" class="install-status" :class="{ active: standalone }" @click="installApp">
            {{ standalone ? '已安装' : '可安装' }}
          </button>
        </div>
        <div class="install-guide">
          <div v-for="(step, index) in installSteps" :key="index" class="install-step">
            <span>{{ index + 1 }}</span>
            <p><strong>{{ step.title }}</strong> · {{ step.text }}</p>
          </div>
          <p class="install-hint">
            <AppIcon name="check" :size="14" />
            桌面图标固定同步系统品牌 Logo，应用名称会同步当前「系统名称」。
          </p>
          <div class="install-actions">
            <button v-if="!standalone" type="button" class="btn btn-primary btn-sm" @click="installApp">
              立即安装
            </button>
            <button type="button" class="btn btn-ghost btn-sm" @click="copyLink">
              <AppIcon name="file" :size="15" /> 复制访问链接
            </button>
          </div>
        </div>
      </div>
    </section>

    <section v-if="isAdmin" class="card storage-card">
      <div class="card-head">
        <div>
          <h3>数据存储与持久化</h3>
          <p>MySQL / SQLite 数据库、自动快照与 S3 兼容云端对象存储</p>
        </div>
        <span class="storage-badge" :class="{ cloud: storage?.cloud.configured }">
          {{ storage?.cloud.configured ? '云端同步已开启' : '云工作区持久化' }}
        </span>
      </div>
      <div v-if="storage" class="storage-grid">
        <div>
          <span>数据引擎</span>
          <p>{{ storage.local.engine }} · {{ fmtBytes(storage.local.dbSize) }}</p>
        </div>
        <div>
          <span>本地快照</span>
          <p>{{ storage.local.snapshotCount }} 个 · 最近 {{ fmtTs(storage.local.lastSnapshotAt) }}</p>
        </div>
        <div>
          <span>云端存储</span>
          <p>{{ storage.cloud.configured ? `${storage.cloud.bucket} / ${storage.cloud.prefix}` : '未配置 S3 兼容存储' }}</p>
        </div>
        <div>
          <span>最近云端同步</span>
          <p>{{ storage.cloud.configured ? fmtTs(storage.cloud.lastSyncAt) : '未开启' }}</p>
        </div>
      </div>
      <p v-if="storage && !storage.cloud.configured" class="storage-note">
        <AppIcon name="lock" :size="14" />
        {{ isPlatform ? '数据已持久化在云工作区数据库并自动生成快照。配置 S3 兼容对象存储后，可进一步启用异地云端备份与灾难恢复。' : '当前工作区数据已独立存储。全库快照与云端同步仅平台工作区可用，可使用上方「导出当前工作区」留存副本。' }}
      </p>
      <p v-if="storage?.cloud.lastError" class="storage-error">
        <AppIcon name="alert" :size="14" />{{ storage.cloud.lastError }}
      </p>
      <div class="storage-actions">
        <button v-if="isPlatform" type="button" class="btn btn-ghost btn-sm" :disabled="storageBusy === 'backup'" @click="storageBackup">
          <AppIcon name="layers" :size="15" /> {{ storageBusy === 'backup' ? '备份中…' : '立即备份' }}
        </button>
        <button
          v-if="isPlatform && storage?.cloud.configured"
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="storageBusy === 'sync'"
          @click="storageCloudSync"
        >
          <AppIcon name="sync" :size="15" /> {{ storageBusy === 'sync' ? '同步中…' : '立即同步云端' }}
        </button>
        <button type="button" class="btn btn-ghost btn-sm" :disabled="storageLoading" @click="loadStorageStatus">
          <AppIcon name="refresh" :size="15" /> 刷新状态
        </button>
      </div>
    </section>

    <section class="content-grid even settings-grid">
      <article class="card export-card">
        <div class="card-head">
          <div>
            <h3>数据导出与备份</h3>
            <p>台账可导出为 CSV，数据库可完整备份下载</p>
          </div>
        </div>
        <div class="data-actions">
          <button type="button" class="data-action" @click="exportRecent(30)">
            <span class="data-icon tone-green"><AppIcon name="file" :size="19" /></span>
            <span><strong>导出近 30 天台账</strong><em>CSV 表格，可用 Excel 打开</em></span>
            <AppIcon name="download" :size="16" />
          </button>
          <button type="button" class="data-action" @click="exportRecent(90)">
            <span class="data-icon tone-blue"><AppIcon name="file" :size="19" /></span>
            <span><strong>导出近 90 天台账</strong><em>完整出入库与盘点明细</em></span>
            <AppIcon name="download" :size="16" />
          </button>
          <button v-if="isPlatform" type="button" class="data-action" :disabled="backingUp" @click="backup">
            <span class="data-icon tone-purple"><AppIcon name="layers" :size="19" /></span>
            <span><strong>{{ backingUp ? '正在备份…' : '备份数据库' }}</strong><em>下载完整数据文件，妥善保管</em></span>
            <AppIcon name="download" :size="16" />
          </button>
        </div>
      </article>

      <article class="card about-card" :class="{ 'about-side': !isAdmin }">
        <div class="card-head">
          <div>
            <h3>关于系统</h3>
            <p>{{ store.settings.system_name }}</p>
          </div>
        </div>
        <div class="about-list">
          <button type="button" class="about-version" @click="versionOpen = true">
            <span>系统版本</span>
            <p>v{{ APP_VERSION }}<em>查看记录</em></p>
          </button>
          <div><span>数据存储</span><p>MySQL / SQLite 数据库</p></div>
          <div><span>登录账号</span><p>{{ store.user?.username }}</p></div>
          <div><span>演示账号</span><p>demo / 123456</p></div>
          <div><span>同步方式</span><p>SSE 实时推送 · 三端一致</p></div>
        </div>
        <p class="about-tip">
          <AppIcon name="lock" :size="14" />
          数据保存在服务器本地，请定期使用「备份数据库」功能留存副本。
        </p>
      </article>
    </section>

    <BaseModal v-model="userOpen" size="sm" :title="userEditing ? '编辑成员' : '新增成员'">
      <div class="form-stack">
        <label class="field">
          <span class="field-label">登录账号</span>
          <input v-model="userForm.username" type="text" :disabled="Boolean(userEditing)" placeholder="3-20 位字母、数字或下划线" maxlength="20" />
        </label>
        <label class="field">
          <span class="field-label">成员姓名</span>
          <input v-model="userForm.name" type="text" placeholder="如：王强" maxlength="20" />
        </label>
        <label class="field">
          <span class="field-label">{{ userEditing ? '重置密码（留空不修改）' : '初始密码' }}</span>
          <input v-model="userForm.password" type="text" placeholder="至少 6 位" maxlength="40" />
        </label>
        <label class="field">
          <span class="field-label">角色</span>
          <select v-model="userForm.role">
            <option value="staff">操作员 · 可开单与查看</option>
            <option value="admin">管理员 · 可管理设置与成员</option>
          </select>
        </label>
        <label v-if="userEditing" class="field switch-field">
          <span>
            <span class="field-label">账号状态</span>
            <span class="field-hint">停用后成员将无法登录</span>
          </span>
          <button type="button" class="toggle" :class="{ on: userForm.active }" @click="userForm.active = userForm.active ? 0 : 1">
            <span />
          </button>
        </label>
      </div>
      <template #footer>
        <button type="button" class="btn btn-ghost" @click="userOpen = false">取消</button>
        <button type="button" class="btn btn-primary" :disabled="savingUser" @click="saveUser">
          {{ savingUser ? '保存中…' : '保存' }}
        </button>
      </template>
    </BaseModal>

    <ConfirmDialog
      v-model="disableOpen"
      title="停用成员"
      :message="`确认停用「${disableTarget?.name || ''}」吗？停用后该账号将无法登录系统。`"
      confirm-text="确认停用"
      danger
      :loading="disabling"
      @confirm="confirmDisable"
    />

    <BaseModal v-model="versionOpen" size="md" title="版本记录" subtitle="轻舟进销存 · 更新日志">
      <div class="release-list">
        <article v-for="(release, index) in RELEASES" :key="release.version" class="release-item" :class="{ current: index === 0 }">
          <div class="release-head">
            <div class="release-version">
              <span class="release-badge">v{{ release.version }}</span>
              <span v-if="index === 0" class="release-current">当前版本</span>
            </div>
            <span class="release-date">{{ release.date }}</span>
          </div>
          <strong class="release-title">{{ release.title }}</strong>
          <ul class="release-points">
            <li v-for="point in release.highlights" :key="point">{{ point }}</li>
          </ul>
        </article>
      </div>
      <template #footer>
        <button type="button" class="btn btn-primary" @click="versionOpen = false">知道了</button>
      </template>
    </BaseModal>

    <BaseModal v-model="installGuideOpen" size="sm" title="安装到桌面">
      <div class="install-guide modal-guide">
        <div v-for="(step, index) in installSteps" :key="index" class="install-step">
          <span>{{ index + 1 }}</span>
          <p><strong>{{ step.title }}</strong> · {{ step.text }}</p>
        </div>
        <p class="install-hint">
          <AppIcon name="check" :size="14" />
          安装后桌面图标与应用名称会同步当前系统品牌。
        </p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-ghost" @click="installGuideOpen = false">知道了</button>
        <button type="button" class="btn btn-primary" @click="copyLink">复制访问链接</button>
      </template>
    </BaseModal>
  </div>
</template>
