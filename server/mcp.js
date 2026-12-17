import crypto from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
import { db, verifyPassword } from './db.js'

const PROTOCOL_VERSION = '2025-03-26'
const SERVER_NAME = 'qingzhou-inventory'
const SERVER_VERSION = '1.8.0'
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100
const authContext = new AsyncLocalStorage()

export const TOOLS = [
  {
    name: 'list_products',
    description: '查询当前工作区的商品列表，支持关键词、分类和低库存筛选。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '名称、编码、条码、SN、型号或参数关键词' },
        category: { type: 'string', description: '商品分类' },
        lowStock: { type: 'boolean', description: '仅返回库存低于或等于安全库存的商品' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: '返回数量，默认 20' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'get_product',
    description: '按商品 ID 或商品编码查询商品完整信息。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'integer', description: '商品 ID' },
        sku: { type: 'string', description: '商品编码' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'inventory_summary',
    description: '查询当前工作区的库存汇总，包括商品数、库存数量、库存成本、零售货值和低库存数量。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'list_categories',
    description: '查询商品分类及其商品数、库存数量和库存成本。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'list_records',
    description: '查询库存台账，支持按入库、出库、盘点类型和日期范围筛选。',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['in', 'out', 'adjust'], description: '单据类型' },
        from: { type: 'string', description: '开始日期 YYYY-MM-DD' },
        to: { type: 'string', description: '结束日期 YYYY-MM-DD' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: '返回数量，默认 20' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'sales_summary',
    description: '查询指定日期范围的出入库金额、数量与热销商品排行。',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: '开始日期 YYYY-MM-DD，默认近 30 天' },
        to: { type: 'string', description: '结束日期 YYYY-MM-DD，默认今天' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'list_gift_plans',
    description: '查询选品中心收藏的礼品方案，支持标题关键词与来源筛选，返回奖项明细、总成本与总数量。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '方案标题或活动需求关键词' },
        source: { type: 'string', enum: ['ai', 'manual'], description: '方案来源：ai 为 AI 选品收藏，manual 为自主搭配' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: '返回数量，默认 20' }
      },
      additionalProperties: false
    }
  }
]

function clampLimit(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return DEFAULT_LIMIT
  return Math.min(MAX_LIMIT, Math.max(1, Math.round(n)))
}

function bjDayKey(offset = 0) {
  return new Date(Date.now() + 8 * 3600000 - offset * 86400000).toISOString().slice(0, 10)
}

function dateRange(from, to) {
  const endKey = /^\d{4}-\d{2}-\d{2}$/.test(String(to || '')) ? String(to) : bjDayKey(0)
  const startKey = /^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) ? String(from) : bjDayKey(29)
  return {
    from: startKey,
    to: endKey,
    start: new Date(`${startKey}T00:00:00+08:00`).toISOString(),
    end: new Date(`${endKey}T23:59:59.999+08:00`).toISOString()
  }
}

function ownerForMcp() {
  const ctx = authContext.getStore()
  if (ctx?.ownerId) return { ownerId: Number(ctx.ownerId), username: ctx.username }
  const username = String(process.env.MCP_OWNER_USERNAME || 'demo').trim()
  let user = db.prepare('SELECT id, owner_id, username FROM users WHERE username = ? AND active = 1').get(username)
  if (!user) user = db.prepare('SELECT id, owner_id, username FROM users WHERE active = 1 ORDER BY id LIMIT 1').get()
  if (!user) throw new Error('没有可用的账号工作区')
  return { ownerId: Number(user.owner_id || user.id), username: user.username }
}

function parseImages(row) {
  try {
    const parsed = JSON.parse(row.images || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return row.image ? [row.image] : []
  }
}

function productView(row) {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    unit: row.unit,
    spec: row.spec,
    model: row.model,
    params: row.params,
    description: row.description,
    barcode: row.barcode,
    sn: row.sn,
    stock: row.stock,
    min_stock: row.min_stock,
    low_stock: row.stock <= row.min_stock,
    purchase_price: row.purchase_price,
    sale_price: row.sale_price,
    stock_value: +(row.stock * row.purchase_price).toFixed(2),
    retail_value: +(row.stock * row.sale_price).toFixed(2),
    image: row.image,
    images: parseImages(row),
    active: row.active,
    updated_at: row.updated_at
  }
}

function listProducts(args = {}) {
  const ownerId = ownerForMcp().ownerId
  const limit = clampLimit(args.limit)
  const where = ['owner_id = ?', 'active = 1']
  const params = [ownerId]
  const query = String(args.query || '').trim()
  const category = String(args.category || '').trim()
  if (query) {
    where.push('(name LIKE ? OR sku LIKE ? OR barcode LIKE ? OR sn LIKE ? OR category LIKE ? OR model LIKE ? OR params LIKE ? OR description LIKE ?)')
    const like = `%${query}%`
    params.push(like, like, like, like, like, like, like, like)
  }
  if (category) {
    where.push('category = ?')
    params.push(category)
  }
  if (args.lowStock === true) where.push('stock <= min_stock')
  const rows = db
    .prepare(`SELECT * FROM products WHERE ${where.join(' AND ')} ORDER BY updated_at DESC, id DESC LIMIT ?`)
    .all(...params, limit)
  return rows.map(productView)
}

function getProduct(args = {}) {
  const ownerId = ownerForMcp().ownerId
  const id = Number(args.id)
  const sku = String(args.sku || '').trim()
  let row = null
  if (Number.isFinite(id) && id > 0) row = db.prepare('SELECT * FROM products WHERE owner_id = ? AND id = ?').get(ownerId, id)
  else if (sku) row = db.prepare('SELECT * FROM products WHERE owner_id = ? AND sku = ?').get(ownerId, sku)
  if (!row) throw new Error('商品不存在')
  return productView(row)
}

function inventorySummary() {
  const ownerId = ownerForMcp().ownerId
  const row = db
    .prepare(`SELECT COUNT(*) AS product_count,
      COALESCE(SUM(stock), 0) AS stock_qty,
      COALESCE(SUM(stock * purchase_price), 0) AS stock_value,
      COALESCE(SUM(stock * sale_price), 0) AS retail_value,
      COALESCE(SUM(CASE WHEN stock <= min_stock THEN 1 ELSE 0 END), 0) AS low_stock_count
      FROM products WHERE owner_id = ? AND active = 1`)
    .get(ownerId)
  return {
    product_count: Number(row.product_count),
    stock_qty: +Number(row.stock_qty).toFixed(3),
    stock_value: +Number(row.stock_value).toFixed(2),
    retail_value: +Number(row.retail_value).toFixed(2),
    low_stock_count: Number(row.low_stock_count)
  }
}

function listCategories() {
  const ownerId = ownerForMcp().ownerId
  return db
    .prepare(`SELECT category, COUNT(*) AS product_count, COALESCE(SUM(stock), 0) AS stock_qty,
      COALESCE(SUM(stock * purchase_price), 0) AS stock_value
      FROM products WHERE owner_id = ? AND active = 1
      GROUP BY category ORDER BY product_count DESC, category ASC`)
    .all(ownerId)
    .map((row) => ({
      category: row.category,
      product_count: Number(row.product_count),
      stock_qty: +Number(row.stock_qty).toFixed(3),
      stock_value: +Number(row.stock_value).toFixed(2)
    }))
}

function listRecords(args = {}) {
  const ownerId = ownerForMcp().ownerId
  const limit = clampLimit(args.limit)
  const range = dateRange(args.from, args.to)
  const where = ['owner_id = ?', 'created_at >= ?', 'created_at <= ?']
  const params = [ownerId, range.start, range.end]
  if (['in', 'out', 'adjust'].includes(String(args.type || ''))) {
    where.push('type = ?')
    params.push(String(args.type))
  }
  const rows = db
    .prepare(`SELECT id, no, type, product_id, product_name, sku, unit, qty, unit_price, amount,
      before_stock, after_stock, partner, note, photo, operator, created_at
      FROM records WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT ?`)
    .all(...params, limit)
  return { range: { from: range.from, to: range.to }, records: rows }
}

function salesSummary(args = {}) {
  const ownerId = ownerForMcp().ownerId
  const range = dateRange(args.from, args.to)
  const totals = db
    .prepare(`SELECT type, COUNT(*) AS count, COALESCE(SUM(qty), 0) AS qty, COALESCE(SUM(amount), 0) AS amount
      FROM records WHERE owner_id = ? AND created_at >= ? AND created_at <= ? AND type IN ('in','out')
      GROUP BY type`)
    .all(ownerId, range.start, range.end)
  const byType = { in: { count: 0, qty: 0, amount: 0 }, out: { count: 0, qty: 0, amount: 0 } }
  for (const row of totals) {
    byType[row.type] = {
      count: Number(row.count),
      qty: +Number(row.qty).toFixed(3),
      amount: +Number(row.amount).toFixed(2)
    }
  }
  const topProducts = db
    .prepare(`SELECT product_id, product_name, sku, COALESCE(SUM(qty), 0) AS qty, COALESCE(SUM(amount), 0) AS amount
      FROM records WHERE owner_id = ? AND created_at >= ? AND created_at <= ? AND type = 'out'
      GROUP BY product_id ORDER BY amount DESC, qty DESC LIMIT 10`)
    .all(ownerId, range.start, range.end)
    .map((row) => ({
      product_id: row.product_id,
      product_name: row.product_name,
      sku: row.sku,
      qty: +Number(row.qty).toFixed(3),
      amount: +Number(row.amount).toFixed(2)
    }))
  return { range: { from: range.from, to: range.to }, byType, topProducts }
}

function listGiftPlans(args) {
  const { ownerId } = ownerForMcp()
  const limit = clampLimit(args?.limit)
  const query = String(args?.query || '').trim()
  const source = String(args?.source || '').trim()
  if (source && source !== 'ai' && source !== 'manual') throw new Error('source 仅支持 ai 或 manual')
  const rows = db
    .prepare('SELECT * FROM gift_plans WHERE owner_id = ? ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(ownerId, Math.min(limit * 5, 500))
  const items = []
  for (const row of rows) {
    const title = String(row.title || '')
    const need = String(row.need || '')
    if (query && !title.includes(query) && !need.includes(query)) continue
    const src = String(row.source || '')
    if (source && src !== source) continue
    let tiers = []
    try {
      tiers = JSON.parse(row.tiers || '[]')
    } catch {
      tiers = []
    }
    items.push({
      id: row.id,
      title,
      reason: String(row.reason || ''),
      need,
      budget: +Number(row.budget || 0).toFixed(2),
      total: +Number(row.total || 0).toFixed(2),
      quantity: Number(row.quantity || 0),
      source: src,
      tiers: tiers.map((tier) => ({
        award: String(tier?.award || ''),
        amount: +Number(tier?.amount || 0).toFixed(2),
        quantity: Number(tier?.quantity || 0),
        items: (Array.isArray(tier?.items) ? tier.items : []).map((item) => ({
          name: String(item?.name || ''),
          qty: Number(item?.qty || 0),
          unit_price: +Number(item?.unit_price || 0).toFixed(2),
          subtotal: +Number(item?.subtotal || 0).toFixed(2)
        }))
      })),
      created_at: row.created_at,
      updated_at: row.updated_at
    })
    if (items.length >= limit) break
  }
  return { count: items.length, items }
}

function executeTool(name, args) {
  switch (name) {
    case 'list_products':
      return listProducts(args)
    case 'get_product':
      return getProduct(args)
    case 'inventory_summary':
      return inventorySummary()
    case 'list_categories':
      return listCategories()
    case 'list_records':
      return listRecords(args)
    case 'sales_summary':
      return salesSummary(args)
    case 'list_gift_plans':
      return listGiftPlans(args)
    default:
      throw new Error(`未知工具：${name}`)
  }
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''))
  const right = Buffer.from(String(b || ''))
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}

function readApiKey(req) {
  const header = String(req.get('x-api-key') || '').trim()
  const bearer = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  return header || bearer
}

function b64url(input) {
  return Buffer.from(input).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function tokenSecret() {
  return String(process.env.MCP_TOKEN_SECRET || process.env.MCP_API_KEY || '').trim()
}

function verifyQueryToken(token) {
  const secret = tokenSecret()
  if (!secret || !token.startsWith('qzt_')) return null
  const body = token.slice(4)
  const idx = body.lastIndexOf('.')
  if (idx <= 0) return null
  const payloadPart = body.slice(0, idx)
  const sig = body.slice(idx + 1)
  const expected = crypto.createHmac('sha256', secret).update(payloadPart).digest('base64')
    .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  if (!safeEqual(sig, expected)) return null
  try {
    const payload = JSON.parse(Buffer.from(payloadPart.replaceAll('-', '+').replaceAll('_', '/'), 'base64').toString('utf8'))
    if (!payload?.u) return null
    if (payload.exp && Number(payload.exp) < Date.now()) return null
    return { username: String(payload.u) }
  } catch {
    return null
  }
}

function workspaceHasData(ownerId) {
  const row = db
    .prepare(`SELECT
      (SELECT COUNT(*) FROM products WHERE owner_id = ? AND active = 1) AS products,
      (SELECT COUNT(*) FROM records WHERE owner_id = ?) AS records`)
    .get(ownerId, ownerId)
  return Number(row?.products || 0) > 0 || Number(row?.records || 0) > 0
}

function lookupStoredKey(raw) {
  if (!raw || !raw.startsWith('qzm_')) return null
  const hash = crypto.createHash('sha256').update(raw).digest('hex')
  const row = db
    .prepare('SELECT id, owner_id, user_id, name FROM mcp_keys WHERE key_hash = ? AND active = 1')
    .get(hash)
  if (!row) return null
  try {
    db.prepare('UPDATE mcp_keys SET last_used_at = ? WHERE id = ?').run(new Date().toISOString(), row.id)
  } catch {
    /* ignore */
  }
  return { ownerId: Number(row.owner_id), userId: Number(row.user_id), keyId: Number(row.id), keyName: String(row.name || '') }
}

function readBasic(req) {
  const header = String(req.get('authorization') || '')
  const match = /^Basic\s+(.+)$/i.exec(header)
  if (!match) return null
  try {
    const decoded = Buffer.from(match[1], 'base64').toString('utf8')
    const idx = decoded.indexOf(':')
    if (idx < 0) return null
    return { username: decoded.slice(0, idx), password: decoded.slice(idx + 1) }
  } catch {
    return null
  }
}

function resolveAuth(req) {
  const queryUsername = String(req.query.username || req.query.user || '').trim()
  const queryPassword = String(req.query.password || req.query.pass || '')
  if (queryUsername && queryPassword) {
    const user = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(queryUsername)
    if (!user || !verifyPassword(queryPassword, user.password)) return null
    const ownerId = Number(user.owner_id || user.id)
    if (!workspaceHasData(ownerId)) return { error: 'empty', username: user.username, ownerId }
    return { ownerId, username: user.username, mode: 'query-password' }
  }
  const queryApiKey = String(req.query.api_key || req.query.key || '').trim()
  if (queryApiKey) {
    const stored = lookupStoredKey(queryApiKey)
    if (stored) {
      if (!workspaceHasData(stored.ownerId)) return { error: 'empty', ownerId: stored.ownerId }
      return { ownerId: stored.ownerId, username: '', mode: 'stored-api-key', keyId: stored.keyId, keyName: stored.keyName }
    }
  }
  const queryToken = String(req.query.token || req.query.mcp_token || '').trim()
  if (queryToken) {
    const expected = String(process.env.MCP_API_KEY || '').trim()
    if (expected && safeEqual(queryToken, expected)) {
      const username = String(process.env.MCP_OWNER_USERNAME || 'demo').trim()
      const user = db.prepare('SELECT id, owner_id, username FROM users WHERE username = ? AND active = 1').get(username)
      if (user) return { ownerId: Number(user.owner_id || user.id), username: user.username, mode: 'query-api-key' }
    }
    const tokenPayload = verifyQueryToken(queryToken)
    if (tokenPayload) {
      const user = db.prepare('SELECT id, owner_id, username FROM users WHERE username = ? AND active = 1').get(tokenPayload.username)
      if (user) {
        const ownerId = Number(user.owner_id || user.id)
        if (!workspaceHasData(ownerId)) return { error: 'empty', username: user.username, ownerId }
        return { ownerId, username: user.username, mode: 'query-token' }
      }
    }
  }
  const expected = String(process.env.MCP_API_KEY || '').trim()
  const provided = readApiKey(req)
  if (expected && provided && safeEqual(provided, expected)) {
    const username = String(process.env.MCP_OWNER_USERNAME || 'demo').trim()
    const user = db.prepare('SELECT id, owner_id, username FROM users WHERE username = ? AND active = 1').get(username)
    if (user) return { ownerId: Number(user.owner_id || user.id), username: user.username, mode: 'api-key' }
  }
  const stored = lookupStoredKey(provided)
  if (stored) {
    if (!workspaceHasData(stored.ownerId)) return { error: 'empty', ownerId: stored.ownerId }
    return { ownerId: stored.ownerId, username: '', mode: 'stored-api-key' }
  }
  const basic = readBasic(req)
  const username = String(req.get('x-mcp-username') || basic?.username || '').trim()
  const password = String(req.get('x-mcp-password') || basic?.password || '')
  if (!username || !password) return null
  const user = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(username)
  if (!user || !verifyPassword(password, user.password)) return null
  const ownerId = Number(user.owner_id || user.id)
  if (!workspaceHasData(ownerId)) return { error: 'empty', username: user.username, ownerId }
  return { ownerId, username: user.username, mode: 'password' }
}

function result(id, payload) {
  return { jsonrpc: '2.0', id, result: payload }
}

function error(id, code, message, data) {
  const err = { code, message }
  if (data != null) err.data = data
  return { jsonrpc: '2.0', id, error: err }
}

function toolResult(id, data) {
  return result(id, {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
    isError: false
  })
}

function toolError(id, message) {
  return result(id, {
    content: [{ type: 'text', text: message }],
    isError: true
  })
}

function logMcpCall(auth, tool, status, errorMessage) {
  try {
    db
      .prepare(
        'INSERT INTO mcp_call_logs (owner_id, key_id, key_name, auth_mode, tool, status, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        Number(auth.ownerId || 0),
        auth.keyId ? Number(auth.keyId) : null,
        String(auth.keyName || auth.username || ''),
        String(auth.mode || ''),
        String(tool || '').slice(0, 64),
        status === 'ok' ? 'ok' : 'error',
        String(errorMessage || '').slice(0, 300),
        new Date().toISOString()
      )
  } catch {
    /* 调用记录失败不影响主流程 */
  }
}

function handleMessage(message) {
  const id = message?.id ?? null
  const method = String(message?.method || '')
  const params = message?.params || {}
  if (!message || message.jsonrpc !== '2.0' || !method) {
    return error(id, -32600, 'Invalid Request')
  }
  if (method === 'initialize') {
    return result(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      instructions: '查询当前配置工作区的商品、库存、台账和经营数据。所有工具均为只读。'
    })
  }
  if (method === 'notifications/initialized' || method === 'initialized') return null
  if (method === 'ping') return result(id, {})
  if (method === 'tools/list') return result(id, { tools: TOOLS })
  if (method === 'tools/call') {
    const name = String(params.name || '')
    const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {}
    try {
      return toolResult(id, executeTool(name, args))
    } catch (err) {
      return toolError(id, err.message || '工具执行失败')
    }
  }
  return error(id, -32601, `Method not found: ${method}`)
}

export function registerMcp(app) {
  app.options('/mcp', (req, res) => {
    res.set('Allow', 'POST, OPTIONS')
    res.set('Access-Control-Allow-Origin', '*')
    res.set('Access-Control-Allow-Headers', 'Content-Type, X-Api-Key, Authorization')
    res.status(204).end()
  })

  app.get('/mcp', (req, res) => {
    res.status(405).json(error(null, -32000, 'MCP endpoint accepts POST requests'))
  })

  app.post('/mcp', (req, res) => {
    const auth = resolveAuth(req)
    if (!auth) {
      return res.status(401).json(error(null, -32001, 'Unauthorized'))
    }
    if (auth.error === 'empty') {
      return res.status(403).json(error(null, -32002, '工作区暂无数据，无法完成连接验证'))
    }
    const body = req.body
    try {
      authContext.run(auth, () => {
        if (Array.isArray(body)) {
          const responses = body.map((message) => {
            const response = handleMessage(message)
            if (String(message?.method || '') === 'tools/call') {
              const okFlag = !response?.error && !response?.result?.isError
              logMcpCall(auth, String(message?.params?.name || ''), okFlag ? 'ok' : 'error', okFlag ? '' : response?.error?.message || response?.result?.content?.[0]?.text || '')
            }
            return response
          }).filter(Boolean)
          if (!responses.length) return res.status(202).end()
          return res.json(responses)
        }
        const response = handleMessage(body)
        if (!response) return res.status(202).end()
        if (String(body?.method || '') === 'tools/call') {
          const okFlag = !response.error && !response.result?.isError
          logMcpCall(auth, String(body?.params?.name || ''), okFlag ? 'ok' : 'error', okFlag ? '' : response.error?.message || response.result?.content?.[0]?.text || '')
        }
        res.json(response)
      })
    } catch (err) {
      res.status(500).json(error(body?.id ?? null, -32603, err.message || 'Internal error'))
    }
  })
}
