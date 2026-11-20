export const PRODUCT_CATEGORIES = [
  '安防',
  '办公',
  '包装',
  '宠物',
  '厨具',
  '灯具照明',
  '电子元件',
  '服饰',
  '服装',
  '工业品',
  '家电',
  '家居',
  '建材',
  '酒水',
  '劳保',
  '零食',
  '美妆',
  '母婴',
  '农产品',
  '汽车用品',
  '清洁用品',
  '其他',
  '日用',
  '生鲜',
  '食品',
  '数码',
  '调味品',
  '图书',
  '玩具',
  '文具',
  '五金',
  '洗护',
  '箱包',
  '鞋帽',
  '医药',
  '饮料',
  '乐器',
  '运动户外',
  '纸品',
  '钟表',
  '珠宝'
]

export function mergeCategories(extra = []) {
  const out = [...PRODUCT_CATEGORIES]
  for (const item of extra) {
    const value = String(item || '').trim()
    if (value && !out.includes(value)) out.push(value)
  }
  return out
}

export function normalizeCategory(value, categories = PRODUCT_CATEGORIES) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  const list = categories.length ? categories : PRODUCT_CATEGORIES
  const exact = list.find((item) => item === text)
  if (exact) return exact
  const fuzzy = list.find((item) => text.includes(item) || item.includes(text))
  if (fuzzy) return fuzzy
  return list.includes('其他') ? '其他' : ''
}
