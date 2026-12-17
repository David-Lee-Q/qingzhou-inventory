<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../lib/api'
import { bootstrapSession, store, toast } from '../store'
import { applyBranding } from '../lib/branding'
import AppIcon from '../components/AppIcon.vue'
import BrandMark from '../components/BrandMark.vue'

const router = useRouter()
const route = useRoute()

const form = reactive({ username: '', password: '' })
const registerForm = reactive({ username: '', name: '', workspace_name: '', password: '', confirm: '' })
const mode = ref('login')
const loading = ref(false)
const error = ref('')
const showPassword = ref(false)
const brand = reactive({ system_name: '轻舟进销存', system_subtitle: '让每一件货都心中有数' })

const features = [
  { icon: 'spark', title: 'AI 识图', desc: '拍包装自动提取名称、型号、条码与分类' },
  { icon: 'mic', title: '语音开单', desc: '说一句话完成出入库与数量识别' },
  { icon: 'camera', title: '拍照留档', desc: '商品最多 6 张照片，出入库凭证必传' },
  { icon: 'sync', title: '三端同步', desc: '电脑、平板、手机实时一致' },
  { icon: 'display', title: '品牌主题', desc: '深色、纯白与跟随系统自由切换' },
  { icon: 'receipt', title: '台账可追溯', desc: '每一笔库存变动有据可查' }
]

onMounted(async () => {
  try {
    const data = await api.get('/public')
    store.settings = { ...store.settings, ...data }
    applyBranding(store.settings)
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

function switchMode(next) {
  mode.value = next
  error.value = ''
}

function fillAccount(username) {
  form.username = username
  form.password = '123456'
  error.value = ''
}

async function submitRegister() {
  if (loading.value) return
  if (!/^1[3-9]\d{9}$/.test(registerForm.username.trim())) {
    error.value = '请输入正确的 11 位手机号'
    return
  }
  if (registerForm.workspace_name.trim().length < 2) {
    error.value = '请填写门店或企业名称，至少 2 个字符'
    return
  }
  if (registerForm.password.length < 6) {
    error.value = '密码至少 6 位'
    return
  }
  if (registerForm.password !== registerForm.confirm) {
    error.value = '两次输入的密码不一致'
    return
  }
  loading.value = true
  error.value = ''
  try {
    const user = await api.post('/auth/register', {
      username: registerForm.username.trim(),
      name: registerForm.name.trim(),
      workspace_name: registerForm.workspace_name.trim(),
      password: registerForm.password
    })
    store.user = user
    await bootstrapSession()
    toast('注册成功，已自动登录')
    router.replace('/')
  } catch (err) {
    error.value = err.message || '注册失败，请稍后再试'
  } finally {
    loading.value = false
  }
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
          <p class="eyebrow"><span /> AI 进销存 · 即开即用</p>
          <h1>把库存管得<br />明明白白</h1>
          <p class="login-desc">进货、销售、盘点、台账，一台设备开单，三端同步更新。AI 识图自动提取商品信息，语音与拍照让每一次操作都更轻松。</p>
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
          <span class="visual-pill"><AppIcon name="spark" :size="14" /> AI 识图</span>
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

        <div class="login-tabs">
          <button type="button" :class="{ active: mode === 'login' }" @click="switchMode('login')">登录</button>
          <button type="button" :class="{ active: mode === 'register' }" @click="switchMode('register')">注册</button>
        </div>

        <div class="login-card-head">
          <h2>{{ mode === 'login' ? '账号登录' : '注册账号' }}</h2>
          <p>{{ mode === 'login' ? '登录后即可开始今天的进销存工作' : '注册后自动创建独立工作区，可立即开始管理' }}</p>
        </div>

        <form v-if="mode === 'login'" class="login-form" @submit.prevent="submit">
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

        <form v-else class="login-form" @submit.prevent="submitRegister">
          <label class="field">
            <span class="field-label">手机号</span>
            <span class="input-with-icon">
              <AppIcon name="phone" :size="17" />
              <input v-model="registerForm.username" type="tel" inputmode="numeric" autocomplete="tel" placeholder="请输入 11 位手机号" maxlength="11" />
            </span>
          </label>
          <label class="field">
            <span class="field-label">姓名</span>
            <span class="input-with-icon">
              <AppIcon name="user" :size="17" />
              <input v-model="registerForm.name" type="text" autocomplete="name" placeholder="选填，默认使用账号" maxlength="20" />
            </span>
          </label>
          <label class="field">
            <span class="field-label">门店 / 企业名称</span>
            <span class="input-with-icon">
              <AppIcon name="layers" :size="17" />
              <input v-model="registerForm.workspace_name" type="text" autocomplete="organization" placeholder="如：城东便利店" maxlength="30" />
            </span>
          </label>
          <label class="field">
            <span class="field-label">密码</span>
            <span class="input-with-icon">
              <AppIcon name="lock" :size="17" />
              <input v-model="registerForm.password" :type="showPassword ? 'text' : 'password'" autocomplete="new-password" placeholder="至少 6 位" />
              <button type="button" class="input-action" aria-label="切换密码可见" @click="showPassword = !showPassword">
                <AppIcon :name="showPassword ? 'eye-off' : 'eye'" :size="16" />
              </button>
            </span>
          </label>
          <label class="field">
            <span class="field-label">确认密码</span>
            <span class="input-with-icon">
              <AppIcon name="lock" :size="17" />
              <input v-model="registerForm.confirm" type="password" autocomplete="new-password" placeholder="再次输入密码" />
            </span>
          </label>

          <Transition name="fade">
            <p v-if="error" class="form-error"><AppIcon name="alert" :size="15" />{{ error }}</p>
          </Transition>

          <button type="submit" class="btn btn-primary login-submit" :disabled="loading">
            <span v-if="loading" class="spinner" />
            <template v-else>
              创建账号
              <AppIcon name="chevron-right" :size="17" />
            </template>
          </button>
        </form>

        <div v-if="mode === 'login'" class="account-quick">
          <button type="button" class="demo-account" @click="fillAccount('demo')">
            <span class="demo-icon"><AppIcon name="spark" :size="16" /></span>
            <span class="demo-text">
              <strong>演示账号</strong>
              <span>demo / 123456</span>
            </span>
            <span class="demo-action">一键填入</span>
          </button>
        </div>

      </div>
    </section>
  </div>
</template>
