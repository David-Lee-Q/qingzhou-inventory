<script setup>
import { computed, onMounted, ref } from 'vue'
import { api } from '../lib/api'
import { store, toast } from '../store'
import { fmtDateTime } from '../lib/format'
import AppIcon from '../components/AppIcon.vue'

const isAdmin = computed(() => store.user?.role === 'admin')
const keys = ref([])
const loading = ref(false)
const generating = ref(false)
const newKey = ref(null)

async function loadKeys() {
  if (!isAdmin.value) return
  loading.value = true
  try {
    keys.value = await api.get('/mcp/key')
  } catch (err) {
    toast(err.message || '加载密钥失败', 'error')
  } finally {
    loading.value = false
  }
}

async function generateKey() {
  if (!isAdmin.value || generating.value) return
  generating.value = true
  try {
    newKey.value = await api.post('/mcp/key', {})
    await loadKeys()
    toast('MCP API Key 已生成')
  } catch (err) {
    toast(err.message || '生成失败', 'error')
  } finally {
    generating.value = false
  }
}

async function copyText(value, message) {
  try {
    await navigator.clipboard.writeText(value)
    toast(message)
  } catch {
    toast('复制失败，请手动选择复制', 'error')
  }
}

onMounted(loadKeys)
</script>

<template>
  <div class="page-stack mcp-key-page">
    <section class="card mcp-key-hero">
      <div class="card-head">
        <div>
          <h3>MCP API Key</h3>
          <p>为外部平台生成访问当前账号工作区的 MCP 密钥</p>
        </div>
        <RouterLink to="/settings" class="btn btn-ghost btn-sm">
          <AppIcon name="settings" :size="15" /> 返回系统设置
        </RouterLink>
      </div>

      <div v-if="!isAdmin" class="mcp-key-empty">
        <AppIcon name="lock" :size="24" />
        <p>仅管理员可以生成 MCP API Key</p>
      </div>

      <template v-else>
        <div class="mcp-key-intro">
          <div>
            <strong>密钥绑定当前账号工作区</strong>
            <p>生成后只显示一次。外部平台通过 MCP URL 查询商品、库存、台账和经营数据。</p>
          </div>
          <button type="button" class="btn btn-primary" :disabled="generating" @click="generateKey">
            <AppIcon name="plus" :size="16" />
            {{ generating ? '生成中…' : '生成新的 API Key' }}
          </button>
        </div>

        <div v-if="newKey" class="mcp-key-result">
          <div class="mcp-key-result-head">
            <strong>新密钥已生成</strong>
            <span>请立即复制，关闭页面后无法再次查看完整密钥</span>
          </div>
          <code class="mcp-key-code">{{ newKey.key }}</code>
          <div class="mcp-key-actions">
            <button type="button" class="btn btn-primary btn-sm" @click="copyText(newKey.key, 'API Key 已复制')">
              复制 API Key
            </button>
            <button type="button" class="btn btn-ghost btn-sm" @click="copyText(newKey.mcpUrl, 'MCP 地址已复制')">
              复制 MCP 地址
            </button>
          </div>
          <p class="mcp-key-url">{{ newKey.mcpUrl }}</p>
        </div>
      </template>
    </section>

    <section v-if="isAdmin" class="card">
      <div class="card-head">
        <div>
          <h3>已生成密钥</h3>
          <p>共 {{ keys.length }} 个，列表中只展示前缀</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" :disabled="loading" @click="loadKeys">
          <AppIcon name="refresh" :size="15" :class="{ spin: loading }" /> 刷新
        </button>
      </div>

      <div v-if="keys.length" class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>名称</th>
              <th>前缀</th>
              <th>创建时间</th>
              <th>最近使用</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in keys" :key="item.id">
              <td>{{ item.name || 'MCP 集成密钥' }}</td>
              <td><code class="mcp-key-prefix">{{ item.key_prefix }}…</code></td>
              <td>{{ fmtDateTime(item.created_at) }}</td>
              <td>{{ item.last_used_at ? fmtDateTime(item.last_used_at) : '未使用' }}</td>
              <td>
                <span class="badge" :class="item.active ? 'badge-green' : 'badge-muted'">
                  {{ item.active ? '启用' : '停用' }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="mcp-key-empty">
        <AppIcon name="lock" :size="24" />
        <p>还没有生成 MCP API Key</p>
      </div>
    </section>
  </div>
</template>
