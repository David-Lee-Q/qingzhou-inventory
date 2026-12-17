import express from 'express'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import crypto from 'node:crypto'
import { parseProductText, runOcr } from './ocr.js'
import { mergeCategories, normalizeCategory } from './categories.js'
import { registerMcp, TOOLS } from './mcp.js'
import { extractProductFromImages, mergeProductFields, visionConfigured, visionInfo } from './vision.js'
import { parseVoiceWithAi, voiceAiConfigured, voiceAiInfo } from './voice-ai.js'
import { planGift, giftAiInfo } from './gift-ai.js'
import { feishuConfigured, notifyFeishu, notifyFeishuProductCreated } from './feishu.js'
import {
  startStorageTasks,
  scheduleCloudSync,
  storageStatus,
  createSnapshot,
  syncCloudNow
} from './storage.js'
import {
  db,
  ROOT,
  UPLOAD_DIR,
  BACKUP_DIR,
  hashPassword,
  verifyPassword,
  getSetting,
  setSetting,
  getUserSetting,
  setUserSetting,
  getUserSettings,
  getTenant,
  upsertTenant,
  renameTenant,
  DEFAULT_BRANDING,
  makeDocumentNo,
  encryptSecret,
  decryptSecret
} from './db.js'

const app = express()
const PORT = Number(process.env.PORT) || 8000
const BJ = "+8 hours"
const THEMES = ['mint', 'ocean', 'sand', 'violet', 'black', 'white', 'system']

function sanitizeLogo(value) {
  const logo = String(value || '').trim()
  if (!logo) return ''
  if (logo.length > 300) return ''
  return /^(\/uploads\/|\/icons\/|https?:\/\/)/i.test(logo) ? logo : ''
}

app.disable('x-powered-by')
app.use(express.json({ limit: '12mb' }))
registerMcp(app)

const ok = (res, data) => res.json({ ok: true, data })
const fail = (res, message, status = 400) => res.status(status).json({ ok: false, message })

function nowISO() {
  return new Date().toISOString()
}

function bjDayKey(offset = 0) {
  return new Date(Date.now() + 8 * 3600000 - offset * 86400000).toISOString().slice(0, 10)
}

function parseCookies(req) {
  const header = req.headers.cookie || ''
  const out = {}
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=')
    if (idx > -1) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim())
  })
  return out
}

function secret() {
  return getSetting('auth_secret')
}

function signToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      uid: user.id,
      tid: Number(user.owner_id) || Number(user.id),
      exp: Date.now() + 7 * 86400000
    })
  ).toString('base64url')
  const sig = crypto.createHmac('sha256', secret()).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null
  const [payload, sig] = token.split('.')
  const expected = crypto.createHmac('sha256', secret()).update(payload).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString())
    if (!data.exp || data.exp < Date.now()) return null
    return data
  } catch {
    return null
  }
}

function sessionUser(user) {
  const tenant = getTenant(Number(user.owner_id) || Number(user.id))
  const { password, ...profile } = user
  return {
    ...profile,
    tenant: tenant
      ? { id: tenant.id, name: tenant.name, plan: tenant.plan, status: tenant.status }
      : { id: Number(user.owner_id) || Number(user.id), name: '当前工作区', plan: 'standard', status: 'active' },
    is_platform: tenant?.plan === 'platform'
  }
}

function currentUser(req) {
  const token = parseCookies(req).token
  const data = verifyToken(token)
  if (!data) return null
  const user = db
    .prepare('SELECT id, username, name, role, active, owner_id FROM users WHERE id = ?')
    .get(data.uid)
  if (!user || !user.active) return null
  return sessionUser(user)
}

app.use('/api', (req, res, next) => {
  if (['/public', '/auth/login', '/auth/register', '/auth/state'].includes(req.path)) return next()
  const user = currentUser(req)
  if (!user) return fail(res, '登录状态已失效，请重新登录', 401)
  req.user = user
  next()
})

const sseClients = new Set()

function broadcast(scope = 'all') {
  const payload = `data: ${JSON.stringify({ type: 'refresh', scope, at: Date.now() })}\n\n`
  for (const res of sseClients) {
    try {
      res.write(payload)
    } catch {
      sseClients.delete(res)
    }
  }
  scheduleCloudSync(scope)
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return fail(res, '仅管理员可执行此操作', 403)
  next()
}

function platformOnly(req, res, next) {
  if (req.user.role !== 'admin' || !req.user.is_platform) {
    return fail(res, '仅平台管理工作区可执行此操作', 403)
  }
  next()
}

function ownerOf(req) {
  return Number(req.user?.owner_id) || Number(req.user?.id)
}

function num(value, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function money(value) {
  return +num(value).toFixed(2)
}

function dayRangeFromQuery(query) {
  const to = /^\d{4}-\d{2}-\d{2}$/.test(query.to || '') ? query.to : bjDayKey(0)
  const from = /^\d{4}-\d{2}-\d{2}$/.test(query.from || '') ? query.from : bjDayKey(29)
  const start = new Date(`${from}T00:00:00+08:00`).toISOString()
  const end = new Date(`${to}T23:59:59.999+08:00`).toISOString()
  return { from, to, start, end }
}

function settingsPayload(ownerId) {
  const s = getUserSettings(ownerId)
  return {
    system_name: s.system_name || DEFAULT_BRANDING.system_name,
    system_subtitle: s.system_subtitle || '',
    low_stock_default: s.low_stock_default || DEFAULT_BRANDING.low_stock_default,
    theme: THEMES.includes(s.theme) ? s.theme : DEFAULT_BRANDING.theme,
    logo: s.logo || '',
    categories: mergeCategories(
      db
        .prepare("SELECT DISTINCT category FROM products WHERE owner_id = ? AND active = 1 AND category <> '' ORDER BY category")
        .all(ownerId)
        .map((r) => r.category)
    )
  }
}

function parseProductImages(row) {
  let images = []
  try {
    const parsed = JSON.parse(row.images || '[]')
    if (Array.isArray(parsed)) {
      images = parsed.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 6)
    }
  } catch {
    images = []
  }
  if (!images.length && row.image) images = [row.image]
  return images
}

function sanitizeImages(value, fallback = '') {
  const list = Array.isArray(value) ? value : []
  const images = list.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 6)
  if (!images.length && fallback) images.push(String(fallback).trim())
  return images.slice(0, 6)
}

function productPublic(row) {
  const images = parseProductImages(row)
  const requestedCover = String(row.image || '').trim()
  return {
    ...row,
    images,
    image: images.includes(requestedCover) ? requestedCover : images[0] || requestedCover || '',
    stock_value: money(row.stock * row.purchase_price),
    retail_value: money(row.stock * row.sale_price),
    low: row.stock <= row.min_stock
  }
}

/* ------------------------------ 认证 ------------------------------ */

const loginAttempts = new Map()
const registerAttempts = new Map()

app.get('/api/public', (req, res) => {
  ok(res, {
    system_name: DEFAULT_BRANDING.system_name,
    system_subtitle: DEFAULT_BRANDING.system_subtitle,
    theme: DEFAULT_BRANDING.theme,
    logo: DEFAULT_BRANDING.logo
  })
})

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {}
  const key = req.ip || 'unknown'
  const now = Date.now()
  const attempt = loginAttempts.get(key) || { count: 0, first: now }
  if (now - attempt.first > 10 * 60000) {
    attempt.count = 0
    attempt.first = now
  }
  if (attempt.count >= 12) {
    return fail(res, '尝试次数过多，请稍后再试', 429)
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(String(username || '').trim())
  if (!user || !verifyPassword(password || '', user.password)) {
    attempt.count += 1
    loginAttempts.set(key, attempt)
    return fail(res, '账号或密码不正确', 401)
  }
  loginAttempts.delete(key)
  const token = signToken(user)
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 86400000,
    path: '/'
  })
  ok(res, sessionUser(user))
})

app.post('/api/auth/register', (req, res) => {
  const username = String(req.body?.username || '').trim()
  const password = String(req.body?.password || '')
  const name = String(req.body?.name || '').trim().slice(0, 20) || username
  const workspaceName = String(req.body?.workspace_name || '').trim().slice(0, 30) || `${name}的工作区`
  if (workspaceName.length < 2) return fail(res, '工作区名称至少 2 个字符')
  if (!/^1[3-9]\d{9}$/.test(username)) return fail(res, '请输入正确的 11 位手机号')
  if (password.length < 6 || password.length > 64) return fail(res, '密码需为 6-64 位')
  const key = req.ip || 'unknown'
  const now = Date.now()
  const attempt = registerAttempts.get(key) || { count: 0, first: now }
  if (now - attempt.first > 60 * 60000) {
    attempt.count = 0
    attempt.first = now
  }
  if (attempt.count >= 10) return fail(res, '注册次数过多，请稍后再试', 429)
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) return fail(res, '账号已存在', 409)

  let userId
  db.exec('BEGIN')
  try {
    const info = db
      .prepare('INSERT INTO users (username, password, name, role, active, owner_id, created_at) VALUES (?, ?, ?, ?, 1, NULL, ?)')
      .run(username, hashPassword(password), name, 'admin', nowISO())
    userId = Number(info.lastInsertRowid)
    db.prepare('UPDATE users SET owner_id = ? WHERE id = ?').run(userId, userId)
    upsertTenant(userId, workspaceName, 'standard')
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    if (/duplicate|unique/i.test(String(err.message || ''))) return fail(res, '账号已存在', 409)
    return fail(res, '注册失败：' + err.message, 500)
  }
  attempt.count += 1
  registerAttempts.set(key, attempt)
  const user = db.prepare('SELECT id, username, name, role, active, owner_id FROM users WHERE id = ?').get(userId)
  const token = signToken(user)
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 86400000,
    path: '/'
  })
  ok(res, sessionUser(user))
})

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('token', { path: '/' })
  ok(res, true)
})

app.get('/api/auth/state', (req, res) => {
  ok(res, currentUser(req))
})

app.get('/api/auth/me', (req, res) => {
  ok(res, req.user)
})

app.post('/api/auth/password', (req, res) => {
  const { oldPassword, newPassword } = req.body || {}
  if (String(newPassword || '').length < 6) return fail(res, '新密码至少 6 位')
  const row = db.prepare('SELECT password FROM users WHERE id = ?').get(req.user.id)
  if (!row || !verifyPassword(oldPassword || '', row.password)) return fail(res, '原密码不正确')
  db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hashPassword(newPassword), req.user.id)
  ok(res, true)
})

/* ------------------------------ 设置 ------------------------------ */

app.get('/api/settings', (req, res) => {
  ok(res, settingsPayload(ownerOf(req)))
})

app.put('/api/settings', adminOnly, (req, res) => {
  const ownerId = ownerOf(req)
  const { system_name, system_subtitle, low_stock_default, theme, logo } = req.body || {}
  if (system_name != null) {
    const name = String(system_name).trim()
    if (!name || name.length > 24) return fail(res, '系统名称需为 1-24 个字符')
    setUserSetting(ownerId, 'system_name', name)
  }
  if (system_subtitle != null) {
    const subtitle = String(system_subtitle).trim().slice(0, 40)
    setUserSetting(ownerId, 'system_subtitle', subtitle)
  }
  if (low_stock_default != null) {
    setUserSetting(ownerId, 'low_stock_default', String(Math.max(0, Math.round(num(low_stock_default, 5)))))
  }
  if (theme != null) {
    if (!THEMES.includes(String(theme))) return fail(res, '不支持的主题')
    setUserSetting(ownerId, 'theme', String(theme))
  }
  if (logo != null) {
    const url = sanitizeLogo(logo)
    if (String(logo).trim() && !url) return fail(res, 'Logo 地址无效')
    setUserSetting(ownerId, 'logo', url)
  }
  broadcast('settings')
  ok(res, settingsPayload(ownerId))
})

/* ------------------------------ 工作区（租户） ------------------------------ */

function tenantCounts(ownerId) {
  const count = (sql) => Number(db.prepare(sql).get(ownerId)?.c || 0)
  return {
    members: count('SELECT COUNT(*) AS c FROM users WHERE owner_id = ?'),
    active_members: count('SELECT COUNT(*) AS c FROM users WHERE owner_id = ? AND active = 1'),
    products: count('SELECT COUNT(*) AS c FROM products WHERE owner_id = ? AND active = 1'),
    records: count('SELECT COUNT(*) AS c FROM records WHERE owner_id = ?')
  }
}

function tenantPayload(ownerId) {
  const tenant = getTenant(ownerId) || {
    id: ownerId,
    name: '当前工作区',
    plan: 'standard',
    status: 'active',
    created_at: ''
  }
  return {
    id: tenant.id,
    name: tenant.name,
    plan: tenant.plan,
    status: tenant.status,
    created_at: tenant.created_at,
    is_platform: tenant.plan === 'platform',
    counts: tenantCounts(ownerId),
    isolation: [
      '商品与库存',
      '出入库台账',
      '品牌与主题',
      '成员账号',
      'MCP 密钥'
    ]
  }
}

app.get('/api/tenant', (req, res) => {
  ok(res, tenantPayload(ownerOf(req)))
})

app.put('/api/tenant', adminOnly, (req, res) => {
  const ownerId = ownerOf(req)
  const name = String(req.body?.name || '').trim()
  if (name.length < 2 || name.length > 30) return fail(res, '工作区名称需为 2-30 个字符')
  const tenant = renameTenant(ownerId, name)
  if (!tenant) return fail(res, '工作区不存在', 404)
  ok(res, tenantPayload(ownerId))
})

app.get('/api/tenant/export', adminOnly, (req, res) => {
  const ownerId = ownerOf(req)
  const tenant = tenantPayload(ownerId)
  const settings = getUserSettings(ownerId)
  const products = db.prepare('SELECT * FROM products WHERE owner_id = ? ORDER BY id').all(ownerId)
  const records = db.prepare('SELECT * FROM records WHERE owner_id = ? ORDER BY id').all(ownerId)
  const members = db
    .prepare('SELECT id, username, name, role, active, created_at FROM users WHERE owner_id = ? ORDER BY id')
    .all(ownerId)
  const mcpKeys = db
    .prepare('SELECT id, key_prefix, name, active, created_at, last_used_at FROM mcp_keys WHERE owner_id = ? ORDER BY id')
    .all(ownerId)
  const payload = {
    format: 'qingzhou-workspace-export',
    version: 1,
    exported_at: nowISO(),
    tenant,
    settings,
    products,
    records,
    members,
    mcp_keys: mcpKeys
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="qingzhou-workspace-${ownerId}-${bjDayKey(0)}.json"`
  )
  res.send(JSON.stringify(payload, null, 2))
})

app.post('/api/mcp/key', adminOnly, (req, res) => {
  const ownerId = ownerOf(req)
  const raw = 'qzm_' + crypto.randomBytes(32).toString('hex')
  const keyHash = crypto.createHash('sha256').update(raw).digest('hex')
  const keyCipher = encryptSecret(raw)
  const prefix = raw.slice(0, 12)
  const name = String(req.body?.name || 'MCP 集成密钥').trim().slice(0, 80) || 'MCP 集成密钥'
  const createdAt = nowISO()
  db.prepare(
    'INSERT INTO mcp_keys (owner_id, user_id, key_hash, key_prefix, name, active, created_at, key_cipher) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
  ).run(ownerId, req.user.id, keyHash, prefix, name, createdAt, keyCipher)
  const base = String(req.headers.origin || process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '')
  ok(res, {
    key: raw,
    prefix,
    name,
    createdAt,
    mcpUrl: base ? `${base}/mcp?api_key=${raw}` : `/mcp?api_key=${raw}`
  })
})

app.get('/api/mcp/key', adminOnly, (req, res) => {
  const ownerId = ownerOf(req)
  const rows = db.prepare('SELECT id, key_prefix, name, active, created_at, last_used_at FROM mcp_keys WHERE owner_id = ? ORDER BY id DESC').all(ownerId)
  ok(res, rows)
})

app.get('/api/mcp/key/:id/reveal', adminOnly, (req, res) => {
  const ownerId = ownerOf(req)
  const id = Number(req.params.id)
  const row = db.prepare('SELECT id, key_prefix, name, key_cipher FROM mcp_keys WHERE id = ? AND owner_id = ?').get(id, ownerId)
  if (!row) return fail(res, '密钥不存在', 404)
  const raw = decryptSecret(row.key_cipher)
  if (!raw) return fail(res, '该密钥生成于加密存储上线前，完整内容无法再次查看，可生成新密钥替代')
  const base = String(req.headers.origin || process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '')
  ok(res, {
    id: row.id,
    name: row.name,
    key: raw,
    mcpUrl: base ? `${base}/mcp?api_key=${raw}` : `/mcp?api_key=${raw}`
  })
})

app.get('/api/mcp/tools', adminOnly, (req, res) => {
  ok(res, {
    tools: TOOLS.map((tool) => ({
      name: tool.name,
      description: tool.description,
      params: Object.entries(tool.inputSchema?.properties || {}).map(([key, schema]) => ({
        name: key,
        type: schema.type || 'string',
        description: schema.description || ''
      }))
    }))
  })
})

app.get('/api/mcp/calls', adminOnly, (req, res) => {
  const ownerId = ownerOf(req)
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 50))
  const rows = db
    .prepare(
      `SELECT id, key_id, key_name, auth_mode, tool, status, error, created_at
       FROM mcp_call_logs WHERE owner_id = ? ORDER BY id DESC LIMIT ?`
    )
    .all(ownerId, limit)
  ok(res, rows)
})

app.put('/api/mcp/key/:id', adminOnly, (req, res) => {
  const ownerId = ownerOf(req)
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) return fail(res, '密钥 ID 无效', 400)
  const row = db.prepare('SELECT id, key_prefix, name, active, created_at, last_used_at FROM mcp_keys WHERE id = ? AND owner_id = ?').get(id, ownerId)
  if (!row) return fail(res, '密钥不存在', 404)
  const nextActive = req.body?.active === undefined ? Number(row.active) : req.body.active ? 1 : 0
  const nextName =
    req.body?.name === undefined ? row.name : String(req.body.name).trim().slice(0, 80) || row.name
  db.prepare('UPDATE mcp_keys SET active = ?, name = ? WHERE id = ?').run(nextActive, nextName, id)
  ok(res, { ...row, active: nextActive, name: nextName })
})

/* ------------------------------ 商品 ------------------------------ */

app.get('/api/products', (req, res) => {
  const ownerId = ownerOf(req)
  const q = String(req.query.q || '').trim()
  const category = String(req.query.category || '').trim()
  const status = req.query.status === 'all' ? 'all' : 'active'
  const low = req.query.low === '1'

  const where = ['owner_id = ?']
  const args = [ownerId]
  if (status === 'active') where.push('active = 1')
  if (category) {
    where.push('category = ?')
    args.push(category)
  }
  if (low) where.push('stock <= min_stock')
  if (q) {
    where.push('(name LIKE ? OR sku LIKE ? OR barcode LIKE ? OR sn LIKE ? OR category LIKE ? OR model LIKE ? OR params LIKE ? OR description LIKE ?)')
    const like = `%${q}%`
    args.push(like, like, like, like, like, like, like, like)
  }
  const sql = `SELECT * FROM products WHERE ${where.join(' AND ')} ORDER BY updated_at DESC, id DESC`
  const rows = db.prepare(sql).all(...args).map(productPublic)
  ok(res, rows)
})

app.post('/api/products', (req, res) => {
  const ownerId = ownerOf(req)
  const body = req.body || {}
  const name = String(body.name || '').trim()
  if (!name) return fail(res, '请填写商品名称')
  const category = String(body.category || '未分类').trim() || '未分类'
  const unit = String(body.unit || '件').trim() || '件'
  const stock = Math.max(0, num(body.stock, 0))
  const purchase = Math.max(0, money(body.purchase_price))
  const sale = Math.max(0, money(body.sale_price))
  const min = Math.max(0, num(body.min_stock, num(getUserSetting(ownerId, 'low_stock_default', 5), 5)))
  const active = body.active === 0 || body.active === false ? 0 : 1
  const sn = String(body.sn || '').trim().slice(0, 64)
  const model = String(body.model || '').trim().slice(0, 60)
  const params = String(body.params || '').trim().slice(0, 300)
  const description = String(body.description || '').trim().slice(0, 500)
  const images = sanitizeImages(body.images, body.image)
  const requestedCover = String(body.image || '').trim()
  const image = images.includes(requestedCover) ? requestedCover : images[0] || ''
  if (stock > 0 && !images.length) {
    return fail(res, '有期初库存时请至少上传一张商品照片')
  }
  let sku = String(body.sku || '').trim()
  if (!sku) {
    const count = db.prepare('SELECT COUNT(*) AS c FROM products WHERE owner_id = ?').get(ownerId).c
    let i = count + 1
    do {
      sku = 'SP' + String(i).padStart(5, '0')
      i += 1
    } while (db.prepare('SELECT 1 FROM products WHERE owner_id = ? AND sku = ?').get(ownerId, sku))
  } else if (db.prepare('SELECT 1 FROM products WHERE owner_id = ? AND sku = ?').get(ownerId, sku)) {
    return fail(res, '商品编码已存在')
  }

  const ts = nowISO()
  let productId
  db.exec('BEGIN')
  try {
    const info = db
      .prepare(`INSERT INTO products (owner_id, sku, name, category, unit, spec, model, params, description, barcode, sn, images, image, purchase_price, sale_price, stock, min_stock, note, active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        ownerId, sku, name, category, unit,
        String(body.spec || '').trim(), model, params, description,
        String(body.barcode || '').trim(), sn,
        JSON.stringify(images), image,
        purchase, sale, stock, min, String(body.note || '').trim(),
        active, ts, ts
      )
    productId = Number(info.lastInsertRowid)
    if (stock > 0) {
      db.prepare(`INSERT INTO records (owner_id, no, type, product_id, product_name, sku, unit, qty, unit_price, amount, cost_price, before_stock, after_stock, partner, note, photo, operator, created_at)
        VALUES (?, ?, 'in', ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, '期初库存', '新建商品期初入库', ?, ?, ?)`)
        .run(ownerId, makeDocumentNo('in', ownerId), productId, name, sku, unit, stock, purchase, money(stock * purchase), stock, image, req.user.name, ts)
    }
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    return fail(res, '保存失败：' + err.message, 500)
  }
  broadcast('products')
  const row = db.prepare('SELECT * FROM products WHERE owner_id = ? AND id = ?').get(ownerId, productId)
  notifyFeishuProductCreated({
    ownerId,
    actor: req.user.name,
    product: productPublic(row),
    baseUrl: req.headers.origin || process.env.PUBLIC_BASE_URL || ''
  })
  ok(res, productPublic(row))
})

app.put('/api/products/:id', (req, res) => {
  const ownerId = ownerOf(req)
  const id = Number(req.params.id)
  const row = db.prepare('SELECT * FROM products WHERE owner_id = ? AND id = ?').get(ownerId, id)
  if (!row) return fail(res, '商品不存在', 404)
  const wasActive = Number(row.active)
  const body = req.body || {}
  const name = body.name != null ? String(body.name).trim() : row.name
  if (!name) return fail(res, '请填写商品名称')
  let sku = body.sku != null ? String(body.sku).trim() : row.sku
  if (!sku) sku = row.sku
  if (db.prepare('SELECT 1 FROM products WHERE owner_id = ? AND sku = ? AND id <> ?').get(ownerId, sku, id)) {
    return fail(res, '商品编码已存在')
  }
  let images = null
  if (Array.isArray(body.images)) images = sanitizeImages(body.images)
  else if (body.image != null) images = sanitizeImages([], body.image)
  const nextImages = images || parseProductImages(row)
  const requestedCover = body.image != null ? String(body.image || '').trim() : String(row.image || '').trim()
  const image = nextImages.includes(requestedCover) ? requestedCover : nextImages[0] || ''
  const imagesJson = JSON.stringify(nextImages)
  db.prepare(`UPDATE products SET sku = ?, name = ?, category = ?, unit = ?, spec = ?, model = ?, params = ?, description = ?, barcode = ?, sn = ?,
      image = ?, images = ?, purchase_price = ?, sale_price = ?, min_stock = ?, note = ?, active = ?, updated_at = ?
      WHERE owner_id = ? AND id = ?`).run(
    sku, name,
    body.category != null ? String(body.category).trim() || '未分类' : row.category,
    body.unit != null ? String(body.unit).trim() || '件' : row.unit,
    body.spec != null ? String(body.spec).trim() : row.spec,
    body.model != null ? String(body.model).trim().slice(0, 60) : row.model || '',
    body.params != null ? String(body.params).trim().slice(0, 300) : row.params || '',
    body.description != null ? String(body.description).trim().slice(0, 500) : row.description || '',
    body.barcode != null ? String(body.barcode).trim() : row.barcode,
    body.sn != null ? String(body.sn).trim().slice(0, 64) : row.sn || '',
    image,
    imagesJson,
    body.purchase_price != null ? Math.max(0, money(body.purchase_price)) : row.purchase_price,
    body.sale_price != null ? Math.max(0, money(body.sale_price)) : row.sale_price,
    body.min_stock != null ? Math.max(0, num(body.min_stock)) : row.min_stock,
    body.note != null ? String(body.note).trim() : row.note,
    body.active != null ? (body.active ? 1 : 0) : row.active,
    nowISO(),
    ownerId,
    id
  )
  broadcast('products')
  const updated = db.prepare('SELECT * FROM products WHERE owner_id = ? AND id = ?').get(ownerId, id)
  const action = Number(updated.active) !== wasActive ? (updated.active ? '启用商品' : '停用商品') : '编辑商品'
  notifyFeishu({
    ownerId,
    action,
    actor: req.user.name,
    lines: [
      `商品：${updated.name}（${updated.sku}）`,
      updated.model ? `型号：${updated.model}` : '',
      `分类：${updated.category} · 单位：${updated.unit}`,
      `库存：${updated.stock} ${updated.unit} · 安全库存：${updated.min_stock}`,
      `进价：¥${updated.purchase_price} · 售价：¥${updated.sale_price}`,
      `状态：${updated.active ? '在售' : '已停用'}`
    ]
  })
  ok(res, productPublic(updated))
})

app.delete('/api/products/:id', (req, res) => {
  const ownerId = ownerOf(req)
  const id = Number(req.params.id)
  const row = db.prepare('SELECT * FROM products WHERE owner_id = ? AND id = ?').get(ownerId, id)
  if (!row) return fail(res, '商品不存在', 404)
  db.prepare('UPDATE products SET active = 0, updated_at = ? WHERE owner_id = ? AND id = ?').run(nowISO(), ownerId, id)
  broadcast('products')
  notifyFeishu({
    ownerId,
    action: '停用商品',
    actor: req.user.name,
    lines: [`商品：${row.name}（${row.sku}）`, `库存：${row.stock} ${row.unit}`, '历史台账仍保留']
  })
  ok(res, true)
})

app.post('/api/products/:id/adjust', (req, res) => {
  const ownerId = ownerOf(req)
  const id = Number(req.params.id)
  const product = db.prepare('SELECT * FROM products WHERE owner_id = ? AND id = ?').get(ownerId, id)
  if (!product) return fail(res, '商品不存在', 404)
  const target = Math.max(0, num(req.body?.stock, product.stock))
  const diff = money(target - product.stock)
  if (diff === 0) return fail(res, '库存数量没有变化')
  const ts = nowISO()
  const no = makeDocumentNo('adjust', ownerId)
  db.exec('BEGIN')
  try {
    db.prepare('UPDATE products SET stock = ?, updated_at = ? WHERE owner_id = ? AND id = ?').run(target, ts, ownerId, id)
    db.prepare(`INSERT INTO records (owner_id, no, type, product_id, product_name, sku, unit, qty, unit_price, amount, cost_price, before_stock, after_stock, partner, note, photo, operator, created_at)
      VALUES (?, ?, 'adjust', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, '', ?, ?, ?, ?)`)
      .run(
        ownerId, no, id, product.name, product.sku, product.unit, diff, product.purchase_price,
        product.purchase_price, product.stock, target,
        String(req.body?.note || '库存盘点调整').trim(), String(req.body?.photo || ''),
        req.user.name, ts
      )
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    return fail(res, '盘点失败：' + err.message, 500)
  }
  broadcast('records')
  broadcast('products')
  notifyFeishu({
    ownerId,
    action: '库存盘点',
    actor: req.user.name,
    lines: [
      `商品：${product.name}（${product.sku}）`,
      `库存：${product.stock} → ${target} ${product.unit}（${diff > 0 ? '+' : ''}${diff}）`,
      `说明：${String(req.body?.note || '库存盘点调整').trim()}`
    ]
  })
  ok(res, { stock: target })
})

app.get('/api/inventory/export', (req, res) => {
  const ownerId = ownerOf(req)
  const q = String(req.query.q || '').trim()
  const category = String(req.query.category || '').trim()
  const low = req.query.low === '1'
  const status = req.query.status === 'all' ? 'all' : 'active'
  const where = ['owner_id = ?']
  const args = [ownerId]
  if (status === 'active') where.push('active = 1')
  if (category) {
    where.push('category = ?')
    args.push(category)
  }
  if (low) where.push('stock <= min_stock')
  if (q) {
    where.push('(name LIKE ? OR sku LIKE ? OR barcode LIKE ? OR sn LIKE ? OR category LIKE ? OR model LIKE ? OR params LIKE ? OR description LIKE ?)')
    const like = `%${q}%`
    args.push(like, like, like, like, like, like, like, like)
  }
  const rows = db
    .prepare(`SELECT * FROM products WHERE ${where.join(' AND ')} ORDER BY category ASC, name ASC`)
    .all(...args)

  const header = [
    '商品编码', '商品名称', '分类', '单位', '规格', '型号', '参数', '简介', '条形码', 'SN码',
    '当前库存', '安全库存', '库存状态', '进价', '售价', '库存成本', '零售货值', '最近更新'
  ]
  const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
  const lines = [header.join(',')]
  for (const product of rows) {
    lines.push([
      product.sku,
      product.name,
      product.category,
      product.unit,
      product.spec,
      product.model,
      product.params,
      product.description,
      product.barcode,
      product.sn,
      product.stock,
      product.min_stock,
      product.stock <= product.min_stock ? '预警' : '正常',
      money(product.purchase_price),
      money(product.sale_price),
      money(product.stock * product.purchase_price),
      money(product.stock * product.sale_price),
      new Date(product.updated_at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
    ].map(escape).join(','))
  }
  const csv = '\uFEFF' + lines.join('\r\n')
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="inventory-${bjDayKey(0)}.csv"`)
  res.send(csv)
})

/* ------------------------------ 单据 / 台账 ------------------------------ */

app.get('/api/records', (req, res) => {
  const ownerId = ownerOf(req)
  const page = Math.max(1, Math.floor(num(req.query.page, 1)))
  const size = Math.min(100, Math.max(1, Math.floor(num(req.query.size, 20))))
  const { from, to, start, end } = dayRangeFromQuery(req.query)
  const where = ['owner_id = ?', 'created_at >= ?', 'created_at <= ?']
  const args = [ownerId, start, end]
  const type = String(req.query.type || '')
  if (['in', 'out', 'adjust'].includes(type)) {
    where.push('type = ?')
    args.push(type)
  }
  const q = String(req.query.q || '').trim()
  if (q) {
    where.push('(product_name LIKE ? OR no LIKE ? OR partner LIKE ? OR note LIKE ? OR operator LIKE ?)')
    const like = `%${q}%`
    args.push(like, like, like, like, like)
  }
  const productId = num(req.query.product_id, 0)
  if (productId) {
    where.push('product_id = ?')
    args.push(productId)
  }
  const clause = 'WHERE ' + where.join(' AND ')
  const total = db.prepare(`SELECT COUNT(*) AS c FROM records ${clause}`).get(...args).c
  const summary = db
    .prepare(`SELECT
      COALESCE(SUM(CASE WHEN type = 'in' THEN amount ELSE 0 END), 0) AS inAmount,
      COALESCE(SUM(CASE WHEN type = 'out' THEN amount ELSE 0 END), 0) AS outAmount,
      COALESCE(SUM(CASE WHEN type = 'in' THEN qty ELSE 0 END), 0) AS inQty,
      COALESCE(SUM(CASE WHEN type = 'out' THEN qty ELSE 0 END), 0) AS outQty,
      COALESCE(SUM(CASE WHEN type = 'out' THEN amount - qty * cost_price ELSE 0 END), 0) AS profit
      FROM records ${clause}`)
    .get(...args)
  const items = db
    .prepare(`SELECT * FROM records ${clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...args, size, (page - 1) * size)
  ok(res, { items, total, page, size, from, to, summary })
})

app.get('/api/records/export', (req, res) => {
  const ownerId = ownerOf(req)
  const { start, end } = dayRangeFromQuery(req.query)
  const where = ['owner_id = ?', 'created_at >= ?', 'created_at <= ?']
  const args = [ownerId, start, end]
  const type = String(req.query.type || '')
  if (['in', 'out', 'adjust'].includes(type)) {
    where.push('type = ?')
    args.push(type)
  }
  const rows = db
    .prepare(`SELECT * FROM records WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC`)
    .all(...args)
  const header = ['单据号', '类型', '商品', '编码', '数量', '单位', '单价', '金额', '变动前', '变动后', '往来单位', '备注', '操作人', '时间']
  const typeName = { in: '入库', out: '出库', adjust: '盘点' }
  const escape = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`
  const lines = [header.join(',')]
  for (const r of rows) {
    lines.push([
      r.no, typeName[r.type] || r.type, r.product_name, r.sku, r.qty, r.unit,
      r.unit_price, r.amount, r.before_stock, r.after_stock, r.partner, r.note, r.operator,
      new Date(r.created_at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
    ].map(escape).join(','))
  }
  const csv = '\uFEFF' + lines.join('\r\n')
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="ledger-${bjDayKey(0)}.csv"`)
  res.send(csv)
})

app.get('/api/backup', platformOnly, (req, res) => {
  try {
    const name = `inventory-${bjDayKey(0)}-${Date.now()}.db`
    const target = path.join(BACKUP_DIR, name)
    db.prepare('VACUUM INTO ?').run(target)
    res.download(target, `进销存备份-${bjDayKey(0)}.db`)
  } catch (err) {
    fail(res, '备份失败：' + err.message, 500)
  }
})

app.get('/api/storage/status', adminOnly, (req, res) => {
  ok(res, storageStatus())
})

app.post('/api/storage/backup', platformOnly, (req, res) => {
  try {
    const snapshot = createSnapshot('manual')
    ok(res, {
      snapshot: { name: snapshot.name, size: snapshot.size, createdAt: snapshot.createdAt },
      status: storageStatus()
    })
  } catch (err) {
    fail(res, '备份失败：' + err.message, 500)
  }
})

app.post('/api/storage/cloud-sync', platformOnly, async (req, res) => {
  try {
    const result = await syncCloudNow('manual')
    if (!result.configured) return fail(res, '云端存储未配置', 400)
    if (!result.ok) return fail(res, result.error || '云端同步失败', 502)
    ok(res, { ...result, status: storageStatus() })
  } catch (err) {
    fail(res, '云端同步失败：' + err.message, 500)
  }
})

app.get('/api/records/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM records WHERE owner_id = ? AND id = ?')
    .get(ownerOf(req), Number(req.params.id))
  if (!row) return fail(res, '记录不存在', 404)
  ok(res, row)
})

app.post('/api/records', (req, res) => {
  const ownerId = ownerOf(req)
  const body = req.body || {}
  const type = body.type
  if (!['in', 'out'].includes(type)) return fail(res, '单据类型不正确')
  const photo = String(body.photo || '').trim()
  if (!photo) return fail(res, '出入库必须上传照片')
  const items = Array.isArray(body.items) ? body.items : []
  if (!items.length) return fail(res, '请至少选择一个商品')
  if (items.length > 50) return fail(res, '单张单据最多 50 个商品')

  const normalized = []
  for (const item of items) {
    const product = db
      .prepare('SELECT * FROM products WHERE owner_id = ? AND id = ? AND active = 1')
      .get(ownerId, Number(item.product_id))
    if (!product) return fail(res, '存在无效或已停用的商品')
    const qty = money(item.qty)
    if (!(qty > 0)) return fail(res, `请填写「${product.name}」的正确数量`)
    if (type === 'out' && qty > product.stock) {
      return fail(res, `「${product.name}」库存不足，当前仅 ${product.stock} ${product.unit}`)
    }
    const unitPrice =
      item.unit_price != null && item.unit_price !== ''
        ? money(item.unit_price)
        : type === 'in'
          ? product.purchase_price
          : product.sale_price
    if (unitPrice < 0) return fail(res, '单价不能为负数')
    normalized.push({ product, qty, unitPrice })
  }

  const ts = nowISO()
  const no = makeDocumentNo(type, ownerId)
  const partner = String(body.partner || '').trim().slice(0, 40)
  const note = String(body.note || '').trim().slice(0, 120)
  const created = []

  db.exec('BEGIN')
  try {
    for (const { product, qty, unitPrice } of normalized) {
      const before = product.stock
      const after = money(type === 'in' ? before + qty : before - qty)
      db.prepare('UPDATE products SET stock = ?, updated_at = ? WHERE owner_id = ? AND id = ?').run(
        after, ts, ownerId, product.id
      )
      const amount = money(qty * unitPrice)
      const info = db.prepare(`INSERT INTO records (owner_id, no, type, product_id, product_name, sku, unit, qty, unit_price, amount, cost_price, before_stock, after_stock, partner, note, photo, operator, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(
          ownerId, no, type, product.id, product.name, product.sku, product.unit, qty, unitPrice,
          amount, type === 'out' ? product.purchase_price : 0,
          before, after, partner, note, photo, req.user.name, ts
        )
      created.push(Number(info.lastInsertRowid))
    }
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    return fail(res, '保存单据失败：' + err.message, 500)
  }
  broadcast('records')
  broadcast('products')
  const totalQty = normalized.reduce((sum, item) => sum + item.qty, 0)
  const totalAmount = normalized.reduce((sum, item) => sum + item.qty * item.unitPrice, 0)
  notifyFeishu({
    ownerId,
    action: type === 'in' ? '入库单' : '出库单',
    actor: req.user.name,
    lines: [
      `单号：${no}`,
      `往来单位：${partner || '-'}`,
      `商品：${normalized.map((item) => `${item.product.name} ×${item.qty}${item.product.unit}`).join('；')}`,
      `数量：${totalQty} · 金额：¥${money(totalAmount)}`,
      `凭证照片：${photo ? '已上传' : '未上传'}`,
      note ? `备注：${note}` : ''
    ]
  })
  ok(res, { no, ids: created })
})

/* ------------------------------ 总览 / 统计 ------------------------------ */

app.get('/api/dashboard', (req, res) => {
  const ownerId = ownerOf(req)
  const today = `date(created_at, '${BJ}') = date('now', '${BJ}')`
  const summary = db.prepare(`WITH p AS (
      SELECT * FROM products WHERE owner_id = ? AND active = 1
    ), r AS (
      SELECT * FROM records WHERE owner_id = ?
    )
    SELECT
      (SELECT COUNT(*) FROM p) AS productCount,
      (SELECT COALESCE(SUM(stock), 0) FROM p) AS totalStock,
      (SELECT COALESCE(SUM(stock * purchase_price), 0) FROM p) AS stockCost,
      (SELECT COALESCE(SUM(stock * sale_price), 0) FROM p) AS stockRetail,
      (SELECT COUNT(*) FROM p WHERE stock <= min_stock) AS lowCount,
      (SELECT COALESCE(SUM(qty), 0) FROM r WHERE type = 'in' AND ${today}) AS todayInQty,
      (SELECT COALESCE(SUM(amount), 0) FROM r WHERE type = 'in' AND ${today}) AS todayInAmount,
      (SELECT COALESCE(SUM(qty), 0) FROM r WHERE type = 'out' AND ${today}) AS todayOutQty,
      (SELECT COALESCE(SUM(amount), 0) FROM r WHERE type = 'out' AND ${today}) AS todayOutAmount,
      (SELECT COALESCE(SUM(amount - qty * cost_price), 0) FROM r WHERE type = 'out' AND ${today}) AS todayProfit
  `).get(ownerId, ownerId)

  const days = Math.min(30, Math.max(7, Math.floor(num(req.query.days, 7))))
  const trendStart = bjDayKey(days - 1)
  const trendRows = db.prepare(`SELECT date(created_at, '${BJ}') AS day, type,
      SUM(qty) AS qty, SUM(amount) AS amount
    FROM records
    WHERE owner_id = ? AND date(created_at, '${BJ}') >= ?
    GROUP BY day, type`).all(ownerId, trendStart)

  const trend = []
  for (let i = days - 1; i >= 0; i -= 1) {
    trend.push({ day: bjDayKey(i), inQty: 0, outQty: 0, inAmount: 0, outAmount: 0 })
  }
  const index = new Map(trend.map((t) => [t.day, t]))
  for (const row of trendRows) {
    const item = index.get(row.day)
    if (!item) continue
    if (row.type === 'in') {
      item.inQty = money(row.qty)
      item.inAmount = money(row.amount)
    } else if (row.type === 'out') {
      item.outQty = money(row.qty)
      item.outAmount = money(row.amount)
    }
  }

  const categories = db.prepare(`SELECT category, COUNT(*) AS count,
      COALESCE(SUM(stock), 0) AS stock, COALESCE(SUM(stock * purchase_price), 0) AS value
    FROM products WHERE owner_id = ? AND active = 1 GROUP BY category ORDER BY value DESC`).all(ownerId)

  const recent = db
    .prepare('SELECT * FROM records WHERE owner_id = ? ORDER BY created_at DESC, id DESC LIMIT 8')
    .all(ownerId)
  const lowStock = db
    .prepare(`SELECT * FROM products WHERE owner_id = ? AND active = 1 AND stock <= min_stock
      ORDER BY (stock - min_stock) ASC, stock ASC LIMIT 6`)
    .all(ownerId)
    .map(productPublic)
  const topStart = bjDayKey(29)
  const topProducts = db.prepare(`SELECT product_id, product_name, unit,
      SUM(qty) AS qty, SUM(amount) AS amount
    FROM records
    WHERE owner_id = ? AND type = 'out' AND date(created_at, '${BJ}') >= ?
    GROUP BY product_id, product_name ORDER BY qty DESC LIMIT 5`).all(ownerId, topStart)

  ok(res, { summary, trend, categories, recent, lowStock, topProducts })
})

app.get('/api/stats', (req, res) => {
  const ownerId = ownerOf(req)
  const { from, to, start, end } = dayRangeFromQuery(req.query)
  const filter = 'owner_id = ? AND created_at >= ? AND created_at <= ?'
  const totals = db.prepare(`SELECT type, COUNT(*) AS count,
      COALESCE(SUM(qty), 0) AS qty, COALESCE(SUM(amount), 0) AS amount,
      COALESCE(SUM(CASE WHEN type = 'out' THEN amount - qty * cost_price ELSE 0 END), 0) AS profit
    FROM records WHERE ${filter} GROUP BY type`).all(ownerId, start, end)
  const summary = {
    inQty: 0, inAmount: 0, inCount: 0,
    outQty: 0, outAmount: 0, outCount: 0,
    adjustCount: 0, profit: 0
  }
  for (const row of totals) {
    if (row.type === 'in') {
      summary.inQty = money(row.qty)
      summary.inAmount = money(row.amount)
      summary.inCount = row.count
    } else if (row.type === 'out') {
      summary.outQty = money(row.qty)
      summary.outAmount = money(row.amount)
      summary.outCount = row.count
      summary.profit = money(row.profit)
    } else if (row.type === 'adjust') {
      summary.adjustCount = row.count
    }
  }

  const dailyRows = db.prepare(`SELECT date(created_at, '${BJ}') AS day, type,
      SUM(qty) AS qty, SUM(amount) AS amount,
      SUM(CASE WHEN type = 'out' THEN amount - qty * cost_price ELSE 0 END) AS profit
    FROM records WHERE ${filter} GROUP BY day, type ORDER BY day`).all(ownerId, start, end)
  const dailyMap = new Map()
  const cursor = new Date(`${from}T00:00:00+08:00`)
  const endDate = new Date(`${to}T00:00:00+08:00`)
  let guard = 0
  while (cursor <= endDate && guard < 370) {
    const key = new Date(cursor.getTime() + 8 * 3600000).toISOString().slice(0, 10)
    dailyMap.set(key, { day: key, inQty: 0, outQty: 0, inAmount: 0, outAmount: 0, profit: 0 })

    cursor.setUTCDate(cursor.getUTCDate() + 1)
    guard += 1
  }
  for (const row of dailyRows) {
    const item = dailyMap.get(row.day)
    if (!item) continue
    if (row.type === 'in') {
      item.inQty = money(row.qty)
      item.inAmount = money(row.amount)
    } else if (row.type === 'out') {
      item.outQty = money(row.qty)
      item.outAmount = money(row.amount)
      item.profit = money(row.profit)
    }
  }
  const daily = [...dailyMap.values()]

  const topProducts = db.prepare(`SELECT product_id, product_name, unit,
      SUM(qty) AS qty, SUM(amount) AS amount,
      SUM(CASE WHEN type = 'out' THEN amount - qty * cost_price ELSE 0 END) AS profit
    FROM records WHERE ${filter} AND type = 'out'
    GROUP BY product_id, product_name ORDER BY amount DESC LIMIT 8`).all(ownerId, start, end)

  const categories = db.prepare(`SELECT category, COUNT(*) AS count,
      COALESCE(SUM(stock), 0) AS stock, COALESCE(SUM(stock * purchase_price), 0) AS value
    FROM products WHERE owner_id = ? AND active = 1 GROUP BY category ORDER BY value DESC`).all(ownerId)

  const partners = db.prepare(`SELECT COALESCE(NULLIF(partner, ''), '未填写') AS partner, type,
      SUM(amount) AS amount, COUNT(*) AS count
    FROM records WHERE ${filter} AND type = 'out'
    GROUP BY partner ORDER BY amount DESC LIMIT 5`).all(ownerId, start, end)

  ok(res, { from, to, summary, daily, topProducts, categories, partners })
})

/* ------------------------------ 用户管理 ------------------------------ */

app.get('/api/users', adminOnly, (req, res) => {
  const rows = db
    .prepare('SELECT id, username, name, role, active, owner_id, created_at FROM users WHERE owner_id = ? ORDER BY id')
    .all(ownerOf(req))
  ok(res, rows)
})

app.post('/api/users', adminOnly, (req, res) => {
  const { username, password, name, role } = req.body || {}
  const uname = String(username || '').trim()
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(uname)) return fail(res, '账号需为 3-20 位字母、数字或下划线')
  if (String(password || '').length < 6) return fail(res, '密码至少 6 位')
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(uname)) return fail(res, '账号已存在')
  const memberName = String(name || uname).trim()
  const memberRole = role === 'admin' ? 'admin' : 'staff'
  const ownerId = ownerOf(req)
  const info = db.prepare(
    'INSERT INTO users (username, password, name, role, active, owner_id, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)'
  ).run(uname, hashPassword(password), memberName, memberRole, ownerId, nowISO())
  broadcast('users')
  ok(res, { id: Number(info.lastInsertRowid) })
})

app.put('/api/users/:id', adminOnly, (req, res) => {
  const ownerId = ownerOf(req)
  const id = Number(req.params.id)
  const user = db.prepare('SELECT * FROM users WHERE owner_id = ? AND id = ?').get(ownerId, id)
  if (!user) return fail(res, '账号不存在', 404)
  const body = req.body || {}
  const name = body.name != null ? String(body.name).trim() : user.name
  const role = body.role === 'admin' ? 'admin' : 'staff'
  const active = body.active != null ? (body.active ? 1 : 0) : user.active
  if (user.id === req.user.id && (role !== 'admin' || !active)) {
    return fail(res, '不能停用或降级当前登录账号')
  }
  db.prepare('UPDATE users SET name = ?, role = ?, active = ? WHERE owner_id = ? AND id = ?').run(
    name || user.username,
    role,
    active,
    ownerId,
    id
  )
  if (body.password) {
    if (String(body.password).length < 6) return fail(res, '密码至少 6 位')
    db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hashPassword(body.password), id)
  }
  broadcast('users')
  ok(res, true)
})

app.delete('/api/users/:id', adminOnly, (req, res) => {
  const ownerId = ownerOf(req)
  const id = Number(req.params.id)
  const user = db.prepare('SELECT * FROM users WHERE owner_id = ? AND id = ?').get(ownerId, id)
  if (!user) return fail(res, '账号不存在', 404)
  if (id === req.user.id) return fail(res, '不能停用当前登录账号')
  db.prepare('UPDATE users SET active = 0 WHERE owner_id = ? AND id = ?').run(ownerId, id)
  broadcast('users')
  ok(res, true)
})

/* ------------------------------ 上传 / 实时同步 ------------------------------ */

app.post('/api/upload', (req, res) => {
  const data = String(req.body?.data || '')
  const match = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/.exec(data)
  if (!match) return fail(res, '仅支持 JPG / PNG / WEBP 图片')
  const buffer = Buffer.from(match[2], 'base64')
  if (buffer.length > 8 * 1024 * 1024) return fail(res, '图片不能超过 8MB')
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1]
  const file = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`
  fs.writeFileSync(path.join(UPLOAD_DIR, file), buffer)
  ok(res, { url: `/uploads/${file}` })
})

let ocrActive = 0

function parseImageDataUrl(value) {
  const match = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(value || ''))
  if (!match) return null
  return {
    buffer: Buffer.from(match[2], 'base64'),
    ext: match[1] === 'jpeg' ? 'jpg' : match[1],
    mime: ['jpeg', 'jpg'].includes(match[1]) ? 'image/jpeg' : `image/${match[1]}`
  }
}

function mergeMissingFields(target, source) {
  for (const [key, value] of Object.entries(source || {})) {
    if (value === '' || value == null) continue
    if (target[key] === '' || target[key] == null) target[key] = value
  }
}

app.post('/api/ocr', async (req, res) => {
  const ownerId = ownerOf(req)
  const allowedCategories = mergeCategories(
    db
      .prepare("SELECT DISTINCT category FROM products WHERE owner_id = ? AND active = 1 AND category <> '' ORDER BY category")
      .all(ownerId)
      .map((r) => r.category)
  )
  const rawImages =
    Array.isArray(req.body?.images) && req.body.images.length ? req.body.images : [req.body?.data]
  const inputs = rawImages.filter((item) => typeof item === 'string' && item.trim())
  if (!inputs.length) return fail(res, '请至少上传一张图片')
  if (inputs.length > 3) return fail(res, '最多支持 3 张图片同时识别')
  if (ocrActive >= 2) return fail(res, '识别任务较多，请稍后再试', 429)

  const parsedImages = []
  let totalBytes = 0
  for (const input of inputs) {
    const image = parseImageDataUrl(input)
    if (!image) return fail(res, '仅支持 JPG / PNG / WEBP 图片')
    if (image.buffer.length > 8 * 1024 * 1024) return fail(res, '单张图片不能超过 8MB')
    totalBytes += image.buffer.length
    parsedImages.push(image)
  }
  if (totalBytes > 8 * 1024 * 1024) return fail(res, '图片总大小不能超过 8MB')

  const saved = parsedImages.map((image) => {
    const file = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${image.ext}`
    fs.writeFileSync(path.join(UPLOAD_DIR, file), image.buffer)
    return { ...image, url: `/uploads/${file}` }
  })

  const ocrTexts = []
  const ocrFields = {}
  let ocrFailures = 0
  let vision = null
  let visionError = null

  const visionPromise = visionConfigured()
    ? extractProductFromImages(
        saved.map((image) => ({ buffer: image.buffer, mime: image.mime })),
        { categories: allowedCategories }
      )
        .then((result) => ({ ok: true, result }))
        .catch((error) => ({ ok: false, error }))
    : Promise.resolve({ ok: true, result: null })

  ocrActive += 1
  try {
    for (let index = 0; index < saved.length; index += 1) {
      try {
        const text = await runOcr(saved[index].buffer)
        ocrTexts.push(text)
        const parsed = parseProductText(text)
        mergeMissingFields(ocrFields, parsed.fields)
      } catch {
        ocrFailures += 1
        ocrTexts.push('')
        console.error(`[ocr] 第 ${index + 1} 张图片文字识别失败`)
      }
    }

    const visionOutcome = await visionPromise
    if (visionOutcome.ok) {
      vision = visionOutcome.result
    } else {
      visionError = visionOutcome.error
      console.error('[vision] 识图请求失败：', visionError?.status || visionError?.name || 'Error')
    }
  } finally {
    ocrActive -= 1
  }

  const fields = mergeProductFields(vision?.fields, ocrFields)
  if (fields.category) fields.category = normalizeCategory(fields.category, allowedCategories)
  let warning = ''
  if (visionError) {
    warning = 'AI 识图暂时不可用，已使用文字识别结果'
  }
  if (ocrFailures) {
    const text = vision
      ? '部分图片文字识别失败，已使用 AI 识图结果补全'
      : '部分图片文字识别失败，请核对识别内容'
    warning = warning ? `${warning}；${text}` : text
  }
  if (!Object.keys(fields).length && !warning) {
    const hasText = ocrTexts.some((text) => text.trim())
    warning = hasText
      ? '未能提取到商品字段，请手动补充或更换更清晰的包装照片'
      : '未识别到清晰信息，请尝试光线充足、文字完整的照片'
  }

  const pieces = ocrTexts
    .map((text, index) => (text.trim() ? (saved.length > 1 ? `【图${index + 1}】\n${text}` : text) : ''))
    .filter(Boolean)
  const combinedText = pieces.join('\n\n').slice(0, 4000)
  const engine = vision ? (pieces.length ? 'vision+ocr' : 'vision') : 'ocr'

  ok(res, {
    images: saved.map((image) => image.url),
    imageUrl: saved[0].url,
    text: combinedText,
    fields,
    matched: Object.keys(fields),
    warning,
    engine,
    visionUsed: Boolean(vision),
    count: saved.length
  })
})

app.post('/api/ai/gift-plan', async (req, res) => {
  const need = String(req.body?.need || '').trim().slice(0, 300)
  const budget = Number(req.body?.budget)
  if (!need) return fail(res, '请描述活动需求')
  if (!Number.isFinite(budget) || budget <= 0) return fail(res, '请输入有效预算')
  if (budget > 10_000_000) return fail(res, '预算数值过大')
  const ownerId = ownerOf(req)
  const products = db
    .prepare(
      'SELECT id, name, sku, category, unit, stock, purchase_price, sale_price, images, image FROM products WHERE owner_id = ? AND active = 1 ORDER BY name LIMIT 200'
    )
    .all(ownerId)
  if (!products.length) return fail(res, '当前工作区暂无商品，无法匹配礼品方案', 404)
  const relaxed = req.body?.relaxed === true || req.body?.relaxed === 'true' || req.body?.relaxed === 1
  const startedAt = Date.now()
  try {
    const result = await planGift({ need, budget, products, relaxed })
    console.log(`[gift-plan] owner=${ownerId} budget=${budget} source=${result.source} plans=${result.plans.length} conflict=${result.conflict ? 1 : 0} relaxed=${relaxed ? 1 : 0} elapsed=${Date.now() - startedAt}ms`)
    if (!result.plans.length && !result.conflict) return fail(res, '预算内暂无可搭配的商品，请调整需求或预算')
    ok(res, result)
  } catch (error) {
    console.error('[gift-ai] 匹配失败：', error?.message || 'Error')
    fail(res, '智能选品失败，请稍后重试', 502)
  }
})

function readPlanTiers(rawTiers) {
  const tiers = []
  for (const rawTier of Array.isArray(rawTiers) ? rawTiers : []) {
    const items = []
    for (const rawItem of Array.isArray(rawTier?.items) ? rawTier.items : []) {
      const qty = Number(rawItem?.qty)
      const unitPrice = Number(rawItem?.unit_price)
      if (!Number.isFinite(qty) || qty <= 0) continue
      if (!Number.isFinite(unitPrice) || unitPrice < 0) continue
      items.push({
        product_id: Number(rawItem?.product_id) || 0,
        name: String(rawItem?.name || '').trim().slice(0, 60) || '未命名商品',
        category: String(rawItem?.category || '').trim().slice(0, 30),
        unit: String(rawItem?.unit || '件').trim().slice(0, 6) || '件',
        image: String(rawItem?.image || '').trim().slice(0, 300),
        qty,
        unit_price: Math.round(unitPrice * 100) / 100,
        subtotal: Math.round(unitPrice * qty * 100) / 100
      })
      if (items.length >= 6) break
    }
    if (!items.length) continue
    tiers.push({
      award: String(rawTier?.award || '').trim().slice(0, 16) || `奖项${tiers.length + 1}`,
      amount: Math.round(items.reduce((sum, item) => sum + item.subtotal, 0) * 100) / 100,
      quantity: items.reduce((sum, item) => sum + item.qty, 0),
      items
    })
    if (tiers.length >= 8) break
  }
  return tiers
}

app.get('/api/gift-plans', (req, res) => {
  const ownerId = ownerOf(req)
  const rows = db
    .prepare('SELECT * FROM gift_plans WHERE owner_id = ? ORDER BY created_at DESC, id DESC LIMIT 200')
    .all(ownerId)
  const items = rows.map((row) => {
    let tiers = []
    try {
      tiers = JSON.parse(row.tiers || '[]')
    } catch {
      tiers = []
    }
    return {
      id: row.id,
      title: row.title,
      reason: row.reason,
      need: row.need,
      budget: row.budget,
      total: row.total,
      quantity: row.quantity,
      source: row.source,
      tiers,
      created_at: row.created_at
    }
  })
  ok(res, { items })
})

app.post('/api/gift-plans', (req, res) => {
  const ownerId = ownerOf(req)
  const tiers = readPlanTiers(req.body?.tiers)
  if (!tiers.length) return fail(res, '方案至少需要一个奖项和商品')
  const total = Math.round(tiers.reduce((sum, tier) => sum + tier.amount, 0) * 100) / 100
  const quantity = tiers.reduce((sum, tier) => sum + tier.quantity, 0)
  const title = String(req.body?.title || '').trim().slice(0, 30) || `${tiers.length}档奖项方案`
  const reason = String(req.body?.reason || '').trim().slice(0, 80)
  const need = String(req.body?.need || '').trim().slice(0, 300)
  const budget = Number(req.body?.budget) || 0
  const source = req.body?.source === 'manual' ? 'manual' : 'ai'
  const now = nowISO()
  const result = db
    .prepare(
      'INSERT INTO gift_plans (owner_id, title, reason, need, budget, total, quantity, source, tiers, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(ownerId, title, reason, need, budget, total, quantity, source, JSON.stringify(tiers), now, now)
  ok(res, {
    id: Number(result.lastInsertRowid),
    title,
    reason,
    need,
    budget,
    total,
    quantity,
    source,
    tiers,
    created_at: now
  })
})

app.put('/api/gift-plans/:id', (req, res) => {
  const ownerId = ownerOf(req)
  const id = Number(req.params.id)
  if (!Number.isFinite(id) || id <= 0) return fail(res, '记录不存在', 404)
  const existing = db.prepare('SELECT id FROM gift_plans WHERE id = ? AND owner_id = ?').get(id, ownerId)
  if (!existing) return fail(res, '记录不存在或无权限', 404)
  const tiers = readPlanTiers(req.body?.tiers)
  if (!tiers.length) return fail(res, '方案至少需要一个奖项和商品')
  const total = Math.round(tiers.reduce((sum, tier) => sum + tier.amount, 0) * 100) / 100
  const quantity = tiers.reduce((sum, tier) => sum + tier.quantity, 0)
  const title = String(req.body?.title || '').trim().slice(0, 30) || `${tiers.length}档奖项方案`
  const reason = String(req.body?.reason || '').trim().slice(0, 80)
  const need = String(req.body?.need || '').trim().slice(0, 300)
  const budget = Number(req.body?.budget) || 0
  const source = req.body?.source === 'manual' ? 'manual' : req.body?.source === 'ai' ? 'ai' : 'ai'
  const now = nowISO()
  db.prepare(
    'UPDATE gift_plans SET title = ?, reason = ?, need = ?, budget = ?, total = ?, quantity = ?, source = ?, tiers = ?, updated_at = ? WHERE id = ? AND owner_id = ?'
  ).run(title, reason, need, budget, total, quantity, source, JSON.stringify(tiers), now, id, ownerId)
  ok(res, {
    id,
    title,
    reason,
    need,
    budget,
    total,
    quantity,
    source,
    tiers,
    created_at: now
  })
})

app.delete('/api/gift-plans/:id', (req, res) => {
  const ownerId = ownerOf(req)
  const id = Number(req.params.id)
  if (!Number.isFinite(id) || id <= 0) return fail(res, '记录不存在', 404)
  const result = db.prepare('DELETE FROM gift_plans WHERE id = ? AND owner_id = ?').run(id, ownerId)
  if (!result.changes) return fail(res, '记录不存在或无权限', 404)
  ok(res, { id })
})

app.post('/api/voice/parse', async (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 500)
  if (!text) return fail(res, '请提供语音识别文本')
  if (!voiceAiConfigured()) return fail(res, '语音语义解析服务未配置', 503)
  const type = req.body?.type === 'out' ? 'out' : 'in'
  const alternatives = Array.isArray(req.body?.alternatives)
    ? req.body.alternatives.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 5)
    : []
  const ownerId = ownerOf(req)
  const products = db
    .prepare('SELECT id, name, sku, unit, stock, purchase_price, sale_price FROM products WHERE owner_id = ? AND active = 1 ORDER BY name LIMIT 200')
    .all(ownerId)
  if (!products.length) return fail(res, '暂无可识别商品')

  try {
    const parsed = await parseVoiceWithAi({ text, type, alternatives, products })
    if (!parsed) return fail(res, '语音语义解析不可用', 503)
    const byId = new Map(products.map((product) => [Number(product.id), product]))
    const items = []
    for (const item of parsed.items) {
      const product = byId.get(Number(item?.product_id))
      if (!product) continue
      const qty = Number(item?.qty)
      if (!Number.isFinite(qty) || qty <= 0) continue
      let unitPrice = null
      if (item?.unit_price != null && item.unit_price !== '') {
        const price = Number(item.unit_price)
        if (!Number.isFinite(price) || price < 0) continue
        unitPrice = price
      }
      items.push({
        product_id: product.id,
        name: product.name,
        unit: product.unit,
        stock: product.stock,
        sale_price: product.sale_price,
        purchase_price: product.purchase_price,
        qty: Math.min(qty, 1_000_000),
        unit_price: unitPrice
      })
      if (items.length >= 20) break
    }
    ok(res, { type: parsed.type, items, source: 'ai', model: parsed.model })
  } catch (error) {
    console.error('[voice-ai] 解析失败：', error?.status || error?.name || 'Error')
    fail(res, '语音语义解析失败', 502)
  }
})

app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  })
  res.write(`retry: 3000\n\n`)
  res.write(`data: ${JSON.stringify({ type: 'connected', at: Date.now() })}\n\n`)
  sseClients.add(res)
  const timer = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`)
    } catch {
      clearInterval(timer)
      sseClients.delete(res)
    }
  }, 25000)
  req.on('close', () => {
    clearInterval(timer)
    sseClients.delete(res)
  })
})

/* ------------------------------ 静态资源 ------------------------------ */

app.get('/manifest.webmanifest', (req, res) => {
  const settings = DEFAULT_BRANDING
  const name = settings.system_name
  const shortName = Array.from(name).slice(0, 12).join('')
  res.set('Cache-Control', 'no-cache')
  res.type('application/manifest+json')
  res.json({
    name,
    short_name: shortName,
    description: settings.system_subtitle || '轻量进销存系统',
    lang: 'zh-CN',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'any',
    background_color: '#f2f6f4',
    theme_color: '#f2f8f5',
    categories: ['business', 'productivity'],
    icons: [
      { src: '/icons/icon-192-v4.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512-v4.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-v4.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/icons/icon-maskable-512-v4.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ],
    shortcuts: [
      { name: '开单中心', short_name: '开单', url: '/#/orders', icons: [{ src: '/icons/icon-192-v4.png', sizes: '192x192' }] },
      { name: '库存台账', short_name: '台账', url: '/#/ledger', icons: [{ src: '/icons/icon-192-v4.png', sizes: '192x192' }] }
    ]
  })
})

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }))
const distDir = path.join(ROOT, 'dist')
app.use(
  express.static(distDir, {
    maxAge: '1h',
    setHeaders(res, filePath) {
      const base = path.basename(filePath)
      if (
        base === 'index.html' ||
        base === 'sw.js' ||
        base === 'favicon.ico' ||
        base.startsWith('apple-touch-icon')
      ) {
        res.setHeader('Cache-Control', 'no-store, max-age=0')
      }
    }
  })
)

app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return fail(res, '接口不存在', 404)
  if (req.method !== 'GET') return next()
  const indexFile = path.join(distDir, 'index.html')
  if (fs.existsSync(indexFile)) return res.sendFile(indexFile)
  res.status(503).send('前端资源尚未构建，请先执行 npm run build')
})

app.use((err, req, res, next) => {
  if (err?.type === 'entity.too.large') return fail(res, '上传内容过大', 413)
  console.error('[server]', err)
  fail(res, err?.message || '服务器内部错误', 500)
})

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Qingzhou inventory server listening on http://0.0.0.0:${PORT}`)
  const tess = spawnSync('tesseract', ['--version'], { encoding: 'utf8' })
  if (tess.status === 0) {
    const version = (tess.stdout || '').split('\n')[0]
    console.log(`[ocr] ${version} ready`)
  } else {
    console.warn('[ocr] 未检测到 tesseract，拍照识别将不可用。请安装 tesseract-ocr tesseract-ocr-chi-sim tesseract-ocr-eng')
  }
  startStorageTasks()
  const vision = visionInfo()
  if (vision.configured) {
    console.log(`[vision] AI 识图已启用（provider=${vision.provider}, model=${vision.model}）`)
  } else {
    console.log('[vision] 未配置视觉模型，使用 OCR 文字识别')
  }
  const voiceAi = voiceAiInfo()
  if (voiceAi.configured) {
    console.log(`[voice-ai] 语音语义解析已启用（model=${voiceAi.model}）`)
  } else {
    console.log('[voice-ai] 未配置语音语义解析模型，使用本地解析')
  }
  const giftAi = giftAiInfo()
  console.log(
    giftAi.configured
      ? `[gift-ai] AI 选品已启用（model=${giftAi.model}）`
      : '[gift-ai] 未配置 AI 选品模型，使用本地匹配'
  )
  if (feishuConfigured()) {
    console.log(`[feishu] 数据变动通知已启用（账号：${process.env.FEISHU_NOTIFY_ACCOUNT || 'openlabadmin'}）`)
  } else {
    console.log('[feishu] 未配置通知 Webhook')
  }
})
