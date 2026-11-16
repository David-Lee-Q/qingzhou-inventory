const CN_DIGIT = {
  零: 0, 〇: 0, 一: 1, 壹: 1, 二: 2, 两: 2, 贰: 2, 三: 3, 叁: 3,
  四: 4, 肆: 4, 五: 5, 伍: 5, 六: 6, 陆: 6, 七: 7, 柒: 7, 八: 8,
  捌: 8, 九: 9, 玖: 9
}

const CN_UNIT = { 十: 10, 拾: 10, 百: 100, 佰: 100, 千: 1000, 仟: 1000, 万: 10000 }

export function cnToNumber(text) {
  const raw = String(text || '').trim()
  if (/^\d+(\.\d+)?$/.test(raw)) return Number(raw)
  const [intPart, decPart] = raw.split('点')
  let total = 0
  let section = 0
  let number = 0
  for (const ch of intPart) {
    if (CN_DIGIT[ch] != null) {
      number = CN_DIGIT[ch]
    } else if (CN_UNIT[ch]) {
      const unit = CN_UNIT[ch]
      if (unit === 10000) {
        total += (section + number) * unit
        section = 0
        number = 0
      } else {
        section += (number || 1) * unit
        number = 0
      }
    }
  }
  total += section + number
  if (decPart) {
    let dec = ''
    for (const ch of decPart) {
      if (CN_DIGIT[ch] != null) dec += CN_DIGIT[ch]
    }
    if (dec) return Number(`${total}.${dec}`)
  }
  return total
}

const CN_NUM_RE = /[零〇一壹二两贰三叁四肆五伍六陆七柒八捌九玖十拾百佰千仟万]+(?:点[零〇一二三四五六七八九]+)?/

export function extractNumber(text) {
  const source = String(text || '')
  const arabic = source.match(/(\d+(?:\.\d+)?)/)
  if (arabic) {
    return { value: Number(arabic[1]), raw: arabic[0], rest: source.replace(arabic[0], ' ') }
  }
  const cn = source.match(CN_NUM_RE)
  if (cn) {
    return { value: cnToNumber(cn[0]), raw: cn[0], rest: source.replace(cn[0], ' ') }
  }
  return null
}

const OUT_WORDS = ['出库', '销售', '卖出', '售出', '出货', '发货', '领用', '卖掉']
const IN_WORDS = ['入库', '进货', '采购', '收货', '补货', '进仓', '到货']

const UNIT_WORDS = ['个', '件', '瓶', '箱', '盒', '罐', '袋', '条', '支', '本', '副', '包', '提', '桶', '套', '斤', '公斤', '台', '块', '张']

export function detectType(text) {
  const source = String(text || '')
  if (OUT_WORDS.some((w) => source.includes(w))) return 'out'
  if (IN_WORDS.some((w) => source.includes(w))) return 'in'
  return null
}

export function parseStockCommand(text, products = []) {
  let source = String(text || '').trim()
  const type = detectType(source)
  let unitPrice = null

  const priceMatch = source.match(/(?:单价|价格|每[个件瓶箱盒罐袋条支本副包提桶套台]?)\s*(?:是|为)?\s*(\d+(?:\.\d+)?)\s*(?:元|块)?/)
  if (priceMatch) {
    unitPrice = Number(priceMatch[1])
    source = source.replace(priceMatch[0], ' ')
  }

  let cleaned = source
  for (const word of [...OUT_WORDS, ...IN_WORDS]) cleaned = cleaned.replaceAll(word, ' ')
  for (const word of UNIT_WORDS) cleaned = cleaned.replaceAll(word, ' ')
  cleaned = cleaned.replace(/单价|价格|是|为|元|块|的|请|帮我|一下|记录|记|账/g, ' ')

  const sorted = [...products].sort((a, b) => b.name.length - a.name.length)
  let product = sorted.find((p) => p.name && cleaned.includes(p.name)) || null

  if (!product) {
    const candidate = extractNumber(cleaned)
    const fuzzyKey = (candidate ? candidate.rest : cleaned)
      .replace(/[，,。.、！!？?]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (fuzzyKey) {
      const exact = products.filter(
        (p) =>
          p.name.includes(fuzzyKey) ||
          String(p.sku || '').toLowerCase() === fuzzyKey.toLowerCase() ||
          String(p.barcode || '') === fuzzyKey
      )
      if (exact.length) {
        exact.sort((a, b) => a.name.length - b.name.length)
        product = exact[0]
      } else {
        const pieces = fuzzyKey.split(/[\s，,。.、!?#]+/).filter((piece) => piece.length >= 2)
        for (const piece of pieces) {
          const hits = products.filter((p) => p.name.includes(piece))
          if (hits.length) {
            hits.sort((a, b) => a.name.length - b.name.length)
            product = hits[0]
            break
          }
        }
      }
    }
  }

  if (product) cleaned = cleaned.replaceAll(product.name, ' ')

  const number = extractNumber(cleaned)
  const quantity = number && number.value > 0 ? number.value : null
  const keyword = (number ? number.rest : cleaned)
    .replace(/[，,。.、！!？?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return { type, product, quantity, unitPrice, keyword, transcript: String(text || '').trim() }
}


export function parseStockCommands(text, products = []) {
  const raw = String(text || '').trim()
  if (!raw) return []
  const globalType = detectType(raw)
  const segments = raw
    .split(/[，,。；;、\n]|还有|以及|另外/g)
    .map((segment) => segment.trim())
    .filter(Boolean)
  const sources = segments.length ? segments : [raw]
  const results = []
  let lastType = globalType

  const walk = (segment) => {
    let command = parseStockCommand(segment, products)
    let guard = 0
    while (command && guard < 5) {
      guard += 1
      if (!command.product) break
      const type = command.type || lastType || null
      if (type) lastType = type
      results.push({ ...command, type })

      const leftover = command.keyword || ''
      if (!leftover) break
      const others = products.filter((item) => item.id !== command.product?.id)
      if (!others.length) break
      const candidate = parseStockCommand(leftover, others)
      if (!candidate.product) break

      let start = leftover.indexOf(candidate.product.name)
      if (start < 0) {
        const pieces = leftover.split(/[\s，,。.、!?#]+/).filter(Boolean)
        for (const piece of pieces) {
          const cleaned = piece
            .replace(/[0-9零〇一二两三四五六七八九十百千万]+/g, '')
            .replace(/[个件瓶箱盒罐袋条支本副包提桶套台]/g, '')
          if (cleaned && candidate.product.name.includes(cleaned)) {
            start = leftover.indexOf(piece)
            break
          }
        }
      }
      if (start < 0) break
      const next = parseStockCommand(leftover.slice(start), products)
      if (!next.product) break
      command = next
    }
  }

  for (const segment of sources) walk(segment)

  if (!results.length) return [parseStockCommand(raw, products)]
  return results
}
