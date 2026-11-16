<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../lib/api'
import { bootstrapSession, store, toast } from '../store'
import AppIcon from '../components/AppIcon.vue'
import BrandMark from '../components/BrandMark.vue'

const router = useRouter()
const route = useRoute()

const form = reactive({ username: 'openlabadmin', password: '123456' })
const loading = ref(false)
const error = ref('')
const showPassword = ref(false)
const brand = reactive({ system_name: '轻舟进销存', system_subtitle: '让每一件货都心中有数' })

const features = [
  { icon: 'sync', title: '三端同步', desc: '电脑、平板、手机实时一致' },
  { icon: 'mic', title: '语音开单', desc: '说一句话完成出入库' },
  { icon: 'camera', title: '拍照记账', desc: '凭证与商品照片随手拍' },
  { icon: 'receipt', title: '台账可追溯', desc: '每一笔库存变动有据可查' }
]

onMounted(async () => {
  try {
    const data = await api.get('/public')
    Object.assign(brand, data, { system_name: data.system_name || brand.system_name })
    if (data.system_name) {
      document.title = `登录 · ${data.system_name}`
      document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', data.system_name)
      document.querySelector('meta[name="application-name"]')?.setAttribute('content', data.system_name)
    }
  } catch {
    /* ignore */
  }
})

function fillAccount(username) {
  form.username = username
  form.password = '123456'
  error.value = ''
}

async function submit() {
  if (loading.value) return
  if (!form.username.trim() || !form.password) {
    error.value = '请输入账号和密码'
    return
  }
  loading.value = true
  error.value = ''
  try {
    const user = await api.post('/auth/login', {
      username: form.username.trim(),
      password: form.password
    })
    store.user = user
    await bootstrapSession()
    toast(`欢迎回来，${user.name}`)
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    router.replace(redirect)
  } catch (err) {
    error.value = err.message || '登录失败，请稍后再试'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <section class="login-visual">
      <div class="login-visual-inner">
        <div class="login-brand">
          <BrandMark :size="48" />
          <div>
            <strong>{{ brand.system_name }}</strong>
            <span>{{ brand.system_subtitle }}</span>
          </div>
        </div>

        <div class="login-headline">
          <p class="eyebrow"><span /> 轻量进销存 · 即开即用</p>
          <h1>把库存管得<br />明明白白</h1>
          <p class="login-desc">进货、销售、盘点、台账，一台设备开单，三端同步更新。语音和拍照让每一次操作都更轻松。</p>
        </div>

        <div class="feature-grid">
          <div v-for="item in features" :key="item.title" class="feature-item">
            <span class="feature-icon"><AppIcon :name="item.icon" :size="19" /></span>
            <div>
              <strong>{{ item.title }}</strong>
              <p>{{ item.desc }}</p>
            </div>
          </div>
        </div>

        <div class="visual-foot">
          <span class="visual-pill"><i class="live-dot" /> 三端实时同步</span>
          <span class="visual-pill"><AppIcon name="lock" :size="14" /> 数据本地存储</span>
        </div>
      </div>
      <span class="visual-glow glow-1" />
      <span class="visual-glow glow-2" />
      <span class="visual-grid" />
    </section>

    <section class="login-panel">
      <div class="login-card">
        <div class="login-mobile-brand">
          <BrandMark :size="38" />
          <div>
            <strong>{{ brand.system_name }}</strong>
            <span>{{ brand.system_subtitle }}</span>
          </div>
        </div>

        <div class="login-card-head">
          <h2>账号登录</h2>
          <p>登录后即可开始今天的进销存工作</p>
        </div>

        <form class="login-form" @submit.prevent="submit">
          <label class="field">
            <span class="field-label">账号</span>
            <span class="input-with-icon">
              <AppIcon name="user" :size="17" />
              <input v-model="form.username" type="text" autocomplete="username" placeholder="请输入账号" />
            </span>
          </label>
          <label class="field">
            <span class="field-label">密码</span>
            <span class="input-with-icon">
              <AppIcon name="lock" :size="17" />
              <input
                v-model="form.password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="请输入密码"
              />
              <button type="button" class="input-action" aria-label="切换密码可见" @click="showPassword = !showPassword">
                <AppIcon :name="showPassword ? 'eye-off' : 'eye'" :size="16" />
              </button>
            </span>
          </label>

          <Transition name="fade">
            <p v-if="error" class="form-error"><AppIcon name="alert" :size="15" />{{ error }}</p>
          </Transition>

          <button type="submit" class="btn btn-primary login-submit" :disabled="loading">
            <span v-if="loading" class="spinner" />
            <template v-else>
              进入系统
              <AppIcon name="chevron-right" :size="17" />
            </template>
          </button>
        </form>

        <div class="account-quick">
          <button type="button" class="demo-account" @click="fillAccount('openlabadmin')">
            <span class="demo-icon"><AppIcon name="user" :size="16" /></span>
            <span class="demo-text">
              <strong>管理账号</strong>
              <span>openlabadmin / 123456</span>
            </span>
            <span class="demo-action">一键填入</span>
          </button>
          <button type="button" class="demo-account" @click="fillAccount('demo')">
            <span class="demo-icon"><AppIcon name="spark" :size="16" /></span>
            <span class="demo-text">
              <strong>演示账号</strong>
              <span>demo / 123456</span>
            </span>
            <span class="demo-action">一键填入</span>
          </button>
        </div>

        <p class="login-note">openlabadmin 为管理账号，demo 为演示账号；演示数据仅属于 demo 账号</p>
      </div>
    </section>
  </div>
</template>
