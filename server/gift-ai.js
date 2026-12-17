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
      timeoutMs: readNumber(process.env.GIFT_AI_TIMEOUT_MS, 25_000),
      maxTokens: readNumber(process.env.GIFT_AI_MAX_TOKENS, 2000)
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

function normalizePlans(rawPlans, products, budget) {
  const byId = new Map(products.map((product) => [Number(product.id), product]))
  const plans = []
  for (const raw of Array.isArray(rawPlans) ? rawPlans : []) {
    const items = []
    const used = new Set()
    for (const rawItem of Array.isArray(raw?.items) ? raw.items : []) {
      const product = byId.get(Number(rawItem?.product_id))
      if (!product || used.has(product.id)) continue
      const price = priceOf(product)
      const qty = Math.floor(Number(rawItem?.qty))
      if (!Number.isFinite(qty) || qty <= 0 || price <= 0) continue
      const stock = Math.floor(Number(product.stock) || 0)
      if (stock <= 0) continue
      const maxQty = Math.min(qty, stock)
      if (maxQty <= 0) continue
      used.add(product.id)
      items.push({
        product_id: product.id,
        name: product.name,
        category: product.category || '',
        unit: product.unit || '件',
        qty: maxQty,
        unit_price: round2(price),
        subtotal: round2(price * maxQty)
      })
      if (items.length >= 6) break
    }
    if (!items.length) continue
    const total = round2(items.reduce((sum, item) => sum + item.subtotal, 0))
    if (total > budget + 0.005) continue
    const reason = String(raw?.reason || raw?.summary || '').trim().slice(0, 80) || '基于活动需求与预算组合推荐'
    const title = String(raw?.title || raw?.name || '').trim().slice(0, 20) || `礼品方案 ${plans.length + 1}`
    plans.push({ title, reason, total, items })
    if (plans.length >= 3) break
  }
  return plans
}

function needTokens(need) {
  const text = String(need || '')
  const tokens = new Set()
  for (const word of text.split(/[\\s,，、;；/|]+/)) {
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

function buildPlan(title, reason, chosen, budget) {
  const items = []
  let remaining = budget
  for (const product of chosen) {
    const price = priceOf(product)
    if (price <= 0) continue
    const stock = Math.floor(Number(product.stock) || 0)
    if (stock <= 0) continue
    let maxQty = Math.floor(remaining / price)
    maxQty = Math.min(maxQty, stock)
    if (maxQty <= 0) continue
    const qty = Math.max(1, maxQty)
    const subtotal = round2(price * qty)
    if (subtotal > remaining + 0.005) continue
    remaining = round2(remaining - subtotal)
    items.push({
      product_id: product.id,
      name: product.name,
      category: product.category || '',
      unit: product.unit || '件',
      qty,
      unit_price: round2(price),
      subtotal
    })
    if (items.length >= 5) break
  }
  if (!items.length) return null
  const total = round2(items.reduce((sum, item) => sum + item.subtotal, 0))
  if (total <= 0 || total > budget + 0.005) return null
  return { title, reason, total, items }
}

function localPlans(need, budget, products) {
  const tokens = needTokens(need)
  const available = products.filter((product) => priceOf(product) > 0)
  if (!available.length) return []
  const scored = available
    .map((product) => ({ product, score: scoreProduct(product, tokens) }))
    .sort((a, b) => b.score - a.score || priceOf(a.product) - priceOf(b.product))
  const matched = scored.filter((item) => item.score >= 10).map((item) => item.product)
  const pool = matched.length ? matched : scored.map((item) => item.product)
  const plans = []
  const utilization = (plan) => Math.round((plan.total / budget) * 100)

  const combo = buildPlan('精选组合', '', pool.slice(0, 3), budget)
  if (combo) {
    combo.reason = `贴近「${need.slice(0, 18)}」需求，预算利用 ${utilization(combo)}%，优先选用库存充足商品`
    plans.push(combo)
  }

  const categories = new Set()
  const diverse = []
  for (const product of pool) {
    const key = product.category || product.name
    if (categories.has(key)) continue
    categories.add(key)
    diverse.push(product)
    if (diverse.length >= 3) break
  }
  const balanced = buildPlan('均衡搭配', '', diverse, budget)
  if (balanced && !plans.some((plan) => plan.items.map((item) => item.product_id).join(',') === balanced.items.map((item) => item.product_id).join(','))) {
    balanced.reason = `跨品类搭配，预算利用 ${utilization(balanced)}%，适合人手一份的统一发放`
    plans.push(balanced)
  }

  const cheap = [...pool].sort((a, b) => priceOf(a) - priceOf(b)).slice(0, 2)
  const practical = buildPlan('实惠多份', '', cheap, budget)
  if (practical && !plans.some((plan) => plan.items.map((item) => item.product_id).join(',') === practical.items.map((item) => item.product_id).join(','))) {
    practical.reason = `单价更低、份数更多，预算利用 ${utilization(practical)}%，适合人数较多的活动`
    plans.push(practical)
  }
  return plans.slice(0, 3)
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
            `${product.id} | ${product.name} | ${product.category || '未分类'} | ${product.unit || '件'} | 价格 ${priceOf(product)} | 库存 ${product.stock ?? 0}`
        )
        .join('\n')
      const prompt = `按活动需求和预算搭配 2-3 个礼品方案。
活动需求：${need}
总预算：${budget} 元
可选商品（id|名称|分类|单位|价格|库存）：
${catalog}

只输出 JSON：{"plans":[{"title":"方案名","reason":"推荐理由","items":[{"product_id":1,"qty":2}]}]}
要求：
1. product_id 必须来自上面的商品列表，禁止编造。
2. 每个方案至少 1 个商品、最多 5 个；qty 为正整数且不超过库存。
3. 每个方案总价（价格×数量之和）不得超过总预算，并尽量用满预算（不低于预算的 80%）。
4. 方案要有区分度，理由说明为什么匹配该活动需求与预算（不超过 40 字）。`
      const models = [provider.model]
      for (const name of String(process.env.GIFT_AI_FALLBACK_MODELS || 'cosmo-mind-vl-think').split(',')) {
        const trimmed = name.trim()
        if (trimmed && !models.includes(trimmed)) models.push(trimmed)
      }
      let payload = null
      let usedModel = provider.model
      let lastStatus = ''
      for (const model of models) {
        try {
          payload = await requestAi(provider, {
            model,
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.2,
            max_tokens: provider.maxTokens,
            response_format: { type: 'json_object' }
          })
          usedModel = model
          break
        } catch (error) {
          lastStatus = error?.status || error?.name || 'Error'
          if (error?.status !== 403 && error?.status !== 404) break
        }
      }
      if (!payload) throw new Error(`gift_ai_failed_${lastStatus}`)
      const message = payload?.choices?.[0]?.message || {}
      const raw = parseJson(message.content) || parseJson(message.reasoning_content)
      const plans = normalizePlans(raw?.plans, products, budget)
      if (plans.length) {
        return { source: 'ai', model: payload.model || usedModel, plans }
      }
      console.warn('[gift-ai] 模型返回无法解析或超出预算，使用本地匹配')
    } catch (error) {
      console.error('[gift-ai] 模型匹配失败，使用本地匹配：', error?.message || error?.status || error?.name || 'Error')
    }
  }
  const plans = localPlans(need, budget, products)
  return { source: 'local', model: '', plans }
}
