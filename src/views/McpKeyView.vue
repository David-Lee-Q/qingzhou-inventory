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
const keyName = ref('')
const togglingId = ref(0)
const revealingId = ref(0)
const revealed = ref(null)
const tools = ref([])
const calls = ref([])
const mcpBase = ref('')

const AUTH_MODE_LABELS = {
  'stored-api-key': 'API Key',
  'query-password': '账号密码',
  'query-token': '访问令牌',
  'query-api-key': '环境变量密钥',
  'api-key': '环境变量密钥',
  password: '账号密码'
}

const mcpUrl = computed(() => `${mcpBase.value}/mcp`)
const activeCount = computed(() => keys.value.filter((item) => item.active).length)
const configExample = computed(() =>
  JSON.stringify(
    {
      mcpServers: {
        'qingzhou-inventory': {
          type: 'streamable-http',
          url: `${mcpBase.value}/mcp?api_key=YOUR_API_KEY`
        }
      }
    },
    null,
    2
  )
)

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
    newKey.value = await api.post('/mcp/key', { name: keyName.value.trim() })
    keyName.value = ''
    await loadKeys()
    toast('MCP API Key 已生成')
  } catch (err) {
    toast(err.message || '生成失败', 'error')
  } finally {
    generating.value = false
  }
}

async function toggleKey(item) {
  if (!isAdmin.value || togglingId.value) return
  togglingId.value = item.id
  try {
    await api.put(`/mcp/key/${item.id}`, { active: !item.active })
    item.active = item.active ? 0 : 1
    toast(item.active ? '密钥已启用' : '密钥已停用，使用它的连接将立即失效')
  } catch (err) {
    toast(err.message || '操作失败', 'error')
  } finally {
    togglingId.value = 0
  }
}

async function revealKey(item) {
  if (!isAdmin.value || revealingId.value) return
  revealingId.value = item.id
  try {
    revealed.value = await api.get(`/mcp/key/${item.id}/reveal`)
  } catch (err) {
    toast(err.message || '查看失败', 'error')
  } finally {
    revealingId.value = 0
  }
}

async function loadTools() {
  try {
    tools.value = (await api.get('/mcp/tools')).tools || []
  } catch {
    tools.value = []
  }
}

async function loadCalls() {
  try {
    calls.value = await api.get('/mcp/calls?limit=50')
  } catch {
    calls.value = []
  }
}

function authModeLabel(mode) {
  return AUTH_MODE_LABELS[mode] || mode || '未知方式'
}

async function copyText(value, message) {
  try {
    await navigator.clipboard.writeText(value)
    toast(message)
  } catch {
    toast('复制失败，请手动选择复制', 'error')
  }
}

onMounted(() => {
  mcpBase.value = window.location.origin.replace(/\/+$/, '')
  loadKeys()
  loadTools()
  loadCalls()
})
</script>

<template>
  <div class="page-stack mcp-key-page">
    <section v-if="!isAdmin" class="card">
      <div class="mcp-key-empty">
        <AppIcon name="lock" :size="24" />
        <p>仅管理员可以管理 MCP API Key</p>
      </div>
    </section>

    <template v-else>
      <section class="card mcp-key-hero">
        <div class="card-head">
          <div>
            <h3>MCP 服务</h3>
            <p>外部 AI 平台通过 MCP 协议查询当前工作区的商品、库存、台账与经营数据</p>
          </div>
          <RouterLink to="/settings" class="btn btn-ghost btn-sm">
            <AppIcon name="settings" :size="15" /> 返回系统设置
          </RouterLink>
        </div>

        <div class="mcp-connect">
          <div class="mcp-connect-main">
            <div class="mcp-connect-row">
              <span class="mcp-connect-label">服务地址</span>
              <code class="mcp-key-code mcp-connect-url">{{ mcpUrl }}</code>
              <button type="button" class="btn btn-ghost btn-sm" @click="copyText(mcpUrl, 'MCP 地址已复制')">
                <AppIcon name="check" :size="14" /> 复制
              </button>
            </div>
            <div class="mcp-connect-chips">
              <span class="mcp-chip"><AppIcon name="sync" :size="12" />Streamable HTTP</span>
              <span class="mcp-chip"><AppIcon name="layers" :size="12" />JSON-RPC 2.0</span>
              <span class="mcp-chip"><AppIcon name="lock" :size="12" />只读查询</span>
            </div>
            <div class="mcp-auth-list">
              <span class="mcp-auth-title">支持的鉴权方式</span>
              <code>URL 参数 ?api_key=密钥</code>
              <code>请求头 x-api-key: 密钥</code>
              <code>请求头 Authorization: Bearer 密钥</code>
            </div>
          </div>
          <div class="mcp-connect-side">
            <div class="mcp-connect-side-head">
              <strong>接入配置示例</strong>
              <button type="button" class="btn btn-ghost btn-sm" @click="copyText(configExample, '配置示例已复制')">
                <AppIcon name="check" :size="14" /> 复制
              </button>
            </div>
            <pre class="mcp-config-code">{{ configExample }}</pre>
            <p class="mcp-config-hint">将 YOUR_API_KEY 替换为下方生成的密钥，粘贴到支持 MCP 的客户端即可接入。</p>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h3>生成新密钥</h3>
            <p>密钥绑定当前工作区，生成后完整内容只显示一次</p>
          </div>
        </div>
        <div class="mcp-generate">
          <input v-model="keyName" type="text" maxlength="40" placeholder="密钥名称（可选），如：飞书机器人" @keyup.enter="generateKey" />
          <button type="button" class="btn btn-primary" :disabled="generating" @click="generateKey">
            <AppIcon name="plus" :size="16" />
            {{ generating ? '生成中…' : '生成 API Key' }}
          </button>
        </div>

        <div v-if="newKey" class="mcp-key-result">
          <div class="mcp-key-result-head">
            <strong>「{{ newKey.name }}」已生成</strong>
            <span>请立即复制，离开页面后无法再次查看完整密钥</span>
          </div>
          <code class="mcp-key-code">{{ newKey.key }}</code>
          <div class="mcp-key-actions">
            <button type="button" class="btn btn-primary btn-sm" @click="copyText(newKey.key, 'API Key 已复制')">
              <AppIcon name="check" :size="14" /> 复制 API Key
            </button>
            <button type="button" class="btn btn-ghost btn-sm" @click="copyText(newKey.mcpUrl, 'MCP 地址已复制')">
              <AppIcon name="check" :size="14" /> 复制带密钥的 MCP 地址
            </button>
          </div>
          <p class="mcp-key-url">{{ newKey.mcpUrl }}</p>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h3>历史密钥</h3>
            <p>共 {{ keys.length }} 个，{{ activeCount }} 个启用中；列表只展示前缀，历史密钥永久保留</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" :disabled="loading" @click="loadKeys">
            <AppIcon name="refresh" :size="15" :class="{ spin: loading }" /> 刷新
          </button>
        </div>

        <div v-if="revealed" class="mcp-key-result mcp-reveal-result">
          <div class="mcp-key-result-head">
            <strong>「{{ revealed.name || 'MCP 集成密钥' }}」完整密钥</strong>
            <button type="button" class="btn btn-ghost btn-sm" @click="revealed = null">收起</button>
          </div>
          <code class="mcp-key-code">{{ revealed.key }}</code>
          <div class="mcp-key-actions">
            <button type="button" class="btn btn-primary btn-sm" @click="copyText(revealed.key, 'API Key 已复制')">
              <AppIcon name="check" :size="14" /> 复制 API Key
            </button>
            <button type="button" class="btn btn-ghost btn-sm" @click="copyText(revealed.mcpUrl, 'MCP 地址已复制')">
              <AppIcon name="check" :size="14" /> 复制带密钥的 MCP 地址
            </button>
          </div>
          <p class="mcp-key-url">{{ revealed.mcpUrl }}</p>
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
                <th>操作</th>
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
                <td>
                  <div class="mcp-row-actions">
                    <button type="button" class="btn btn-ghost btn-sm" :disabled="revealingId === item.id" @click="revealKey(item)">
                      {{ revealingId === item.id ? '查看中…' : '查看' }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm"
                      :class="{ danger: item.active }"
                      :disabled="togglingId === item.id"
                      @click="toggleKey(item)"
                    >
                      {{ togglingId === item.id ? '处理中…' : item.active ? '停用' : '启用' }}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="mcp-key-empty">
          <AppIcon name="lock" :size="24" />
          <p>还没有生成 MCP API Key，点击上方按钮生成第一个</p>
        </div>
        <p class="mcp-history-hint">完整密钥经加密存储，可随时查看复制；上线前生成的历史密钥只保留前缀。</p>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h3>MCP 技能列表</h3>
            <p>共 {{ tools.length }} 个只读工具，外部平台连接后可直接调用</p>
          </div>
        </div>
        <div v-if="tools.length" class="mcp-tool-list">
          <div v-for="tool in tools" :key="tool.name" class="mcp-tool-item">
            <div class="mcp-tool-head">
              <code class="mcp-tool-name">{{ tool.name }}</code>
              <span class="mcp-tool-params">{{ tool.params.length }} 个参数</span>
            </div>
            <p>{{ tool.description }}</p>
            <div v-if="tool.params.length" class="mcp-tool-params-list">
              <span v-for="param in tool.params" :key="param.name" class="mcp-tool-param" :title="param.description">
                {{ param.name }}<em>{{ param.type }}</em>
              </span>
            </div>
          </div>
        </div>
        <div v-else class="mcp-key-empty">
          <AppIcon name="box" :size="24" />
          <p>暂无可用工具</p>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h3>调用记录</h3>
            <p>最近 {{ calls.length }} 条 MCP 工具调用</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" @click="loadCalls">
            <AppIcon name="refresh" :size="15" /> 刷新
          </button>
        </div>
        <div v-if="calls.length" class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>工具</th>
                <th>来源</th>
                <th>结果</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in calls" :key="item.id">
                <td>{{ fmtDateTime(item.created_at) }}</td>
                <td><code class="mcp-key-prefix">{{ item.tool }}</code></td>
                <td>{{ item.key_name || authModeLabel(item.auth_mode) }}</td>
                <td>
                  <span class="badge" :class="item.status === 'ok' ? 'badge-green' : 'badge-red'" :title="item.error">
                    {{ item.status === 'ok' ? '成功' : '失败' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="mcp-key-empty">
          <AppIcon name="receipt" :size="24" />
          <p>暂无调用记录，外部平台调用工具后会显示在这里</p>
        </div>
      </section>
    </template>
  </div>
</template>