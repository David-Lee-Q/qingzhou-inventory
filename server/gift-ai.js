function readNumber(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function readProvider() {
  if (String(process.env.GIFT_AI_DISABLED || '') === '1') return null
  const providers = [
    {
      base: process.env.GIFT_AI_BASE_URL,
      key: process.env.GIFT_AI_API_KEY,
      model: process.env.GIFT_AI_MODEL
    },
    {
      base: process.env.VOICE_AI_BASE_URL,
      key: process.env.VOICE_AI_API_KEY,
      model: process.env.VOICE_AI_MODEL
    },
    {
      base: process.env.MCAI_LLM_BASE_URL,
      key: process.env.MCAI_LLM_API_KEY,
      model: process.env.MCAI_LLM_MODEL
    },
    {
      base: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
      key: process.env.OPENAI_API_KEY,
      model: process.env.GIFT_AI_MODEL || process.env.OPENAI_MODEL
    }
  ]
  for (const provider of providers) {
    const base = String(provider.base || '').trim().replace(/\/+$/, '')
    const key = String(provider.key || '').trim()
    const model = String(provider.model || '').trim()
    if (!base || !key || !model) continue
    return {
      endpoint: base.endsWith('/chat/completions') ? base : `${base}/chat/completions`,
      key,
      model,
      timeoutMs: readNumber(process.env.GIFT_AI_TIMEOUT_MS, 18_000),
      maxTokens: readNumber(process.env.GIFT_AI_MAX_TOKENS, 1600)
    }
  }
  return null
}

export function giftAiInfo() {
  const provider = readProvider()
  return provider ? { configured: true, model: provider.model } : { configured: false }
}

function parseJson(content) {
  const text = Array.isArray(content)
    ? content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('')
    : String(content || '')
  const cleaned = text.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    return null
  }
}

function priceOf(product) {
  const sale = Number(product.sale_price)
  if (Number.isFinite(sale) && sale > 0) return sale
  const purchase = Number(product.purchase_price)
  return Number.isFinite(purchase) && purchase > 0 ? purchase : 0
}

function round2(value) {
  return Math.round(Number(value || 0) * 100) / 100
}

function coverOf(product) {
  let list = []
  if (Array.isArray(product?.images)) list = product.images
  else {
    const text = String(product?.images || '').trim()
    if (text.startsWith('[')) {
      try {
        list = JSON.parse(text)
      } catch {
        list = []
      }
    }
  }
  const first = Array.isArray(list) ? list.find((item) => String(item || '').trim()) : ''
  return String(first || product?.image || '').trim()
}

const TIER_RATIOS = [
  { award: '一等奖', ratio: 0.4 },
  { award: '二等奖', ratio: 0.25 },
  { award: '三等奖', ratio: 0.2 },
  { award: '参与奖', ratio: 0.15 }
]

function buildTier(award, target, candidates, used) {
  const items = []
  let remaining = target
  for (const product of candidates) {
    if (items.length >= 3) break
    if (used.has(product.id)) continue
    const price = priceOf(product)
    const stock = Math.floor(Number(product.stock) || 0)
    if (price <= 0 || stock <= 0) continue
    const maxQty = Math.floor(remaining / price)
    const qty = Math.min(Math.max(maxQty, 1), stock)
    const subtotal = round2(price * qty)
    if (subtotal > remaining + 0.005) continue
    used.add(product.id)
    remaining = round2(remaining - subtotal)
    items.push({
      product_id: product.id,
      name: product.name,
      category: product.category || '',
      unit: product.unit || '件',
      image: coverOf(product),
      qty,
      unit_price: round2(price),
      subtotal
    })
  }
  if (!items.length) return null
  const amount = round2(items.reduce((sum, item) => sum + item.subtotal, 0))
  if (amount <= 0 || amount > target * 1.2 + 0.005) return null
  return { award, amount, quantity: items.reduce((sum, item) => sum + item.qty, 0), items }
}

function buildLocalPlan(need, budget, products, scored) {
  const tiers = []
  const used = new Set()
  for (let i = 0; i < TIER_RATIOS.length; i += 1) {
    const level = TIER_RATIOS[i]
    const target = round2(budget * level.ratio)
    const ordered = i === 0 ? [...scored].sort((a, b) => priceOf(b) - priceOf(a)) : scored
    const tier = buildTier(level.award, target, ordered, used)
    if (tier) tiers.push(tier)
  }
  if (!tiers.length) return null
  let chosen = tiers
  let total = round2(tiers.reduce((sum, tier) => sum + tier.amount, 0))
  if (total < budget * 0.8 || total > budget * 1.2) {
    chosen = null
    for (let cut = tiers.length - 1; cut >= 1; cut -= 1) {
      const subset = tiers.slice(0, cut)
      const sum = round2(subset.reduce((acc, tier) => acc + tier.amount, 0))
      if (sum >= budget * 0.8 && sum <= budget * 1.2) {
        chosen = subset
        total = sum
        break
      }
    }
    if (!chosen) return null
  }
  const finalTiers = chosen
  const quantity = finalTiers.reduce((sum, tier) => sum + tier.quantity, 0)
  const title = finalTiers.length >= 3 ? '四档奖项方案' : '精简奖项方案'
  return {
    title,
    reason: `按预算划分 ${finalTiers.length} 个奖项等级，金额合计贴近预算，礼品覆盖高中低档位`,
    total,
    quantity,
    budget,
    tiers: finalTiers
  }
}

const STANDARD_AWARDS = ['特等奖', '一等奖', '二等奖', '三等奖', '四等奖', '参与奖', '纪念奖', '幸运奖']

function normalizeAward(value, index) {
  const text = String(value || '').trim().slice(0, 16)
  const matched = STANDARD_AWARDS.find((level) => text.startsWith(level))
  return matched || text || `奖项${index}`
}

function normalizePlans(rawPlans, products, budget) {
  const byId = new Map(products.map((product) => [Number(product.id), product]))
  const plans = []
  for (const raw of Array.isArray(rawPlans) ? rawPlans : []) {
    const tiers = []
    const used = new Set()
    for (const rawTier of Array.isArray(raw?.tiers) ? raw.tiers : []) {
      const items = []
      for (const rawItem of Array.isArray(rawTier?.items) ? rawTier.items : []) {
        const product = byId.get(Number(rawItem?.product_id))
        if (!product || used.has(product.id)) continue
        const price = priceOf(product)
        const stock = Math.floor(Number(product.stock) || 0)
        const qty = Math.floor(Number(rawItem?.qty))
        if (!Number.isFinite(qty) || qty <= 0 || price <= 0 || stock <= 0) continue
        const maxQty = Math.min(qty, stock)
        if (maxQty <= 0) continue
        used.add(product.id)
        items.push({
          product_id: product.id,
          name: product.name,
          category: product.category || '',
          unit: product.unit || '件',
          image: coverOf(product),
          qty: maxQty,
          unit_price: round2(price),
          subtotal: round2(price * maxQty)
        })
        if (items.length >= 5) break
      }
      if (!items.length) continue
      const amount = round2(items.reduce((sum, item) => sum + item.subtotal, 0))
      tiers.push({
        award: normalizeAward(rawTier?.award || rawTier?.level, tiers.length + 1),
        amount,
        quantity: items.reduce((sum, item) => sum + item.qty, 0),
        items
      })
      if (tiers.length >= 4) break
    }
    if (!tiers.length) continue
    const total = round2(tiers.reduce((sum, tier) => sum + tier.amount, 0))
    if (total < budget * 0.8 || total > budget * 1.2) continue
    const title = String(raw?.title || raw?.name || '').trim().slice(0, 20) || `礼品方案 ${plans.length + 1}`
    const reason = String(raw?.reason || raw?.summary || '').trim().slice(0, 80) || '基于活动需求与预算组合推荐'
    plans.push({
      title,
      reason,
      total,
      quantity: tiers.reduce((sum, tier) => sum + tier.quantity, 0),
      budget,
      tiers
    })
    if (plans.length >= 2) break
  }
  return plans
}

function needTokens(need) {
  const text = String(need || '')
  const tokens = new Set()
  for (const word of text.split(/[\s,，、;；/|]+/)) {
    const cleaned = word.replace(/[的了和与及给送为做办活动礼品预算每人份价位左右以内]/g, '')
    if (cleaned.length >= 2) tokens.add(cleaned)
  }
  for (const keyword of ['员工', '客户', '年会', '周年', '节日', '中秋', '端午', '春节', '开学', '会议', '答谢', '开业', '促销', '清凉', '茶水', '零食', '饮品', '数码', '办公', '礼品', '礼盒', '健康', '饮品']) {
    if (text.includes(keyword)) tokens.add(keyword)
  }
  return Array.from(tokens)
}

function scoreProduct(product, tokens) {
  const haystack = `${product.name || ''} ${product.category || ''} ${product.sku || ''}`
  let score = 0
  for (const token of tokens) {
    if (haystack.includes(token)) score += 10
    else {
      for (const ch of new Set(token)) {
        if (ch.trim() && haystack.includes(ch)) score += 1
      }
    }
  }
  const stock = Number(product.stock) || 0
  if (stock > 0) score += Math.min(3, Math.log2(stock + 1))
  return score
}

function localPlans(need, budget, products) {
  const tokens = needTokens(need)
  const available = products.filter((product) => priceOf(product) > 0)
  if (!available.length) return []
  const scored = available.map((product) => ({ product, score: scoreProduct(product, tokens) }))
  const matched = scored.filter((item) => item.score >= 10).map((item) => item.product)
  const pool = matched.length >= 4 ? matched : scored.map((item) => item.product)
  const plan = buildLocalPlan(need, budget, pool, pool)
  return plan ? [plan] : []
}

async function requestAi(provider, body) {
  const response = await fetch(provider.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${provider.key}`
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(provider.timeoutMs)
  })
  if (!response.ok) {
    const error = new Error(`gift_ai_http_${response.status}`)
    error.status = response.status
    throw error
  }
  return response.json()
}

export async function planGift({ need, budget, products }) {
  const provider = readProvider()
  if (provider) {
    try {
      const catalog = products
        .slice(0, 80)
        .map(
          (product) =>
            `${product.id}|${product.name}|${product.category || '未分类'}|${product.unit || '件'}|${priceOf(product)}|${Math.floor(Number(product.stock) || 0)}`
        )
        .join('\n')
      const prompt = `你是门店礼品方案搭配助手。根据活动需求和预算，设计 2 个带奖项等级的礼品采购方案。
活动需求：${need}
总预算：${budget} 元（方案总金额必须控制在预算的 80%~120% 之间）

可选商品（id|名称|分类|单位|单价|库存）：
${catalog}

只输出 JSON：
{"plans":[{"title":"方案名","reason":"推荐理由（≤40字）","tiers":[{"award":"一等奖","items":[{"product_id":1,"qty":2}]}]}]}

要求：
1. 每个方案设置 2~4 个奖项等级（如一/二/三等奖、参与奖），奖项名称与活动场景匹配。
2. product_id 必须来自上面的商品列表，禁止编造；每个奖项 1~3 个商品。
3. qty 为正整数且不超过库存；库存为 0 的商品忽略。
4. 每个方案所有奖项金额合计不得超过总预算，并尽量接近预算（不低于 80%）；同一商品在同一方案的不同奖项中不得重复出现。
5. 高档奖项选价值感强的商品，低档奖项选单价低、数量多的商品；理由说明匹配度。`
      const models = [provider.model]
      for (const name of String(process.env.GIFT_AI_FALLBACK_MODELS || 'cosmo-mind-vl-think').split(',')) {
        const trimmed = name.trim()
        if (trimmed && !models.includes(trimmed)) models.push(trimmed)
      }
      let payload = null
      let usedModel = provider.model
      let lastStatus = ''
      for (const model of models) {
        const baseBody = {
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.2,
          max_tokens: provider.maxTokens,
          response_format: { type: 'json_object' }
        }
        for (const body of [
          { ...baseBody, chat_template_kwargs: { enable_thinking: false } },
          baseBody
        ]) {
          try {
            payload = await requestAi(provider, body)
            usedModel = model
            break
          } catch (error) {
            lastStatus = error?.status || error?.name || 'Error'
            if (error?.status === 400 || error?.status === 422) continue
            if (error?.status !== 403 && error?.status !== 404) {
              payload = null
              model = ''
              break
            }
          }
        }
        if (payload) break
      }
      if (!payload) throw new Error(`gift_ai_failed_${lastStatus}`)
      const message = payload?.choices?.[0]?.message || {}
      const raw = parseJson(message.content) || parseJson(message.reasoning_content)
      const plans = normalizePlans(raw?.plans, products, budget)
      if (plans.length) {
        return { source: 'ai', model: payload.model || usedModel, plans }
      }
      console.warn('[gift-ai] 模型返回无法解析或超出预算范围，使用本地匹配')
    } catch (error) {
      console.error('[gift-ai] 模型匹配失败，使用本地匹配：', error?.message || error?.status || error?.name || 'Error')
    }
  }
  const plans = localPlans(need, budget, products)
  return { source: 'local', model: '', plans }
}
