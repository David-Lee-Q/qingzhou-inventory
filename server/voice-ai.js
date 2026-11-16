function readNumber(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function readProvider() {
  if (String(process.env.VOICE_AI_DISABLED || '') === '1') return null
  const providers = [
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
      model: process.env.VOICE_AI_MODEL || process.env.OPENAI_MODEL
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
      timeoutMs: readNumber(process.env.VOICE_AI_TIMEOUT_MS, 20_000),
      maxTokens: readNumber(process.env.VOICE_AI_MAX_TOKENS, 600)
    }
  }
  return null
}

export function voiceAiConfigured() {
  return Boolean(readProvider())
}

export function voiceAiInfo() {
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function request(provider, body) {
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
      const error = new Error(`voice_ai_http_${response.status}`)
      error.status = response.status
      if ((response.status === 429 || response.status >= 500) && attempt === 0) {
        lastError = error
        await sleep(1200)
        continue
      }
      throw error
    } catch (error) {
      lastError = error
      if (error?.name === 'TypeError' && attempt === 0) {
        await sleep(900)
        continue
      }
      throw error
    }
  }
  throw lastError || new Error('voice_ai_request_failed')
}

export async function parseVoiceWithAi({ text, type, alternatives = [], products = [] }) {
  const provider = readProvider()
  if (!provider) return null
  if (!text || !products.length) return null

  const catalog = products
    .slice(0, 200)
    .map((product) => `${product.id} | ${product.name} | ${product.sku || ''} | ${product.unit || ''}`)
    .join('\n')
  const otherCandidates = alternatives.filter(Boolean).slice(0, 5)
  const prompt = `你是进销存语音开单解析器。用户语音可能有个别错字或同音字，请结合商品列表理解。
当前单据类型：${type === 'out' ? '出库' : '入库'}
主识别文本：${text}
其他候选识别：${otherCandidates.length ? otherCandidates.join(' / ') : '无'}

可选商品（格式：id | 名称 | 编码 | 单位）：
${catalog}

请只输出 JSON，不要解释：
{"type":"in","items":[{"product_id":1,"qty":10,"unit_price":null}]}

规则：
1. type 只能是 in 或 out；用户没说类型时沿用当前单据类型。
2. product_id 必须来自上面的商品列表，禁止编造。
3. qty 使用阿拉伯数字，必须大于 0；支持“十、二十、两箱”等中文数量。
4. 可以识别多个商品，每个商品输出一项。
5. unit_price 未提到时填 null。
6. 无法匹配到任何商品时返回 {"type":"${type}","items":[]}。`

  const body = {
    model: provider.model,
    messages: [
      { role: 'system', content: '你是严谨的进销存语音指令解析器，只输出 JSON。' },
      { role: 'user', content: prompt }
    ],
    temperature: 0,
    max_tokens: provider.maxTokens
  }

  const payload = await request(provider, body)
  const message = payload?.choices?.[0]?.message || {}
  const raw = parseJson(message.content) || parseJson(message.reasoning_content)
  if (!raw) throw new Error('voice_ai_invalid_json')
  return {
    type: raw.type === 'out' ? 'out' : raw.type === 'in' ? 'in' : type,
    items: Array.isArray(raw.items) ? raw.items : [],
    model: payload.model || provider.model
  }
}
