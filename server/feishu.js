import fs from 'node:fs'
import path from 'node:path'
import { db, getUserSetting, DEFAULT_BRANDING, UPLOAD_DIR } from './db.js'

const queue = []
let sending = false
let tokenCache = { token: '', expiresAt: 0 }

export function feishuConfigured() {
  return Boolean(String(process.env.FEISHU_WEBHOOK_URL || '').trim())
}

function notifyAccount() {
  return String(process.env.FEISHU_NOTIFY_ACCOUNT || 'openlabadmin').trim()
}

function targetOwnerId() {
  const row = db.prepare('SELECT id FROM users WHERE username = ?').get(notifyAccount())
  return row ? Number(row.id) : null
}

function formatTime(value = new Date()) {
  const date = new Date(new Date(value).getTime() + 8 * 3600000)
  return date.toISOString().replace('T', ' ').slice(0, 19)
}

function money(value) {
  return `¥${(Number(value) || 0).toFixed(2)}`
}

function absoluteImageUrl(image, baseUrl = '') {
  const value = String(image || '').trim()
  if (!value) return ''
  if (/^https?:\/\//i.test(value)) return value
  const base = String(baseUrl || process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '')
  return base ? `${base}${value}` : ''
}

function brandName(ownerId) {
  return getUserSetting(ownerId ?? targetOwnerId(), 'system_name', DEFAULT_BRANDING.system_name)
}

function buildText({ action, lines, actor, ownerId }) {
  const systemName = brandName(ownerId)
  const content = [
    `【${systemName} · ${action}】`,
    ...(Array.isArray(lines) ? lines : []).filter(Boolean),
    `操作人：${actor || '-'}`,
    `时间：${formatTime()}`
  ].join('\n')
  return content.slice(0, 3500)
}

async function postPayload(payload) {
  const webhook = String(process.env.FEISHU_WEBHOOK_URL || '').trim()
  if (!webhook) return false
  const response = await fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000)
  })
  const body = await response.text()
  if (!response.ok) {
    const error = new Error('feishu_http_error')
    error.status = response.status
    throw error
  }
  try {
    const data = JSON.parse(body)
    const code = data.code != null ? data.code : data.StatusCode
    if (code != null && Number(code) !== 0) {
      const error = new Error('feishu_business_error')
      error.status = code
      throw error
    }
  } catch (error) {
    if (error.message === 'feishu_business_error') throw error
  }
  return true
}

async function postText(text) {
  return postPayload({ msg_type: 'text', content: { text } })
}

function appCredentials() {
  const appId = String(process.env.FEISHU_APP_ID || '').trim()
  const appSecret = String(process.env.FEISHU_APP_SECRET || '').trim()
  return appId && appSecret ? { appId, appSecret } : null
}

async function tenantToken() {
  const credentials = appCredentials()
  if (!credentials) return ''
  if (tokenCache.token && Date.now() < tokenCache.expiresAt) return tokenCache.token
  const response = await fetch('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ app_id: credentials.appId, app_secret: credentials.appSecret }),
    signal: AbortSignal.timeout(10000)
  })
  const data = await response.json()
  if (data.code !== 0 || !data.tenant_access_token) {
    throw new Error('feishu_token_error')
  }
  tokenCache = {
    token: data.tenant_access_token,
    expiresAt: Date.now() + Math.max(60, Number(data.expire || 7200) - 60) * 1000
  }
  return tokenCache.token
}

async function uploadImageToFeishu(image) {
  if (!image || !appCredentials()) return ''
  try {
    let buffer
    let mime = 'image/jpeg'
    let filename = 'thumbnail.jpg'
    if (/^https?:\/\//i.test(image)) {
      const response = await fetch(image, { signal: AbortSignal.timeout(10000) })
      if (!response.ok) return ''
      buffer = Buffer.from(await response.arrayBuffer())
      mime = response.headers.get('content-type') || mime
      filename = path.basename(new URL(image).pathname) || filename
    } else {
      const name = path.basename(String(image))
      const file = path.join(UPLOAD_DIR, name)
      if (!fs.existsSync(file)) return ''
      buffer = fs.readFileSync(file)
      filename = name
      const ext = path.extname(name).toLowerCase()
      mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg'
    }
    const token = await tenantToken()
    if (!token) return ''
    const form = new FormData()
    form.append('image_type', 'message')
    form.append('image', new Blob([buffer], { type: mime }), filename)
    const response = await fetch('https://open.feishu.cn/open-apis/im/v1/images', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: AbortSignal.timeout(15000)
    })
    const data = await response.json()
    if (data.code !== 0 || !data.data?.image_key) {
      throw new Error('feishu_image_error')
    }
    return data.data.image_key
  } catch (error) {
    console.error('[feishu] 缩略图上传失败：', error?.status || error?.name || 'Error')
    return ''
  }
}

function field(label, value) {
  return {
    is_short: true,
    text: { tag: 'lark_md', content: `**${label}**\n${value ?? '-'}` }
  }
}

async function buildProductCard(product, actor, options = {}) {
  const image = product.image || (Array.isArray(product.images) ? product.images[0] : '') || ''
  const imageUrl = absoluteImageUrl(image, options.baseUrl)
  const imageKey = options.skipImageUpload ? '' : await uploadImageToFeishu(image)
  const systemName = brandName(options.ownerId)
  const elements = []

  if (imageKey) {
    elements.push({
      tag: 'img',
      img_key: imageKey,
      alt: { tag: 'plain_text', content: '商品缩略图' },
      custom_width: 278
    })
  }

  elements.push({
    tag: 'div',
    fields: [
      field('商品名称', product.name),
      field('商品编码', product.sku),
      field('分类 / 单位', `${product.category || '-'} / ${product.unit || '-'}`),
      field('规格', product.spec || '-'),
      field('型号', product.model || '-'),
      field('参数', product.params || '-'),
      field('条形码', product.barcode || '-'),
      field('SN 码', product.sn || '-'),
      field('进价 / 售价', `${money(product.purchase_price)} / ${money(product.sale_price)}`),
      field('当前库存', `${product.stock ?? 0} ${product.unit || ''}`),
      field('安全库存', `${product.min_stock ?? 0} ${product.unit || ''}`),
      field('库存成本', money(product.stock_value ?? (Number(product.stock) || 0) * (Number(product.purchase_price) || 0))),
      field('零售货值', money(product.retail_value ?? (Number(product.stock) || 0) * (Number(product.sale_price) || 0))),
      field('状态', Number(product.active) === 0 ? '已停用' : '在售'),
      field('照片数量', `${Array.isArray(product.images) ? product.images.length : image ? 1 : 0} 张`),
      field('操作人', actor || '-'),
      field('创建时间', formatTime(product.created_at || new Date())),
      field('商品 ID', product.id)
    ]
  })

  if (product.description) {
    elements.push({
      tag: 'div',
      text: { tag: 'lark_md', content: `**简介**\n${product.description}` }
    })
  }
  if (product.note) {
    elements.push({
      tag: 'div',
      text: { tag: 'lark_md', content: `**备注**\n${product.note}` }
    })
  }
  if (options.test) {
    elements.push({
      tag: 'div',
      text: { tag: 'lark_md', content: '**测试消息**\n使用演示账号发送，未修改 openlabadmin 数据' }
    })
  }
  elements.push({ tag: 'hr' })
  elements.push({
    tag: 'note',
    elements: [{ tag: 'plain_text', content: `${systemName} · ${formatTime()}` }]
  })

  if (imageUrl) {
    elements.push({
      tag: 'action',
      actions: [{
        tag: 'button',
        text: { tag: 'plain_text', content: imageKey ? '查看原图' : '查看商品缩略图' },
        url: imageUrl,
        type: imageKey ? 'default' : 'primary'
      }]
    })
  }

  return {
    config: { wide_screen_mode: true, enable_forward: true },
    header: {
      template: 'green',
      title: {
        tag: 'plain_text',
        content: `新增商品 · ${String(product.name || '').slice(0, 30)}`
      }
    },
    elements
  }
}

async function drain() {
  if (sending) return
  sending = true
  try {
    while (queue.length) {
      const item = queue.shift()
      try {
        if (item.cardProduct) {
          const card = await buildProductCard(item.cardProduct, item.actor, { baseUrl: item.baseUrl, ownerId: item.ownerId })
          await postPayload({ msg_type: 'interactive', card })
          console.log(`[feishu] 通知已发送：${item.action}`)
        } else {
          await postText(buildText(item))
          console.log(`[feishu] 通知已发送：${item.action}`)
        }
      } catch (error) {
        console.error('[feishu] 通知发送失败：', error?.status || error?.name || 'Error')
      }
      await new Promise((resolve) => setTimeout(resolve, 300))
    }
  } finally {
    sending = false
  }
}

export function notifyFeishu({ ownerId, action, lines = [], actor = '' }) {
  if (!feishuConfigured()) return
  const target = targetOwnerId()
  if (!target || Number(ownerId) !== target) return
  queue.push({ action, lines, actor, ownerId })
  drain()
}

export function notifyFeishuProductCreated({ ownerId, actor = '', product, baseUrl = '' }) {
  if (!feishuConfigured()) return
  const target = targetOwnerId()
  if (!target || Number(ownerId) !== target) return
  queue.push({ action: '新增商品', actor, cardProduct: product, baseUrl, ownerId })
  drain()
}

export async function sendFeishuTest(actor = '演示账号') {
  if (!feishuConfigured()) {
    return { ok: false, message: 'FEISHU_WEBHOOK_URL 未配置' }
  }
  const text = buildText({
    action: '通知连通性测试',
    ownerId: targetOwnerId(),
    lines: ['测试账号：演示账号', '说明：验证飞书群机器人通知是否正常', '本次测试未修改 openlabadmin 数据'],
    actor
  })
  try {
    await postText(text)
    return { ok: true }
  } catch (error) {
    return { ok: false, message: error?.status || error?.name || 'Error' }
  }
}

export async function sendFeishuProductCardTest(product, actor = '演示账号') {
  if (!feishuConfigured()) {
    return { ok: false, message: 'FEISHU_WEBHOOK_URL 未配置' }
  }
  try {
    const card = await buildProductCard(product, actor, { test: true, baseUrl: process.env.PUBLIC_BASE_URL || '', ownerId: targetOwnerId() })
    await postPayload({ msg_type: 'interactive', card })
    return { ok: true, inlineImage: card.elements.some((element) => element.tag === 'img') }
  } catch (error) {
    return { ok: false, message: error?.status || error?.name || 'Error' }
  }
}
