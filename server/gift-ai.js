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

const CN_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

function numFromToken(token) {
  if (/^\d+$/.test(token)) return Number(token)
  return CN_NUM[token] || null
}

export function parseConstraints(need) {
  const text = String(need || '')
  let tiers = null
  let quantity = null
  const tierMatch = text.match(/([0-9一二三四五六七八九十]+)\s*(个奖项|个等级|个档次|档)/)
  if (tierMatch) tiers = numFromToken(tierMatch[1])
  const qtyMatch = text.match(/(?<!人手)(?<!每人)([0-9一二三四五六七八九十百]+)\s*(人份|份|套)/)
  if (qtyMatch) quantity = numFromToken(qtyMatch[1])
  return { tiers, quantity }
}

const TIER_SPLIT = {
  2: [0.35, 0.65],
  3: [0.15, 0.35, 0.5],
  4: [0.1, 0.2, 0.3, 0.4],
  5: [0.1, 0.15, 0.2, 0.25, 0.3]
}

function allocateQuantity(total, count) {
  const ratios = TIER_SPLIT[count] || Array.from({ length: count }, () => 1 / count)
  const quota = ratios.map((ratio) => Math.max(1, Math.round(total * ratio)))
  let diff = total - quota.reduce((sum, value) => sum + value, 0)
  for (let i = 0; i < quota.length && diff !== 0; i += 1) {
    const next = quota[i] + (diff > 0 ? 1 : -1)
    if (next >= 1) {
      quota[i] = next
      diff += diff > 0 ? -1 : 1
    }
  }
  return quota
}

const TIER_RATIOS = [
  { award: '一等奖', ratio: 0.4 },
  { award: '二等奖', ratio: 0.25 },
  { award: '三等奖', ratio: 0.2 },
  { award: '参与奖', ratio: 0.15 }
]

const SPEND_SPLIT = {
  2: [0.5, 0.5],
  3: [0.4, 0.35, 0.25],
  4: [0.3, 0.25, 0.25, 0.2],
  5: [0.25, 0.22, 0.2, 0.18, 0.15]
}

const CN_TIER_TITLE = { 1: '单档', 2: '两档', 3: '三档', 4: '四档', 5: '五档' }

const AWARD_SEQUENCE = ['一等奖', '二等奖', '三等奖', '四等奖', '参与奖', '纪念奖', '幸运奖', '优秀奖']

function spendRatios(count) {
  if (SPEND_SPLIT[count]) return SPEND_SPLIT[count]
  const raw = Array.from({ length: count }, (_, i) => (count === 1 ? 1 : 1.4 - (i * 0.8) / (count - 1)))
  const sum = raw.reduce((acc, value) => acc + value, 0)
  return raw.map((value) => value / sum)
}

function buildConstrainedPlan(budget, constraints, scored, report = { reasons: [] }) {
  const tierCount = constraints.tiers || 4
  const quantity = constraints.quantity || 0
  if (!quantity) return null
  const quota = allocateQuantity(quantity, tierCount)
  const ratios = spendRatios(tierCount)
  const pools = []
  for (let i = 0; i < tierCount; i += 1) {
    const q = quota[i]
    const target = budget * ratios[i]
    const cand = scored
      .filter((item) => {
        const stock = Math.floor(Number(item.product.stock) || 0)
        return priceOf(item.product) > 0 && stock >= q
      })
      .sort((a, b) => {
        const diff = Math.abs(priceOf(a.product) * q - target) - Math.abs(priceOf(b.product) * q - target)
        if (diff !== 0) return diff
        return b.score - a.score
      })
      .slice(0, 8)
    if (!cand.length) {
      report.reasons.push(`${AWARD_SEQUENCE[i] || `奖项${i + 1}`}需要 ${q} 份，商品库中没有库存不少于该数量的商品`)
      return null
    }
    pools.push(cand)
  }
  const low = budget * 0.8
  const high = budget * 1.2
  let best = null
  let bestOutside = null
  const chosen = new Array(tierCount).fill(null)
  const usedIds = new Set()
  const dfs = (depth, sum) => {
    if (depth === tierCount) {
      if (sum >= low && sum <= high) {
        if (!best || Math.abs(sum - budget) < Math.abs(best.total - budget)) {
          best = { total: sum, pick: chosen.slice() }
        }
      } else {
        const distance = sum < low ? low - sum : sum - high
        if (!bestOutside || distance < bestOutside.distance) bestOutside = { distance, total: sum }
      }
      return
    }
    const q = quota[depth]
    for (const item of pools[depth]) {
      if (usedIds.has(item.product.id)) continue
      usedIds.add(item.product.id)
      chosen[depth] = item
      dfs(depth + 1, round2(sum + priceOf(item.product) * q))
      usedIds.delete(item.product.id)
      chosen[depth] = null
    }
  }
  dfs(0, 0)
  if (!best) {
    if (bestOutside) {
      report.reasons.push(`按 ${tierCount} 档、${quantity} 份组合，最接近的金额为 ${round2(bestOutside.total)} 元，仍不在 ${round2(low)}~${round2(high)} 元区间内`)
    } else {
      report.reasons.push('商品组合无法满足份数与档位的硬性约束')
    }
    return null
  }
  const tiers = best.pick.map((item, index) => {
    const product = item.product
    const price = priceOf(product)
    const q = quota[index]
    return {
      award: AWARD_SEQUENCE[index] || `奖项${index + 1}`,
      amount: round2(price * q),
      quantity: q,
      items: [
        {
          product_id: product.id,
          name: product.name,
          category: product.category || '',
          unit: product.unit || '件',
          image: coverOf(product),
          qty: q,
          unit_price: round2(price),
          subtotal: round2(price * q)
        }
      ]
    }
  })
  return {
    title: `${CN_TIER_TITLE[tierCount] || tierCount}奖项方案`,
    reason: `按 ${tierCount} 档奖项、共 ${quantity} 份分配预算，金额合计贴近预算`,
    total: round2(best.total),
    quantity,
    budget,
    tiers
  }
}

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
  const title = `${CN_TIER_TITLE[finalTiers.length] || finalTiers.length}奖项方案`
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

function normalizePlans(rawPlans, products, budget, constraints = {}, relaxed = false) {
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
    const hard = !relaxed && constraints && (constraints.tiers || constraints.quantity)
    if (hard) {
      if (constraints.tiers && tiers.length !== constraints.tiers) continue
      const qty = tiers.reduce((sum, tier) => sum + tier.quantity, 0)
      if (constraints.quantity && qty !== constraints.quantity) continue
    }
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

function localPlans(need, budget, products, constraints = {}, relaxed = false, hard = false, report = { reasons: [] }) {
  const tokens = needTokens(need)
  const available = products.filter((product) => priceOf(product) > 0)
  if (!available.length) return []
  const scored = available.map((product) => ({ product, score: scoreProduct(product, tokens) }))
  const matched = scored.filter((item) => item.score >= 10).map((item) => item.product)
  const pool = matched.length >= 4 ? matched : scored.map((item) => item.product)
  if (hard && constraints.quantity) {
    const plan = buildConstrainedPlan(budget, constraints, scored, report)
    return plan ? [plan] : []
  }
  const plan = buildLocalPlan(need, budget, pool, pool)
  if (!plan) return []
  if (hard && constraints.tiers && plan.tiers.length !== constraints.tiers) return []
  return [plan]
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

function buildConflict(constraints, budget, products) {
  const available = products.filter((product) => priceOf(product) > 0 && Math.floor(Number(product.stock) || 0) > 0)
  const prices = available.map(priceOf)
  const maxSpend = prices.length ? constraints.quantity * Math.max(...prices) : 0
  const minSpend = prices.length ? constraints.quantity * Math.min(...prices) : 0
  const reasons = []
  if (!prices.length) reasons.push('商品库暂无有价且库存大于 0 的商品')
  if (maxSpend < budget * 0.8) reasons.push(`按份数 ${constraints.quantity} 计，库存内最高单价也只能凑到 ${round2(maxSpend)} 元，低于预算下限 ${round2(budget * 0.8)} 元`)
  if (minSpend > budget * 1.2) reasons.push(`按份数 ${constraints.quantity} 计，最低单价组合已达 ${round2(minSpend)} 元，超出预算上限 ${round2(budget * 1.2)} 元`)
  if (constraints.tiers && available.length < constraints.tiers) reasons.push(`商品种类 ${available.length} 个，不足 ${constraints.tiers} 档奖项各占一个商品`)
  return {
    reasons,
    requested: {
      tiers: constraints.tiers || null,
      quantity: constraints.quantity || null,
      budgetMin: round2(budget * 0.8),
      budgetMax: round2(budget * 1.2)
    },
    actual: { maxSpend: round2(maxSpend), minSpend: round2(minSpend), productCount: available.length }
  }
}

export async function planGift({ need, budget, products, relaxed = false }) {
  const constraints = parseConstraints(need)
  const hard = Boolean(constraints.tiers || constraints.quantity) && !relaxed
  if (hard && constraints.quantity) {
    const conflict = buildConflict(constraints, budget, products)
    const pricesOk = conflict.actual.productCount > 0 && conflict.actual.maxSpend >= budget * 0.8 && conflict.actual.minSpend <= budget * 1.2
    const tiersOk = !constraints.tiers || conflict.actual.productCount >= constraints.tiers
    if (!pricesOk || !tiersOk) {
      return { source: 'none', model: '', plans: [], constraints, adjusted: false, conflict }
    }
  }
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
      const hardLines = hard
        ? [
            constraints.tiers ? `奖项等级数量必须恰好为 ${constraints.tiers} 档，禁止增删。` : '',
            constraints.quantity ? `所有奖项的份数（qty）合计必须恰好为 ${constraints.quantity} 份。` : ''
          ]
            .filter(Boolean)
            .join('\n')
        : ''
      const prompt = `你是门店礼品方案搭配助手。根据活动需求和预算，设计 2 个带奖项等级的礼品采购方案。
活动需求：${need}
总预算：${budget} 元（方案总金额必须控制在预算的 80%~120% 之间）
${hardLines ? `硬性约束（优先级高于预算贴合度）：\n${hardLines}\n` : ''}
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
      const plans = normalizePlans(raw?.plans, products, budget, constraints, relaxed)
      if (plans.length) {
        return { source: 'ai', model: payload.model || usedModel, plans, constraints, adjusted: Boolean(relaxed && hard === false && (constraints.tiers || constraints.quantity)) }
      }
      console.warn('[gift-ai] 模型返回无法解析或超出预算范围，使用本地匹配')
    } catch (error) {
      console.error('[gift-ai] 模型匹配失败，使用本地匹配：', error?.message || error?.status || error?.name || 'Error')
    }
  }
  const report = { reasons: [] }
  const plans = localPlans(need, budget, products, constraints, relaxed, hard, report)
  if (!plans.length && hard) {
    const conflict = buildConflict(constraints, budget, products)
    conflict.reasons = [...conflict.reasons, ...report.reasons]
    return { source: 'none', model: '', plans: [], constraints, adjusted: false, conflict }
  }
  return { source: 'local', model: '', plans, constraints, adjusted: Boolean(relaxed && (constraints.tiers || constraints.quantity)) }
}
