import { spawn } from 'node:child_process'

const CATEGORY_RULES = [
  {
    key: '酒水',
    words: ['啤酒', '白酒', '红酒', '葡萄酒', '洋酒', '黄酒', '米酒', '二锅头', '威士忌', '鸡尾酒', '果酒']
  },
  {
    key: '饮料',
    words: [
      '矿泉水', '纯净水', '饮用水', '天然水', '苏打水', '汽水', '可乐', '雪碧', '芬达', '果汁', '果味',
      '茶饮', '奶茶', '咖啡', '牛奶', '酸奶', '乳饮料', '乳酸菌', '功能饮料', '能量饮料', '椰汁', '豆奶',
      '饮料', '凉茶'
    ]
  },
  {
    key: '零食',
    words: ['薯片', '饼干', '曲奇', '坚果', '瓜子', '糖果', '巧克力', '面包', '蛋糕', '辣条', '肉干', '果脯', '蜜饯', '膨化', '零食', '海苔']
  },
  {
    key: '日用',
    words: ['抽纸', '卷纸', '纸巾', '湿巾', '洗衣液', '洗衣粉', '洗洁精', '牙膏', '牙刷', '沐浴露', '洗发水', '护发素', '香皂', '洗手液', '垃圾袋', '清洁剂', '洗面奶', '卫生纸', '纸尿裤']
  },
  {
    key: '办公',
    words: ['笔记本', '中性笔', '圆珠笔', '签字笔', '铅笔', '文件夹', '打印纸', '复印纸', '墨盒', '硒鼓', '订书机', '胶带', '便利贴', '文具', '办公']
  },
  {
    key: '数码',
    words: ['数据线', '充电线', '耳机', '充电器', '充电头', '充电宝', '移动电源', '音箱', '鼠标', '键盘', 'U盘', '硬盘', '摄像头', '数码', '蓝牙']
  },
  {
    key: '生鲜',
    words: ['苹果', '香蕉', '橙子', '柑橘', '蔬菜', '水果', '鸡蛋', '猪肉', '牛肉', '羊肉', '鸡肉', '海鲜', '大米', '面粉', '食用油', '酱油', '调味']
  }
]

const EXCLUDE_NAME_WORDS = [
  '净含量', '净重', '规格', '配料', '营养', '成分', '保质期', '生产日期', '生产商', '制造商', '厂址',
  '地址', '电话', '客服', '网址', '许可证', '执行标准', '条形码', '条码', '零售价', '售价', '价格',
  '￥', '¥', '生产', '批号', '保质', '储藏', '贮存', '食用', '方法', '注意', '提示', '过敏原',
  '能量', '蛋白质', '脂肪', '碳水', '钠', '钙', '产地', '经销商', '委托', '受委托', '邮编',
  '邮箱', '微信', '二维码', '扫描', '开盖', '即食', '冲调', '建议', '日期', '合格', '检验',
  '有限公司', '集团', '公司', '厂', '标准', 'sc', 'qs',
  '商品列表', '全部分类', '新增商品', '最近更新', '库存成本', '商品管理', '操作'
]

const UNIT_RULES = [
  { unit: '箱', words: ['整箱', '箱装', '一箱', '箱'] },
  { unit: '罐', words: ['罐装', '易拉罐', '罐', '听装'] },
  { unit: '瓶', words: ['瓶装', '矿泉水', '纯净水', '饮用水', '饮料', '可乐', '雪碧', '啤酒', '白酒', '红酒', '瓶'] },
  { unit: '袋', words: ['袋装', '薯片', '零食', '大米', '面粉', '瓜子', '糖果', '袋'] },
  { unit: '盒', words: ['盒装', '饼干', '巧克力', '蛋糕', '牛奶', '酸奶', '咖啡', '茶', '盒'] },
  { unit: '提', words: ['抽纸', '卷纸', '纸巾', '卫生纸'] },
  { unit: '支', words: ['中性笔', '圆珠笔', '签字笔', '铅笔', '笔'] },
  { unit: '本', words: ['笔记本', '本子'] },
  { unit: '条', words: ['数据线', '充电线'] },
  { unit: '副', words: ['耳机', '手套'] },
  { unit: '桶', words: ['食用油', '洗衣液', '桶装'] },
  { unit: '包', words: ['袋装'] },
  { unit: '套', words: ['套装'] }
]

function normalizeText(text) {
  return String(text || '')
    .normalize('NFKC')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
}

function compact(line) {
  return String(line || '').replace(/\s+/g, '')
}

function cleanLines(text) {
  const seen = new Set()
  return normalizeText(text)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .filter((line) => {
      const key = compact(line)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

function eanChecksumValid(code) {
  const digits = String(code).split('').map(Number)
  if (code.length === 13) {
    const check = digits.pop()
    const sum = digits.reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 1 : 3), 0)
    return (10 - (sum % 10)) % 10 === check
  }
  if (code.length === 12) {
    const check = digits.pop()
    const sum = digits.reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0)
    return (10 - (sum % 10)) % 10 === check
  }
  if (code.length === 8) {
    const check = digits.pop()
    const sum = digits.reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0)
    return (10 - (sum % 10)) % 10 === check
  }
  return false
}

function parseBarcode(text) {
  const source = normalizeText(text)
  const explicit = source.match(/(?:条形?码|barcode|ean|upc)[:：\s]*([0-9]{8,14})/i)
  const all = [...source.matchAll(/(?<!\d)(\d{8,14})(?!\d)/g)].map((m) => m[1])
  const candidates = []
  if (explicit) candidates.push({ code: explicit[1], explicit: true })
  for (const code of all) candidates.push({ code, explicit: false })
  if (!candidates.length) return ''

  let best = null
  for (const item of candidates) {
    const { code } = item
    if (code.length === 8 && /^(19|20)\d{6}$/.test(code)) continue
    if (code.length === 10 || code.length === 11 || code.length === 9) continue
    let score = 0
    if (item.explicit) score += 5
    if (eanChecksumValid(code)) score += 3
    if (code.length === 13) score += 4
    else if (code.length === 12) score += 3
    else if (code.length === 8) score += 1
    if (code.startsWith('69')) score += 4
    if (!best || score > best.score) best = { code, score }
  }
  return best && best.score >= 4 ? best.code : ''
}

function parsePrices(text) {
  const source = normalizeText(text)
  const result = {}
  const priced = []
  const re = /(建议零售价|零售价|销售价|售价|单价|价格|进价|成本价|成本|供货价|批发价|RMB|￥|¥)\s*[:：]?\s*(\d{1,6}(?:\.\d{1,2})?)(?=\s*元|\s*块|\s|$)/gi
  let match
  while ((match = re.exec(source))) {
    const value = Number(match[2])
    if (!Number.isFinite(value) || value <= 0 || value > 100000) continue
    priced.push({ keyword: match[1], value })
  }
  const generic = []
  const reGeneric = /(\d{1,4}(?:\.\d{1,2})?)\s*元/g
  while ((match = reGeneric.exec(source))) {
    const value = Number(match[1])
    if (value > 0 && value <= 9999) generic.push({ keyword: '元', value })
  }
  const parsePurchase = (keyword) => /进价|成本|供货|批发/.test(keyword)
  const purchase = priced.find((item) => parsePurchase(item.keyword))
  const sale = priced.find((item) => !parsePurchase(item.keyword))
  if (purchase) result.purchase_price = +purchase.value.toFixed(2)
  if (sale) result.sale_price = +sale.value.toFixed(2)
  else if (generic.length) result.sale_price = +generic[0].value.toFixed(2)
  return result
}

function normalizeSpecValue(value) {
  return String(value || '')
    .replace(/\s+/g, '')
    .replace(/毫升/gi, 'ml')
    .replace(/ML/g, 'ml')
    .replace(/ml/gi, 'ml')
    .replace(/千克/gi, 'kg')
    .replace(/KG/g, 'kg')
    .replace(/kg/gi, 'kg')
    .replace(/克/gi, 'g')
    .replace(/升/gi, 'L')
    .replace(/[×xX*]/g, '×')
    .trim()
}

function parseSpec(text, name) {
  const source = normalizeText(text)
  const flat = compact(source)
  const candidates = []

  const layer = flat.match(/(\d+)\s*层/)
  const pull = flat.match(/(\d+)\s*抽/)
  if (layer && pull) candidates.push({ value: `${layer[1]}层${pull[1]}抽`, priority: 9 })

  const withLabel = source.match(
    /(?:净含量|净重|规格|容量|含量|净含量)[:：\s]*([0-9]+(?:\.[0-9]+)?\s*(?:ml|mL|ML|L|g|G|kg|KG|克|千克|毫升|升|cm|CM|mm|片|抽|包|袋|卷))(?:\s*[×xX*]\s*([0-9]+))?/
  )
  if (withLabel) {
    const size = normalizeSpecValue(withLabel[1])
    candidates.push({ value: withLabel[2] ? `${size}×${withLabel[2]}` : size, priority: 8 })
  }

  const countFirst = source.match(
    /([0-9]+)\s*[×xX*]\s*([0-9]+(?:\.[0-9]+)?\s*(?:ml|mL|ML|L|g|G|kg|KG|克|千克|毫升|升))/
  )
  if (countFirst) {
    candidates.push({ value: `${normalizeSpecValue(countFirst[2])}×${countFirst[1]}`, priority: 7 })
  }

  const sizeFirst = source.match(
    /([0-9]+(?:\.[0-9]+)?\s*(?:ml|mL|ML|L|g|G|kg|KG|克|千克|毫升|升))\s*[×xX*]\s*([0-9]+)/
  )
  if (sizeFirst) {
    candidates.push({ value: `${normalizeSpecValue(sizeFirst[1])}×${sizeFirst[2]}`, priority: 7 })
  }

  const packRatio = flat.match(/(\d+)\s*(片|抽|卷|包|只|支|瓶|罐|袋|盒)\s*\/\s*(盒|箱|提|袋|包)/)
  if (packRatio) candidates.push({ value: `${packRatio[1]}${packRatio[2]}/${packRatio[3]}`, priority: 5 })

  const countable = flat.match(/(\d+)\s*(片|抽|卷|包|只|支)\s*(?:装)?/)
  if (countable) candidates.push({ value: `${countable[1]}${countable[2]}`, priority: 4 })

  if (name) {
    const inName = name.match(/([0-9]+(?:\.[0-9]+)?\s*(?:ml|mL|ML|L|g|G|kg|KG|克|千克|毫升|升))/)
    if (inName) candidates.push({ value: normalizeSpecValue(inName[1]), priority: 3 })
  }

  candidates.sort((a, b) => b.priority - a.priority)
  return candidates[0]?.value || ''
}

function parseCategory(text, name) {
  const source = `${name || ''} ${normalizeText(text)}`.toLowerCase()
  let best = null
  for (const rule of CATEGORY_RULES) {
    for (const word of rule.words) {
      if (source.includes(word.toLowerCase())) {
        if (!best || word.length > best.word.length) best = { key: rule.key, word }
      }
    }
  }
  return best?.key || ''
}

function parseUnit(text, name, spec) {
  const source = `${name || ''} ${spec || ''} ${normalizeText(text)}`
  for (const rule of UNIT_RULES) {
    for (const word of rule.words) {
      if (source.includes(word)) return rule.unit
    }
  }
  return ''
}

function stripNameNoise(line) {
  return line
    .replace(/^(商品名称|产品名称|品名|名称)[\s:：]*/i, '')
    .replace(/品名[\s:：]*/g, '')
    .replace(/(?:净含量|净重|规格|容量)\s*[:：].*$/i, '')
    .replace(/\d+(?:\.\d+)?\s*(?:ml|mL|ML|L|g|G|kg|KG|克|千克|毫升|升)[\s\S]*$/i, '')
    .replace(/[，,。;；|｜]+$/g, '')
    .replace(/^[·•\-—_*]+|[·•\-—_*]+$/g, '')
    .trim()
}

function parseName(lines, fullText) {
  if (!lines.length) return ''
  const scored = []
  lines.forEach((line, index) => {
    const raw = line.trim()
    if (!raw || raw.length > 46) return
    const low = raw.toLowerCase()
    if (/[|｜]/.test(raw)) return
    if (EXCLUDE_NAME_WORDS.some((word) => low.includes(word.toLowerCase()))) return
    const cleaned = stripNameNoise(raw)
    if (!cleaned || cleaned.length < 2 || cleaned.length > 30) return
    const chinese = (cleaned.match(/[\u4e00-\u9fa5]/g) || []).length
    if (chinese < 2) return
    let score = 0
    if (chinese >= 2 && chinese <= 12) score += 3
    if (index < 6) score += 2
    if (parseCategory(cleaned, cleaned)) score += 4
    if (/\d/.test(cleaned) && /[\u4e00-\u9fa5]/.test(cleaned)) score += 1
    if (/^[\d.\s]*(层|抽|包|支|罐|瓶|袋|盒|片|ml|g|kg|升|克)/i.test(cleaned)) score -= 8
    if (/[A-Za-z]{3,}/.test(cleaned)) score += 1
    if (/^(温馨提示|注意|说明|储存|配料|营养)/.test(cleaned)) score -= 6
    if (/有限公司|集团|经销|代理|制造/.test(cleaned)) score -= 5
    if (cleaned.length > 18) score -= 2
    scored.push({ value: cleaned, score, index })
  })
  scored.sort((a, b) => b.score - a.score || a.index - b.index)
  const best = scored[0]
  if (!best || best.score < 2) return ''

  const validNeighbor = (value) => {
    const neighbor = stripNameNoise(value || '')
    return (
      neighbor.length >= 2 &&
      neighbor.length <= 10 &&
      (neighbor.match(/[\u4e00-\u9fa5]/g) || []).length >= 2 &&
      !/\d/.test(neighbor) &&
      !/[|｜]/.test(neighbor) &&
      !EXCLUDE_NAME_WORDS.some((word) => neighbor.toLowerCase().includes(word.toLowerCase())) &&
      !/^[\d.\s]*(层|抽|包|支|罐|瓶|袋|盒|片|ml|g|kg|升|克)/i.test(neighbor)
    )
  }

  let name = best.value
  const nextLine = lines[best.index + 1]
  const prevLine = lines[best.index - 1]
  if (!parseCategory(name, name)) {
    if (validNeighbor(nextLine) && parseCategory(nextLine, nextLine)) {
      name = `${name}${stripNameNoise(nextLine)}`
    } else if (validNeighbor(prevLine) && parseCategory(prevLine, prevLine)) {
      name = `${stripNameNoise(prevLine)}${name}`
    }
  } else {
    const prev = stripNameNoise(prevLine || '')
    if (validNeighbor(prevLine) && !parseCategory(prev, prev) && prev.length <= 6) {
      name = `${prev}${name}`
    }
  }
  name = name
    .replace(/^(商品名称|产品名称|品名|名称)[\s:：]*/i, '')
    .replace(/品名[\s:：]*/g, '')
    .trim()
  return name.slice(0, 40)
}

function parseSerial(text) {
  const source = normalizeText(text)
  const patterns = [
    /(?<![A-Za-z])(?:S\/N|SN码|序列号|序列码|串号|Serial(?:\s*No\.?)?|SN)[\s:：]*([A-Za-z0-9][A-Za-z0-9._-]{5,63})/i,
    /(?<![A-Za-z])(?:S\/N|SN码|序列号)[\s:：]+([^\s，,。;；]{6,64})/i
  ]
  for (const pattern of patterns) {
    const match = source.match(pattern)
    if (!match) continue
    const value = String(match[1] || '').trim().replace(/\s+/g, '')
    if (value.length >= 6 && value.length <= 64 && /[A-Za-z0-9]/.test(value)) return value
  }
  return ''
}

export function parseProductText(text) {
  const lines = cleanLines(text)
  const fullText = lines.join('\n')
  const fields = {}
  const name = parseName(lines, fullText)
  const spec = parseSpec(fullText, name)
  const barcode = parseBarcode(fullText)
  const sn = parseSerial(fullText)
  const category = parseCategory(fullText, name)
  const categoryUnit = { 饮料: '瓶', 酒水: '瓶', 零食: '袋', 日用: '件', 办公: '件', 数码: '件', 生鲜: '件' }
  const unit = parseUnit(fullText, name, spec) || categoryUnit[category] || ''
  const prices = parsePrices(fullText)

  if (name) fields.name = name
  if (spec) fields.spec = spec
  if (barcode) fields.barcode = barcode
  if (sn) fields.sn = sn
  if (category) fields.category = category
  if (unit) fields.unit = unit
  if (prices.sale_price != null) fields.sale_price = prices.sale_price
  if (prices.purchase_price != null) fields.purchase_price = prices.purchase_price

  return { fields, matched: Object.keys(fields), text: fullText.slice(0, 4000) }
}

export function runOcr(buffer) {
  return new Promise((resolve, reject) => {
    const args = ['stdin', 'stdout', '-l', 'chi_sim+eng', '--psm', '3', '-c', 'preserve_interword_spaces=1']
    const child = spawn('tesseract', args, { stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        child.kill('SIGKILL')
        reject(new Error('OCR 识别超时'))
      }
    }, 30000)

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8')
      if (stdout.length > 400000) {
        child.kill('SIGKILL')
        if (!settled) {
          settled = true
          clearTimeout(timer)
          reject(new Error('OCR 输出过大'))
        }
      }
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8')
      if (stderr.length > 20000) stderr = stderr.slice(-20000)
    })
    child.on('error', (err) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(err)
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (code === 0) resolve(stdout)
      else reject(new Error(stderr.trim() || `OCR 进程退出码 ${code}`))
    })

    child.stdin.on('error', () => {})
    child.stdin.end(buffer)
  })
}
