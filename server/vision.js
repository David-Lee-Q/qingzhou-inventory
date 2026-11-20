import { PRODUCT_CATEGORIES, normalizeCategory } from './categories.js'

function buildPrompt(imageCount, categories = PRODUCT_CATEGORIES) {
  const intro =
    imageCount > 1
      ? `现在提供同一商品的 ${imageCount} 张包装图片，可能分别展示正面、背面、条码或 SN 标签。请综合所有图片合并提取信息，只输出一个 JSON 对象，不要输出解释、Markdown 或代码块。`
      : '请读取这张商品包装图片，只输出一个 JSON 对象，不要输出解释、Markdown 或代码块。'
  return `${intro}
JSON 字段必须为：
{"name":"","spec":"","barcode":"","sn":"","category":"","unit":"","purchase_price":"","sale_price":""}

规则：
1. 只填写图片中清晰可见的信息；无法确认的字段填 ""，严禁编造。
2. name 去掉“品名”“商品名称”“产品名称”“名称”等标签，只保留商品名。
3. barcode 只填 8-14 位数字，不要填价格、日期或电话号码。
4. sn 只在图片出现 SN、S/N、序列号、序列码等标识时填写，保留字母、数字和 - _ .。
5. category 只能从以下分类中选择最接近的一项，并原样输出：${categories.join('、')}。
6. unit 从 瓶、罐、箱、袋、盒、提、支、本、条、副、桶、套、件 中选择。
7. purchase_price、sale_price 只填数字，不要货币符号；没有明确价格就留空。
8. 同一字段在多张图中出现时，取最清晰、最完整的结果；相互冲突时优先采用文字更清晰的那张图。`
}

function readNumber(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function readProvider() {
  if (String(process.env.VISION_DISABLED || '') === '1') return null
  const providers = [
    {
      name: 'custom',
      base: process.env.VISION_API_BASE_URL,
      key: process.env.VISION_API_KEY,
      model: process.env.VISION_MODEL
    },
    {
      name: 'mcai',
      base: process.env.MCAI_LLM_BASE_URL,
      key: process.env.MCAI_LLM_API_KEY,
      model: process.env.MCAI_LLM_MODEL
    },
    {
      name: 'openai',
      base: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
      key: process.env.OPENAI_API_KEY,
      model: process.env.VISION_MODEL || process.env.OPENAI_VISION_MODEL
    }
  ]
  for (const provider of providers) {
    const base = String(provider.base || '').trim().replace(/\/+$/, '')
    const key = String(provider.key || '').trim()
    const model = String(provider.model || '').trim()
    if (!base || !key || !model) continue
    return {
      name: provider.name,
      endpoint: base.endsWith('/chat/completions') ? base : `${base}/chat/completions`,
      key,
      model,
      timeoutMs: readNumber(process.env.VISION_TIMEOUT_MS, 45_000),
      maxTokens: readNumber(process.env.VISION_MAX_TOKENS, 1200)
    }
  }
  return null
}

export function visionConfigured() {
  return Boolean(readProvider())
}

export function visionInfo() {
  const provider = readProvider()
  if (!provider) return { configured: false }
  return { configured: true, model: provider.model, provider: provider.name }
}

function parseJsonContent(content) {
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

function cleanText(value, max = 80) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function cleanAmount(value) {
  const n = Number(String(value ?? '').replace(/[^\d.]/g, ''))
  return Number.isFinite(n) && n > 0 && n < 100000 ? +n.toFixed(2) : null
}

function sanitizeVisionFields(raw, categories = PRODUCT_CATEGORIES) {
  if (!raw || typeof raw !== 'object') return {}
  const fields = {}
  const name = cleanText(raw.name, 40)
    .replace(/^(商品名称|产品名称|品名|名称)[\s:：]*/i, '')
    .replace(/品名[\s:：]*/g, '')
    .trim()
  if (name) fields.name = name

  const spec = cleanText(raw.spec, 40)
  if (spec) fields.spec = spec

  const barcode = cleanText(raw.barcode, 24).replace(/\D/g, '')
  if (/^\d{8,14}$/.test(barcode)) fields.barcode = barcode

  const sn = cleanText(raw.sn, 80)
    .replace(/^(?:S\/N|SN码|序列号|序列码|SN)\s*[:：]\s*/i, '')
    .replace(/\s+/g, '')
    .replace(/[^A-Za-z0-9._-]/g, '')
  if (sn.length >= 4) fields.sn = sn

  const category = normalizeCategory(cleanText(raw.category, 20), categories)
  if (category) fields.category = category

  const unit = cleanText(raw.unit, 8)
  if (unit) fields.unit = unit

  const purchase = cleanAmount(raw.purchase_price)
  const sale = cleanAmount(raw.sale_price)
  if (purchase != null) fields.purchase_price = purchase
  if (sale != null) fields.sale_price = sale
  return fields
}

export function mergeProductFields(primary = {}, fallback = {}) {
  const merged = { ...fallback }
  for (const [key, value] of Object.entries(primary)) {
    if (value !== '' && value != null) merged[key] = value
  }
  return merged
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function requestVision(provider, body) {
  let lastError = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(provider.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${provider.key}`
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(provider.timeoutMs)
      })
      if (response.ok) return response.json()
      const error = new Error(`vision_http_${response.status}`)
      error.status = response.status
      if ((response.status === 429 || response.status >= 500) && attempt === 0) {
        lastError = error
        await sleep(1600)
        continue
      }
      throw error
    } catch (error) {
      lastError = error
      const retryableNetwork = error?.name === 'TypeError'
      if (retryableNetwork && attempt === 0) {
        await sleep(1200)
        continue
      }
      throw error
    }
  }
  throw lastError || new Error('vision_request_failed')
}

export async function extractProductFromImages(images = [], options = {}) {
  const provider = readProvider()
  if (!provider) return null
  const list = images.filter((image) => image?.buffer?.length)
  if (!list.length) return null

  const categories = Array.isArray(options.categories) && options.categories.length ? options.categories : PRODUCT_CATEGORIES
  const content = [{ type: 'text', text: buildPrompt(list.length, categories) }]
  for (const image of list) {
    content.push({
      type: 'image_url',
      image_url: { url: `data:${image.mime || 'image/jpeg'};base64,${image.buffer.toString('base64')}` }
    })
  }

  const body = {
    model: provider.model,
    messages: [
      {
        role: 'system',
        content: '你是严谨的商品包装信息提取器。只输出 JSON，不输出解释。无法确认的字段必须留空。'
      },
      { role: 'user', content }
    ],
    temperature: 0,
    max_tokens: provider.maxTokens
  }

  const payload = await requestVision(provider, body)
  const message = payload?.choices?.[0]?.message || {}
  const raw = parseJsonContent(message.content) || parseJsonContent(message.reasoning_content)
  if (!raw) {
    const error = new Error('vision_invalid_json')
    error.status = 'invalid_json'
    throw error
  }
  return {
    fields: sanitizeVisionFields(raw, categories),
    model: payload.model || provider.model,
    provider: provider.name,
    imageCount: list.length
  }
}

export async function extractProductFromImage(buffer, mime = 'image/jpeg') {
  return extractProductFromImages([{ buffer, mime }])
}
